#!/usr/bin/env node
/*
 * Prepare partner logos: trim the empty white border, resize to at most 400x200
 * (never upscaled) and compress. The logo's own colours are kept.
 *   npm i --no-save sharp   (or set SHARP_PATH to an installed copy)
 *   node scripts/optimize-logos.mjs <source-image> <output-base> [dark] [whiten] [crop=left,top,width,height]
 *   e.g. node scripts/optimize-logos.mjs "incoming/GHSI Logo.png" ghsi
 * Writes public/img/partners/<output-base>.{webp,png} and prints the width and height for
 * the "partners" list in content/site-content.json. Options:
 *   whiten  an off-white background becomes pure white, to match the white tile
 *   dark    a logo on a black background: keep it as is (no trim); pair with crop
 *   crop    cut out part of the picture first
 */
import { mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [, , src, base, ...opts] = process.argv;
if (!src || !base) { console.error('Usage: node scripts/optimize-logos.mjs <source-image> <output-base> [dark] [whiten] [crop=l,t,w,h]'); process.exit(1); }
const mod = await import(process.env.SHARP_PATH || 'sharp');
const sharp = mod.default || mod;
const dark = opts.includes('dark');
const crop = (opts.find((o) => o.startsWith('crop=')) || '').slice(5).split(',').map(Number);
const bg = dark ? '#000000' : '#ffffff';
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public/img/partners');
mkdirSync(dir, { recursive: true });

let img = sharp(src);
if (crop.length === 4) img = img.extract({ left: crop[0], top: crop[1], width: crop[2], height: crop[3] });
let buf = await img.flatten({ background: bg }).toColourspace('srgb').png().toBuffer();
if (opts.includes('whiten')) buf = await sharp(buf).linear(255 / 236, 0).png().toBuffer();
if (!dark) buf = await sharp(buf).trim({ background: bg, threshold: 24 }).toBuffer();
const out = sharp(buf).resize({ width: 400, height: 200, fit: 'inside', withoutEnlargement: true });
const info = await out.clone().webp({ quality: 86, smartSubsample: true }).toFile(join(dir, `${base}.webp`));
await out.clone().png({ palette: true, quality: 90, compressionLevel: 9 }).toFile(join(dir, `${base}.png`));
const kb = (ext) => (statSync(join(dir, `${base}.${ext}`)).size / 1024).toFixed(1);
console.log(`${base}: "w": ${info.width}, "h": ${info.height}  (webp ${kb('webp')} KB, png ${kb('png')} KB)`);
