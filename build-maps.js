// Builds public/maps/<id>.json for every extra map from Natural Earth admin-1 data.
//   node build-maps.js [path/to/ne_10m_admin_1_states_provinces.geojson] [id ...]
// "voronoi" maps split each region into many pieces (like US counties); "units" maps use the admin-1 units as pieces
// and group them into teams.
import fs from 'fs';
import * as d3 from 'd3-geo';
import { Delaunay } from 'd3-delaunay';
import { polygonArea, polygonCentroid, polygonContains } from 'd3-polygon';
import pc from 'polygon-clipping';

const SRC = process.argv[2] && process.argv[2].endsWith('.geojson') ? process.argv[2] : '/tmp/ne/a1.geojson';
const ONLY = process.argv.slice(2).filter(a => !a.endsWith('.geojson'));
const W = 1000, H = 620;
const MAPS = [
  { id: 'uk', title: 'United Kingdom', emoji: '🇬🇧', admin: 'United Kingdom', mode: 'units', bbox: [-9, 49.5, 2.2, 61],
    team: p => p.geonunit === 'England' ? (p.region === 'Eastern' ? 'East of England' : p.region) : p.geonunit },
  { id: 'france', title: 'France', emoji: '🇫🇷', admin: 'France', mode: 'units', bbox: [-6, 41, 10, 52], team: p => p.region },
  { id: 'italy', title: 'Italy', emoji: '🇮🇹', admin: 'Italy', mode: 'units', bbox: [6, 36, 19, 47.5], team: p => p.region },
  { id: 'spain', title: 'Spain', emoji: '🇪🇸', admin: 'Spain', mode: 'units', bbox: [-10, 35.5, 4.6, 44], team: p => p.region },
  { id: 'canada', title: 'Canada', emoji: '🇨🇦', admin: 'Canada', mode: 'voronoi', pieces: 560, bbox: [-141, 41, -52, 84], minArea: 1.2e-4 },
  { id: 'mexico', title: 'Mexico', emoji: '🇲🇽', admin: 'Mexico', mode: 'voronoi', pieces: 520, bbox: [-119, 14, -86, 33] },
  { id: 'germany', title: 'Germany', emoji: '🇩🇪', admin: 'Germany', mode: 'voronoi', pieces: 420 },
  { id: 'australia', title: 'Australia', emoji: '🇦🇺', admin: 'Australia', mode: 'voronoi', pieces: 460, bbox: [112, -44, 154, -10] },
  { id: 'brazil', title: 'Brazil', emoji: '🇧🇷', admin: 'Brazil', mode: 'voronoi', pieces: 620, bbox: [-75, -34, -33, 6] },
  { id: 'japan', title: 'Japan', emoji: '🇯🇵', admin: 'Japan', mode: 'voronoi', pieces: 600, bbox: [128.5, 30.5, 146.5, 46] },
  { id: 'india', title: 'India', emoji: '🇮🇳', admin: 'India', mode: 'voronoi', pieces: 620, bbox: [67, 6, 98, 37.5], skip: c => c[0] > 91 && c[1] < 15 },
];

// ---------- helpers
const rnd = (() => { let s = 12345; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })();
const deacc = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function dp(pts, tol) { // Douglas-Peucker on a closed ring
  if (pts.length < 8) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let md = 0, mi = -1; const [ax, ay] = pts[a], [bx, by] = pts[b], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1e-9;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / L; if (d > md) { md = d; mi = i; } }
    if (md > tol && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const ringArea = r => Math.abs(polygonArea(r));
const mpArea = mp => mp.reduce((s, poly) => s + ringArea(poly[0]) - poly.slice(1).reduce((q, h) => q + ringArea(h), 0), 0);
const pathOf = mp => mp.map(poly => poly.map(r => 'M' + r.slice(0, -1).map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L') + 'Z').join('')).join('');
function inMP(mp, p) { for (const poly of mp) if (polygonContains(poly[0], p) && !poly.slice(1).some(h => polygonContains(h, p))) return true; return false; }
function bboxOf(rings) { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const r of rings) for (const [x, y] of r) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return [x0, y0, x1, y1]; }
function abbrFor(name, used) {
  const w = deacc(name).replace(/[^A-Za-z ]/g, ' ').toUpperCase().split(/\s+/).filter(x => x && !['OF', 'THE', 'AND', 'DE', 'DEL', 'LA', 'LE'].includes(x));
  const cands = []; if (w.length > 1) cands.push(w.map(x => x[0]).join('').slice(0, 3)); const flat = w.join('');
  for (let n = 2; n <= 5; n++) cands.push(flat.slice(0, n));
  for (const c of cands) if (c.length >= 2 && !used.has(c)) return c;
  let i = 2; while (used.has(flat.slice(0, 3) + i)) i++; return flat.slice(0, 3) + i;
}

// ---------- build one map
const all = JSON.parse(fs.readFileSync(SRC));
fs.mkdirSync('public/maps', { recursive: true });
const index = [];
for (const cfg of MAPS) {
  if (ONLY.length && !ONLY.includes(cfg.id)) { try { const o = JSON.parse(fs.readFileSync('public/maps/index.json')).find(m => m.id === cfg.id); if (o) index.push(o); } catch {} continue; }
  const [bx0, by0, bx1, by1] = cfg.bbox || [-180, -90, 180, 90];
  // 1. features (geo coords), filtered to parts inside the bbox and big enough
  const feats = [];
  for (const f of all.features.filter(f => f.properties.admin === cfg.admin)) {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    const keep = polys.filter(pl => { const c = d3.geoCentroid({ type: 'Polygon', coordinates: pl }); const ar = d3.geoArea({ type: 'Polygon', coordinates: pl });
      return !(cfg.skip && cfg.skip(c)) && c[0] >= bx0 && c[0] <= bx1 && c[1] >= by0 && c[1] <= by1 && ar > (cfg.minArea || 4e-6); });
    if (keep.length) feats.push({ p: f.properties, geom: { type: 'MultiPolygon', coordinates: keep } });
  }
  const fc = { type: 'FeatureCollection', features: feats.map(f => ({ type: 'Feature', geometry: f.geom })) };
  const [cLon, cLat] = d3.geoCentroid(fc);
  const proj = d3.geoConicConformal().rotate([-cLon, 0]).parallels([cLat - 7, cLat + 7]).fitExtent([[6, 6], [W - 6, H - 6]], fc);
  // 2. planar multipolygons per admin-1 unit
  const units = feats.map(f => ({ p: f.p, mp: f.geom.coordinates.map(pl => pl.map(r => { const full = r.map(c => proj(c)); let q = dp(full, cfg.mode === 'voronoi' ? 0.55 : 0.3); if (q.length < 4) q = full; return q.length < 4 ? null : q; }).filter(Boolean)).filter(pl => pl.length) }));
  // 3. teams
  const usedAb = new Set(), teams = [], teamOf = new Map();
  const tName = u => cfg.team ? cfg.team(u.p) : (u.p.name_en || u.p.name);
  for (const u of units) { const nm = tName(u); if (!teamOf.has(nm)) { teamOf.set(nm, teams.length); teams.push({ name: nm, mp: [], p: u.p }); } teams[teamOf.get(nm)].mp.push(...u.mp); u.team = teamOf.get(nm); }
  // 4. pieces
  let pieces = []; // {team, mp}
  if (cfg.mode === 'units') {
    units.forEach(u => pieces.push({ team: u.team, mp: u.mp }));
  } else {
    const total = units.reduce((s, u) => s + mpArea(u.mp), 0), seeds = [], seedTeam = [];
    const gb = bboxOf(units.flatMap(u => u.mp.flatMap(pl => pl)));
    for (const u of units) {
      const ar = mpArea(u.mp); if (ar < total * 4e-5) continue;
      const n = Math.max(2, Math.round(cfg.pieces * ar / total)), b = bboxOf(u.mp.flatMap(pl => pl)); let got = 0, tries = 0;
      while (got < n && tries++ < n * 400) { const p = [b[0] + rnd() * (b[2] - b[0]), b[1] + rnd() * (b[3] - b[1])]; if (inMP(u.mp, p)) { seeds.push(p); seedTeam.push(u.team); got++; } }
    }
    // Lloyd relaxation (keeps seeds inside their own unit)
    for (let it = 0; it < 3; it++) {
      const v = Delaunay.from(seeds).voronoi([gb[0] - 5, gb[1] - 5, gb[2] + 5, gb[3] + 5]);
      for (let i = 0; i < seeds.length; i++) { const cell = v.cellPolygon(i); if (!cell) continue; const c = polygonCentroid(cell); const owner = units.find(u => u.team === seedTeam[i] && inMP(u.mp, c)); if (owner) seeds[i] = c; }
    }
    const vor = Delaunay.from(seeds).voronoi([gb[0] - 5, gb[1] - 5, gb[2] + 5, gb[3] + 5]);
    for (let i = 0; i < seeds.length; i++) {
      const cell = vor.cellPolygon(i); if (!cell) continue;
      for (const u of units) { // every unit the cell overlaps becomes a piece (no gaps between teams)
        const ub = bboxOf(u.mp.flatMap(pl => pl)), cb = bboxOf([cell]); if (ub[2] < cb[0] || ub[0] > cb[2] || ub[3] < cb[1] || ub[1] > cb[3]) continue;
        let res; try { res = pc.intersection([cell.slice(0, -1)], u.mp.map(pl => pl.map(r => r.slice(0, -1)))); } catch { continue; }
        res = res.map(pl => pl.map(r => [...r, r[0]]));
        if (res.length && mpArea(res) >= 7) pieces.push({ team: u.team, mp: res });
      }
    }
  }
  // 5. drop slivers and teams without a real piece
  pieces = pieces.filter(p => mpArea(p.mp) >= (cfg.mode === 'units' ? 3 : 7));
  const biggest = teams.map(() => 0); pieces.forEach(p => (biggest[p.team] = Math.max(biggest[p.team], mpArea(p.mp))));
  const alive = teams.map((_, i) => biggest[i] >= 25), remap = []; let k = 0; teams.forEach((_, i) => (remap[i] = alive[i] ? k++ : -1));
  pieces = pieces.filter(p => remap[p.team] >= 0); pieces.forEach(p => (p.team = remap[p.team]));
  const T = teams.filter((_, i) => alive[i]);
  T.forEach(t => { const iso = t.p.iso_3166_2 && cfg.mode === 'voronoi' ? String(t.p.iso_3166_2).split('-')[1] : ''; t.a = iso && /^[A-Z]{2,3}$/.test(iso) && !usedAb.has(iso) ? iso : abbrFor(t.name, usedAb); usedAb.add(t.a); });
  // 6. adjacency from densified outlines
  const pts = pieces.map(pc0 => { const out = []; for (const pl of pc0.mp) for (const r of pl) for (let i = 0; i < r.length - 1; i++) { const [x0, y0] = r[i], [x1, y1] = r[i + 1], n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 1.5)); for (let s = 0; s < n; s++) out.push([x0 + (x1 - x0) * s / n, y0 + (y1 - y0) * s / n]); } return out; });
  const grid = new Map(), G = 2.5, key = (x, y) => x + ',' + y;
  pts.forEach((arr, i) => arr.forEach(([x, y]) => { const kk = key(Math.floor(x / G), Math.floor(y / G)); let s = grid.get(kk); if (!s) grid.set(kk, (s = new Map())); s.set(i, (s.get(i) || 0) + 1); }));
  const hits = pieces.map(() => new Map());
  pts.forEach((arr, i) => arr.forEach(([x, y]) => { const gx = Math.floor(x / G), gy = Math.floor(y / G);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const s = grid.get(key(gx + dx, gy + dy)); if (s) for (const j of s.keys()) if (j !== i) hits[i].set(j, (hits[i].get(j) || 0) + 1); } }));
  const nb = pieces.map((_, i) => new Set([...hits[i]].filter(([j, c]) => c >= 2 && (hits[j].get(i) || 0) >= 1).map(([j]) => j)));
  nb.forEach((s, i) => s.forEach(j => nb[j].add(i)));
  // connect islands: link each extra component to its nearest piece
  const cen = pieces.map(p => { const best = p.mp.reduce((a, b) => (ringArea(b[0]) > ringArea(a[0]) ? b : a)); let c = polygonCentroid(best[0]); if (!isFinite(c[0]) || !isFinite(c[1])) c = [best[0][0][0], best[0][0][1]]; return c; });
  for (;;) {
    const comp = new Array(pieces.length).fill(-1); let nc = 0;
    for (let i = 0; i < pieces.length; i++) if (comp[i] < 0) { const st = [i]; comp[i] = nc; while (st.length) { const a = st.pop(); for (const b of nb[a]) if (comp[b] < 0) { comp[b] = nc; st.push(b); } } nc++; }
    if (nc === 1) break;
    let bd = 1e18, ba = -1, bb = -1; // smallest component to its nearest outside piece
    const size = new Array(nc).fill(0); comp.forEach(c => size[c]++); let sc = size.indexOf(Math.min(...size));
    for (let i = 0; i < pieces.length; i++) if (comp[i] === sc) for (let j = 0; j < pieces.length; j++) if (comp[j] !== sc) { const d = Math.hypot(cen[i][0] - cen[j][0], cen[i][1] - cen[j][1]); if (d < bd) { bd = d; ba = i; bb = j; } }
    if (ba < 0) { console.log("bad", nc, size, cen.filter(c=>!c||!isFinite(c[0])).length, pieces.length); process.exit(1); }
    nb[ba].add(bb); nb[bb].add(ba);
  }
  // 7. output
  const counties = pieces.map((p, i) => ({ id: i, st: T[p.team].a, d: pathOf(p.mp), cx: +cen[i][0].toFixed(1), cy: +cen[i][1].toFixed(1), nb: [...nb[i]] }));
  // borders: outline of every team shape
  let border = '';
  for (let t = 0; t < T.length; t++) { const mps = pieces.filter(p => p.team === t).map(p => p.mp.map(pl => pl.map(r => r.slice(0, -1)))); let u; try { u = pc.union(mps[0], ...mps.slice(1)); } catch { u = []; } border += pathOf(u.map(pl => pl.map(r => [...r, r[0]]))); }
  const out = { id: cfg.id, title: cfg.title, W, H, teams: T.map(t => ({ a: t.a, name: t.name })), counties, border };
  fs.writeFileSync(`public/maps/${cfg.id}.json`, JSON.stringify(out));
  index.push({ id: cfg.id, title: cfg.title, emoji: cfg.emoji, teams: T.length, pieces: counties.length });
  console.log(cfg.id.padEnd(10), 'teams', T.length, 'pieces', counties.length, 'KB', (fs.statSync(`public/maps/${cfg.id}.json`).size / 1024) | 0);
}
// index (the US map is built by build-map.js)
const ALIASES = { us: ['usa', 'america', 'united states'], uk: ['uk', 'britain', 'great britain', 'england', 'united kingdom'], germany: ['deutschland'], mexico: ['mexico'], japan: ['japan'], brazil: ['brasil'], india: ['india'] };
const list = [{ id: 'us', title: 'United States', emoji: '🇺🇸' }, ...index].map(m => ({ ...m, aliases: ALIASES[m.id] || [] }));
fs.writeFileSync('public/maps/index.json', JSON.stringify(list));
