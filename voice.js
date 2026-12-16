// Announcer clips. TTS_PROVIDER = auto (default) | kokoro | elevenlabs | robot
//   kokoro      local neural voice on your PC (free, Apache-2.0, no account)
//   elevenlabs  needs ELEVENLABS_API_KEY (free plan is non-commercial)
//   robot       built-in fallback, always available
// Every clip is cached on disk, so each line is only synthesized once.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { tts as robot } from './tts.js';

const PROVIDER = (process.env.TTS_PROVIDER || 'auto').toLowerCase();
const DIR = fileURLToPath(new URL('./voice-cache/', import.meta.url));
const sha = s => crypto.createHash('sha1').update(s).digest('hex');
const clean = t => String(t).replace(/[^\p{L}\p{N} .,!?'-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
const pending = new Map();

// ---------- Kokoro (local) ----------
const K_VOICE = process.env.KOKORO_VOICE || 'am_michael';
const K_SPEED = +(process.env.KOKORO_SPEED || 1.2);
const K_DIR = path.join(DIR, `kokoro-${K_VOICE}-${K_SPEED}`);
let kState = (PROVIDER === 'auto' || PROVIDER === 'kokoro') ? 'loading' : 'off', kTts = null, kErr = '';
const kReady = kState === 'off' ? Promise.resolve(false) : (async () => {
  try {
    const { KokoroTTS } = await import('kokoro-js');
    console.log('Local voice (Kokoro): loading model, first run downloads ~90 MB...');
    kTts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8', device: 'cpu' });
    kState = 'ready'; console.log(`Local voice ready (${K_VOICE}).`); return true;
  } catch (e) { kState = 'off'; kErr = String(e.message || e).slice(0, 160); console.log('Local voice unavailable:', kErr); return false; }
})();
export const ready = () => kReady;

async function kokoro(text) {
  const file = path.join(K_DIR, sha(text) + '.wav');
  if (fs.existsSync(file)) return { type: 'audio/wav', buf: fs.readFileSync(file) };
  if (kState !== 'ready') return null;
  if (!pending.has(file)) pending.set(file, (async () => {
    const audio = await kTts.generate(/[.!?]$/.test(text) ? text : text + '.', { voice: K_VOICE, speed: K_SPEED });
    const buf = Buffer.from(audio.toWav());
    fs.mkdirSync(K_DIR, { recursive: true }); fs.writeFileSync(file, buf); return buf;
  })().finally(() => pending.delete(file)));
  return { type: 'audio/wav', buf: await pending.get(file) };
}

// ---------- ElevenLabs ----------
const E_KEY = process.env.ELEVENLABS_API_KEY;
const E_VOICE = process.env.ELEVENLABS_VOICE_ID || 'pNInz6obpgDQGcFmaJgB';
const E_MODEL = process.env.ELEVENLABS_MODEL || 'eleven_flash_v2_5';
const E_BASE = process.env.ELEVENLABS_BASE_URL || 'https://api.elevenlabs.io';
const E_MAX = +(process.env.ELEVENLABS_MAX_CHARS || 8000);
const USAGE = path.join(DIR, 'usage.json');
let eOff = 0, eWarned = false;
const month = () => new Date().toISOString().slice(0, 7);
function usage() { try { const u = JSON.parse(fs.readFileSync(USAGE)); if (u.month === month()) return u; } catch {} return { month: month(), chars: 0, calls: 0 }; }
function addUsage(n) { const u = usage(); u.chars += n; u.calls++; fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(USAGE, JSON.stringify(u)); }

async function eleven(text) {
  if (!E_KEY) return null;
  const file = path.join(DIR, E_VOICE, sha(E_MODEL + '|' + text) + '.mp3');
  if (fs.existsSync(file)) return { type: 'audio/mpeg', buf: fs.readFileSync(file) };
  if (Date.now() < eOff) return null;
  if (usage().chars + text.length > E_MAX) { if (!eWarned) { console.log(`ElevenLabs budget reached (${E_MAX} chars).`); eWarned = true; } return null; }
  if (!pending.has(file)) pending.set(file, (async () => {
    const res = await fetch(`${E_BASE}/v1/text-to-speech/${E_VOICE}?output_format=mp3_44100_64`, {
      method: 'POST', headers: { 'xi-api-key': E_KEY, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: E_MODEL, voice_settings: { stability: .45, similarity_boost: .75, style: .25, use_speaker_boost: true } }),
    });
    if (!res.ok) throw Object.assign(new Error((await res.text()).slice(0, 200)), { status: res.status });
    const buf = Buffer.from(await res.arrayBuffer());
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, buf); addUsage(text.length); return buf;
  })().finally(() => pending.delete(file)));
  try { return { type: 'audio/mpeg', buf: await pending.get(file) }; }
  catch (e) { console.log('ElevenLabs error', e.status || '', e.message); eOff = Date.now() + (e.status === 429 ? 30e3 : 10 * 60e3); return null; }
}

export const status = () => ({ provider: PROVIDER, kokoro: { state: kState, voice: K_VOICE, error: kErr }, elevenlabs: { key: !!E_KEY, voice: E_VOICE, ...usage(), max: E_MAX } });

export async function speakClip(text, robotVoice) {
  text = clean(text);
  if (text) {
    const order = PROVIDER === 'robot' ? [] : PROVIDER === 'auto' ? [kokoro, eleven] : PROVIDER === 'kokoro' ? [kokoro] : [eleven];
    for (const p of order) {
      try { const r = await p(text); if (r) return { ...r, natural: true }; }
      catch (e) { console.log('voice error:', String(e.message || e).slice(0, 160)); }
    }
  }
  return { type: 'audio/wav', buf: robot(text, robotVoice), natural: false };
}
