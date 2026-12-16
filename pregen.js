// Generate every fixed announcer clip once (state names + phrases) so live play costs nothing.
//   ELEVENLABS_API_KEY=xxxx node pregen.js
import fs from 'fs';
import { speakClip, status } from './voice.js';
const src = fs.readFileSync(new URL('./public/lines.js', import.meta.url), 'utf8');
const L = JSON.parse(src.replace(/^window\.LINES\s*=\s*/, '').replace(/;\s*$/, ''));
const all = [...Object.values(L.names), ...Object.values(L.phrases)];
const chars = all.reduce((n, t) => n + t.length, 0);
console.log(`${all.length} clips, ${chars} characters (free plan = 10,000 per month)`);
if (!process.env.ELEVENLABS_API_KEY) { console.log('Set ELEVENLABS_API_KEY first.'); process.exit(1); }
let done = 0, robot = 0;
for (const t of all) { const r = await speakClip(t); if (!r.eleven) robot++; done++; if (done % 10 === 0) console.log(done + '/' + all.length); }
console.log(robot ? `Done, but ${robot} clips fell back to the robot voice (check the error above).` : 'Done.', status());
