// One-time: turns US county topology into projected SVG paths + adjacency
import fs from 'fs';
import { createRequire } from 'module';
import { geoAlbers, geoPath } from 'd3-geo';
import * as topojson from 'topojson-client';
import { STATES } from './states.js';
const require = createRequire(import.meta.url);
const topo = require('us-atlas/counties-10m.json');
const geoms = topo.objects.counties.geometries;
const keep = geoms.map((g, i) => ({ g, i })).filter(({ g }) => STATES[String(g.id).slice(0, 2)]);
const fc = { type: 'FeatureCollection', features: keep.map(({ g }) => topojson.feature(topo, g)) };
const W = 1000, H = 620;
const proj = geoAlbers().fitExtent([[6, 6], [W - 6, H - 6]], fc);
const path = geoPath(proj).digits(1);
const nb = topojson.neighbors(geoms);
const idx = new Map(keep.map(({ i }, n) => [i, n]));
const counties = keep.map(({ g, i }, n) => {
  const f = fc.features[n];
  const [cx, cy] = path.centroid(f);
  return { id: g.id, st: STATES[String(g.id).slice(0, 2)][0], d: path(f), cx: +cx.toFixed(1), cy: +cy.toFixed(1),
           nb: nb[i].map(j => idx.get(j)).filter(j => j !== undefined) };
}).filter(c => c.d);
// state outlines for crisp borders
const stateMesh = topojson.mesh(require('us-atlas/states-10m.json'), require('us-atlas/states-10m.json').objects.states,
  (a, b) => a !== b && STATES[String(a.id)] && STATES[String(b.id)]);
const teams = [...new Set(counties.map(c => c.st))].map(a => ({ a, name: Object.values(STATES).find(([x]) => x === a)[1].replace(/\b\w/g, m => m.toUpperCase()) }));
const out = { id: 'us', title: 'United States', W, H, teams, counties, border: path(stateMesh) };
fs.mkdirSync('public/maps', { recursive: true });
fs.writeFileSync('public/maps/us.json', JSON.stringify(out));
console.log('counties', counties.length, 'KB', (fs.statSync('public/maps/us.json').size / 1024) | 0);
