// Server-side robot announcer voice (works anywhere, no OS voices needed)
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const me = require('mespeak');
me.loadConfig(require('mespeak/src/mespeak_config.json'));
me.loadVoice(require('mespeak/voices/en/en-us.json'));
const cache = new Map();
export function tts(text) {
  text = String(text).replace(/[^\p{L}\p{N} .,!?'-]/gu, ' ').slice(0, 160);
  if (cache.has(text)) return cache.get(text);
  const out = me.speak(text, { rawdata: 'buffer', pitch: 32, speed: 150, amplitude: 120, wordgap: 1, variant: 'm3' });
  const buf = Buffer.from(out);
  cache.set(text, buf);
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  return buf;
}
