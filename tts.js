// Server-side announcer voices (work anywhere, no OS voices needed). Pick with ?voice=name on the page URL.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const me = require('mespeak');
me.loadConfig(require('mespeak/src/mespeak_config.json'));
me.loadVoice(require('mespeak/voices/en/en-us.json'));
export const VOICES = {
  commander: { variant: 'm3', pitch: 32, speed: 150 },  // deep, steady (default)
  general:   { variant: 'm1', pitch: 24, speed: 135 },  // very deep and slow
  hype:      { variant: 'm4', pitch: 46, speed: 180 },  // fast esports caster
  soldier:   { variant: 'm5', pitch: 38, speed: 165 },  // clipped radio operator
  captain:   { variant: 'f2', pitch: 52, speed: 160 },  // female
  robot:     { variant: 'm7', pitch: 18, speed: 125 },  // low machine voice
};
const cache = new Map();
export function tts(text, voice = 'commander') {
  text = String(text).replace(/[^\p{L}\p{N} .,!?'-]/gu, ' ').slice(0, 160);
  const v = VOICES[voice] || VOICES.commander, key = voice + '|' + text;
  if (cache.has(key)) return cache.get(key);
  const out = me.speak(text, { rawdata: 'buffer', amplitude: 120, wordgap: 1, ...v });
  const buf = Buffer.from(out);
  cache.set(key, buf);
  if (cache.size > 400) cache.delete(cache.keys().next().value);
  return buf;
}
