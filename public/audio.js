// Sound effects (synthesized, no files) + announcer. Options in the page URL:
//   ?vol=0.8   ?sound=0 (mute all)   ?announcer=0   ?tts=server|browser|auto
//   ?voice=commander|general|hype|soldier|captain|robot   (used by the server voice)
(function () {
  const q = new URLSearchParams(location.search);
  const O = { vol: +(q.get('vol') || .8), muted: q.get('sound') === '0', ann: q.get('announcer') !== '0', tts: q.get('tts') || 'auto', voice: q.get('voice') || 'commander' };
  let ctx, sfx, annIn, annDirect, master, noise;

  function use(c, dest) {            // dest = where everything is routed (also used by the offline test)
    ctx = c; master = dest;
    sfx = c.createGain(); sfx.connect(dest);
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 280;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3800;
    const g = c.createGain(); g.gain.value = 1.3; annIn = hp; hp.connect(lp); lp.connect(g); g.connect(dest);
    annDirect = c.createGain(); annDirect.gain.value = 1.1; annDirect.connect(dest);
    noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  function init() {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = new C(), comp = c.createDynamicsCompressor(), m = c.createGain();
    m.gain.value = O.vol; m.connect(comp); comp.connect(c.destination); use(c, m);
    const go = () => { if (ctx.state !== 'running') ctx.resume(); };
    ['click', 'keydown', 'touchstart'].forEach(e => addEventListener(e, go, { once: false }));
    addEventListener('keydown', e => { if (e.key === 'm' || e.key === 'M') { O.muted = !O.muted; master.gain.value = O.muted ? 0 : O.vol; } });
    if (O.muted) m.gain.value = 0;
  }

  const env = (g, t, a, d, v) => { g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + d); };
  function osc(type, f0, f1, dur, vol, delay = 0, filt = null) {
    const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    env(g, t, Math.min(.02, dur / 4), dur, vol); o.connect(g);
    let end = g; if (filt) { const f = ctx.createBiquadFilter(); f.type = filt[0]; f.frequency.value = filt[1]; g.connect(f); end = f; }
    end.connect(sfx); o.start(t); o.stop(t + dur + .05);
  }
  function nz(dur, vol, type, f0, f1, delay = 0, Q = 1) {
    const t = ctx.currentTime + delay, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; s.loop = true; f.type = type; f.Q.value = Q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    env(g, t, Math.min(.03, dur / 4), dur, vol); s.connect(f); f.connect(g); g.connect(sfx); s.start(t); s.stop(t + dur + .05);
  }
  const ok = fn => (...a) => { try { if (ctx && !O.muted) fn(...a); } catch (e) { console.warn('sfx', e); } };

  const fx = {
    pop: ok(() => osc('sine', 520, 900, .09, .12)),
    join: ok(() => { osc('triangle', 330, 660, .14, .14); osc('triangle', 660, 990, .12, .1, .08); }),
    tick: ok(n => nz(.05, Math.min(.12, .025 + n * .004), 'highpass', 3500 + Math.random() * 1500, 3000)),
    jet: ok((d = 0) => { nz(.8, .8, 'bandpass', 400, 2600, d, 2); nz(.8, .75, 'bandpass', 2600, 300, d + .7, 2); osc('sawtooth', 150, 320, .9, .1, d, ['lowpass', 1200]); }),
    bomb: ok((d = 0) => { osc('sine', 130, 35, .45, .5, d); nz(.5, .35, 'lowpass', 900, 80, d); }),
    siren: ok((d = 0) => { for (let i = 0; i < 6; i++) osc('square', i % 2 ? 900 : 650, i % 2 ? 900 : 650, .2, .1, d + i * .2, ['lowpass', 2200]); }),
    missile: ok((d = 0) => { osc('sawtooth', 2200, 500, 1.3, .12, d, ['bandpass', 1500]); nz(1.3, .3, 'bandpass', 900, 2500, d, 3); nz(1.3, .4, 'lowpass', 320, 200, d); }),
    boom: ok((d = 0) => { osc('sine', 75, 22, 3.2, .55, d); osc('sine', 130, 40, 1.2, .3, d); nz(3, .45, 'lowpass', 1400, 60, d); nz(.18, .4, 'highpass', 1500, 800, d); osc('sawtooth', 45, 28, 3.6, .12, d, ['lowpass', 140]); }),
    out: ok(() => { osc('sawtooth', 330, 70, 1, .2, 0, ['lowpass', 900]); osc('sine', 90, 40, .8, .35, .15); }),
    back: ok(() => [392, 523, 659, 784].forEach((f, i) => osc('triangle', f, f, .22, .18, i * .09))),
    win: ok(() => { [523, 659, 784].forEach(f => osc('sawtooth', f, f, .35, .1, 0, ['lowpass', 2600]));
      [523, 659, 784, 1047].forEach(f => osc('sawtooth', f, f, 1.2, .1, .4, ['lowpass', 2600])); }),
    beep: ok((f = 880, d = .12) => osc('square', f, f, d, .1, 0, ['lowpass', 3000])),
    horn: ok(() => { osc('sawtooth', 196, 233, .9, .2, 0, ['lowpass', 1200]); osc('sawtooth', 294, 349, .9, .15, 0, ['lowpass', 1200]); }),
    lead: ok(() => osc('triangle', 523, 784, .25, .15)),
  };

  // ---------- announcer ----------
  const queue = []; let cur = null;
  const COOL = { join: 12000, jet: 5000, lead: 20000 };           // min ms between lines of the same kind
  const MAXAGE = { 1: 2000, 2: 4000, 3: 8000, 4: 1e12 };          // stale lines are skipped, not read late
  const cool = {};
  const clean = n => String(n || '').replace(/[^\p{L}\p{N} ]/gu, '').trim().slice(0, 16) || 'a viewer';
  function duck(on) { if (sfx) sfx.gain.setTargetAtTime(on ? .45 : 1, ctx.currentTime, .1); }
  function trim(buf) {                                             // cut the silence around each clip
    const d = buf.getChannelData(0), th = .012; let s = 0, e = d.length - 1;
    while (s < e && Math.abs(d[s]) < th) s++; while (e > s && Math.abs(d[e]) < th) e--;
    const pad = Math.floor(buf.sampleRate * .02); s = Math.max(0, s - pad); e = Math.min(d.length - 1, e + pad);
    return { off: s / buf.sampleRate, dur: Math.max(.05, (e - s) / buf.sampleRate) };
  }
  async function speakServer(parts, item) {
    const clips = await Promise.all(parts.map(async p => {
      const r = await fetch('/tts?voice=' + encodeURIComponent(O.voice) + '&text=' + encodeURIComponent(p));
      return { buf: await ctx.decodeAudioData(await r.arrayBuffer()), natural: r.headers.get('X-Voice') !== 'robot' };
    }));
    return new Promise(res => {
      let t = ctx.currentTime + .03, last; const srcs = [];
      clips.forEach(c => { const tr = trim(c.buf), s = ctx.createBufferSource(); s.buffer = c.buf; s.connect(c.natural ? annDirect : annIn);
        s.start(t, tr.off, tr.dur); srcs.push(s); t += tr.dur + .015; last = s; });
      last.onended = res; setTimeout(res, 15000);
      item.stop = () => { srcs.forEach(s => { try { s.stop(); } catch {} }); res(); };
    });
  }
  function browserVoice() {
    if (!('speechSynthesis' in window)) return null;
    const v = speechSynthesis.getVoices().filter(x => /^en/i.test(x.lang)); if (!v.length) return null;
    return v.find(x => /male|david|daniel|alex|guy|mark/i.test(x.name)) || v[0];
  }
  function speakBrowser(text, voice, item) {
    return new Promise(res => { const u = new SpeechSynthesisUtterance(text); u.voice = voice; u.rate = 1.25; u.pitch = .75; u.volume = Math.min(1, O.vol + .2);
      u.onend = u.onerror = res; speechSynthesis.speak(u); setTimeout(res, 12000); item.stop = () => { speechSynthesis.cancel(); res(); }; });
  }
  async function speak(item) {
    const bv = O.tts === 'server' ? null : browserVoice();
    if (bv) return speakBrowser(item.parts.join(' '), bv, item);
    return speakServer(item.parts, item);
  }
  function next() {
    if (cur || !queue.length || !ctx) return;
    const now = performance.now();
    while (queue.length && now - queue[0].t > MAXAGE[queue[0].pri]) queue.shift();
    if (!queue.length) return;
    const item = cur = queue.shift(); duck(true);
    try { item.on && item.on.start && item.on.start(item.parts.join(' ')); } catch (e) { console.warn(e); }
    speak(item).catch(() => {}).then(() => { try { item.on && item.on.end && item.on.end(); } catch (e) {} cur = null; duck(false); setTimeout(next, 60); });
  }
  function say(parts, pri = 1, key = '', on = null) {   // parts: string or array of clips; pri 1 (minor) .. 4 (must say)
    // on.start(text) runs when the line begins to be spoken, on.end() when it finishes (used to point the camera)
    if (!ctx || O.muted || !O.ann || ctx.state !== 'running') {
      if (on && pri >= 2) { on.start && on.start([].concat(parts).join(' ')); setTimeout(() => on.end && on.end(), 2500); }   // no voice: still show it
      return;
    }
    const now = performance.now();
    if (key && cool[key] && now < cool[key]) return;
    if (cur && pri <= 1) return;
    if (key) cool[key] = now + (COOL[key] || 0);
    queue.push({ parts: [].concat(parts), pri, t: now, on });
    queue.sort((a, b) => b.pri - a.pri || a.t - b.t);
    while (queue.length > 2) {                       // too many waiting: drop the least important, oldest first
      let k = 0; queue.forEach((q, n) => { if (q.pri < queue[k].pri || (q.pri === queue[k].pri && q.t < queue[k].t)) k = n; }); queue.splice(k, 1);
    }
    if (cur && pri >= 3 && cur.pri <= 2 && cur.stop) cur.stop();   // important news cuts off small talk
    next();
  }

  window.A = { fx, say, clean, use, init, O, blocked: () => !ctx || ctx.state !== 'running' };
  init();
})();
