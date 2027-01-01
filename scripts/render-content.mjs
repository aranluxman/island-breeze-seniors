#!/usr/bin/env node
/*
 * Renders content/site-content.json into public/index.html.
 * No dependencies. Replaces everything between <!-- @content:NAME --> and <!-- /@content:NAME -->.
 * Run after editing the content file:  node scripts/render-content.mjs
 * The generated HTML is committed, so Cloudflare Pages still needs no build step.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const content = JSON.parse(readFileSync(join(root, 'content/site-content.json'), 'utf8'));
const htmlPath = join(root, 'public/index.html');
let html = readFileSync(htmlPath, 'utf8');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Rich fields are author-controlled and may hold simple inline HTML.
const rich = (s) => String(s);
// Rich text as plain text (for structured data): tags dropped, the entities we use decoded.
const plain = (s) => String(s).replace(/<[^>]+>/g, '').replace(/&rsquo;/g, '\u2019').replace(/&amp;/g, '&');
const src = (s) => !s ? '' : !s.url ? esc(s.label) : `<a class="source" href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}<span class="visually-hidden"> (opens in a new tab)</span></a>`;
const statusLabel = { regular: 'Regular activity', project: 'Past workshop', event: 'Event' };
const icon = (id, cls = '') => `<svg${cls ? ` class="${cls}"` : ''} aria-hidden="true"><use href="#${id}"/></svg>`;

/* ---------- Calendar helpers ---------- */
const cal = content.calendar;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ymd = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const parseDate = (s) => { const [y, m, d] = s.split('-').map(Number); return { y, m, d, wd: new Date(Date.UTC(y, m - 1, d)).getUTCDay() }; };
// "14:00" -> { h: 2, min: "00", ap: "p.m." }; noon reads as "noon"
const clock = (t) => { const [h, mi] = t.split(':').map(Number); return { h: h % 12 || 12, mi: String(mi).padStart(2, '0'), ap: h < 12 ? 'a.m.' : 'p.m.', noon: h === 12 && mi === 0 }; };
const timeRange = (a, b) => {
  const s = clock(a), e = clock(b);
  const end = e.noon ? 'noon' : `${e.h}:${e.mi} ${e.ap}`;
  return s.ap === e.ap && !e.noon ? `${s.h}:${s.mi} to ${end}` : `${s.h}:${s.mi} ${s.ap} to ${end}`;
};
const timeHtml = (a, b) => {
  // No break inside "12:45 p.m."; a break is allowed around "to"
  return timeRange(a, b).split(' to ').map((x) => x.replace(/ /g, '\u00a0')).join(' to ');
};
const shortRange = (a, b) => timeRange(a, b).replace(/:00/g, '');
const venueOf = (e) => cal.venues[e.venue || cal.defaultVenue];
const venueLine = (v) => [v.room, v.name].filter(Boolean).join(', ');
const venueFull = (v) => [v.room, v.name, v.street + ', ' + v.city].filter(Boolean).join(', ');
const longDate = (s) => { const d = parseDate(s); return `${DAYS[d.wd]}, ${MONTHS[d.m - 1]} ${d.d}`; };
const kindOf = (e) => cal.kinds[e.kind];
// Optional extra line on one event ("Free smoothie", "Presented by ..."), with an optional picture
const noteHtml = (e, cls, tag = 'span') => (e.note ? `<${tag} class="${cls}">${e.noteIcon ? icon(e.noteIcon) : ''}${esc(e.note)}</${tag}>` : '');
// The month to feature: the first one that hasn't ended yet, else the latest.
const today = new Date().toISOString().slice(0, 10);
const featured = cal.months.find((m) => m.events.some((e) => e.date >= today)) || cal.months[cal.months.length - 1];
// "December 17 to 31" (or "December 17 to January 3")
const dateSpan = (a, b) => { const x = parseDate(a), y = parseDate(b); return `${MONTHS[x.m - 1]} ${x.d} to ${x.m === y.m ? '' : MONTHS[y.m - 1] + ' '}${y.d}`; };
const closedOn = (month, date) => month.closed && date >= month.closed.from && date <= month.closed.to;
// "Programs return Monday, January 4, 2027."
const closedText = (c) => `${c.label}: ${dateSpan(c.from, c.to)}.${c.returns ? ` Programs return ${longDate(c.returns)}, ${parseDate(c.returns).y}.` : ''}`;
// Weekly rhythm: a kind that repeats on the same weekday at the same time is "every Monday"; the rest are special events.
// Kinds marked weekly count from two dates up (a month with a holiday closure can be short).
const rhythm = (month) => {
  const groups = {};
  month.events.forEach((e) => { const k = `${parseDate(e.date).wd}|${e.kind}|${e.start}|${e.end}`; (groups[k] = groups[k] || []).push(e); });
  const isWeekly = (list) => list.length >= (kindOf(list[0]).weekly ? 2 : 3);
  const regular = [], special = [];
  Object.entries(groups).forEach(([k, list]) => (isWeekly(list) ? regular : special).push(...(isWeekly(list) ? [{ wd: +k.split('|')[0], e: list[0], n: list.length }] : list)));
  regular.sort((a, b) => a.wd - b.wd);
  const specialDays = [...new Set(special.map((e) => parseDate(e.date).wd))];
  return { regular, special, specialDays };
};
const weeklyText = (month) => {
  const r = rhythm(month);
  const parts = r.regular.map((x) => `${kindOf(x.e).name} every ${DAYS[x.wd]} (${shortRange(x.e.start, x.e.end)})`);
  let t = parts.length ? parts.slice(0, -1).join(', ') + (parts.length > 1 ? ' and ' : '') + parts[parts.length - 1] : '';
  if (r.special.length) t += (t ? ', plus ' : '') + (r.specialDays.length === 1 ? `a special event on ${DAYS[r.specialDays[0]]}s` : 'special events through the month');
  return t ? `In ${month.title.split(' ')[0]}: ${t}.${cal.mondayRule ? ' ' + cal.mondayRule : ''}${month.closed ? ' ' + closedText(month.closed) : ''}` : '';
};


// Responsive photo, rendered only when its optimized files exist (no empty placeholders).
const photoKey = (slot) => (content.photoSlots || {})[slot];
const pic = (key, sizes, lazy = true) => {
  const a = (content.photos || {})[key];
  if (!a || !existsSync(join(root, 'public/img', `${a.base}-800.webp`))) return '';
  const set = (ext) => [800, 1280].filter((w) => existsSync(join(root, 'public/img', `${a.base}-${w}.${ext}`))).map((w) => `img/${a.base}-${w}.${ext} ${w}w`).join(', ');
  const pos = a.pos ? ` style="object-position: ${esc(a.pos)}"` : '';
  return `<picture>
                <source type="image/webp" srcset="${set('webp')}" sizes="${sizes}">
                <img src="img/${a.base}-800.jpg" srcset="${set('jpg')}" sizes="${sizes}" alt="${esc(a.alt)}" width="${a.w}" height="${a.h}"${lazy ? ' loading="lazy"' : ' fetchpriority="high"'} decoding="async"${pos}>
              </picture>`;
};
// Gallery tile. --ar (width / height) lets the CSS fill each row without cropping anyone out.
// On the gallery page a tile links to the full-size file; main.js opens it in a viewer instead.
const tile = (key, link = true) => {
  const sizes = '(max-width: 640px) 92vw, (max-width: 1000px) 60vw, 580px';
  const p = pic(key, sizes);
  if (!p) { console.warn(`Gallery photo "${key}" skipped: not in "photos", or its files are missing`); return ''; }
  const a = content.photos[key];
  const full = [1280, 800].map((w) => `img/${a.base}-${w}.webp`).find((f) => existsSync(join(root, 'public', f)));
  return `
          <figure class="tile" style="--ar: ${(a.w / a.h).toFixed(3)}">
            ${link ? `<a class="tile-link" href="${full}">` : ''}${p}${link ? '</a>' : ''}
            <figcaption>${esc(a.caption)}</figcaption>
          </figure>`;
};
const photo = (key, cls, sizes) => {
  const p = pic(key, sizes);
  return p ? `
            <figure class="${cls}">
              ${p}
            </figure>` : '';
};

// The month's poster, under the calendar: opens full size, with the PDF calendar beside it
const flyer = (month) => {
  const f = month.flyer;
  if (!f || !existsSync(join(root, 'public/img', `${f.base}-800.webp`))) return '';
  const set = (ext) => `img/${f.base}-800.${ext} 800w, img/${f.base}-${f.w}.${ext} ${f.w}w`;
  const name = month.title.split(' ')[0];
  return `
            <figure class="flyer reveal">
              <a class="flyer-img" href="img/${f.base}-${f.w}.jpg" target="_blank" rel="noopener" aria-label="Open the ${name} program flyer full size (opens in a new tab)">
                <picture>
                  <source type="image/webp" srcset="${set('webp')}" sizes="(max-width: 860px) 92vw, 560px">
                  <img src="img/${f.base}-800.jpg" srcset="${set('jpg')}" sizes="(max-width: 860px) 92vw, 560px" alt="${esc(f.alt)}" width="${f.w}" height="${f.h}" loading="lazy" decoding="async">
                </picture>
              </a>
              <figcaption>
                <h3>${name} program flyer</h3>
                <p>Share it with a friend, or print a copy for the fridge.</p>
                <div class="flyer-actions">
                  <a class="btn btn-ghost" href="img/${f.base}-${f.w}.jpg" target="_blank" rel="noopener">${icon('i-arrow', 'ico')}View full size<span class="visually-hidden"> flyer (opens in a new tab)</span></a>${month.pdf ? `
                  <a class="btn btn-primary" href="${esc(month.pdf)}" download>${icon('a-download', 'ico')}Download PDF calendar</a>` : ''}
                </div>
              </figcaption>
            </figure>`;
};

const fill = (t) => String(t).replace('{{weekly}}', weeklyText(featured));

const blocks = {
  // Leftover dates from a month that is no longer posted; main.js hides each line once its date has passed.
  calendar: () => (cal.extraEvents || []).filter((e) => e.date >= today).map((e) => `
          <p class="cal-extra" data-date="${e.date}">${icon(kindOf(e).icon, 'ico')}<span><strong>${longDate(e.date)}:</strong> ${esc(kindOf(e).name)}, ${timeHtml(e.start, e.end)}, ${esc(venueOf(e).room || venueOf(e).name)}</span></p>`).join('') + cal.months.map((month) => {
    const r = rhythm(month);
    const [y, m] = month.id.split('-').map(Number);
    const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const byDate = {};
    month.events.forEach((e) => (byDate[e.date] = byDate[e.date] || []).push(e));
    const obs = {};
    (month.observances || []).forEach((o) => (obs[o.date] = o));
    // Days of the week that have programs get wider columns; days with special events (longer text) the widest
    const busy = new Set(month.events.map((e) => parseDate(e.date).wd));
    const weights = DAYS.map((_, i) => (r.specialDays.includes(i) ? 2 : busy.has(i) ? 1.72 : 0.79));
    const total = weights.reduce((a, b) => a + b, 0);
    const evHtml = (e) => {
      const k = kindOf(e), v = venueOf(e), away = e.venue && e.venue !== cal.defaultVenue;
      return `<div class="ev" data-accent="${k.accent}">${icon(k.icon, 'ev-ico')}<div class="ev-text"><span class="ev-name">${esc(k.name)}</span><span class="ev-time">${timeHtml(e.start, e.end)}</span>${noteHtml(e, 'ev-note')}${away ? `<span class="ev-where">${icon('i-pin', 'ico')}<span>${esc(v.name)}, <span class="nowrap">${esc(v.street)}</span></span></span>` : ''}</div></div>`;
    };
    const cells = [];
    for (let i = 0; i < first; i++) cells.push('<td class="out"></td>');
    for (let d = 1; d <= daysIn; d++) {
      const date = ymd(y, m, d), list = byDate[date] || [], o = obs[date];
      const wd = parseDate(date).wd;
      cells.push(`<td class="day${list.length ? ' has' : ''}" data-date="${date}"><span class="d-num"><span class="visually-hidden">${DAYS[wd]}, ${MONTHS[m - 1]} </span>${d}</span>${o ? `<div class="obs">${icon(o.icon, 'obs-ico')}${esc(o.name)}</div>` : ''}${list.map(evHtml).join('')}${!list.length ? (closedOn(month, date) ? '<span class="closed-tag">Closed</span>' : '<span class="d-none">No program</span>') : ''}</td>`);
    }
    while (cells.length % 7) cells.push('<td class="out"></td>');
    const rows = [];
    for (let i = 0; i < cells.length; i += 7) rows.push(`
                <tr>${cells.slice(i, i + 7).join('')}</tr>`);
    // Week-by-week list
    const weeks = [];
    month.events.forEach((e) => {
      const d = parseDate(e.date), monday = d.d - ((d.wd + 6) % 7);
      const key = Math.max(1, monday);
      let w = weeks.find((x) => x.key === key);
      if (!w) weeks.push((w = { key, events: [] }));
      w.events.push(e);
    });
    const list = weeks.map((w) => `
              <section class="cl-week" data-last="${w.events[w.events.length - 1].date}">
                <h4 class="cl-week-title">Week of ${DAYS[parseDate(ymd(y, m, w.key)).wd]}, ${MONTHS[m - 1]} ${w.key}</h4>
                <ol class="cl-items" role="list">${w.events.map((e) => {
                  const d = parseDate(e.date), k = kindOf(e), v = venueOf(e), o = obs[e.date];
                  return `
                  <li class="cl-item" data-date="${e.date}" data-accent="${k.accent}">
                    <p class="cl-date" aria-hidden="true"><span class="cl-wd">${DAYS[d.wd].slice(0, 3)}</span><span class="cl-num">${d.d}</span></p>
                    <div class="cl-body">
                      <h5 class="cl-name">${icon(k.icon, 'cl-ico')}<span><span class="visually-hidden">${DAYS[d.wd]}, ${MONTHS[m - 1]} ${d.d}: </span>${esc(k.name)}</span></h5>
                      <p class="cl-time">${icon('i-clock', 'ico')}<span>${timeHtml(e.start, e.end)}</span></p>
                      ${noteHtml(e, 'cl-note', 'p')}
                      <p class="cl-where${e.venue && e.venue !== cal.defaultVenue ? ' cl-away' : ''}">${icon('i-pin', 'ico')}<span>${e.venue && e.venue !== cal.defaultVenue ? `${esc(venueLine(v))}, ${esc(v.street)}` : esc(v.room || v.name)}</span></p>${o ? `
                      <p class="cl-obs">${icon(o.icon, 'ico')}${esc(o.name)}</p>` : ''}
                    </div>
                  </li>`;
                }).join('')}
                </ol>
              </section>`).join('');
    const home = cal.venues[cal.defaultVenue];
    const special = [...r.special].sort((a, b) => (a.date < b.date ? -1 : 1));
    const kindsUsed = [...new Set(month.events.map((e) => e.kind))];
    return `
          <div class="cal${month === featured ? ' is-featured' : ''}" data-month="${month.id}">
            <h3 class="hl-title">Every week</h3>
            <ul class="weekly reveal" role="list">${r.regular.map((x) => `
              <li class="wk" data-accent="${kindOf(x.e).accent}"><span class="wk-icon">${icon(kindOf(x.e).icon)}</span><span class="wk-text"><span class="wk-day">Every ${DAYS[x.wd]}</span><strong class="wk-name">${esc(kindOf(x.e).name)}</strong><span class="wk-time">${timeRange(x.e.start, x.e.end)}</span>${x.wd === 1 && cal.mondayRule ? '<span class="wk-note">Except statutory holidays</span>' : ''}</span></li>`).join('')}
            </ul>${cal.mondayRule ? `
            <p class="cal-rule reveal">${icon('a-calendar', 'ico')}<span><strong>Monday programs:</strong> ${esc(cal.mondayRule)}</span></p>` : ''}${special.length ? `
            <h3 class="hl-title">${r.specialDays.length === 1 ? `${DAYS[r.specialDays[0]]} programs` : 'Special events'}</h3>
            <ul class="highlights reveal" role="list">${special.map((e) => {
              const d = parseDate(e.date), k = kindOf(e), v = venueOf(e), away = e.venue && e.venue !== cal.defaultVenue;
              return `
              <li class="hl" data-date="${e.date}" data-accent="${k.accent}">
                <p class="hl-date"><span class="visually-hidden">${longDate(e.date)}</span><span aria-hidden="true">${MONTHS[d.m - 1].slice(0, 3)}</span><strong aria-hidden="true">${d.d}</strong></p>
                <div class="hl-body">
                  <h4 class="hl-name">${esc(k.name)}</h4>
                  <p class="hl-time">${timeHtml(e.start, e.end)}</p>
                  ${noteHtml(e, 'hl-note', 'p')}${away ? `
                  <p class="hl-where">${icon('i-pin', 'ico')}<span>${esc(venueLine(v))}, ${esc(v.street)}, ${esc(v.city)}</span></p>` : ''}
                </div>
                <span class="hl-icon">${icon(k.icon)}</span>
              </li>`;
            }).join('')}
            </ul>` : ''}
            <div class="cal-card reveal">
              <div class="cal-head">
                <svg class="cal-palms" viewBox="0 0 400 160" preserveAspectRatio="xMaxYMax meet" aria-hidden="true" focusable="false"><use href="#palm" x="268" y="-6" width="120" height="170"/><g transform="translate(722 0) scale(-1 1)"><use href="#palm" x="318" y="30" width="86" height="132"/></g></svg>
                <img class="cal-logo" src="logo-400.webp" alt="" width="400" height="203">
                <div class="cal-head-text">
                  <h3 class="cal-title">${esc(month.title)}<span class="print-only"> Program Calendar</span></h3>
                  <p class="cal-sub">${icon('i-pin', 'ico')}<span>Program location: ${esc(`${home.name}, ${home.street.replace(/ Avenue$/, ' Ave')}, ${home.city}, ${home.region} (${home.room})`)}</span></p>
                </div>
                <div class="cal-actions">
                  <button class="btn btn-light cal-print" type="button" hidden>${icon('a-print', 'ico')}Print calendar</button>${month.pdf ? `
                  <a class="btn btn-light" href="${esc(month.pdf)}" download="Island-Breeze-Seniors-Calendar-${esc(month.title.replace(' ', '-'))}.pdf">${icon('a-download', 'ico')}Download PDF calendar</a>` : ''}
                </div>
              </div>
              <ul class="cal-legend" role="list" aria-label="Key">${kindsUsed.map((k) => `<li data-accent="${cal.kinds[k].accent}">${icon(cal.kinds[k].icon)}${esc(cal.kinds[k].name)}</li>`).join('')}</ul>
              <table class="cal-grid">
                <caption class="visually-hidden">${esc(month.title)} program calendar. Days without a program are shaded.</caption>
                <colgroup>${weights.map((w, i) => `<col class="${r.specialDays.includes(i) ? 'c-special' : busy.has(i) ? 'c-busy' : 'c-quiet'}" style="width:${(w / total * 100).toFixed(2)}%">`).join('')}</colgroup>
                <thead><tr>${DAYS.map((d, i) => `<th scope="col"${busy.has(i) ? ' class="busy"' : ''}><span class="th-long">${d}</span><span class="th-short" aria-hidden="true">${d.slice(0, 3)}</span></th>`).join('')}</tr></thead>
                <tbody>${rows.join('')}
                </tbody>
              </table>
              <div class="cal-list">
                <div class="cl-earlier" hidden><button class="btn btn-ghost cl-toggle" type="button" aria-expanded="false">${icon('i-chevron', 'ico')}<span>Show earlier dates</span></button></div>${list}
              </div>
${month.closed ? `              <p class="cal-closed">${icon('a-calendar', 'ico')}<span><strong>${esc(month.closed.label)}:</strong> ${esc(dateSpan(month.closed.from, month.closed.to))}.${month.closed.returns ? ` Programs return <strong>${esc(longDate(month.closed.returns))}, ${parseDate(month.closed.returns).y}</strong>.` : ''}</span></p>
` : ''}              <p class="cal-foot">Programs are facilitated by Island Breeze Seniors. No program on shaded days. For information, contact ${esc(content.owner.name)} at <a class="tel-link" href="tel:+14163197763">${esc(content.owner.phone)}</a><span class="print-only"> or islandbreezeseniors@gmail.com</span>.</p>
            </div>${flyer(month)}
          </div>`;
  }).join('') + '\n        ',

  // Event structured data: one Event per program day (helps "seniors chair yoga Markham"-type searches).
  'calendar-schema': () => {
    const site = 'https://island-breeze-seniors.pages.dev/';
    const events = [...(cal.extraEvents || []).filter((e) => e.date >= today), ...cal.months.flatMap((month) => month.events)].map((e) => {
      const k = kindOf(e), v = venueOf(e);
      return {
        '@type': 'Event',
        name: `${k.name}, Island Breeze Seniors Day Program`,
        description: `${k.desc} For adults 55+ in Markham. Contact ${content.owner.name} at ${content.owner.phone}.`,
        startDate: `${e.date}T${e.start}:00${cal.timezone}`,
        endDate: `${e.date}T${e.end}:00${cal.timezone}`,
        eventStatus: 'https://schema.org/EventScheduled',
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        location: { '@type': 'Place', name: [v.room, v.name].filter(Boolean).join(', '), address: { '@type': 'PostalAddress', streetAddress: v.street, addressLocality: v.city, addressRegion: v.region, ...(v.postal ? { postalCode: v.postal } : {}), addressCountry: 'CA' } },
        image: [site + 'img/og-image.jpg'],
        organizer: { '@type': 'NGO', '@id': site + '#org', name: 'Island Breeze Seniors Day Program', url: site },
        audience: { '@type': 'PeopleAudience', suggestedMinAge: 55 },
        url: site + '#calendar',
      };
    });
    return '\n  <script type="application/ld+json">\n  ' + JSON.stringify({ '@context': 'https://schema.org', '@graph': events }, null, 2).replace(/\n/g, '\n  ') + '\n  </script>\n  ';
  },

  'cal-heading': () => `What&rsquo;s on in ${esc(featured.title.split(' ')[0])}`,

  'hero-times': () => {
    const r = rhythm(featured);
    const bits = r.regular.map((x) => `${DAYS[x.wd]}s ${shortRange(x.e.start, x.e.end)}${x.wd === 1 && cal.mondayRule ? ' (except statutory holidays)' : ''}`);
    if (r.specialDays.length === 1) bits.push(`${DAYS[r.specialDays[0]]} events`);
    return `${bits.join(', ')}. <a href="#calendar">See the calendar</a>`;
  },

  'hero-photo': () => `
          ${pic(photoKey('hero'), '(max-width: 900px) 62vw, 300px', false)}
          `,

  'gallery-preview': () => content.galleryPreview.map((k) => tile(k, false)).join('') + '\n        ',

  'join-photo': () => photo(photoKey('join'), 'photo photo-join reveal', '(max-width: 900px) 92vw, 480px') + '\n          ',

  'story-photo': () => photo(photoKey('story'), 'photo photo-story', '(max-width: 1000px) 92vw, 380px') + '\n          ',

  'callband-photo': () => `
        ${pic(photoKey('callband'), '180px')}
        `,

  steps: () => content.joinSteps.map((s, i) => `
            <li class="step reveal"><span class="step-num" aria-hidden="true">${i + 1}</span><div><h3>${esc(s.title)}</h3><p>${rich(s.text)}</p></div></li>`).join('') + '\n          ',

  faq: () => content.faq.map((f) => `
            <details class="faq-item">
              <summary><span>${esc(f.q)}</span><svg class="chev" aria-hidden="true"><use href="#i-chevron"/></svg></summary>
              <div class="faq-answer"><p>${fill(f.a)}</p></div>
            </details>`).join('') + '\n          ',

  milestones: () => content.milestones.map((m) => `
            <li class="milestone reveal">
              <p class="milestone-date">${esc(m.date)}</p>
              <div class="milestone-body">
                <h3>${esc(m.title)}</h3>
                <p>${rich(m.text)}</p>${m.source ? `
                <p class="source-line">Source: ${src(m.source)}</p>` : ''}
              </div>
            </li>`).join('') + '\n          ',

  partners: () => (content.partners || []).filter((p) => existsSync(join(root, 'public/img/partners', `${p.base}.webp`))).map((p) => `
            <li class="partner"><picture><source type="image/webp" srcset="img/partners/${p.base}.webp"><img src="img/partners/${p.base}.png" alt="${esc(p.name)} logo" width="${p.w}" height="${p.h}" loading="lazy" decoding="async"></picture></li>`).join('') + '\n          ',

  // FAQPage structured data, built from the same answers as the "Common questions" accordion.
  'faq-schema': () => '\n  <script type="application/ld+json">\n  ' + JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: content.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: plain(fill(f.a)) } })),
  }, null, 2).replace(/\n/g, '\n  ') + '\n  </script>\n  ',

  collaborators: () => content.collaborators.map((c) => `
              <li><h4>${esc(c.name)}</h4><p>${rich(c.text)}</p>${c.source ? `<p class="source-line">${src(c.source)}</p>` : ''}</li>`).join('') + '\n            ',

  funding: () => content.funding.map((c) => `
              <li><h4>${esc(c.name)}</h4><p>${rich(c.text)}</p>${c.source ? `<p class="source-line">${src(c.source)}</p>` : ''}</li>`).join('') + '\n            ',

  outings: () => content.outings.map((c) => `
              <li><h4>${esc(c.name)}</h4><p>${rich(c.text)}</p></li>`).join('') + '\n            ',
};

let count = 0;
const fillBlock = (page, name, render) => {
  const re = new RegExp(`(<!-- @content:${name} -->)[\\s\\S]*?(<!-- /@content:${name} -->)`);
  if (!re.test(page)) { console.error(`Marker for "${name}" not found`); process.exit(1); }
  const body = render(); // function replacement: content like "$18,750" must not be read as a $1 pattern
  count++;
  return page.replace(re, (_, open, close) => open + body + close);
};
for (const [name, render] of Object.entries(blocks)) html = fillBlock(html, name, render);
writeFileSync(htmlPath, html);

// The separate Gallery page: one section per group
const galleryPath = join(root, 'public/gallery.html');
writeFileSync(galleryPath, fillBlock(readFileSync(galleryPath, 'utf8'), 'gallery-groups', () => content.galleryGroups.map((g) => `
        <section class="tile-group" aria-labelledby="g-${g.id}">
          <h2 id="g-${g.id}">${esc(g.title)}</h2>
          <div class="tiles">${g.photos.map((k) => tile(k)).join('')}
          </div>
        </section>`).join('') + '\n        '));

// Data for main.js (next-up card, today highlight) and the Help assistant's schedule answers.
const extraMonths = [...new Set((cal.extraEvents || []).map((e) => e.date.slice(0, 7)))].map((id) => {
  const [y, m] = id.split('-').map(Number);
  return { id, title: `${MONTHS[m - 1]} ${y}`, events: cal.extraEvents.filter((e) => e.date.startsWith(id)) };
});
const calData = {
  _readme: 'Generated by scripts/render-content.mjs from content/site-content.json. Do not edit by hand.',
  owner: content.owner, timezone: cal.timezone, defaultVenue: cal.defaultVenue, venues: cal.venues, kinds: cal.kinds,
  weekly: weeklyText(featured),
  mondayRule: cal.mondayRule,
  // Leftover dates come first, as a short month with no calendar of its own
  months: [...extraMonths, ...cal.months].map((mo) => ({ id: mo.id, title: mo.title, pdf: mo.pdf, observances: mo.observances || [], closed: mo.closed,
    events: mo.events.map((e) => ({ ...e, time: timeRange(e.start, e.end), when: longDate(e.date) })) })),
};
writeFileSync(join(root, 'public/data/calendar.json'), JSON.stringify(calData, null, 2) + '\n');
console.log(`Rendered ${count} content blocks into public/index.html and public/gallery.html; wrote public/data/calendar.json`);
