// Generate every fixed announcer clip once (state names + phrases) so live play never waits.
//   npm run voices
import fs from 'fs';
import { speakClip, status, ready } from './voice.js';
const src = fs.readFileSync(new URL('./public/lines.js', import.meta.url), 'utf8');
const L = JSON.parse(src.replace(/^window\.LINES\s*=\s*/, '').replace(/;\s*$/, ''));
const MAPS = new URL('./public/maps/', import.meta.url), titles = new Set(), names = new Set();
for (const f of fs.readdirSync(MAPS).filter(f => f.endsWith('.json') && f !== 'index.json')) {
  const m = JSON.parse(fs.readFileSync(new URL(f, MAPS))); titles.add(m.title); m.teams.forEach(t => names.add(t.name));
}
const all = [...new Set([...names, ...titles, ...Object.values(L.phrases)])];
console.log(`${all.length} clips, ${all.reduce((n, t) => n + t.length, 0)} characters`);
await ready();                                   // wait for the local model (downloads on first run)
let done = 0, fallback = 0;
for (const t of all) { const r = await speakClip(t); if (!r.natural) fallback++; if (++done % 10 === 0) console.log(done + '/' + all.length); }
console.log(fallback ? `Done, but ${fallback} clips fell back to the robot voice. See the messages above.` : 'Done.', JSON.stringify(status()));
