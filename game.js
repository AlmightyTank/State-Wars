import fs from 'fs';
import { STATES } from './states.js';

// 56 distinct colors: golden-angle hues, cycling saturation/lightness bands (skips the tan of unclaimed land)
const hsl = (h, s, l) => { s /= 100; l /= 100; const k = n => (n + h / 30) % 12, f = n => l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return '#' + [f(0), f(8), f(4)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join(''); };
const BANDS = [[78, 44], [62, 56], [88, 34], [70, 66]];
const PALETTE = []; for (let i = 0; PALETTE.length < 56; i++) { const h = (i * 137.508) % 360; if (h > 38 && h < 56 && i % 4 === 3) continue; const [s, l] = BANDS[i % 4]; PALETTE.push(hsl(h, s, l)); }
const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const cdist = (a, b) => { const x = rgb(a), y = rgb(b); return Math.hypot(x[0] - y[0], (x[1] - y[1]) * 1.2, x[2] - y[2]); };
const UNCLAIMED = '#e3d3a2';
const AMBIG = new Set(['IN','OR','ME','OK','LA','PA','MA','DE','ID','AL','CO','MD','OH','HI']);

export class Game {
  constructor(map, cfg, send) {
    this.map = map; this.cfg = cfg; this.send = send;
    this.n = map.counties.length;
    this.abbrs = [...new Set(map.counties.map(c => c.st))];
    this.abbrIdx = Object.fromEntries(this.abbrs.map((a, i) => [a, i]));
    this.names = Object.values(STATES).map(([a, nm]) => [nm, a]).sort((x, y) => y[0].length - x[0].length);
    this.statsFile = new URL('./stats.json', import.meta.url);
    try { this.stats = JSON.parse(fs.readFileSync(this.statsFile)); } catch { this.stats = { wins: {}, hall: {} }; }
    this.players = new Map();
    this.banners = []; this.fx = []; this.events = [];
    this.resetRound();
  }

  resetRound() {
    const { map } = this;
    this.owner = new Int16Array(this.n);
    this.wall = new Float64Array(this.n);
    map.counties.forEach((c, i) => (this.owner[i] = this.abbrIdx[c.st]));
    this.teams = this.abbrs.map(a => ({ a, troops: 0, players: 0, color: null, elim: false, by: null, backAt: 0 }));
    this.colorN = 0;
    this.players.clear();
    this.endsAt = Date.now() + this.cfg.roundSeconds * 1000;
    this.phase = 'play'; this.winner = null; this.round = (this.round || 0) + 1;
  }

  // ---------- viewer actions ----------
  findState(text) {
    const raw = text.trim();
    let t = ' ' + raw.toLowerCase().replace(/[^a-z ]/g, ' ') + ' ';
    for (const [nm, a] of this.names) {
      if (t.includes(' ' + nm + ' ')) return a;
    }
    if (/^[A-Za-z]{2}$/.test(raw)) {
      const A = raw.toUpperCase();
      if (this.abbrIdx[A] !== undefined && (raw === A || !AMBIG.has(A))) return A;
    }
    return null;
  }
  player(uid, name, pic) {
    let p = this.players.get(uid);
    if (!p) { p = { uid, name: name || uid, pic, team: null, score: 0 }; this.players.set(uid, p); }
    if (name) p.name = name; if (pic) p.pic = pic;
    return p;
  }
  comment(uid, name, pic, text) {
    if (this.phase !== 'play') return;
    const a = this.findState(text); if (!a) return;
    const p = this.player(uid, name, pic);
    const ti = this.abbrIdx[a], t = this.teams[ti];
    if (p.team === null) {
      p.team = ti; t.players++; this.events.push({ k: 'join', a, first: t.players === 1 });
      if (!t.color) t.color = this.pickColor(ti);
      this.addScore(p, 1);
    }
    if (t.elim && Date.now() > t.backAt) this.comeback(ti);
  }
  like(uid, name, pic, count) {
    if (this.phase !== 'play') return;
    const p = this.players.get(uid); if (!p || p.team === null) return;
    const t = this.teams[p.team]; if (t.elim) return;
    const v = count * this.cfg.heartTroops; t.troops += v; this.addScore(p, v);
  }
  gift(uid, name, pic, coins, giftName) {
    if (this.phase !== 'play') return;
    const p = this.player(uid, name, pic);
    if (p.team === null) return;
    const t = this.teams[p.team];
    if (t.elim) { if (Date.now() > t.backAt) this.comeback(p.team); else return; }
    let left = coins;
    const nukes = Math.floor(left / this.cfg.nukeCoins); left -= nukes * this.cfg.nukeCoins;
    const jets = Math.min(10, Math.floor(left / this.cfg.jetCoins)); left -= Math.min(10, jets) * this.cfg.jetCoins;
    for (let k = 0; k < nukes; k++) this.strike(p.team, this.cfg.nukeCounties, 'nuke', p);
    for (let k = 0; k < jets; k++) this.strike(p.team, this.cfg.jetCounties, 'jet', p);
    t.troops += left * this.cfg.troopsPerCoin; this.addScore(p, coins);
  }
  addScore(p, v) {
    p.score += v;
    const h = this.stats.hall; h[p.uid] = h[p.uid] || { name: p.name, pic: p.pic, score: 0 };
    h[p.uid].score += v; h[p.uid].name = p.name; if (p.pic) h[p.uid].pic = p.pic;
  }

  // ---------- combat ----------
  borders() {
    const L = this.teams.map(() => []);
    const now = Date.now(), { counties } = this.map;
    for (let i = 0; i < this.n; i++) {
      const o = this.owner[i];
      for (const j of counties[i].nb) {
        const oj = this.owner[j];
        if (oj !== o && this.wall[j] < now) L[o].push(j);
      }
    }
    return L;
  }
  capture(j, ti) {
    const prev = this.owner[j]; if (prev === ti) return;
    this.owner[j] = ti; this.teams[prev].by = this.teams[ti].a;
  }
  strike(ti, size, kind, p) {
    const now = Date.now(), { counties } = this.map;
    const land = new Map(); // count by owner for picking target
    let target = -1;
    const enemies = [];
    for (let i = 0; i < this.n; i++) if (this.owner[i] !== ti && this.wall[i] < now) enemies.push(i);
    if (!enemies.length) return;
    if (kind === 'nuke') { // aim at the biggest rival
      const cnt = new Array(this.teams.length).fill(0);
      for (let i = 0; i < this.n; i++) cnt[this.owner[i]]++;
      let best = -1, bv = 0;
      cnt.forEach((v, k) => { if (k !== ti && this.teams[k].players > 0 && v > bv) { bv = v; best = k; } });
      const pool = best >= 0 ? enemies.filter(i => this.owner[i] === best) : enemies;
      target = pool[(Math.random() * pool.length) | 0];
    } else {
      const bl = this.borders()[ti];
      target = bl.length ? bl[(Math.random() * bl.length) | 0] : enemies[(Math.random() * enemies.length) | 0];
    }
    const c = counties[target], round = this.round;
    this.fx.push({ k: kind, a: this.teams[ti].a, x: c.cx, y: c.cy, from: this.centroid(ti), name: p?.name });
    setTimeout(() => {                       // land the strike when the animation hits
      if (this.round !== round || this.phase !== 'play') return;
      const t2 = Date.now(), seen = new Set([target]), q = [target], got = [];
      while (q.length && got.length < size) {
        const i = q.shift();
        if (this.owner[i] !== ti && this.wall[i] < t2) got.push(i);
        for (const j of counties[i].nb) if (!seen.has(j)) { seen.add(j); q.push(j); }
      }
      got.forEach(i => this.capture(i, ti));
    }, kind === 'nuke' ? 1400 : 900);
  }
  comeback(ti) {
    const t = this.teams[ti], now = Date.now(), { counties } = this.map;
    const cnt = new Array(this.teams.length).fill(0);
    for (let i = 0; i < this.n; i++) cnt[this.owner[i]]++;
    let big = 0; cnt.forEach((v, k) => { if (v > cnt[big]) big = k; });
    // respawn inside the team's own home state (taking whoever holds it); fall back to the biggest team's land
    let home = []; for (let i = 0; i < this.n; i++) if (counties[i].st === t.a && this.owner[i] !== ti && this.wall[i] < now) home.push(i);
    const pool = home.length ? home : (() => { const p = []; for (let i = 0; i < this.n; i++) if (this.owner[i] === big && this.wall[i] < now) p.push(i); return p; })();
    if (!pool.length) return;
    const inHome = home.length > 0;
    const start = pool[(Math.random() * pool.length) | 0];
    const seen = new Set([start]), q = [start]; let got = 0;
    while (q.length && got < this.cfg.comebackCounties) {
      const i = q.shift();
      if (inHome ? (counties[i].st === t.a && this.owner[i] !== ti && this.wall[i] < now) : this.owner[i] === big) { this.owner[i] = ti; this.wall[i] = now + this.cfg.wallSeconds * 1000; got++; }
      for (const j of counties[i].nb) if (!seen.has(j)) { seen.add(j); q.push(j); }
    }
    t.elim = false; t.by = null;
    if (!t.color) t.color = this.pickColor(ti);
    this.banner(`${STATES_NAME(t.a)} IS BACK!`, `+${got} areas · ${this.cfg.wallSeconds}s wall`, 'back', { a: t.a });
  }
  pickColor(ti) { // a color no other state uses; of the free ones, the one farthest from neighbouring states
    const used = new Set(this.teams.filter(o => o.color).map(o => o.color)), { counties } = this.map;
    const nbc = new Set();
    for (let i = 0; i < this.n; i++) if (this.owner[i] === ti)
      for (const j of counties[i].nb) { const o = this.teams[this.owner[j]]; if (o && o.color && this.owner[j] !== ti) nbc.add(o.color); }
    let free = PALETTE.filter(c => !used.has(c)); if (!free.length) free = PALETTE;
    let best = free[0], bs = -1;
    for (const c of free) { let m = 1e9; for (const n of nbc) m = Math.min(m, cdist(c, n)); if (m > bs + 1e-9 || (Math.abs(m - bs) < 1e-9 && Math.random() < .5)) { bs = m; best = c; } }
    return best;
  }
  banner(title, sub, kind, extra = {}) { this.banners.push({ title: title.toUpperCase(), sub, kind, ...extra }); }
  centroid(ti) {
    let sx = 0, sy = 0, n = 0; const { counties } = this.map;
    for (let i = 0; i < this.n; i++) if (this.owner[i] === ti) { sx += counties[i].cx; sy += counties[i].cy; n++; }
    if (!n) return null; sx /= n; sy /= n;
    let b = null, bd = 1e9;
    for (let i = 0; i < this.n; i++) if (this.owner[i] === ti) {
      const d = (counties[i].cx - sx) ** 2 + (counties[i].cy - sy) ** 2; if (d < bd) { bd = d; b = counties[i]; }
    }
    return [b.cx, b.cy];
  }

  // Prefer targets surrounded by our own land, so territory grows as solid blocks instead of confetti
  pickTarget(list, ti, now) {
    const { counties } = this.map; let best = -1, bc = -1;
    for (let k = 0; k < 5; k++) {
      const j = list[(Math.random() * list.length) | 0];
      if (this.owner[j] === ti || this.wall[j] >= now) continue;
      let c = 0; for (const q of counties[j].nb) if (this.owner[q] === ti) c++;
      if (c > bc) { bc = c; best = j; }
    }
    return best;
  }

  tick() {
    const now = Date.now();
    if (this.phase === 'over') {
      if (now > this.overUntil) this.resetRound();
      return;
    }
    const L = this.borders();
    this.teams.forEach((t, ti) => {
      if (t.players === 0 || t.elim) return;
      let a = 0;
      while (t.troops >= this.cfg.attackCost && a < this.cfg.maxAttacksPerTick && L[ti].length) {
        const j = this.pickTarget(L[ti], ti, now);
        if (j < 0) break;
        this.capture(j, ti); t.troops -= this.cfg.attackCost; a++;
      }
    });
    // eliminations
    const land = new Array(this.teams.length).fill(0);
    for (let i = 0; i < this.n; i++) land[this.owner[i]]++;
    this.teams.forEach((t, ti) => {
      if (t.players > 0 && !t.elim && land[ti] === 0) {
        t.elim = true; t.troops = 0; t.backAt = now + 4000;
        this.banner(`${STATES_NAME(t.a)} IS OUT!`, `eliminated by ${STATES_NAME(t.by || '??')}`, 'out', { a: t.a, by: t.by });
      }
    });
    this.land = land;
    if (now >= this.endsAt) this.finish(land);
  }
  finish(land) {
    let best = -1;
    land.forEach((v, ti) => { if (this.teams[ti].players > 0 && (best < 0 || v > land[best])) best = ti; });
    this.phase = 'over'; this.overUntil = Date.now() + this.cfg.winnerScreenSeconds * 1000;
    if (best >= 0) {
      const a = this.teams[best].a; this.winner = a;
      this.stats.wins[a] = (this.stats.wins[a] || 0) + 1;
      this.banner(`${STATES_NAME(a)} WINS!`, `${land[best]} areas conquered`, 'win', { a });
    } else this.winner = null;
    try { fs.writeFileSync(this.statsFile, JSON.stringify(this.stats)); } catch {}
  }

  snapshot() {
    const now = Date.now(), land = this.land || new Array(this.teams.length).fill(0);
    const gov = this.teams.map(() => null);
    for (const p of this.players.values()) if (p.team !== null && (!gov[p.team] || p.score > gov[p.team].score)) gov[p.team] = p;
    const teams = this.teams.map((t, ti) => ({
      a: t.a, c: t.color, land: land[ti], troops: t.troops | 0, pl: t.players, el: t.elim,
      gov: gov[ti] ? { n: gov[ti].name, p: gov[ti].pic } : null,
      pos: t.players > 0 && land[ti] > 0 ? this.centroid(ti) : null,
    }));
    const wins = Object.entries(this.stats.wins).sort((a, b) => b[1] - a[1]).slice(0, 3);
    const hall = Object.values(this.stats.hall).sort((a, b) => b.score - a.score).slice(0, 3);
    const walls = []; for (let i = 0; i < this.n; i++) if (this.wall[i] > now) walls.push(i);
    const msg = { t: 'state', own: Array.from(this.owner), teams, walls, wins, hall,
      left: Math.max(0, Math.round((this.endsAt - now) / 1000)), phase: this.phase, winner: this.winner,
      players: this.players.size, banners: this.banners.splice(0), fx: this.fx.splice(0), ev: this.events.splice(0) };
    return msg;
  }
}
const NAME = Object.fromEntries(Object.values(STATES).map(([a, n]) => [a, n]));
function STATES_NAME(a) { return NAME[a] || a; }
