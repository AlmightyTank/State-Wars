import express from 'express';
import { WebSocketServer } from 'ws';
import fs from 'fs';
import http from 'http';
import { fileURLToPath } from 'url';
import { Game } from './game.js';
import { speakClip, status as voiceStatus } from './voice.js';

const args = process.argv.slice(2);
const flag = k => args.find(a => a.startsWith(`--${k}`));
const val = k => (flag(k) || '').split('=')[1];
const PORT = +(val('port') || process.env.PORT || 3000);
const USER = (val('user') || process.env.TIKTOK_USER || '').replace('@', '');
const DEMO = !!flag('demo');

const cfg = JSON.parse(fs.readFileSync(val('config') || new URL('./config.json', import.meta.url)));
cfg.mode = val('game') || process.env.GAME_MODE || cfg.mode || 'war';
const mapDir = new URL('./public/maps/', import.meta.url), mapCache = {};
const loadMap = id => (mapCache[id] ||= JSON.parse(fs.readFileSync(new URL(`${id}.json`, mapDir))));
let mapList = []; try { mapList = JSON.parse(fs.readFileSync(new URL('index.json', mapDir))).filter(m => fs.existsSync(new URL(`${m.id}.json`, mapDir))); } catch {}
const START = val('map') || process.env.START_MAP || cfg.startMap || 'us';
const game = new Game(loadMap(START), cfg, { list: mapList, load: loadMap });

const app = express();
app.use(express.static(fileURLToPath(new URL('./public', import.meta.url))));
// quick manual testing:  /api/sim?type=comment&uid=bob&text=texas   |  type=like&count=50  |  type=gift&coins=100
app.get('/api/sim', (req, res) => {
  const { type, uid = 'tester', name = 'Tester', text = '', count = 10, coins = 1 } = req.query;
  if (type === 'comment') game.comment(uid, name, null, text);
  if (type === 'like') game.like(uid, name, null, +count);
  if (type === 'gift') game.gift(uid, name, null, +coins, 'sim');
  res.json({ ok: true });
});
app.get('/tts', async (req, res) => {
  try {
    const r = await speakClip(String(req.query.text || ''), String(req.query.voice || 'commander'));
    res.type(r.type).set('X-Voice', r.natural ? 'natural' : 'robot');
    if (r.natural) res.set('Cache-Control', 'max-age=86400');
    res.send(r.buf);
  } catch (e) { res.status(500).end(); }
});
app.get('/api/voice', (req, res) => res.json(voiceStatus()));
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
setInterval(() => game.tick(), 400);
setInterval(() => {
  if (!wss.clients.size) return;
  const s = JSON.stringify(game.snapshot());
  wss.clients.forEach(c => c.readyState === 1 && c.send(s));
}, 400);
server.listen(PORT, () => console.log(`Overlay: http://localhost:${PORT}/   (add as a Browser/Web source, 1080x1920)`));

// ---------- TikTok LIVE ----------
async function connectTikTok(user) {
  const { TikTokLiveConnection, WebcastEvent } = await import('tiktok-live-connector');
  const conn = new TikTokLiveConnection(user);
  const who = d => {
    const u = d.user || d;
    return [u.uniqueId || d.uniqueId, u.nickname || d.nickname,
      u.profilePicture?.url?.[0] || u.profilePicture?.urls?.[0] || d.profilePictureUrl || u.avatarThumb?.urlList?.[0]];
  };
  conn.on(WebcastEvent.CHAT, d => { const [id, n, p] = who(d); if (id) game.comment(id, n, p, d.comment || ''); });
  conn.on(WebcastEvent.LIKE, d => { const [id, n, p] = who(d); if (id) game.like(id, n, p, d.likeCount || 1); });
  conn.on(WebcastEvent.GIFT, d => {
    const g = d.giftDetails || d, [id, n, p] = who(d);
    const streak = (g.giftType === 1);
    if (streak && d.repeatEnd === false) return;           // count streak gifts once, when the streak ends
    const coins = (g.diamondCount || d.diamondCount || 0) * (d.repeatCount || 1);
    if (id && coins) game.gift(id, n, p, coins, g.giftName || d.giftName);
  });
  conn.on(WebcastEvent.STREAM_END, () => console.log('Stream ended'));
  const go = async () => {
    try { const st = await conn.connect(); console.log(`Connected to @${user} (room ${st.roomId})`); }
    catch (e) { console.log('TikTok connect failed:', e.message || e, '- retrying in 15s'); setTimeout(go, 15000); }
  };
  conn.on('disconnected', () => { console.log('Disconnected, retrying...'); setTimeout(go, 5000); });
  go();
}

// ---------- Demo bots ----------
function demo() {
  const names = () => game.map.teams.map(t => t.name);
  const bots = Array.from({ length: 70 }, (_, i) => ({ id: 'bot' + i, name: 'viewer' + (100 + i) }));
  const stateOf = {};
  const join = b => { const nl = names(), st = nl[(Math.random() * nl.length) | 0]; stateOf[b.id] = st; game.comment(b.id, b.name, null, st); };
  setInterval(() => {
    if (game.phase === 'vote') { Object.keys(stateOf).forEach(k => delete stateOf[k]); for (const b of bots) if (Math.random() < 0.12 && game.opts.length) game.comment(b.id, b.name, null, game.opts[(Math.random() * game.opts.length) | 0].words[0]); return; }
    if (game.phase !== 'play') { Object.keys(stateOf).forEach(k => delete stateOf[k]); return; }
    for (const b of bots) {
      if (!stateOf[b.id]) { if (Math.random() < 0.08) join(b); continue; }
      if (Math.random() < 0.5) game.like(b.id, b.name, null, 1 + ((Math.random() * 6) | 0));
    }
    if (Math.random() < 0.05) { const b = bots[(Math.random() * bots.length) | 0]; if (stateOf[b.id]) game.gift(b.id, b.name, null, Math.random() < 0.1 ? 5000 : 100, 'demo'); }
    if (Math.random() < 0.08) { const b = bots[(Math.random() * bots.length) | 0]; game.comment(b.id + 'x', 'comeback' + b.id, null, names()[(Math.random() * names().length) | 0]); }
  }, 500);
}
if (DEMO) { console.log('DEMO MODE: simulated viewers'); demo(); }
else if (USER) connectTikTok(USER);
else console.log('No TikTok user set. Use --user=yourname for live, or --demo to test.');
