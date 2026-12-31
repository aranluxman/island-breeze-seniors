#!/usr/bin/env node
/*
 * Makes the "Download PDF" file for each month from the website's own print view, so the PDF and
 * the Print button always match. Run after render-content.mjs:  node scripts/make-calendar-pdf.mjs
 * Dev tool only: needs Playwright with Chromium (npm i -g playwright && npx playwright install chromium).
 */
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');
const months = JSON.parse(readFileSync(join(pub, 'data/calendar.json'), 'utf8')).months.filter((m) => m.pdf);

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = require(join(execSync('npm root -g').toString().trim(), 'playwright')); }

const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/$/, '/index.html');
  try {
    const body = readFileSync(join(pub, path));
    res.writeHead(200, { 'Content-Type': types[extname(path)] || 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));

const browser = await playwright.chromium.launch();
try {
  for (const month of months) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    await page.goto(`http://127.0.0.1:${server.address().port}/index.html`, { waitUntil: 'networkidle' });
    await page.evaluate(async (m) => {
      document.documentElement.classList.add('print-cal');
      document.title = `${m.title} Program Calendar, Island Breeze Seniors Day Program`;
      document.querySelectorAll('.cal').forEach((c) => { if (c.dataset.month !== m.id) c.remove(); });
      await document.fonts.ready;
    }, month);
    const path = join(pub, month.pdf);
    mkdirSync(dirname(path), { recursive: true });
    await page.pdf({ path, preferCSSPageSize: true, printBackground: true, tagged: true });
    await page.close();
    console.log(`Wrote public/${month.pdf}`);
  }
} finally {
  await browser.close();
  server.close();
}
