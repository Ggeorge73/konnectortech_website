/* Konnector Tech — film layer: one clip per section behind the cards, driven by scroll.
   Scrolling down walks each clip forward, scrolling up walks it back (rAF smoothed); the
   gate clips chain, so Discover to Hand over reads as one unbroken walk.
   Stills show first; only the current and next section's clips load. Three cuts of each clip: 1080p for
   desktop, 720p for landscape phones and tablets, and a 1080x1920 portrait crop (framed on the section's
   subject) for portrait screens. On portrait screens every section uses a tall 9:16 shot shown at full width, lifted
   per section so its gate, sign, floor words and people stay between the header and the docked card (?tall=0: old crops);
   below a tall shot the screen carries on with a soft, blurred mirror of the shot's own floor (no dark band);
   reduced motion or Save-Data shows stills only; a clip that fails hands its section back to the 3D scene. */
(function () {
  const IDS = ['top', 'gap', 'promise', 'discover', 'plan', 'build', 'accept', 'handover', 'serve', 'mark', 'contact'];
  const root = document.documentElement, film = document.getElementById('film');
  if (!film || /no-?film/.test(location.search)) return;
  // an earlier preview edit kept the five stages and the logo reveal on the live 3D walk; the refilmed, scroll-driven
  // clips now cover them, and ?walk3d brings that version back for comparison
  const WALK = /[?&]walk3d\b/.test(location.search) ? ['discover', 'plan', 'build', 'accept', 'handover', 'mark'] : [];
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const save = !!(navigator.connection && navigator.connection.saveData);
  const stillsOnly = RM || save || /stills/.test(location.search);
  const TALL = !/[?&]tall=0\b/.test(location.search);
  const portraitQ = matchMedia('(max-aspect-ratio:9/10)'), coarse = matchMedia('(pointer:coarse)');
  // which cut fits this screen: portrait crop, 720p (phones/tablets in landscape, small windows) or 1080p
  const pickKind = () => portraitQ.matches ? 'p'
    : (coarse.matches || Math.min(screen.width || 9999, screen.height || 9999) < 600 || innerWidth <= 700 || innerWidth * (devicePixelRatio || 1) < 1400) ? 'm' : 'd';
  let kind = pickKind();
  const base = (film.dataset.src || 'media/');
  const sfx = i => kind === 'd' ? '' : kind === 'm' ? '-m' : (TALL ? '-p' : '-pc');
  // what must stay in view in each tall shot, as a share of frame height (gates and signs, floor words, people at work)
  const KEY = { top: [.44, .54], gap: [.30, .65], promise: [.32, .62], discover: [.32, .65], plan: [.33, .68], build: [.33, .70],
    accept: [.33, .65], handover: [.33, .65], serve: [.33, .68], mark: [.33, .56], contact: [.38, .68] };
  // a later framing a clip moves to as it plays (seconds of clip time): Hand over pushes in on the handshake. On portrait
  // screens its card has been read while docked and is already sliding up through the frame, so it fades as the push-in
  // starts (scrolling back brings it back) and the two people get the screen; they are then framed above the record bar
  const KEY2 = { handover: { t0: 5.5, t1: 6.5, key: [.39, .82], rest: 5.5 } };
  const record = document.getElementById('record');
  const header = document.querySelector('header');
  const tyFor = ([k0, k1], vH, hb, ct) => { const hi = Math.min(0, ct - 8 - k1 * vH), lo = hb + 4 - k0 * vH; return { fit: hi >= lo, ty: Math.round(Math.min(0, hi >= lo ? hi : lo)) }; };
  // lift each tall shot just enough that its key band clears the docked card (never leaving a gap at the top)
  function frameTall() {
    for (const r of reels) {
      if (!(kind === 'p' && TALL)) { r.el.style.removeProperty('--ty'); r.ty = r.ty0 = r.ty1 = 0; r.fit = null; continue; }
      const vH = film.clientWidth * 16 / 9, hb = header ? header.getBoundingClientRect().bottom : 0;
      film.style.setProperty('--vh9', vH + 'px');
      const card = secs[r.i].querySelector('.card'); let ct = innerHeight;
      if (card) { const b = parseFloat(getComputedStyle(card).bottom); ct = innerHeight - (isNaN(b) ? 0 : b) - card.offsetHeight; }
      const k2 = KEY2[IDS[r.i]], rt = record ? record.getBoundingClientRect().top : innerHeight, ct2 = k2 && k2.rest != null && rt > 0 ? rt : ct;
      const a = tyFor(KEY[IDS[r.i]], vH, hb, ct), b = k2 ? tyFor(k2.key, vH, hb, ct2) : a;
      r.fit = a.fit && b.fit; r.ty0 = a.ty; r.ty1 = b.ty; r.hb = hb; r.ct = ct; r.ty = null;
      place(r);
    }
  }
  // the lift for where the clip is now (it eases from the first framing to the second while Hand over pushes in)
  function place(r) {
    let ty = r.ty0; const k2 = KEY2[IDS[r.i]], v = r.vid;
    if (k2 && v && v.duration > 0) { const u = clamp(((r.shown < 0 ? r.p : r.shown) * Math.max(0, v.duration - 0.05) - k2.t0) / (k2.t1 - k2.t0), 0, 1); ty = Math.round(r.ty0 + (r.ty1 - r.ty0) * u * u * (3 - 2 * u)); }
    if (ty === r.ty) return;
    r.ty = ty; r.el.style.setProperty('--ty', ty + 'px'); ext(r);
  }
  // the card steps aside for a later framing (portrait screens only)
  function rest(r) {
    const k2 = KEY2[IDS[r.i]]; if (!k2 || k2.rest == null) return;
    const card = secs[r.i].querySelector('.card'), v = r.vid; if (!card) return;
    const on = kind === 'p' && !!v && r.ready && v.duration > 0 && (r.shown < 0 ? r.p : r.shown) * Math.max(0, v.duration - 0.05) >= k2.rest;
    if (card.classList.contains('rest') !== on) card.classList.toggle('rest', on);
  }
  // below the tall shot: its bottom strip, then that strip mirrored (a wet floor carries on), drawn small and blurred
  function ext(r) {
    const cv = r.cv; if (!(kind === 'p' && TALL) || !cv) return;
    const src = r.vid && r.ready ? r.vid : (r.still && r.img ? r.img : null); if (!src) return;
    const W = film.clientWidth, vH = W * 16 / 9, top = (r.ty || 0) + vH * 0.86, H = film.clientHeight - top;
    if (H <= 0 || !W) return;
    const cw = 96, ch = Math.max(2, Math.round(cw * H / W)), k = cw / W;
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    const sw = src.videoWidth || src.naturalWidth, sh = src.videoHeight || src.naturalHeight; if (!sw || !sh) return;
    const g = cv.getContext('2d'), axis = Math.round(vH * 0.14 * k), rest = ch - axis, m = Math.min(rest / k, vH * 0.3);
    try {
      g.drawImage(src, 0, sh * 0.86, sw, sh * 0.14, 0, 0, cw, axis);
      if (rest > 0) { g.save(); g.translate(0, axis + rest); g.scale(1, -1); g.drawImage(src, 0, sh * (1 - m / vH), sw, sh * m / vH, 0, 0, cw, rest); g.restore(); }
    } catch (e) { /* a frame that is not ready yet: the next seek draws it */ }
  }
  // each clip and poster carries a short fingerprint of its contents (?v=, written by the production build), so a
  // replaced file gets a new address and every browser and Cloudflare edge fetches it at once
  const V = (() => { try { return JSON.parse(film.dataset.v || '{}'); } catch (e) { return {}; } })();
  const file = (i, ext) => { const n = String(i + 1).padStart(2, '0') + '-' + IDS[i] + sfx(i) + ext; return base + n + (V[n] ? '?v=' + V[n] : ''); };
  const tag = () => { root.classList.toggle('film-p', kind === 'p'); root.classList.toggle('film-tall', kind === 'p' && TALL); };
  tag();
  const secs = IDS.map(id => document.getElementById(id));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const reels = IDS.map((id, i) => {
    const el = document.createElement('div');
    el.className = 'reel'; el.dataset.s = id;
    const cv = document.createElement('canvas'); cv.className = 'ext'; cv.setAttribute('aria-hidden', 'true'); el.append(cv);
    film.appendChild(el);
    const ok = !WALK.includes(id);
    if (!ok) el.classList.add('fail');
    return { i, el, cv, img: null, vid: null, ok, still: false, ready: false, primed: false, p: 0, shown: -1, ty: 0, ty0: 0, ty1: 0 };
  });
  root.classList.add('film');
  if (stillsOnly) root.classList.add('film-stills');

  function poster(r) {
    if (r.img || !r.ok) return;
    const img = r.img = new Image();
    if (r.i === cur) img.fetchPriority = 'high';
    img.alt = ''; img.decoding = 'async';
    img.onload = () => { if (r.img === img) { r.still = true; paint(); ext(r); } };
    img.onerror = () => { if (r.img === img) fail(r); };
    img.className = 'fg'; img.src = file(r.i, '.jpg');
    r.el.append(img);
  }
  function clip(r) {
    if (stillsOnly || r.vid || !r.ok) return;
    const v = r.vid = document.createElement('video');
    v.muted = true; v.defaultMuted = true; v.loop = false; v.playsInline = true; v.autoplay = false;
    v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', '');
    v.setAttribute('aria-hidden', 'true'); v.setAttribute('tabindex', '-1'); v.disablePictureInPicture = true;
    v.preload = 'auto'; v.poster = file(r.i, '.jpg');
    const mine = () => r.vid === v; // a dropped or swapped clip's late events must not touch the reel
    // A missing codec should leave the current poster in place, including on first load.
    v.addEventListener('error', () => { if (mine()) { drop(r); paint(); } });
    // iOS paints no frames for a video that has never played: start and stop it once (muted, so allowed)
    // seeking waits until that has finished, so the two never race (a stalled race leaves a blank reel)
    const primed = () => { if (r.primed || !mine()) return; r.primed = true; v.pause(); r.shown = -1; kick(); };
    v.addEventListener('loadedmetadata', () => { if (!mine()) return;
      const q = v.play(); if (q && q.then) q.then(primed, primed); else primed();
      setTimeout(primed, 700); // never wait on a play() that does not settle
    });
    const ready = () => { if (!mine()) return; if (!r.ready && v.readyState >= 2) { r.ready = true; r.el.classList.add('live'); } if (r.ready) ext(r); };
    v.addEventListener('loadeddata', ready); v.addEventListener('seeked', ready);
    r.el.appendChild(v);
    // play from an in-memory copy: a blob is seekable in every browser whatever the host does with byte ranges
    // (Cloudflare Pages answers ranges with the whole file, which leaves a plain src unseekable, so scroll could not
    // move the clip); the clip preloads in full either way, so this costs no extra data
    v.dataset.src = file(r.i, '.mp4'); // which cut this is (src itself is a blob address)
    fetch(v.dataset.src).then(res => { if (!res.ok) throw new Error(res.status); return res.blob(); }).then(b => {
      if (!mine()) return;
      r.blob = URL.createObjectURL(b.type === 'video/mp4' ? b : new Blob([b], { type: 'video/mp4' }));
      v.src = r.blob; v.load();
    }).catch(() => { if (mine() && !r.blob) { v.src = v.dataset.src; v.load(); } }); // fetch blocked (file:// or a strict host): play directly; a real failure still ends in the error listener
  }
  function unblob(r) { if (r.blob) { URL.revokeObjectURL(r.blob); r.blob = null; } }
  function drop(r) { // free decoders far from view
    if (!r.vid) return;
    r.vid.pause(); r.vid.removeAttribute('src'); r.vid.load(); r.vid.remove(); r.vid = null; unblob(r); r.ready = false; r.primed = false; r.shown = -1; r.el.classList.remove('live');
    if (kind === 'p' && TALL) place(r);
    rest(r);
  }
  function fail(r) {
    r.ok = false; r.el.classList.add('fail');
    if (r.vid) { r.vid.removeAttribute('src'); r.vid.remove(); r.vid = null; } unblob(r);
    paint();
  }

  // scroll progress through each section: 0 when its top reaches mid-screen (page top for the first),
  // 1 when the next section takes over (or the page ends)
  let starts = [], ends = [];
  function measure() {
    frameTall();
    const vh = innerHeight, max = document.documentElement.scrollHeight - vh;
    starts = secs.map((s, i) => i === 0 ? 0 : s.getBoundingClientRect().top + scrollY - vh * 0.5);
    ends = secs.map((s, i) => Math.min(i < secs.length - 1 ? starts[i + 1] : s.getBoundingClientRect().bottom + scrollY - vh * 0.5, max));
  }
  const progress = i => clamp((scrollY - starts[i]) / Math.max(1, ends[i] - starts[i]), 0, 1);

  let cur = -1;
  function pick() {
    let best = 0;
    for (let i = 0; i < secs.length; i++) if (scrollY >= starts[i] - 0.5) best = i;
    return best;
  }
  let held = null; // the last reel on screen, kept while a jumped-to section's still is on its way
  function paint() {
    const c = reels[cur], has = x => x && x.ok && (x.still || x.ready);
    const r = has(c) ? c : (c && c.ok && has(held) ? held : null);
    if (r) held = r;
    reels.forEach(x => x.el.classList.toggle('on', x === r));
    const cover = !!r;
    root.classList.toggle('film-on', cover);
    // Waiting for the first poster is not a media failure. Only reveal the
    // alternative scene for a failed or deliberately disabled section.
    root.classList.toggle('show-3d', !!c && !c.ok);
    window.__filmCover = cover; // the film layer is opaque while a reel shows, so the 3D can rest
  }
  function sections() {
    const i = pick();
    if (i === cur) return;
    cur = i;
    poster(reels[cur]);
    for (const r of reels) {
      const d = r.i - cur;
      if (d >= -1 && d <= 1) poster(r);
      if (d === 0 || d === 1) clip(r); else if (Math.abs(d) > 2) drop(r);
    }
    paint();
  }

  // rAF loop: ease each loaded clip toward its scroll position, seek only when a frame is due
  let raf = 0, last = 0;
  function tick(now) {
    raf = 0;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60; last = now;
    sections();
    let busy = false;
    for (const r of reels) {
      const v = r.vid; if (!v) continue;
      r.p = progress(r.i);
      if (r.shown < 0) r.shown = r.p;
      else r.shown += (r.p - r.shown) * (1 - Math.exp(-dt / 0.14));
      if (Math.abs(r.p - r.shown) < 0.0008) r.shown = r.p; else busy = true;
      if (KEY2[IDS[r.i]]) { if (kind === 'p' && TALL) place(r); rest(r); }
      const dur = v.duration;
      if (!r.primed || !(dur > 0)) { busy = true; continue; }
      if (!v.paused) v.pause();
      const t = r.shown * Math.max(0, dur - 0.05);
      if (Math.abs(v.currentTime - t) > 1 / 48) { if (v.seeking) busy = true; else v.currentTime = t; }
    }
    if (busy) kick(); else last = 0;
  }
  function kick() { if (!raf) raf = requestAnimationFrame(tick); }
  addEventListener('scroll', kick, { passive: true });
  // a turned phone or resized window may want another cut: swap every reel over to it
  let rt = 0;
  function recut() {
    const k = pickKind(); if (k === kind) return;
    kind = k; tag(); frameTall();
    for (const r of reels) { drop(r); rest(r); if (r.img) { r.img.remove(); r.img = null; r.still = false; } }
    cur = -1; held = null; sections(); kick();
  }
  addEventListener('resize', () => { measure(); kick(); clearTimeout(rt); rt = setTimeout(recut, 250); });
  addEventListener('load', () => { measure(); kick(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { measure(); kick(); }); // card heights settle once the fonts are in
  const mq = matchMedia('(max-width:700px), (max-aspect-ratio:9/10)');
  const short = () => root.classList.toggle('film-short', mq.matches);
  short(); mq.addEventListener ? mq.addEventListener('change', () => { short(); paint(); }) : mq.addListener(short);
  window.__film = {
    state: () => reels.map(r => ({ s: IDS[r.i], img: !!r.img, vid: !!r.vid, src: r.vid ? r.vid.dataset.src || r.vid.currentSrc || r.vid.src : '', ok: r.ok, live: r.ready, on: r.el.classList.contains('on'),
      p: +r.p.toFixed(3), ty: r.ty, ty0: r.ty0, ty1: r.ty1, fit: r.fit, ct: r.ct, hb: r.hb, t: r.vid ? +r.vid.currentTime.toFixed(3) : null, dur: r.vid ? r.vid.duration : null, paused: r.vid ? r.vid.paused : null })),
    cur: () => IDS[cur], progress: i => progress(i), get kind() { return kind; }, get small() { return kind !== 'd'; }, stillsOnly };
  measure(); sections(); kick();
})();
