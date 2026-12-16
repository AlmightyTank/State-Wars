// Announcer clips: ElevenLabs when ELEVENLABS_API_KEY is set (cached on disk, credit-guarded), robot voice otherwise.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { tts as robot } from './tts.js';

const KEY = process.env.ELEVENLABS_API_KEY;
const VOICE = process.env.ELEVENLABS_VOICE_ID || 'pNInz6obpgDQGcFmaJgB';      // "Adam" premade voice; change in .env
const MODEL = process.env.ELEVENLABS_MODEL || 'eleven_flash_v2_5';           // cheaper/faster model
const BASE = process.env.ELEVENLABS_BASE_URL || 'https://api.elevenlabs.io';
const MAX = +(process.env.ELEVENLABS_MAX_CHARS || 8000);                      // stop calling the API past this many characters/month
const DIR = fileURLToPath(new URL('./voice-cache/', import.meta.url));   // works on Windows too
const USAGE = path.join(DIR, 'usage.json');
let off = 0, warned = false;
const pending = new Map();

const month = () => new Date().toISOString().slice(0, 7);
function usage() { try { const u = JSON.parse(fs.readFileSync(USAGE)); if (u.month === month()) return u; } catch {} return { month: month(), chars: 0, calls: 0 }; }
function addUsage(n) { const u = usage(); u.chars += n; u.calls++; fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(USAGE, JSON.stringify(u)); }
export const status = () => ({ eleven: !!KEY, voice: VOICE, model: MODEL, ...usage(), max: MAX });
const clean = t => String(t).replace(/[^\p{L}\p{N} .,!?'-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);

export async function speakClip(text, robotVoice) {
  text = clean(text);
  const fallback = () => ({ type: 'audio/wav', buf: robot(text, robotVoice), eleven: false });
  if (!KEY || !text) return fallback();
  const file = path.join(DIR, VOICE, crypto.createHash('sha1').update(MODEL + '|' + text).digest('hex') + '.mp3');
  if (fs.existsSync(file)) return { type: 'audio/mpeg', buf: fs.readFileSync(file), eleven: true };
  if (Date.now() < off) return fallback();
  if (usage().chars + text.length > MAX) { if (!warned) { console.log(`ElevenLabs budget reached (${MAX} chars); using robot voice for new lines.`); warned = true; } return fallback(); }
  if (!pending.has(file)) pending.set(file, (async () => {
    const res = await fetch(`${BASE}/v1/text-to-speech/${VOICE}?output_format=mp3_44100_64`, {
      method: 'POST', headers: { 'xi-api-key': KEY, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: MODEL, voice_settings: { stability: .45, similarity_boost: .75, style: .25, use_speaker_boost: true } }),
    });
    if (!res.ok) throw Object.assign(new Error((await res.text()).slice(0, 200)), { status: res.status });
    const buf = Buffer.from(await res.arrayBuffer());
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, buf); addUsage(text.length);
    return buf;
  })().finally(() => pending.delete(file)));
  try { return { type: 'audio/mpeg', buf: await pending.get(file), eleven: true }; }
  catch (e) {
    console.log('ElevenLabs error', e.status || '', e.message, '- using robot voice for a while');
    off = Date.now() + (e.status === 429 ? 30e3 : 10 * 60e3); return fallback();
  }
}
