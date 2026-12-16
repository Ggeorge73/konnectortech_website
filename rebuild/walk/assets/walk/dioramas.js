/* Konnector Tech — "The site walk" service dioramas.
 * three.js r128 (global build), core APIs only. Plain script.
 * window.KDioramas(THREE, kit) -> { office, gap, mobilize, plan, execute, accept, transition, serve, nextlot }
 * Each factory: () => ({ group, update(time, p, on) })
 * Origin = centre of floor footprint at y=0, front faces +Z. Units: metres.
 */
(function () {
  'use strict';
  window.KDioramas = function (THREE, kit) {
    var M = kit.mat;
    var PI = Math.PI, TAU = PI * 2;
    var CYAN = '#00C2FF', INK = '#0b1220', PAPER = '#eef1f6', MUTED = '#5b6573';
    var G = 0.03; // pad height; things on the pad sit at y = G

    // ------------------------------------------------------------ math
    function c01(t) { return t < 0 ? 0 : t > 1 ? 1 : t; }
    function lin(p, a, b) { return c01((p - a) / (b - a)); }
    function sm(p, a, b) { var t = lin(p, a, b); return t * t * (3 - 2 * t); }
    function eo(p, a, b) { var t = lin(p, a, b); return 1 - Math.pow(1 - t, 3); }
    function eio(p, a, b) { var t = lin(p, a, b); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
    function mix(a, b, t) { return a + (b - a) * t; }
    var seed = 11;
    function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
    function rs(s) { seed = s; }
    function V(x, y, z) { return new THREE.Vector3(x, y, z); }
    var tmpO = new THREE.Object3D();

    function xf(pos, rot, scl) {
      tmpO.position.set(pos[0] || 0, pos[1] || 0, pos[2] || 0);
      if (rot) tmpO.rotation.set(rot[0] || 0, rot[1] || 0, rot[2] || 0); else tmpO.rotation.set(0, 0, 0);
      if (scl) tmpO.scale.set(scl[0], scl[1], scl[2]); else tmpO.scale.set(1, 1, 1);
      tmpO.updateMatrix();
      return tmpO.matrix.clone();
    }

    // ------------------------------------------------------------ geometry
    var GC = {};
    function cbox(w, h, d, b) {
      if (b === undefined) b = 0.025;
      b = Math.min(b, w * 0.3, h * 0.3, d * 0.3);
      var k = 'b' + w + '_' + h + '_' + d + '_' + b;
      if (GC[k]) return GC[k];
      var g;
      if (b < 0.004) g = new THREE.BoxGeometry(w, h, d);
      else {
        var s = new THREE.Shape(), hw = w / 2 - b, hh = h / 2 - b;
        s.moveTo(-hw, -hh); s.lineTo(hw, -hh); s.lineTo(hw, hh); s.lineTo(-hw, hh); s.lineTo(-hw, -hh);
        g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1, curveSegments: 1, steps: 1 });
        g.translate(0, 0, -(d - 2 * b) / 2);
      }
      return (GC[k] = g);
    }
    function cyl(rt, rb, h, seg) {
      seg = seg || 16; var k = 'c' + rt + '_' + rb + '_' + h + '_' + seg;
      return GC[k] || (GC[k] = new THREE.CylinderGeometry(rt, rb, h, seg));
    }
    function sph(r, ws, hs) {
      ws = ws || 16; hs = hs || 10; var k = 's' + r + '_' + ws + '_' + hs;
      return GC[k] || (GC[k] = new THREE.SphereGeometry(r, ws, hs));
    }
    function prism(r, h, n, rot) { // n-gon prism, axis y
      var k = 'pr' + r + '_' + h + '_' + n; if (GC[k]) return GC[k];
      var g = new THREE.CylinderGeometry(r, r, h, n, 1);
      if (rot) g.rotateY(rot);
      return (GC[k] = g);
    }
    function tickGeo() { // check mark in XY plane, ~0.36 wide, facing +Z
      if (GC.tick) return GC.tick;
      var s = new THREE.Shape();
      s.moveTo(-0.18, 0.01); s.lineTo(-0.065, -0.12); s.lineTo(0.19, 0.15); s.lineTo(0.14, 0.2);
      s.lineTo(-0.065, -0.02); s.lineTo(-0.13, 0.06); s.lineTo(-0.18, 0.01);
      var g = new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: false });
      return (GC.tick = g);
    }

    function merge(list) {
      var n = 0, gs = [];
      for (var i = 0; i < list.length; i++) {
        var g = list[i].index ? list[i].toNonIndexed() : list[i];
        if (!g.attributes.normal) g.computeVertexNormals();
        n += g.attributes.position.count; gs.push(g);
      }
      var P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), o = 0;
      for (i = 0; i < gs.length; i++) {
        var c = gs[i].attributes.position.count;
        P.set(gs[i].attributes.position.array, o * 3);
        N.set(gs[i].attributes.normal.array, o * 3);
        if (gs[i].attributes.uv) U.set(gs[i].attributes.uv.array, o * 2);
        o += c;
      }
      var r = new THREE.BufferGeometry();
      r.setAttribute('position', new THREE.BufferAttribute(P, 3));
      r.setAttribute('normal', new THREE.BufferAttribute(N, 3));
      r.setAttribute('uv', new THREE.BufferAttribute(U, 2));
      r.computeBoundingSphere(); r.computeBoundingBox();
      return r;
    }

    // Static batcher: everything added with the same material becomes one mesh.
    function Bin() {
      var m = new Map(), base = null;
      var api = {
        at: function (x, y, z, ry, rz) { base = (x === undefined) ? null : xf([x, y, z], [0, ry || 0, rz || 0]); return api; },
        addM: function (geo, mat, matrix) {
          var g = geo.clone(); g.applyMatrix4(matrix); if (base) g.applyMatrix4(base);
          if (!m.has(mat)) m.set(mat, []); m.get(mat).push(g); return api;
        },
        add: function (geo, mat, pos, rot, scl) { return api.addM(geo, mat, xf(pos || [0, 0, 0], rot, scl)); },
        flush: function (parent) {
          var out = [];
          m.forEach(function (list, mat) { var mesh = new THREE.Mesh(merge(list), mat); parent.add(mesh); out.push(mesh); });
          m.clear(); base = null; return out;
        }
      };
      return api;
    }
    // box with its BOTTOM at y0
    function B(bin, w, h, d, mat, x, y0, z, ry, b, rx, rz) { bin.add(cbox(w, h, d, b), mat, [x, y0 + h / 2, z], [rx || 0, ry || 0, rz || 0]); }
    function C(bin, r, h, mat, x, y0, z, seg, rx, rz) { bin.add(cyl(r, r, h, seg || 14), mat, [x, y0 + h / 2, z], [rx || 0, 0, rz || 0]); }
    var _up = V(0, 1, 0);
    function rodM(a, b) {
      var d = new THREE.Vector3().subVectors(b, a), len = d.length();
      var q = new THREE.Quaternion().setFromUnitVectors(_up, d.normalize());
      return new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, V(1, len, 1));
    }
    function R(bin, a, b, r, mat, seg) { bin.addM(cyl(r, r, 1, seg || 6), mat, rodM(a, b)); }

    function mesh(geo, mat, x, y, z, rx, ry, rz) {
      var o = new THREE.Mesh(geo, mat); o.position.set(x || 0, y || 0, z || 0); o.rotation.set(rx || 0, ry || 0, rz || 0); return o;
    }
    function IM(geo, mat, n) {
      var im = new THREE.InstancedMesh(geo, mat, n);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false;
      for (var i = 0; i < n; i++) setI(im, i, 0, -99, 0, 0.0001);
      return im;
    }
    function hideI(im, i) { setI(im, i, 0, -99, 0, 0.0001); }
    function setI(im, i, x, y, z, sx, sy, sz, rx, ry, rz) {
      tmpO.position.set(x, y, z); tmpO.rotation.set(rx || 0, ry || 0, rz || 0);
      if (sy === undefined) { sy = sx; sz = sx; }
      tmpO.scale.set(Math.max(sx, 1e-4), Math.max(sy, 1e-4), Math.max(sz, 1e-4));
      tmpO.updateMatrix(); im.setMatrixAt(i, tmpO.matrix); im.instanceMatrix.needsUpdate = true;
    }

    // Flat floor ribbon along a rounded polyline; reveal with set(t)
    function fillet(pts, r) { // pts: [[x,z],...] -> Vector3[] with rounded corners
      var out = [V(pts[0][0], 0, pts[0][1])];
      for (var i = 1; i < pts.length - 1; i++) {
        var p = V(pts[i][0], 0, pts[i][1]), a = V(pts[i - 1][0], 0, pts[i - 1][1]), b = V(pts[i + 1][0], 0, pts[i + 1][1]);
        var da = a.clone().sub(p), db = b.clone().sub(p);
        var ra = Math.min(r, da.length() * 0.45), rb = Math.min(r, db.length() * 0.45);
        var pa = p.clone().add(da.normalize().multiplyScalar(ra)), pb = p.clone().add(db.normalize().multiplyScalar(rb));
        for (var k = 0; k <= 4; k++) { // quadratic bezier corner
          var t = k / 4, u = 1 - t;
          out.push(V(u * u * pa.x + 2 * u * t * p.x + t * t * pb.x, 0, u * u * pa.z + 2 * u * t * p.z + t * t * pb.z));
        }
      }
      out.push(V(pts[pts.length - 1][0], 0, pts[pts.length - 1][1]));
      return out;
    }
    function ribbon(pts3, w, mat, y) {
      y = y === undefined ? G + 0.006 : y;
      var path = new THREE.CurvePath();
      for (var i = 0; i < pts3.length - 1; i++) if (pts3[i].distanceTo(pts3[i + 1]) > 1e-4) path.add(new THREE.LineCurve3(pts3[i], pts3[i + 1]));
      var len = path.getLength(), n = Math.max(2, Math.ceil(len / 0.06));
      var sp = path.getSpacedPoints(n);
      var pos = new Float32Array(n * 18), nor = new Float32Array(n * 18), sides = [];
      for (i = 0; i <= n; i++) {
        var a = sp[Math.max(0, i - 1)], b = sp[Math.min(n, i + 1)];
        var tx = b.x - a.x, tz = b.z - a.z, l = Math.hypot(tx, tz) || 1;
        sides.push([-tz / l * w / 2, tx / l * w / 2]);
      }
      var o = 0;
      function put(pt, s, sgn) { pos[o] = pt.x + s[0] * sgn; pos[o + 1] = y; pos[o + 2] = pt.z + s[1] * sgn; nor[o + 1] = 1; o += 3; }
      for (i = 0; i < n; i++) {
        var A = sp[i], Bp = sp[i + 1], sa = sides[i], sb = sides[i + 1];
        put(A, sa, -1); put(Bp, sb, 1); put(Bp, sb, -1);
        put(A, sa, -1); put(A, sa, 1); put(Bp, sb, 1);
      }
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.computeBoundingSphere();
      var me = new THREE.Mesh(g, mat);
      var _p = V(0, 0, 0);
      return {
        mesh: me, len: len,
        set: function (t) { g.setDrawRange(0, Math.floor(n * c01(t)) * 6); me.visible = t > 0.001; },
        at: function (u, out) { var q = path.getPointAt(c01(u)); (out || _p).set(q.x, y, q.z); return out || _p; }
      };
    }
    // Tube that can be revealed along its length
    function tubeR(pts, r, mat, segs) {
      var curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      segs = segs || 48;
      var g = new THREE.TubeGeometry(curve, segs, r, 6, false);
      var me = new THREE.Mesh(g, mat), cnt = g.index.count;
      return {
        mesh: me, curve: curve,
        set: function (t) { g.setDrawRange(0, Math.floor(segs * c01(t)) * 36); me.visible = t > 0.001; },
        at: function (u, out) { return curve.getPointAt(c01(u), out); }
      };
    }
    // straight taut string a→b that can be drawn out with set(t)
    function strand(a, b, r, mat) {
      var me = new THREE.Mesh(cyl(r, r, 1, 6), mat); me.matrixAutoUpdate = false;
      var e = V(0, 0, 0);
      return { mesh: me, set: function (t) { t = c01(t); me.visible = t > 0.002; if (me.visible) { e.copy(a).lerp(b, t); me.matrix.copy(rodM(a, e)); } } };
    }
    function tubeGeo(pts, r, segs, rad) {
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), segs || 40, r, rad || 5, false);
    }

    // glowing pulse: bright core + additive halo
    var glowMat = null;
    function glowM() {
      if (!glowMat) { glowMat = M.cyanGlow.clone(); glowMat.transparent = true; glowMat.depthWrite = false; glowMat.blending = THREE.AdditiveBlending; glowMat.opacity = 0.35; }
      return glowMat;
    }
    function dot(r, halo) {
      var g = new THREE.Group();
      g.add(new THREE.Mesh(sph(r, 12, 8), M.cyanLine));
      if (halo !== false) g.add(new THREE.Mesh(sph(r * 2.8, 12, 8), glowM()));
      return g;
    }
    function floorGlow(r, mat) {
      var m = new THREE.Mesh(new THREE.CircleGeometry(r, 32), mat || glowM());
      m.rotation.x = -PI / 2; return m;
    }
    function fade(mat) { var m = mat.clone(); m.transparent = true; return m; }

    // Labels (kit.label: canvas text plane facing +Z)
    function L(text, w, h, o) {
      o = o || {};
      var opts = {}; for (var k in o) opts[k] = o[k];
      opts.w = w; opts.h = h;
      if (!opts.size) opts.size = Math.round(h * 256 * (o.mono ? 0.5 : 0.74));
      var m = kit.label(text, opts);
      m.renderOrder = 3;
      return m;
    }
    function put(parent, obj, x, y, z, ry, rx, rz) { obj.position.set(x, y, z); obj.rotation.set(rx || 0, ry || 0, rz || 0); parent.add(obj); return obj; }

    // Figures: faceless model people (1.75 m at scale 1). cap = cyan hard hat (Konnector crew)
    function figGeo() {
      if (GC.fig) return GC.fig;
      var pts = [[0, 0], [0.12, 0], [0.135, 0.06], [0.15, 0.78], [0.19, 1.12], [0.205, 1.3], [0.17, 1.4], [0.08, 1.46], [0.05, 1.5], [0, 1.5]].map(function (a) { return new THREE.Vector2(a[0], a[1]); });
      var body = new THREE.LatheGeometry(pts, 14);
      var head = new THREE.SphereGeometry(0.105, 14, 10); head.translate(0, 1.625, 0);
      return (GC.fig = merge([body, head]));
    }
    function capGeo() {
      if (GC.cap) return GC.cap;
      var c = new THREE.SphereGeometry(0.118, 14, 6, 0, TAU, 0, PI / 2); c.translate(0, 1.645, 0);
      var brim = new THREE.CylinderGeometry(0.15, 0.15, 0.012, 14); brim.translate(0, 1.645, 0);
      return (GC.cap = merge([c, brim]));
    }
    function figure(scale, cap, mat) {
      var g = new THREE.Group();
      g.add(new THREE.Mesh(figGeo(), mat || M.paper));
      if (cap) g.add(new THREE.Mesh(capGeo(), M.cyanLine));
      g.scale.setScalar(scale || 1);
      return g;
    }
    // many figures in two draw calls; the first capCount wear cyan caps
    function crowd(n, scale, capCount) {
      var body = IM(figGeo(), M.paper, n), cap = capCount ? IM(capGeo(), M.cyanLine, capCount) : null;
      return {
        body: body, cap: cap,
        add: function (parent) { parent.add(body); if (cap) parent.add(cap); },
        set: function (i, x, y, z, ry) {
          setI(body, i, x, y, z, scale, scale, scale, 0, ry || 0, 0);
          if (cap && i < capCount) setI(cap, i, x, y, z, scale, scale, scale, 0, ry || 0, 0);
        }
      };
    }
    function tree(bin, x, z, s, mat) {
      s = s || 1;
      C(bin, 0.05 * s, 1.1 * s, M.steel, x, 0, z, 6);
      var g = GC.treeTop || (GC.treeTop = new THREE.IcosahedronGeometry(0.62, 1));
      bin.add(g, mat || M.concrete, [x, 1.55 * s, z], [0, rnd() * 3, 0], [s, s * 1.25, s]);
    }

    // base pad: thin chamfered slab with graphite hairline border, like a model base
    function pad(bin, w, d) {
      B(bin, w, G, d, M.concrete, 0, 0, 0, 0, 0.012);
      var e = 0.22, t = 0.03, y = G;
      B(bin, w - 2 * e, 0.003, t, M.graphite, 0, y, d / 2 - e, 0, 0);
      B(bin, w - 2 * e, 0.003, t, M.graphite, 0, y, -d / 2 + e, 0, 0);
      B(bin, t, 0.003, d - 2 * e, M.graphite, w / 2 - e, y, 0, 0, 0);
      B(bin, t, 0.003, d - 2 * e, M.graphite, -w / 2 + e, y, 0, 0, 0);
    }
    // caption stand: low graphite plinth with a paper plate (eyebrow + title)
    function caption(g, bin, x, z, ry, eyebrow, title, w) {
      w = w || 2.6;
      var o = new THREE.Group(); o.position.set(x, 0, z); o.rotation.y = ry || 0; g.add(o);
      (g.userData.captions || (g.userData.captions = [])).push(o);
      bin.at(x, 0, z, ry || 0);
      B(bin, w, 0.95, 0.22, M.graphite, 0, 0, 0, 0, 0.03);
      B(bin, w - 0.12, 0.72, 0.02, M.paper, 0, 0.17, 0.115, 0, 0.004);
      B(bin, 0.32, 0.03, 0.025, M.cyanLine, -w / 2 + 0.26, 0.76, 0.123, 0, 0);
      bin.at();
      put(o, L(eyebrow, w - 0.9, 0.16, { mono: true, color: MUTED }), 0.18, 0.77, 0.13);
      put(o, L(title, w - 0.3, 0.36, { color: INK }), 0, 0.44, 0.13);
      return o;
    }
    // stamp imprint: cyan text + cyan border. returns {group, set(t)}
    function imprint(text, w, h) {
      var g = new THREE.Group(), mat = fade(M.cyanLine), t = 0.022;
      var lab = L(text, w - 0.06, h - 0.05, { color: CYAN });
      lab.material.transparent = true; lab.position.z = 0.004;
      var bb = Bin();
      B(bb, w, t, 0.006, mat, 0, h / 2 - t, 0, 0, 0); B(bb, w, t, 0.006, mat, 0, -h / 2, 0, 0, 0);
      B(bb, t, h, 0.006, mat, w / 2 - t / 2, -h / 2, 0, 0, 0); B(bb, t, h, 0.006, mat, -w / 2 + t / 2, -h / 2, 0, 0, 0);
      bb.flush(g); g.add(lab);
      return {
        group: g, set: function (k) {
          mat.opacity = k; lab.material.opacity = k; g.visible = k > 0.01;
          var s = mix(1.25, 1, Math.sqrt(k)); g.scale.set(s, s, 1);
        }
      };
    }
    function finish(g) {
      g.traverse(function (o) {
        if (!o.isMesh) return;
        var mt = o.material;
        var lit = mt && (mt.isMeshStandardMaterial || mt.isMeshPhysicalMaterial || mt.isMeshLambertMaterial || mt.isMeshPhongMaterial);
        if (lit && !mt.transparent) { o.castShadow = true; o.receiveShadow = true; }
        else if (lit) { o.receiveShadow = true; }
      });
      return g;
    }

    // ================================================================ 1. GAP
    function gap() {
      rs(101);
      var g = new THREE.Group(), b = Bin();
      pad(b, 10, 9.6);
      var PH = 2.0, PZ = -1.0; // plinth height, bridge line z
      // two plinths
      B(b, 2.2, PH, 2.0, M.concrete, -3.8, 0, PZ, 0, 0.05);
      B(b, 2.2, PH, 2.0, M.concrete, 3.8, 0, PZ, 0, 0.05);
      B(b, 2.4, 0.12, 2.2, M.graphite, -3.8, 0, PZ, 0, 0.02);
      B(b, 2.4, 0.12, 2.2, M.graphite, 3.8, 0, PZ, 0, 0.02);
      // signed plan: stack of sheets + a roll
      for (var i = 0; i < 7; i++) B(b, 1.2, 0.028, 0.85, M.paper, -4.05 + (rnd() - 0.5) * 0.06, PH + i * 0.03, PZ - 0.25, (rnd() - 0.5) * 0.08, 0.004);
      b.add(cyl(0.09, 0.09, 1.0, 14), M.paper, [-3.75, PH + 0.09, PZ + 0.5], [0, 0.3, PI / 2]);
      // working system: dark unit with an unlit status panel
      B(b, 1.2, 1.1, 0.9, M.graphite, 3.85, PH, PZ - 0.2, 0, 0.04);
      for (i = 0; i < 4; i++) for (var j = 0; j < 3; j++) B(b, 0.22, 0.08, 0.02, M.steel, 3.55 + j * 0.3, PH + 0.3 + i * 0.2, PZ + 0.26, 0, 0);
      // bridge halves: left level, right droops and is skewed — they will never meet
      function half(sgn) {
        var d = new THREE.Group(); d.position.set(sgn * 1.75, PH, PZ); g.add(d);
        var bb = Bin();
        B(bb, 1.6, 0.16, 1.4, M.concrete, 0, -0.16, 0, 0, 0.02);
        B(bb, 1.6, 0.28, 0.08, M.steel, 0, -0.44, 0.52, 0, 0); B(bb, 1.6, 0.28, 0.08, M.steel, 0, -0.44, -0.52, 0, 0);
        for (var i = 0; i < 4; i++) { C(bb, 0.016, 0.55, M.steel, -0.7 + i * 0.45, 0, 0.64, 6); C(bb, 0.016, 0.55, M.steel, -0.7 + i * 0.45, 0, -0.64, 6); }
        R(bb, V(-0.8, 0.55, 0.64), V(sgn < 0 ? 0.65 : 0.8, 0.55, 0.64), 0.02, M.steel); R(bb, V(-0.8, 0.55, -0.64), V(0.8, 0.55, -0.64), 0.02, M.steel);
        for (i = 0; i < 6; i++) { // rebar out of the broken end
          var z0 = -0.5 + i * 0.2, y0 = -0.06 - (i % 2) * 0.06, ex = -sgn * 0.8;
          R(bb, V(ex, y0, z0), V(ex - sgn * (0.22 + rnd() * 0.12), y0 - 0.03 - rnd() * 0.05, z0 + (rnd() - 0.5) * 0.08), 0.014, M.steel);
        }
        bb.flush(d); return d;
      }
      half(-1);
      var dr = half(1); dr.position.y = PH - 0.02; dr.rotation.set(0, -0.1, 0.1);
      // ghost outline of the missing middle span (thin dashed wire)
      var gx0 = -0.95, gx1 = 0.95, gy0 = PH - 0.6, gy1 = PH, gz0 = PZ - 0.7, gz1 = PZ + 0.7;
      var ghost = [[gx0, gy1, gz1, gx1, gy1, gz1], [gx0, gy1, gz0, gx1, gy1, gz0], [gx0, gy0, gz1, gx1, gy0, gz1], [gx0, gy0, gz0, gx1, gy0, gz0]];
      ghost.forEach(function (e) {
        for (var u = 0; u < 1; u += 0.125) R(b, V(mix(e[0], e[3], u), e[1], e[2]), V(mix(e[0], e[3], u + 0.07), e[4], e[5]), 0.008, M.graphite, 4);
      });
      [[gx1, gz1], [gx1, gz0]].forEach(function (q) { for (var u = 0; u < 1; u += 0.34) R(b, V(q[0], mix(gy0, gy1, u), q[1]), V(q[0], mix(gy0, gy1, u + 0.18), q[1]), 0.008, M.graphite, 4); });
      // a lone shoring prop under the drooping end, and dangling cables
      R(b, V(0.95, 0, PZ + 0.2), V(0.88, PH - 0.42, PZ + 0.2), 0.03, M.steel);
      b.addM(tubeGeo([V(-0.98, PH - 0.12, PZ + 0.45), V(-0.9, PH - 0.7, PZ + 0.55), V(-0.75, 0.6, PZ + 0.8), V(-0.4, G, PZ + 1.3), V(0.3, G, PZ + 1.2)], 0.02, 40), M.graphite, new THREE.Matrix4());
      b.addM(tubeGeo([V(0.98, PH - 0.3, PZ - 0.3), V(1.0, PH - 0.9, PZ - 0.25), V(1.2, 0.3, PZ + 0.1), V(1.6, G, PZ + 0.6)], 0.02, 40), M.graphite, new THREE.Matrix4());
      // plinth labels
      put(g, L('SIGNED PLAN', 2.0, 0.44, { bg: PAPER }), -3.8, 1.25, PZ + 1.01);
      put(g, L('WORKING SYSTEM', 2.0, 0.44, { bg: PAPER }), 3.8, 1.25, PZ + 1.01);

      // three billboards (slightly crooked)
      var picts = [];
      var texts = ['DATES SLIP', 'COSTS CREEP', 'DONE GETS ARGUED'];
      var bx = [-3.25, 0, 3.25], tilt = [0.035, -0.02, 0.045], yaw = [0.12, 0, -0.12];
      for (i = 0; i < 3; i++) {
        var bb = new THREE.Group(); bb.position.set(bx[i], 0, -3.9); bb.rotation.set(0, yaw[i], tilt[i]); g.add(bb);
        var bn = Bin();
        B(bn, 0.12, 2.9, 0.12, M.graphite, -0.95, 0, -0.08, 0, 0.02); B(bn, 0.12, 2.9, 0.12, M.graphite, 0.95, 0, -0.08, 0, 0.02);
        B(bn, 2.9, 1.7, 0.1, M.graphite, 0, 2.75, -0.02, 0, 0.03);
        B(bn, 2.76, 1.56, 0.02, M.paper, 0, 2.82, 0.04, 0, 0.004);
        bn.flush(bb);
        put(bb, L(texts[i], 2.5, 0.5, { color: INK, align: 'center' }), 0, 4.05, 0.06);
        var pg = new THREE.Group(); pg.position.set(0, 3.3, 0.06); bb.add(pg); picts.push(pg);
      }
      // pict 1: dates slip — plan (grey) vs actual (dark) sliding past the deadline
      var pb = Bin();
      B(pb, 2.1, 0.035, 0.01, M.steel, 0, -0.02, 0, 0, 0);
      B(pb, 0.035, 0.42, 0.01, M.graphite, 0.32, -0.21, 0, 0, 0);
      pb.add(cbox(0.13, 0.13, 0.015, 0), M.concrete, [-0.55, 0, 0.005], [0, 0, PI / 4]);
      pb.flush(picts[0]);
      var slipPin = mesh(cbox(0.16, 0.16, 0.02, 0), M.graphite, -0.55, 0, 0.012, 0, 0, PI / 4); picts[0].add(slipPin);
      put(picts[0], L('DUE', 0.4, 0.14, { mono: true, color: MUTED, align: 'center' }), 0.32, 0.3, 0.01);
      // pict 2: costs creep — bars outgrowing a dashed budget line
      var bars = [], barG = cbox(0.24, 1, 0.02, 0).clone(); barG.translate(0, 0.5, 0);
      for (i = 0; i < 4; i++) { var bm = mesh(barG, M.graphite, -0.6 + i * 0.4, -0.32, 0.01); picts[1].add(bm); bars.push(bm); }
      var db = Bin(); for (i = 0; i < 9; i++) B(db, 0.13, 0.03, 0.01, M.steel, -0.9 + i * 0.225, 0.08, 0.02, 0, 0);
      db.flush(picts[1]);
      // pict 3: done gets argued — two speech bubbles
      var bub = [];
      for (i = 0; i < 2; i++) {
        var bg2 = new THREE.Group(); bg2.position.set(i ? 0.6 : -0.6, -0.02, 0.01); picts[2].add(bg2);
        var bbn = Bin(); B(bbn, 0.95, 0.4, 0.03, M.graphite, 0, -0.2, 0, 0, 0.01);
        bbn.add(cbox(0.14, 0.14, 0.03, 0), M.graphite, [i ? 0.22 : -0.22, -0.2, 0], [0, 0, PI / 4]);
        bbn.flush(bg2);
        put(bg2, L(i ? 'NOT DONE' : 'DONE', 0.85, 0.26, { color: PAPER, align: 'center', mono: true }), 0, 0, 0.02);
        bub.push(bg2);
      }

      // five vendor trailers parked around the edges, tangled together
      var tr = [[-3.55, 2.75, 0.32], [-2.3, 3.9, -0.12], [1.9, 3.95, 0.18], [4.0, 2.5, -0.35], [-1.6, -3.1, 0.15]];
      var tmats = [M.graphite, M.concrete, M.steel, M.graphite, M.paper];
      var letters = 'ABCDE';
      var tops = [];
      for (i = 0; i < 5; i++) {
        var t = tr[i];
        b.at(t[0], 0, t[1], t[2]);
        B(b, 1.6, 0.78, 0.8, tmats[i], 0, 0.24, 0, 0, 0.04);
        b.add(cyl(0.15, 0.15, 0.1, 14), M.graphite, [0.35, 0.15, 0.41], [PI / 2, 0, 0]);
        b.add(cyl(0.15, 0.15, 0.1, 14), M.graphite, [0.35, 0.15, -0.41], [PI / 2, 0, 0]);
        B(b, 0.55, 0.05, 0.06, M.steel, -1.05, 0.28, 0, 0, 0);
        C(b, 0.025, 0.28, M.steel, -1.28, 0, 0, 6);
        B(b, 0.02, 0.6, 0.01, tmats[i] === M.graphite ? M.steel : M.graphite, 0.55, 0.33, 0.405, 0, 0);
        b.at();
        var dark = tmats[i] === M.graphite;
        var lo = new THREE.Group(); lo.position.set(t[0], 0, t[1]); lo.rotation.y = t[2]; g.add(lo);
        put(lo, L('VENDOR ' + letters[i], 1.0, 0.22, { mono: true, color: dark ? PAPER : INK }), -0.18, 0.75, 0.406);
        tops.push(V(t[0] - Math.cos(t[2]) * 0.2, 1.02, t[1] + Math.sin(t[2]) * 0.2));
      }
      // tangled cables between vendors and both ends (no one owns the whole)
      var ends = [V(-2.7, 1.2, PZ + 0.6), V(2.7, 1.2, PZ + 0.6), V(-3.8, 0.6, PZ + 1.0), V(3.8, 0.6, PZ + 1.0)];
      var pairs = [[0, 'e1'], [1, 'e0'], [2, 'e2'], [3, 'e2'], [4, 'e3'], [0, 2], [1, 3], [2, 0]];
      pairs.forEach(function (pr) {
        var a = tops[pr[0]], e = typeof pr[1] === 'string' ? ends[+pr[1][1]] : tops[pr[1]];
        var pts = [a];
        for (var k = 1; k < 5; k++) {
          var u = k / 5, q = a.clone().lerp(e, u);
          q.x += (rnd() - 0.5) * 1.3; q.z += (rnd() - 0.5) * 1.3; q.y = G + 0.02 + Math.abs(Math.sin(u * PI)) * (rnd() * 0.35);
          if (k === 2 || k === 3) q.y = G + 0.02;
          pts.push(q);
        }
        pts.push(e);
        b.addM(tubeGeo(pts, 0.018, 60, 5), M.graphite, new THREE.Matrix4());
      });
      // broken cyan: a few dim dashes on the left deck that stop at the gap
      var dashMat = fade(M.cyanLine); dashMat.opacity = 0.3;
      var dashes = Bin();
      for (i = 0; i < 4; i++) B(dashes, 0.22, 0.006, 0.05, dashMat, -2.45 + i * 0.36, PH + 0.005, PZ, 0, 0);
      dashes.flush(g);

      b.flush(g);
      finish(g);
      return {
        group: g,
        update: function (time, p, on) {
          var k = eio(p, 0.02, 0.62);
          dr.rotation.z = mix(0.07, 0.16, k);
          slipPin.position.x = mix(-0.55, 0.78, k) + Math.sin(time * 0.8) * 0.015;
          for (var i = 0; i < 4; i++) bars[i].scale.y = (0.16 + 0.09 * i) * mix(0.75, 1.55, k) * (1 + 0.02 * Math.sin(time * 1.3 + i));
          bub[0].rotation.z = Math.sin(time * 1.6) * 0.05; bub[1].rotation.z = -Math.sin(time * 1.6 + 0.6) * 0.05;
          var f = Math.sin(time * 11.0) * Math.sin(time * 4.3 + 1.0);
          dashMat.opacity = 0.12 + (f > 0.15 ? 0.3 : 0.06) + 0.05 * Math.sin(time * 2);
        }
      };
    }

    // ================================================================ 2. OFFICE (core service: hub)
    function office() {
      rs(202);
      var g = new THREE.Group(), b = Bin();
      pad(b, 10, 10);
      var cx = -0.75, cz = -1.3, W = 4.6, D = 2.8, x0 = cx - W / 2, x1 = cx + W / 2, zf = cz + D / 2, zb = cz - D / 2;
      var fy = 0.45, wy = 2.95;
      // piers + floor + roof
      [[x0 + 0.2, zf - 0.2], [x1 - 0.2, zf - 0.2], [x0 + 0.2, zb + 0.2], [x1 - 0.2, zb + 0.2], [cx, zf - 0.2], [cx, zb + 0.2]].forEach(function (q) { B(b, 0.32, fy - 0.12, 0.32, M.concrete, q[0], 0, q[1], 0, 0.02); });
      B(b, W, 0.14, D, M.graphite, cx, fy - 0.14, cz, 0, 0.02);
      B(b, W - 0.1, 0.015, D - 0.1, M.concrete, cx, fy, cz, 0, 0);
      B(b, W + 0.4, 0.2, D + 0.4, M.graphite, cx, wy, cz, 0, 0.04);
      B(b, W + 0.3, 0.06, D + 0.3, M.steel, cx, wy + 0.2, cz, 0, 0.01);
      // back wall solid, frame posts
      B(b, W, wy - fy, 0.1, M.graphite, cx, fy, zb + 0.05, 0, 0.01);
      var dx0 = 0.35, dx1 = 1.35;
      [x0 + 0.04, x0 + 1.15, x0 + 2.3, dx0, dx1, x1 - 0.04].forEach(function (x) { B(b, 0.08, wy - fy, 0.08, M.graphite, x, fy, zf - 0.04, 0, 0.01); });
      [zf - 0.04, cz, zb + 0.1].forEach(function (z) { B(b, 0.08, wy - fy, 0.08, M.graphite, x0 + 0.04, fy, z, 0, 0.01); B(b, 0.08, wy - fy, 0.08, M.graphite, x1 - 0.04, fy, z, 0, 0.01); });
      B(b, W, 0.07, 0.08, M.graphite, cx, 2.6, zf - 0.04, 0, 0.01);
      B(b, W, 0.06, 0.08, M.graphite, cx, fy + 0.05, zf - 0.04, 0, 0.01);
      // glass
      B(b, dx0 - x0 - 0.08, 2.4, 0.02, M.glass, (x0 + dx0) / 2, fy + 0.08, zf - 0.04, 0, 0);
      B(b, x1 - dx1 - 0.08, 2.4, 0.02, M.glass, (x1 + dx1) / 2, fy + 0.08, zf - 0.04, 0, 0);
      B(b, 0.02, 2.4, D - 0.2, M.glass, x0 + 0.04, fy + 0.08, cz, 0, 0);
      B(b, 0.02, 2.4, D - 0.2, M.glass, x1 - 0.04, fy + 0.08, cz, 0, 0);
      // door (glass leaf, steel bar)
      B(b, 0.9, 2.05, 0.03, M.glass, 0.85, fy + 0.05, zf - 0.02, 0, 0);
      B(b, 0.04, 0.8, 0.05, M.steel, 1.15, fy + 0.7, zf + 0.02, 0, 0.01);
      // steps
      B(b, 1.1, 0.15, 0.95, M.concrete, 0.85, 0, zf + 0.47, 0, 0.015);
      B(b, 1.1, 0.3, 0.65, M.concrete, 0.85, 0, zf + 0.32, 0, 0.015);
      B(b, 1.1, 0.45, 0.35, M.concrete, 0.85, 0, zf + 0.17, 0, 0.015);
      // head office: an upper storey with a lit window band and the name on the parapet
      var uy = wy + 0.26, uh = 1.75;
      B(b, W - 0.3, uh, D - 0.3, M.graphite, cx, uy, cz, 0, 0.03);
      B(b, W - 0.6, 0.62, 0.02, M.window, cx, uy + 0.82, zf - 0.14, 0, 0);
      for (var mi = 0; mi < 7; mi++) B(b, 0.05, 0.66, 0.05, M.graphite, cx - (W - 0.6) / 2 + mi * (W - 0.6) / 6, uy + 0.8, zf - 0.12, 0, 0);
      B(b, W - 0.1, 0.12, D - 0.1, M.steel, cx, uy + uh, cz, 0, 0.01);
      B(b, 3.6, 0.66, 0.14, M.graphite, cx, uy + uh + 0.12, zf - 0.08, 0, 0.02);
      B(b, 3.2, 0.035, 0.02, M.cyanLine, cx, uy + uh + 0.2, zf + 0.0, 0, 0);
      put(g, L('KONNECTOR', 3.3, 0.5, { color: PAPER, align: 'center' }), cx, uy + uh + 0.5, zf + 0.0);
      // plate over the door
      B(b, 2.3, 0.4, 0.12, M.graphite, 0.85, wy + 0.32, zf + 0.12, 0, 0.02);
      put(g, L('HEAD OFFICE', 2.0, 0.3, { color: PAPER, align: 'center' }), 0.85, wy + 0.52, zf + 0.19);
      // inside: delivery record board + desk
      var rbx = -1.45, rby = 1.0;
      B(b, 2.7, 1.55, 0.05, M.paper, rbx, rby, zb + 0.13, 0, 0.01);
      B(b, 1.6, 0.06, 0.7, M.graphite, -1.2, 1.15, cz + 0.2, 0, 0.01);
      B(b, 0.06, 0.7, 0.6, M.steel, -1.9, fy, cz + 0.2, 0, 0); B(b, 0.06, 0.7, 0.6, M.steel, -0.5, fy, cz + 0.2, 0, 0);
      put(g, L('DELIVERY RECORD', 2.4, 0.3, { color: INK }), rbx, rby + 1.3, zb + 0.17);
      var rows = ['ON TIME', 'ON BUDGET', 'ACCEPTED'];
      var boxB = Bin();
      for (var i = 0; i < 3; i++) {
        var ry = rby + 0.95 - i * 0.33;
        put(g, L(rows[i], 1.6, 0.26, { color: INK }), rbx - 0.35, ry, zb + 0.17);
        var bx = rbx + 0.95, s = 0.24, t = 0.025;
        B(boxB, s, t, 0.01, M.graphite, bx, ry - s / 2, zb + 0.16, 0, 0); B(boxB, s, t, 0.01, M.graphite, bx, ry + s / 2 - t, zb + 0.16, 0, 0);
        B(boxB, t, s, 0.01, M.graphite, bx - s / 2 + t / 2, ry - s / 2, zb + 0.16, 0, 0); B(boxB, t, s, 0.01, M.graphite, bx + s / 2 - t / 2, ry - s / 2, zb + 0.16, 0, 0);
      }
      boxB.flush(g);
      var ticks = IM(tickGeo(), M.cyanLine, 3); g.add(ticks);
      // the lead at the door
      var lead = figure(1, true); lead.position.set(2.3, 0, zf + 0.45); lead.rotation.y = -0.5; g.add(lead);

      // program: one tower wired to three small sites
      var tx = 3.75, tz = -3.4, th = 4.6;
      B(b, 1.1, th, 1.1, M.graphite, tx, 0, tz, 0, 0.05);
      for (i = 0; i < 9; i++) B(b, 0.9, 0.04, 0.02, M.steel, tx, 0.7 + i * 0.42, tz + 0.555, 0, 0);
      B(b, 0.8, 0.25, 0.8, M.steel, tx, th, tz, 0, 0.03);
      C(b, 0.02, 0.5, M.steel, tx, th + 0.25, tz, 6);
      var beacon = dot(0.07); beacon.position.set(tx, th + 0.78, tz); g.add(beacon);
      put(g, L('PROGRAM', 1.0, 0.22, { mono: true, color: PAPER, align: 'center' }), tx, 0.45, tz + 0.56);
      var sites = [[2.55, -0.85], [3.85, 0.35], [4.45, -1.75]];
      sites.forEach(function (s, k) {
        B(b, 1.05, 0.04, 1.05, M.concrete, s[0], 0, s[1], 0, 0.01);
        B(b, 0.95, 0.004, 0.02, M.graphite, s[0], 0.04, s[1] + 0.49, 0, 0);
        if (k === 0) { // foundations + stakes
          B(b, 0.6, 0.08, 0.5, M.concrete, s[0], 0.04, s[1], 0, 0.01);
          [[-0.38, -0.33], [0.38, -0.33], [-0.38, 0.33], [0.38, 0.33]].forEach(function (q) { C(b, 0.012, 0.3, M.steel, s[0] + q[0], 0.04, s[1] + q[1], 5); });
        } else if (k === 1) { // frame going up
          [[-0.28, -0.25], [0.28, -0.25], [-0.28, 0.25], [0.28, 0.25]].forEach(function (q) { B(b, 0.05, 0.75, 0.05, M.steel, s[0] + q[0], 0.04, s[1] + q[1], 0, 0); });
          B(b, 0.66, 0.05, 0.6, M.concrete, s[0], 0.42, s[1], 0, 0.01);
          B(b, 0.66, 0.05, 0.6, M.concrete, s[0], 0.78, s[1], 0, 0.01);
        } else { // finished
          B(b, 0.62, 1.05, 0.55, M.concrete, s[0], 0.04, s[1], 0, 0.02);
          for (var r = 0; r < 3; r++) for (var c = 0; c < 3; c++) B(b, 0.12, 0.16, 0.01, M.window, s[0] - 0.18 + c * 0.18, 0.25 + r * 0.27, s[1] + 0.28, 0, 0);
        }
        put(g, L('PROJECT 0' + (k + 1), 0.9, 0.17, { mono: true, color: INK, align: 'center' }), s[0], 0.13, s[1] + 0.54, 0, -0.9);
      });
      var arcs = sites.map(function (s, k) {
        var top = V(tx, th + 0.1, tz), end = V(s[0], k === 2 ? 1.12 : k === 1 ? 0.85 : 0.15, s[1]);
        var mid = top.clone().lerp(end, 0.5); mid.y = mix(top.y, end.y, 0.5) + 0.55;
        var tb = tubeR([top, mid, end], 0.022, M.cyanLine, 40); g.add(tb.mesh);
        var d = dot(0.045, false); g.add(d);
        return { tb: tb, d: d };
      });
      // floor lines out from the door to every edge (they join the route)
      var start = [0.85, zf + 1.0];
      var paths = [
        [start, [0.85, 2.0], [-5, 2.0]],
        [start, [0.85, 5.0]],
        [start, [0.85, 3.1], [5, 3.1]],
        [[1.4, zf + 1.0], [1.9, zf + 1.0], [1.9, -2.45], [tx - 0.55, -2.45], [tx - 0.55, tz + 0.6]]
      ];
      var lines = paths.map(function (pp) {
        var rb = ribbon(fillet(pp, 0.35), 0.07, M.cyanLine); g.add(rb.mesh);
        var d = dot(0.05); d.add(floorGlow(0.22)); g.add(d);
        return { rb: rb, d: d };
      });
      // the services sign out front: a campus monument sign listing all six services
      var sg = new THREE.Group(); sg.position.set(-1.75, 0, 3.45); sg.rotation.y = 0.1; g.add(sg);
      var SW = 4.9, SH2 = 2.05, sb0 = 0.28;
      var sbn = Bin();
      B(sbn, SW + 0.3, sb0, 0.7, M.concrete, 0, 0, 0, 0, 0.03);
      B(sbn, SW, SH2, 0.22, M.graphite, 0, sb0, 0, 0, 0.03);
      B(sbn, SW - 0.16, SH2 - 0.16, 0.02, M.paper, 0, sb0 + 0.08, 0.115, 0, 0.004);
      B(sbn, SW - 0.5, 0.035, 0.01, M.cyanLine, 0, sb0 + SH2 - 0.5, 0.13, 0, 0);
      var colX = [-SW / 2 + 0.3, 0.12], rowY = [sb0 + SH2 - 0.82, sb0 + SH2 - 1.27, sb0 + SH2 - 1.72];
      var svcs = ['TECHNOLOGY INTEGRATION', 'TECHNOLOGY SALES & SOURCING', 'PROJECT & PROGRAM MANAGEMENT', 'PRODUCT MANAGEMENT & STRATEGY', 'IMPLEMENTATION & ADOPTION', 'SPECIALIST STAFFING & TEAMING'];
      var slots = [];
      for (var si = 0; si < 6; si++) {
        var sx = colX[si < 3 ? 0 : 1], sy = rowY[si % 3];
        B(sbn, 0.4, 0.34, 0.012, M.graphite, sx + 0.2, sy - 0.17, 0.13, 0, 0);
        slots.push([sx + 0.2, sy]);
      }
      sbn.flush(sg);
      put(sg, L('WE CONNECT OPPORTUNITIES', 3.4, 0.3, { mono: true, color: INK }), -SW / 2 + 0.3 + 1.7, sb0 + SH2 - 0.3, 0.13);
      for (si = 0; si < 6; si++) {
        put(sg, L('0' + (si + 1), 0.36, 0.26, { mono: true, color: PAPER, align: 'center' }), slots[si][0], slots[si][1], 0.145);
        put(sg, L(svcs[si], 1.82, 0.26, { color: INK }), slots[si][0] + 1.15, slots[si][1], 0.135);
      }
      // a cyan tile walks the list, lighting one service at a time
      var hiT = mesh(cbox(0.4, 0.34, 0.004, 0), M.cyanLine, 0, 0, 0.139); sg.add(hiT);
      var hiBar = mesh(cbox(1.8, 0.03, 0.006, 0), M.cyanLine, 0, 0, 0.13); sg.add(hiBar);
      // team at work inside the head office
      var inA = figure(0.95, true); inA.position.set(-1.6, fy, cz + 0.85); g.add(inA);
      var inB = figure(0.95, true); inB.position.set(-0.6, fy, cz + 0.75); inB.rotation.y = PI; g.add(inB);
      tree(b, -4.2, 1.2, 0.8);

      b.flush(g);
      finish(g);
      var tmp = V(0, 0, 0);
      return {
        group: g,
        update: function (time, p, on) {
          var i;
          for (i = 0; i < lines.length; i++) {
            var L0 = lines[i], k = eo(p, 0.06 + i * 0.05, 0.34 + i * 0.05);
            L0.rb.set(k);
            var live = k >= 1;
            L0.d.visible = k > 0.02;
            var u = live ? ((time * 0.22 + i * 0.27) % 1) : k;
            L0.rb.at(u, tmp); L0.d.position.copy(tmp);
            var s = live ? 0.6 + 0.4 * Math.sin(u * PI) : 1; L0.d.scale.setScalar(s);
          }
          for (i = 0; i < arcs.length; i++) {
            var a = arcs[i], ka = eo(p, 0.16 + i * 0.06, 0.4 + i * 0.06);
            a.tb.set(ka); a.d.visible = ka > 0.02;
            var ua = ka >= 1 ? ((time * 0.35 + i * 0.33) % 1) : ka;
            a.tb.at(ua, a.d.position);
          }
          beacon.scale.setScalar(0.85 + 0.15 * Math.sin(time * 2.4));
          var cur = Math.floor(time / 1.6) % 6, sl = slots[cur];
          hiT.position.set(sl[0], sl[1], 0.139);
          hiBar.position.set(sl[0] + 1.15, sl[1] - 0.19, 0.13);
          var wk = (time * 0.35) % 2, wf = wk < 1 ? wk : 2 - wk;
          inA.position.x = mix(-2.5, 0.1, sm(wf, 0, 1)); inA.rotation.y = wk < 1 ? PI / 2 : -PI / 2;
          inA.position.y = fy + Math.abs(Math.sin(time * 6.5)) * 0.03;
          inB.rotation.y = PI + Math.sin(time * 0.9) * 0.5;
          for (i = 0; i < 3; i++) {
            var kt = eo(p, 0.26 + i * 0.07, 0.33 + i * 0.07);
            setI(ticks, i, rbx + 0.95, rby + 0.95 - i * 0.33, zb + 0.165, kt * 0.95, kt * 0.95, 1);
          }
        }
      };
    }

    // ================================================================ 3. MOBILIZE (gate 1)
    function mobilize() {
      rs(303);
      var g = new THREE.Group(), b = Bin();
      pad(b, 10, 9.6);
      var SH = 0.95; // string height
      var lx0 = -3.5, lx1 = 1.3, lz0 = -3.3, lz1 = 0.5;
      var corners = [[lx0, lz1], [lx1, lz1], [lx1, lz0], [lx0, lz0]];
      // batter boards at each corner (L of two boards on three posts)
      corners.forEach(function (c) {
        var sx = c[0] < -1 ? -1 : 1, sz = c[1] > -1.5 ? 1 : -1;
        var ox = c[0] + sx * 0.5, oz = c[1] + sz * 0.5;
        B(b, 0.07, SH + 0.08, 0.07, M.paper, ox, 0, oz, 0, 0.01);
        B(b, 0.07, SH + 0.08, 0.07, M.paper, ox - sx * 0.9, 0, oz, 0, 0.01);
        B(b, 0.07, SH + 0.08, 0.07, M.paper, ox, 0, oz - sz * 0.9, 0, 0.01);
        B(b, 1.0, 0.11, 0.03, M.paper, ox - sx * 0.45, SH - 0.1, oz + sz * 0.04, 0, 0.005);
        B(b, 0.03, 0.11, 1.0, M.paper, ox + sx * 0.04, SH - 0.1, oz - sz * 0.45, 0, 0.005);
      });
      // ranging poles (banded) at the two back corners
      [[lx0 - 0.25, lz0 - 0.25], [lx1 + 0.25, lz0 - 0.25]].forEach(function (q) {
        for (var k = 0; k < 6; k++) C(b, 0.035, 0.4, k % 2 ? M.paper : M.graphite, q[0], k * 0.4, q[1], 10);
        C(b, 0.02, 0.15, M.steel, q[0], 2.4, q[1], 6);
      });
      // stakes (rise in sequence) with cyan tape
      var stakeG = cbox(0.07, SH, 0.07, 0.01).clone(); stakeG.translate(0, SH / 2, 0);
      var stakes = IM(stakeG, M.paper, 8); g.add(stakes);
      var stakePos = corners.concat([[(lx0 + lx1) / 2, lz1], [lx1, (lz0 + lz1) / 2], [(lx0 + lx1) / 2, lz0], [lx0, (lz0 + lz1) / 2]]);
      var flags = IM(cbox(0.08, 0.07, 0.08, 0), M.cyanLine, 8); g.add(flags);
      // strings (cyan) around the lot + one diagonal check
      var loop = corners.concat([corners[0]]);
      var str = [];
      for (var i = 0; i < 4; i++) { var st = strand(V(loop[i][0], SH, loop[i][1]), V(loop[i + 1][0], SH, loop[i + 1][1]), 0.012, M.cyanLine); g.add(st.mesh); str.push(st); }
      var diag = strand(V(lx0, SH, lz1), V(lx1, SH, lz0), 0.008, M.cyanLine); g.add(diag.mesh);
      // building footprint dashes (fade in)
      var dashMat = fade(M.graphite); dashMat.opacity = 0;
      var db = Bin(), fx0 = lx0 + 0.8, fx1 = lx1 - 0.8, fz0 = lz0 + 0.7, fz1 = lz1 - 0.7;
      for (var x = fx0; x < fx1 - 0.1; x += 0.36) { B(db, 0.2, 0.004, 0.05, dashMat, x + 0.1, G, fz1, 0, 0); B(db, 0.2, 0.004, 0.05, dashMat, x + 0.1, G, fz0, 0, 0); }
      for (var z = fz0; z < fz1 - 0.1; z += 0.36) { B(db, 0.05, 0.004, 0.2, dashMat, fx0, G, z + 0.1, 0, 0); B(db, 0.05, 0.004, 0.2, dashMat, fx1, G, z + 0.1, 0, 0); }
      db.flush(g);
      // survey instrument on tripod with a cyan sighting beam, and the surveyor
      var ix = -4.1, iz = 1.9;
      R(b, V(ix, 1.15, iz), V(ix - 0.35, 0, iz + 0.25), 0.022, M.steel);
      R(b, V(ix, 1.15, iz), V(ix + 0.38, 0, iz + 0.2), 0.022, M.steel);
      R(b, V(ix, 1.15, iz), V(ix, 0, iz - 0.4), 0.022, M.steel);
      B(b, 0.26, 0.08, 0.26, M.graphite, ix, 1.12, iz, 0, 0.01);
      B(b, 0.2, 0.3, 0.22, M.graphite, ix, 1.2, iz, 0, 0.02);
      b.add(cyl(0.06, 0.06, 0.36, 14), M.steel, [ix + 0.05, 1.42, iz - 0.05], [PI / 2, 0, 0]);
      var from = V(ix + 0.05, 1.42, iz - 0.24), target = V(lx1 + 0.25, 1.6, lz0 - 0.25);
      var beam = strand(from, target, 0.007, M.cyanLine); g.add(beam.mesh);
      var surveyor = figure(1, true); surveyor.position.set(ix + 0.1, 0, iz + 0.75); surveyor.rotation.y = PI + 0.1; g.add(surveyor);
      // lectern with the charter
      var lec = new THREE.Group(); lec.position.set(2.95, 0, 2.0); lec.rotation.y = -0.3; g.add(lec);
      var lb = Bin();
      B(lb, 0.7, 0.06, 0.6, M.graphite, 0, 0, 0, 0, 0.01);
      B(lb, 0.16, 1.1, 0.16, M.graphite, 0, 0, -0.05, 0, 0.02);
      lb.flush(lec);
      var top = new THREE.Group(); top.position.set(0, 1.28, 0); top.rotation.x = -0.75; lec.add(top); // local +Z faces up/toward visitor
      var bw = 2.0, bh = 1.4;
      var tb = Bin();
      B(tb, bw, bh, 0.06, M.graphite, 0, -bh / 2, -0.03, 0, 0.015);
      B(tb, bw - 0.16, bh - 0.16, 0.01, M.paper, 0, -bh / 2 + 0.08, 0.005, 0, 0);
      for (i = 0; i < 3; i++) B(tb, 0.24, 0.24, 0.012, M.graphite, -0.72, 0.2 - i * 0.24 - 0.12, 0.012, 0, 0);
      B(tb, 0.7, 0.014, 0.012, M.graphite, 0.42, -0.56, 0.012, 0, 0);
      tb.flush(top);
      put(top, L('PROJECT CHARTER', 1.7, 0.28, { color: INK }), -0.05, 0.47, 0.02);
      var items = ['GOALS & USER NEEDS', 'ROADMAP', 'ACCEPTANCE CRITERIA'];
      for (i = 0; i < 3; i++) put(top, L(items[i], 1.35, 0.17, { mono: true, color: INK }), 0.13, 0.2 - i * 0.24, 0.02);
      for (i = 0; i < 3; i++) { var tk = mesh(tickGeo(), M.graphite, -0.72, 0.2 - i * 0.24, 0.015); tk.scale.set(0.5, 0.5, 0.5); top.add(tk); }
      put(top, L('CLIENT SIGNATURE', 0.7, 0.09, { mono: true, color: MUTED }), 0.42, -0.62, 0.02);
      var impX = 0.4, impY = -0.42;
      var imp = imprint('SIGNED OFF', 0.86, 0.27); imp.group.position.set(impX, impY, 0.02); imp.group.rotation.z = 0.12; top.add(imp.group);
      // the stamp
      var stamp = new THREE.Group(); top.add(stamp);
      var sb = Bin();
      sb.add(cbox(0.9, 0.3, 0.16, 0.02), M.graphite, [0, 0, 0.09]);
      sb.add(cyl(0.04, 0.06, 0.34, 12), M.steel, [0, 0, 0.34], [PI / 2, 0, 0]);
      sb.add(sph(0.095, 14, 10), M.graphite, [0, 0, 0.54]);
      sb.flush(stamp);
      stamp.add(mesh(cbox(0.86, 0.26, 0.01, 0), M.cyanLine, 0, 0, 0.006));
      var ringMat = glowM().clone();
      var ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.5, 48), ringMat); ring.position.set(impX, impY, 0.03); top.add(ring);
      var client = figure(1, false); client.position.set(4.15, 0, 1.25); client.rotation.y = -0.6; g.add(client);
      caption(g, b, -2.3, 3.85, 0.06, 'STAGE 01 / 05 · DISCOVER', 'AGREE WHAT DONE LOOKS LIKE', 3.3);

      b.flush(g);
      finish(g);
      return {
        group: g,
        update: function (time, p, on) {
          var i;
          for (i = 0; i < 8; i++) {
            var k = eo(p, 0.0 + i * 0.022, 0.08 + i * 0.022);
            setI(stakes, i, stakePos[i][0], -SH * (1 - k) + G, stakePos[i][1], 1, 1, 1);
            setI(flags, i, stakePos[i][0], -SH * (1 - k) + G + SH - 0.12, stakePos[i][1], k, k, k);
          }
          for (i = 0; i < 4; i++) str[i].set(eio(p, 0.1 + i * 0.05, 0.2 + i * 0.05));
          diag.set(eio(p, 0.3, 0.38));
          beam.set(eo(p, 0.02, 0.1));
          dashMat.opacity = 0.85 * sm(p, 0.3, 0.42);
          // stamp: hover → land (0.44) → lift & move aside, imprint left behind
          var down = eio(p, 0.34, 0.44), up = eio(p, 0.47, 0.56);
          var h = mix(0.8, 0.012, down); h = mix(h, 0.7, up);
          stamp.position.set(mix(impX, 0.82, up), mix(impY, -0.05, up), h);
          stamp.rotation.set(0, 0, 0.12 * (1 - up) + 0.35 * up);
          var landed = p >= 0.44 ? 1 : 0;
          imp.set(landed * eo(p, 0.44, 0.5));
          var rk = lin(p, 0.44, 0.58);
          ring.visible = rk > 0 && rk < 1; ring.scale.setScalar(0.6 + rk * 1.4); ringMat.opacity = 0.6 * (1 - rk);
        }
      };
    }

    // ================================================================ 4. PLAN (gate 2)
    function plan() {
      rs(404);
      var g = new THREE.Group(), b = Bin();
      pad(b, 10, 9.6);
      // drafting table
      var tz = -1.2;
      [[-2.0, -0.55], [2.0, -0.55], [-2.0, 0.55], [2.0, 0.55]].forEach(function (q) { B(b, 0.1, q[1] < 0 ? 2.45 : 0.62, 0.1, M.graphite, q[0], 0, tz + q[1], 0, 0.02); });
      B(b, 4.1, 0.08, 0.08, M.graphite, 0, 0.35, tz + 0.55, 0, 0.01); B(b, 4.1, 0.08, 0.08, M.graphite, 0, 0.35, tz - 0.55, 0, 0.01);
      var board = new THREE.Group(); board.position.set(0, 1.62, tz + 0.05); board.rotation.x = -0.55; g.add(board);
      var bw = 4.8, bh = 2.6;
      var bb = Bin();
      B(bb, bw, bh, 0.08, M.graphite, 0, -bh / 2, -0.04, 0, 0.02);
      B(bb, bw - 0.2, bh - 0.2, 0.01, M.paper, 0, -bh / 2 + 0.1, 0.005, 0, 0);
      // light grid
      for (var i = 0; i <= 22; i++) B(bb, 0.006, bh - 0.4, 0.004, M.concrete, -2.2 + i * 0.2, -bh / 2 + 0.2, 0.012, 0, 0);
      for (i = 0; i <= 11; i++) B(bb, bw - 0.4, 0.006, 0.004, M.concrete, 0, -1.1 + i * 0.2, 0.012, 0, 0);
      // gantt bars (workstreams)
      var gb = [[-1.9, 1.1, 0.72], [-1.1, 1.6, 0.5], [-0.2, 1.4, 0.28], [0.9, 1.0, 0.06]];
      gb.forEach(function (q) { B(bb, q[1], 0.11, 0.012, M.graphite, q[0] + q[1] / 2, q[2] - 0.055, 0.016, 0, 0); });
      bb.flush(board);
      put(board, L('BASELINE PLAN', 1.7, 0.24, { mono: true, color: INK }), -1.35, 1.03, 0.02);
      put(board, L('SCOPE · SCHEDULE · BUDGET · TEAM', 2.4, 0.16, { mono: true, color: MUTED }), 0.95, 1.03, 0.02);
      // the plan: one straight cyan line
      var lineG = cbox(1, 0.075, 0.02, 0).clone(); lineG.translate(0.5, 0, 0);
      var lx0 = -2.0, lx1 = 2.0, ly = -0.42;
      var line = mesh(lineG, M.cyanLine, lx0, ly, 0.03); board.add(line);
      var px = [];
      for (i = 0; i < 5; i++) px.push(mix(lx0 + 0.1, lx1 - 0.1, i / 4));
      var stemG = cyl(0.018, 0.018, 1, 8).clone(); stemG.rotateX(PI / 2); stemG.translate(0, 0, 0.5);
      var stems = IM(stemG, M.steel, 5), heads = IM(sph(0.1, 16, 10), M.cyanLine, 5); board.add(stems); board.add(heads);
      var names = ['DISCOVER', 'PLAN', 'BUILD', 'ACCEPT', 'HAND OVER'];
      for (i = 0; i < 5; i++) {
        put(board, L(names[i], 1.0, 0.2, { mono: true, color: INK, align: 'center' }), px[i], ly - 0.3, 0.02);
        put(board, L('0' + (i + 1), 0.4, 0.2, { mono: true, color: MUTED, align: 'center' }), px[i] - 0.25, ly + 0.2, 0.02);
      }
      var penG = new THREE.Group(); board.add(penG);
      var penGeo = cyl(0.025, 0.004, 0.6, 10).clone(); penGeo.translate(0, 0.3, 0);
      var pb = Bin(); pb.add(penGeo, M.graphite, [0, 0, 0], [0.9, 0, -0.35]); pb.flush(penG);
      var imp = imprint('SIGNED OFF', 1.0, 0.3); imp.group.position.set(1.6, -0.92, 0.03); imp.group.rotation.z = 0.1; board.add(imp.group);
      // roster easel (left) and budget easel (right)
      function easel(x, z, ry, title) {
        var e = new THREE.Group(); e.position.set(x, 0, z); e.rotation.y = ry; g.add(e);
        var eb = Bin();
        R(eb, V(-0.55, 0, 0.25), V(-0.45, 2.3, -0.05), 0.03, M.graphite); R(eb, V(0.55, 0, 0.25), V(0.45, 2.3, -0.05), 0.03, M.graphite);
        R(eb, V(0, 0, -0.75), V(0, 2.25, -0.1), 0.03, M.graphite);
        B(eb, 1.4, 0.05, 0.1, M.graphite, 0, 0.62, 0.17, 0, 0.01);
        eb.flush(e);
        var face = new THREE.Group(); face.position.set(0, 0.67, 0.16); face.rotation.x = -0.12; e.add(face);
        var fb = Bin(); B(fb, 1.4, 1.7, 0.04, M.paper, 0, 0, 0, 0, 0.01); fb.flush(face);
        put(face, L(title, 1.2, 0.26, { color: INK }), 0, 1.47, 0.025);
        return face;
      }
      var roster = easel(-3.85, -0.5, 0.35, 'ROSTER');
      var rb = Bin();
      for (i = 0; i < 5; i++) {
        rb.add(cyl(0.07, 0.07, 0.02, 16), M.graphite, [-0.45, 1.15 - i * 0.24, 0.03], [PI / 2, 0, 0]);
        B(rb, 0.5 + (i % 3) * 0.12, 0.05, 0.01, M.graphite, -0.05 + (0.5 + (i % 3) * 0.12) / 2 - 0.25, 1.15 - i * 0.24 - 0.025, 0.025, 0, 0);
        B(rb, 0.28, 0.035, 0.01, M.concrete, 0.38, 1.15 - i * 0.24 - 0.018, 0.025, 0, 0);
      }
      rb.flush(roster);
      var budget = easel(3.85, -0.5, -0.35, 'BUDGET');
      var bud = Bin();
      var hs = [0.25, 0.42, 0.58, 0.72, 0.84];
      for (i = 0; i < 5; i++) B(bud, 0.16, hs[i], 0.01, i < 3 ? M.graphite : M.concrete, -0.42 + i * 0.21, 0.18, 0.025, 0, 0);
      B(bud, 1.12, 0.03, 0.01, M.steel, 0, 0.17, 0.03, 0, 0);
      bud.flush(budget);
      var blG = cbox(1, 0.035, 0.012, 0).clone(); blG.translate(0.5, 0, 0);
      var budLine = mesh(blG, M.cyanLine, -0.52, 0.3, 0.035, 0, 0, 0.62); budget.add(budLine);
      caption(g, b, -2.45, 3.8, 0.08, 'STAGE 02 / 05 · PLAN', 'ONE PLAN EVERYONE SIGNS', 3.2);

      b.flush(g);
      finish(g);
      return {
        group: g,
        update: function (time, p, on) {
          var k = eio(p, 0.04, 0.3);
          line.scale.x = Math.max(1e-4, (lx1 - lx0) * k); line.visible = k > 0.001;
          var hx = lx0 + (lx1 - lx0) * k;
          var pen = sm(p, 0.0, 0.05) * (1 - sm(p, 0.3, 0.36));
          penG.position.set(hx, ly, 0.02 + (1 - pen) * 0.6); penG.visible = pen > 0.02;
          for (var i = 0; i < 5; i++) {
            var reach = (px[i] - lx0) / (lx1 - lx0);
            var pk = eo(p, 0.06 + reach * 0.24 + 0.03, 0.06 + reach * 0.24 + 0.12);
            setI(stems, i, px[i], ly, 0.03, 1, 1, 0.42 * pk);
            setI(heads, i, px[i], ly, 0.03 + 0.42 * pk, pk, pk, pk);
          }
          imp.set(eo(p, 0.44, 0.5));
          var bk = eio(p, 0.2, 0.4); budLine.scale.x = Math.max(1e-4, 1.3 * bk); budLine.visible = bk > 0.001;
        }
      };
    }

    // ================================================================ 5. EXECUTE (gate 3, three services)
    function execute() {
      rs(505);
      var g = new THREE.Group(), b = Bin();
      pad(b, 10, 10);
      // ---- the building (rises in sprints)
      var BX = 0.55, BZ = -2.9, BW = 3.1, BD = 2.5, FH = 0.9, NF = 5, base = 0.15;
      B(b, BW + 0.3, base, BD + 0.3, M.concrete, BX, 0, BZ, 0, 0.02);
      var slabs = IM(cbox(BW + 0.1, 0.1, BD + 0.1, 0.015), M.concrete, NF); g.add(slabs);
      var colG = cbox(0.12, 1, 0.12, 0.01).clone(); colG.translate(0, 0.5, 0);
      var cols = IM(colG, M.graphite, NF * 6); g.add(cols);
      var gpG = cbox(1, 1, 0.025, 0).clone(); gpG.translate(0, 0.5, 0);
      var tint = M.glass.clone(); tint.color = new THREE.Color('#3d4f63'); tint.opacity = 0.6; tint.transparent = true;
      var glass = IM(gpG, tint, NF * 3); g.add(glass);
      var colXZ = [[-BW / 2 + 0.06, BD / 2 - 0.06], [BW / 2 - 0.06, BD / 2 - 0.06], [-BW / 2 + 0.06, -BD / 2 + 0.06], [BW / 2 - 0.06, -BD / 2 + 0.06], [0, BD / 2 - 0.06], [0, -BD / 2 + 0.06]];
      // dock door on ground floor right side (dark interior box hides arriving crates)
      B(b, 0.9, FH - 0.12, 1.1, M.graphite, BX + BW / 2 - 0.5, base, BZ + 0.3, 0, 0.01);
      // tower crane (back right)
      var mx = 3.5, mz = -4.35, mh = 7.6;
      [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]].forEach(function (q) { R(b, V(mx + q[0], 0, mz + q[1]), V(mx + q[0], mh, mz + q[1]), 0.025, M.steel); });
      for (var y = 0.0; y < mh - 0.3; y += 0.5) {
        R(b, V(mx - 0.18, y, mz + 0.18), V(mx + 0.18, y + 0.5, mz + 0.18), 0.012, M.steel);
        R(b, V(mx + 0.18, y, mz + 0.18), V(mx + 0.18, y + 0.5, mz - 0.18), 0.012, M.steel);
        R(b, V(mx - 0.18, y, mz - 0.18), V(mx - 0.18, y + 0.5, mz + 0.18), 0.012, M.steel);
      }
      B(b, 0.5, 0.35, 0.5, M.graphite, mx, mh, mz, 0, 0.02);
      R(b, V(mx + 1.2, mh + 0.2, mz), V(mx - 4.6, mh + 0.2, mz + 0.6), 0.05, M.steel);
      R(b, V(mx, mh + 1.1, mz), V(mx - 4.6, mh + 0.25, mz + 0.6), 0.015, M.steel);
      R(b, V(mx, mh + 1.1, mz), V(mx + 1.2, mh + 0.25, mz), 0.015, M.steel);
      R(b, V(mx, mh, mz), V(mx, mh + 1.15, mz), 0.04, M.steel);
      B(b, 0.6, 0.4, 0.45, M.concrete, mx + 1.0, mh, mz, 0, 0.03);
      var hookX = mx - 2.6, hookZ = mz + 0.35;
      var cable = new THREE.Mesh(cyl(0.008, 0.008, 1, 5), M.graphite); g.add(cable);
      var load = mesh(cbox(1.2, 0.1, 0.18, 0.01), M.steel, hookX, 5, hookZ); g.add(load);

      // ---- THE CREW: scaffold + lift + capacity gauge
      var sx0 = BX - BW / 2 - 0.85, sx1 = BX - BW / 2 - 0.1, sz0 = BZ - 1.0, sz1 = BZ + 1.0;
      var poleG = cyl(0.022, 0.022, 1, 6).clone(); poleG.translate(0, 0.5, 0);
      var poles = IM(poleG, M.steel, 6); g.add(poles);
      var polesXZ = [[sx0, sz0], [sx1, sz0], [sx0, BZ], [sx1, BZ], [sx0, sz1], [sx1, sz1]];
      var deckG = cbox(sx1 - sx0 + 0.1, 0.04, sz1 - sz0 + 0.1, 0.005);
      var decks = IM(deckG, M.paper, NF); g.add(decks);
      var railG = cbox(0.03, 0.03, sz1 - sz0, 0);
      var rails = IM(railG, M.steel, NF); g.add(rails);
      var LX = sx0 - 0.5, LZ = BZ + 0.35;
      R(b, V(LX - 0.4, 0, LZ - 0.4), V(LX - 0.4, NF * FH + base + 0.6, LZ - 0.4), 0.04, M.steel);
      R(b, V(LX - 0.4, 0, LZ + 0.4), V(LX - 0.4, NF * FH + base + 0.6, LZ + 0.4), 0.04, M.steel);
      var lift = new THREE.Group(); g.add(lift);
      var lbn = Bin();
      B(lbn, 0.85, 0.07, 0.85, M.graphite, 0, 0, 0, 0, 0.01);
      [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]].forEach(function (q) { C(lbn, 0.012, 0.55, M.steel, q[0], 0.07, q[1], 5); });
      B(lbn, 0.85, 0.025, 0.025, M.cyanLine, 0, 0.6, 0.41, 0, 0); B(lbn, 0.85, 0.025, 0.025, M.cyanLine, 0, 0.6, -0.41, 0, 0);
      B(lbn, 0.025, 0.025, 0.85, M.cyanLine, -0.41, 0.6, 0, 0, 0);
      lbn.flush(lift);
      var FS = 0.42, people = crowd(7, FS, 4); people.add(g);
      var i;
      var queue = [[LX - 0.15, LZ + 1.5], [LX - 0.6, LZ + 1.75], [LX - 1.05, LZ + 1.5], [LX - 1.5, LZ + 1.75]];
      // capacity gauge
      var gx = -4.35, gz = -3.1;
      var gg = new THREE.Group(); gg.position.set(gx, 0, gz); gg.rotation.y = 0.25; g.add(gg);
      var gbn = b.at(gx, 0, gz, 0.25);
      B(gbn, 0.62, 3.1, 0.2, M.graphite, 0, 0, 0, 0, 0.03);
      B(gbn, 0.42, 0.6, 0.04, M.concrete, 0, 0.12, 0.1, 0, 0.005);
      for (i = 0; i < 5; i++) B(gbn, 0.1, 0.015, 0.03, M.steel, 0.27, 0.72 + i * 0.5, 0.1, 0, 0);
      b.at();
      var fillG = cbox(0.42, 1, 0.04, 0).clone(); fillG.translate(0, 0.5, 0);
      var gfill = mesh(fillG, M.cyanLine, 0, 0.74, 0.1); gg.add(gfill);
      put(gg, L('CORE', 0.4, 0.13, { mono: true, color: INK, align: 'center' }), 0, 0.42, 0.125);
      put(gg, L('CAPACITY', 1.0, 0.16, { mono: true, color: PAPER, align: 'center' }), 0, 2.95, 0.11);
      // crew caption hung on the gauge top
      var cg = new THREE.Group(); cg.position.set(gx + 0.02, 3.1, gz + 0.06); cg.rotation.y = 0.25; g.add(cg);
      b.at(gx + 0.02, 3.1, gz + 0.06, 0.25); B(b, 2.35, 0.62, 0.06, M.paper, 0.7, 0, 0, 0, 0.01); B(b, 0.3, 0.03, 0.02, M.cyanLine, -0.25, 0.48, 0.035, 0, 0); b.at();
      put(cg, L('THE CREW', 2.1, 0.34, { color: INK }), 0.72, 0.22, 0.04);
      put(cg, L('SPECIALIST STAFFING & TEAMING', 1.75, 0.13, { mono: true, color: MUTED }), 0.85, 0.5, 0.04);

      // ---- THE MATERIALS: conveyor into the building + manifest
      var S = V(4.15, 0.62, 1.25), E = V(BX + BW / 2 - 0.05, 0.62, BZ + 0.3);
      var dir = E.clone().sub(S), CL = dir.length(); dir.normalize();
      var cyaw = Math.atan2(dir.x, dir.z);
      var conv = new THREE.Group(); conv.position.copy(S); conv.rotation.y = cyaw; g.add(conv); // local +Z = travel
      var cvb = b.at(S.x, S.y, S.z, cyaw);
      B(cvb, 0.72, 0.06, CL + 0.3, M.graphite, 0, -0.06, CL / 2, 0, 0.01);
      B(cvb, 0.05, 0.12, CL + 0.3, M.steel, 0.385, -0.1, CL / 2, 0, 0); B(cvb, 0.05, 0.12, CL + 0.3, M.steel, -0.385, -0.1, CL / 2, 0, 0);
      for (var u = 0.1; u < CL; u += 0.8) { B(cvb, 0.05, 0.56, 0.05, M.steel, 0.33, -0.62, u, 0, 0); B(cvb, 0.05, 0.56, 0.05, M.steel, -0.33, -0.62, u, 0, 0); }
      var chevG = (function () { var s = new THREE.Shape(); s.moveTo(-0.2, 0); s.lineTo(0, 0.12); s.lineTo(0.2, 0); s.lineTo(0.2, 0.06); s.lineTo(0, 0.18); s.lineTo(-0.2, 0.06); s.lineTo(-0.2, 0); var gg2 = new THREE.ShapeGeometry(s); gg2.rotateX(-PI / 2); return gg2; })();
      var NCH = 7, chev = IM(chevG, M.cyanLine, NCH); conv.add(chev);
      // checkpoint arch with scan bar
      var cpU = CL * 0.5;
      var cpb = b;
      B(cpb, 0.06, 1.0, 0.06, M.steel, 0.47, -0.62, cpU, 0, 0); B(cpb, 0.06, 1.0, 0.06, M.steel, -0.47, -0.62, cpU, 0, 0);
      B(cpb, 1.0, 0.08, 0.1, M.graphite, 0, 0.36, cpU, 0, 0.01);
      b.at();
      var scan = mesh(cbox(0.86, 0.02, 0.02, 0), M.cyanLine, 0, 0.34, cpU); conv.add(scan);
      // crates
      var crateW = 0.62, crateH = 0.46;
      var crateNames = ['HARDWARE', 'LICENSES', 'HARDWARE', 'LICENSES'];
      var crates = [];
      var crBodyG = cbox(crateW, crateH, crateW, 0.03).clone(); crBodyG.translate(0, crateH / 2, 0);
      var bandA = cbox(crateW + 0.01, 0.04, crateW + 0.01, 0).clone(); bandA.translate(0, 0.08, 0);
      var bandB = cbox(crateW + 0.01, 0.04, crateW + 0.01, 0).clone(); bandB.translate(0, crateH - 0.08, 0);
      var crBody = IM(crBodyG, M.paper, 4), crBand = IM(merge([bandA, bandB]), M.graphite, 4); g.add(crBody); g.add(crBand);
      for (i = 0; i < 4; i++) {
        var cr = new THREE.Group(); g.add(cr);
        var cl = L(crateNames[i], crateW - 0.04, 0.17, { mono: true, color: INK, align: 'center', bg: PAPER });
        put(cr, cl, 0, crateH / 2, -crateW / 2 - 0.006, PI); // on the rear face (faces viewer as crate travels away)
        crates.push(cr);
      }
      var stack = [[4.45, 1.95], [3.75, 2.4], [4.45, 2.65], [3.05, 2.3]];
      // manifest board
      var mfx = 4.45, mfz = -1.05;
      var mf = new THREE.Group(); mf.position.set(mfx, 0, mfz); mf.rotation.y = -0.35; g.add(mf);
      var mfb = b.at(mfx, 0, mfz, -0.35);
      B(mfb, 0.08, 1.0, 0.08, M.graphite, -0.6, 0, -0.04, 0, 0.01); B(mfb, 0.08, 1.0, 0.08, M.graphite, 0.6, 0, -0.04, 0, 0.01);
      B(mfb, 1.55, 1.55, 0.06, M.graphite, 0, 0.95, -0.03, 0, 0.02);
      B(mfb, 1.45, 1.45, 0.01, M.paper, 0, 1.0, 0.005, 0, 0);
      for (i = 0; i < 4; i++) {
        var yy = 1.95 - 0.27 - i * 0.27;
        B(mfb, 0.18, 0.18, 0.01, M.graphite, 0.5, yy - 0.09, 0.012, 0, 0);
        B(mfb, 0.14, 0.14, 0.012, M.paper, 0.5, yy - 0.07, 0.013, 0, 0);
      }
      b.at();
      put(mf, L('MANIFEST', 1.3, 0.24, { color: INK }), 0, 2.13, 0.02);
      for (i = 0; i < 4; i++) put(mf, L('0' + (i + 1) + '  ' + crateNames[i], 0.95, 0.15, { mono: true, color: INK }), -0.18, 1.95 - 0.27 - i * 0.27, 0.02);
      var mticks = IM(tickGeo(), M.cyanLine, 4); mf.add(mticks);
      caption(g, b, 3.45, 4.05, -0.08, 'TECHNOLOGY SALES & SOURCING', 'THE MATERIALS', 2.4);

      // ---- THE BUILD: integration bench, systems from different makers
      var benchZ = 1.25, by = 0.82, bx0 = -4.7, bx1 = -0.55;
      B(b, bx1 - bx0, 0.08, 0.9, M.graphite, (bx0 + bx1) / 2, by - 0.08, benchZ, 0, 0.02);
      [[bx0 + 0.1, -0.35], [bx0 + 0.1, 0.35], [bx1 - 0.1, -0.35], [bx1 - 0.1, 0.35], [(bx0 + bx1) / 2, -0.35], [(bx0 + bx1) / 2, 0.35]].forEach(function (q) { B(b, 0.06, by - 0.08, 0.06, M.steel, q[0], 0, benchZ + q[1], 0, 0); });
      B(b, bx1 - bx0 - 0.1, 0.02, 0.05, M.steel, (bx0 + bx1) / 2, by, benchZ - 0.2, 0, 0); B(b, bx1 - bx0 - 0.1, 0.02, 0.05, M.steel, (bx0 + bx1) / 2, by, benchZ + 0.2, 0, 0);
      var unit = new THREE.Group(); unit.position.set(-3.55, by + 0.02, benchZ); g.add(unit);

      var sysX = [-0.78, -0.26, 0.26, 0.78], sysTop = 0.1;
      var sb2 = Bin();
      [[-0.9, -0.2], [0.9, -0.2], [-0.9, 0.2], [0.9, 0.2]].forEach(function (q) { sb2.add(cyl(0.045, 0.045, 0.04, 12), M.graphite, [q[0], 0.045, q[1]], [PI / 2, 0, 0]); });
      B(sb2, 2.2, 0.06, 0.62, M.steel, 0, 0.04, 0, 0, 0.01);
      B(sb2, 0.36, 0.36, 0.36, M.concrete, sysX[0], sysTop, 0, 0, 0.03);
      sb2.add(cyl(0.18, 0.18, 0.48, 20), M.steel, [sysX[1], sysTop + 0.24, 0]);
      sb2.add(prism(0.2, 0.32, 6), M.graphite, [sysX[2], sysTop + 0.16, 0]);
      sb2.add(prism(0.23, 0.4, 3, PI / 2), M.paper, [sysX[3], sysTop + 0.2, 0], [0, PI / 6, 0]);
      // ports
      for (i = 0; i < 4; i++) { if (i < 3) B(sb2, 0.05, 0.09, 0.09, M.graphite, sysX[i] + 0.19, sysTop + 0.12, 0, 0, 0); if (i > 0) B(sb2, 0.05, 0.09, 0.09, M.graphite, sysX[i] - 0.19, sysTop + 0.12, 0, 0, 0); }
      sb2.flush(unit);
      var connG = cyl(0.035, 0.035, 1, 10).clone(); connG.rotateZ(PI / 2);
      var conns = IM(connG, M.cyanLine, 3); unit.add(conns);
      var pulse = dot(0.05); unit.add(pulse);
      var upos = [[0.2, 0.7], [0.75, 1.15], [0.25, 1.65]];
      var ulines = upos.map(function (q, k) { var rb2 = ribbon([V(-0.45, 0, benchZ), V(q[0] - 0.05, 0, q[1])], 0.035, M.cyanLine); g.add(rb2.mesh); return rb2; });
      caption(g, b, -2.95, 2.55, 0.1, 'TECHNOLOGY INTEGRATION', 'THE CONNECTIONS', 2.9);

      // ---- the route bends around reality
      var rock = new THREE.IcosahedronGeometry(0.55, 0);
      b.add(rock, M.concrete, [0.6, 0.26, 3.95], [0.3, 0.6, 0.2], [1.0, 0.62, 0.85]);
      b.add(rock, M.concrete, [1.15, 0.15, 3.55], [0.1, 1.2, 0.4], [0.55, 0.45, 0.6]);
      B(b, 0.5, 0.05, 0.05, M.paper, 0.0, 0.0, 3.25, 0.3, 0); // fallen barrier
      B(b, 0.08, 0.38, 0.08, M.graphite, -0.2, 0, 3.15, 0, 0.01);
      var route = ribbon(fillet([[-5, 3.15], [-0.75, 3.15], [-0.35, 4.7], [1.6, 4.7], [2.0, 3.15], [5, 3.15]], 0.6), 0.09, M.cyanLine); g.add(route.mesh);
      var rdot = dot(0.06); rdot.add(floorGlow(0.25)); g.add(rdot);

      b.flush(g);
      finish(g);

      function topAt(p) { var t = base; for (var k = 0; k < NF; k++) t += FH * sm(p, 0.04 + k * 0.09, 0.12 + k * 0.09); return t; }
      function floorK(p, k) { return sm(p, 0.04 + k * 0.09, 0.12 + k * 0.09); }
      var tmp = V(0, 0, 0);
      var crewLevel = [1, 2, 3, 4];
      // lift descent timing (wind-down): lift goes top → ground between 0.8 and 0.94
      var topMax = base + NF * FH;
      function descY(p) { return mix(topMax, base, eio(p, 0.8, 0.94)); }
      function descReach(level) { // p when descending lift reaches y=level (invert eio numerically)
        var lo = 0.8, hi = 0.94; for (var it = 0; it < 24; it++) { var mdd = (lo + hi) / 2; if (descY(mdd) > level) lo = mdd; else hi = mdd; } return (lo + hi) / 2;
      }
      var reach = [0, 0, descReach(base + 3 * FH), descReach(base + 4 * FH)];

      return {
        group: g,
        update: function (time, p, on) {
          var i, k;
          // building
          for (k = 0; k < NF; k++) {
            var fk = floorK(p, k), y0 = base + k * FH;
            for (var c = 0; c < 6; c++) { if (fk > 0.001) setI(cols, k * 6 + c, BX + colXZ[c][0], y0, BZ + colXZ[c][1], 1, (FH - 0.1) * fk, 1); else hideI(cols, k * 6 + c); }
            var sk = sm(fk, 0.75, 1.0);
            if (sk > 0.001) setI(slabs, k, BX, y0 + FH - 0.05, BZ, mix(0.85, 1, sk), sk, mix(0.85, 1, sk)); else hideI(slabs, k);
            var gk = sm(p, 0.14 + k * 0.09, 0.22 + k * 0.09) * (sk > 0 ? 1 : 0);
            var gh = (FH - 0.12) * gk;
            if (gh > 0.002) {
              setI(glass, k * 3, BX, y0, BZ + BD / 2 - 0.02, BW - 0.15, gh, 1);
              setI(glass, k * 3 + 1, BX - BW / 2 + 0.02, y0, BZ, BD - 0.15, gh, 1, 0, PI / 2, 0);
              if (k === 0) hideI(glass, k * 3 + 2); else setI(glass, k * 3 + 2, BX + BW / 2 - 0.02, y0, BZ, BD - 0.15, gh, 1, 0, PI / 2, 0);
            } else { hideI(glass, k * 3); hideI(glass, k * 3 + 1); hideI(glass, k * 3 + 2); }
            // scaffold decks & rails per level
            if (sk > 0.001) { setI(decks, k, (sx0 + sx1) / 2, y0 + FH - 0.04, BZ, sk, 1, sk); setI(rails, k, sx0, y0 + FH + 0.35, BZ, 1, 1, sk); }
            else { hideI(decks, k); hideI(rails, k); }
          }
          var top = topAt(p);
          for (i = 0; i < 6; i++) setI(poles, i, polesXZ[i][0], 0, polesXZ[i][1], 1, top + 0.45, 1);
          // crane lifts a beam to the current top
          var ly = Math.min(7.0, top + 0.75 + 0.12 * Math.sin(time * 0.5));
          load.position.set(hookX, ly, hookZ); load.rotation.y = 0.1 * Math.sin(time * 0.4);
          cable.matrixAutoUpdate = false; cable.matrix.copy(rodM(V(hookX, 7.75, hookZ), V(hookX, ly + 0.06, hookZ)));
          // lift
          var liftY = p < 0.8 ? top - 0.0 : descY(p);
          lift.position.set(LX, liftY, LZ);
          // crew figures
          var onSite = 0;
          for (i = 0; i < 4; i++) {
            var board = eio(p, 0.0 + i * 0.015, 0.035 + i * 0.015);
            var offAt = 0.12 + crewLevel[i] * 0.09 - 0.09 + 0.012; // just after floor (level) completes
            var off = eio(p, offAt, offAt + 0.025);
            var lvlY = base + crewLevel[i] * FH;
            var spot = [LX + 0.18 * ((i % 2) ? 1 : -1), LZ + 0.18 * (i < 2 ? -1 : 1)];
            var deck = [(sx0 + sx1) / 2, BZ + 0.6 - i * 0.4];
            var x = mix(queue[i][0], spot[0], board), z = mix(queue[i][1], spot[1], board), yv = mix(G, liftY + 0.07, board);
            if (off > 0) { x = mix(spot[0], deck[0], off); z = mix(spot[1], deck[1], off); yv = mix(Math.min(liftY, lvlY) + 0.07, lvlY, off); if (off >= 1) yv = lvlY; }
            // wind-down: top two step back on as the lift passes, ride down, step off to ground
            if (i >= 2 && p > reach[i] - 0.004) {
              var back = eio(p, reach[i] - 0.004, reach[i] + 0.012);
              x = mix(deck[0], spot[0], back); z = mix(deck[1], spot[1], back);
              yv = mix(lvlY, liftY + 0.07, back);
              var down = eio(p, 0.945, 0.98);
              if (down > 0) { x = mix(spot[0], queue[i][0] - 0.2, down); z = mix(spot[1], queue[i][1] + 0.3, down); yv = mix(liftY + 0.07, G, down); }
            }
            people.set(i, x, yv, z, off > 0 && off < 1 ? PI / 2 : (board > 0 && board < 1 ? 0.6 : 0.4));
            onSite += Math.max(board, 0) * (i >= 2 ? (1 - eio(p, 0.86, 0.95)) : 1);
          }
          gfill.scale.y = Math.max(1e-4, (onSite / 4) * 2.0);
          // conveyor + crates
          var run = on ? time : 0;
          for (i = 0; i < NCH; i++) { var cu = ((i / NCH) + run * 0.12) % 1; setI(chev, i, 0, 0.006, cu * CL, 1, 1, 1); }
          scan.position.y = 0.3 + 0.03 * Math.sin(time * 6);
          for (i = 0; i < 4; i++) {
            var t0 = 0.08 + i * 0.15, cr = crates[i];
            var onb = eio(p, t0 - 0.05, t0), ride = lin(p, t0, t0 + 0.25);
            var ridE = ride * ride * (3 - 2 * ride);
            if (ride <= 0) {
              tmp.set(mix(stack[i][0], S.x, onb), mix(G, S.y, onb), mix(stack[i][1], S.z, onb));
            } else tmp.copy(S).addScaledVector(dir, CL * ridE);
            cr.position.copy(tmp); cr.rotation.y = cyaw;
            cr.visible = ridE < 0.985;
            if (cr.visible) { setI(crBody, i, tmp.x, tmp.y, tmp.z, 1, 1, 1, 0, cyaw, 0); setI(crBand, i, tmp.x, tmp.y, tmp.z, 1, 1, 1, 0, cyaw, 0); }
            else { setI(crBody, i, 0, -99, 0, 0.0001); setI(crBand, i, 0, -99, 0, 0.0001); }
            var passed = ridE > 0.5 ? eo(ridE, 0.5, 0.6) : 0;
            setI(mticks, i, 0.5, 1.95 - 0.27 - i * 0.27 + 0.0, 0.02, passed * 0.5, passed * 0.5, 0.5);
          }
          // build: connectors snap, pulse runs, unit rolls to users
          for (i = 0; i < 3; i++) {
            var ck = eo(p, 0.2 + i * 0.045, 0.27 + i * 0.045);
            var cx = (sysX[i] + sysX[i + 1]) / 2;
            setI(conns, i, cx, sysTop + 0.165 + (1 - ck) * 0.45, 0, 0.3, 1, 1);
            if (ck <= 0) setI(conns, i, 0, -99, 0, 0.0001);
          }
          var pk = lin(p, 0.36, 0.46);
          var pu = p < 0.46 ? pk : (on ? ((time * 0.45) % 1) : 1);
          pulse.visible = p > 0.36;
          pulse.position.set(mix(sysX[0], sysX[3], pu), sysTop + 0.165, 0);
          var roll = eio(p, 0.58, 0.76);
          unit.position.x = mix(-3.55, -1.75, roll);
          for (i = 0; i < 3; i++) { ulines[i].set(eio(p, 0.76 + i * 0.03, 0.84 + i * 0.03)); people.set(4 + i, upos[i][0], G, upos[i][1], mix(-1.2, -1.75, sm(p, 0.7, 0.8))); }
          // route
          var rk = eio(p, 0.02, 0.4);
          route.set(rk);
          var ru = rk >= 1 ? ((time * 0.12) % 1) : rk;
          route.at(ru, tmp); rdot.position.copy(tmp); rdot.visible = rk > 0.01;
        }
      };
    }

    // ================================================================ 6. ACCEPT (gate 4)
    function accept() {
      rs(606);
      var g = new THREE.Group(), b = Bin();
      pad(b, 10, 9.6);
      // checklist board
      var cx = 1.0, cz = -2.0, bw = 4.6, bh = 3.15, by0 = 0.7;
      var brd = new THREE.Group(); brd.position.set(cx, 0, cz); g.add(brd);
      var bb = Bin();
      B(bb, 0.12, by0 + 0.2, 0.12, M.graphite, -bw / 2 + 0.4, 0, -0.05, 0, 0.02); B(bb, 0.12, by0 + 0.2, 0.12, M.graphite, bw / 2 - 0.4, 0, -0.05, 0, 0.02);
      B(bb, bw, bh, 0.1, M.graphite, 0, by0, -0.03, 0, 0.03);
      B(bb, bw - 0.14, bh - 0.14, 0.01, M.paper, 0, by0 + 0.07, 0.025, 0, 0);
      B(bb, 0.4, 0.035, 0.01, M.cyanLine, -bw / 2 + 0.45, by0 + bh - 0.22, 0.03, 0, 0);
      var crit = ['ALL STAFF SIGN IN WITH ONE ACCOUNT', 'RECORDS MIGRATED AND RECONCILED', 'REPORTS MATCH THE SOURCE DATA', 'PAGES LOAD IN UNDER 2 SECONDS', 'SUPPORT TEAM TRAINED AND READY'];
      var rowY = [];
      for (var i = 0; i < 5; i++) {
        var ry = by0 + bh - 0.85 - i * 0.44; rowY.push(ry);
        var s = 0.3, t = 0.03, bx = -bw / 2 + 0.5;
        B(bb, s, t, 0.012, M.graphite, bx, ry - s / 2, 0.03, 0, 0); B(bb, s, t, 0.012, M.graphite, bx, ry + s / 2 - t, 0.03, 0, 0);
        B(bb, t, s, 0.012, M.graphite, bx - s / 2 + t / 2, ry - s / 2, 0.03, 0, 0); B(bb, t, s, 0.012, M.graphite, bx + s / 2 - t / 2, ry - s / 2, 0.03, 0, 0);
        if (i < 4) B(bb, bw - 0.6, 0.006, 0.01, M.concrete, 0.1, ry - 0.23, 0.03, 0, 0);
      }
      bb.flush(brd);
      put(brd, L('ACCEPTANCE CRITERIA', 3.0, 0.36, { color: INK }), -0.55, by0 + bh - 0.38, 0.035);
      var ex = L('EXAMPLE', 0.9, 0.2, { mono: true, color: PAPER, bg: '#1a1f27', align: 'center' }); put(brd, ex, bw / 2 - 0.65, by0 + bh - 0.36, 0.035);
      for (i = 0; i < 5; i++) put(brd, L(crit[i], 3.6, 0.24, { mono: true, color: INK }), 0.27, rowY[i], 0.035);
      var ticks = IM(tickGeo(), M.cyanLine, 5); brd.add(ticks);
      var counters = [];
      for (i = 0; i <= 5; i++) { var cl = L(i + ' / 5 PASSED', 1.4, 0.2, { mono: true, color: i === 5 ? '#0090c0' : MUTED, align: 'left' }); put(brd, cl, -bw / 2 + 1.05, by0 + 0.24, 0.035); cl.visible = false; counters.push(cl); }
      var lead = figure(1, true); lead.position.set(cx - bw / 2 - 0.35, 0, cz + 0.9); lead.rotation.y = 0.5; g.add(lead);

      // test rig: bench, device under test, gantry with scanning probe
      var rx = -2.9, rz = 0.3;
      var rig = new THREE.Group(); rig.position.set(rx, 0, rz); rig.rotation.y = 0.3; g.add(rig);
      var rb = Bin();
      B(rb, 2.4, 0.08, 1.0, M.graphite, 0, 0.82, 0, 0, 0.02);
      [[-1.1, -0.42], [1.1, -0.42], [-1.1, 0.42], [1.1, 0.42]].forEach(function (q) { B(rb, 0.07, 0.82, 0.07, M.steel, q[0], 0, q[1], 0, 0); });
      B(rb, 1.3, 0.5, 0.62, M.concrete, -0.15, 0.9, 0, 0, 0.03);
      for (i = 0; i < 4; i++) B(rb, 1.0, 0.03, 0.01, M.graphite, -0.15, 1.0 + i * 0.1, 0.315, 0, 0);
      for (i = 0; i < 5; i++) B(rb, 0.05, 0.05, 0.01, M.steel, -0.65 + i * 0.25, 1.33, 0.315, 0, 0);
      // gantry
      B(rb, 0.07, 1.25, 0.07, M.steel, -1.05, 0.9, -0.4, 0, 0); B(rb, 0.07, 1.25, 0.07, M.steel, 0.75, 0.9, -0.4, 0, 0);
      B(rb, 1.9, 0.09, 0.09, M.graphite, -0.15, 2.15, -0.4, 0, 0.01);
      // instrument box
      B(rb, 0.5, 0.42, 0.4, M.graphite, 0.85, 0.9, 0.1, 0, 0.03);
      B(rb, 0.34, 0.2, 0.01, M.steel, 0.85, 1.05, 0.305, 0, 0);
      rb.flush(rig);
      var probe = new THREE.Group(); rig.add(probe);
      var pbn = Bin(); B(pbn, 0.16, 0.22, 0.16, M.graphite, 0, -0.18, 0, 0, 0.02); R(pbn, V(0, -0.18, 0), V(0, -0.5, 0.35), 0.02, M.steel); pbn.flush(probe);
      var beamMat = fade(M.cyanLine);
      var beam = mesh(cbox(0.012, 0.25, 0.012, 0), beamMat, 0, -0.625, 0.35); probe.add(beam);
      var spot = floorGlow(0.12); spot.position.set(0, -0.745, 0.35); probe.add(spot);
      // evidence cable rig → board, with a pulse per tick
      var cab = tubeR([V(rx + 0.9, 0.95, rz + 0.3), V(rx + 1.6, G + 0.02, rz + 0.4), V(-0.2, G + 0.02, -1.4), V(cx - bw / 2 + 0.4, 0.4, cz - 0.05)], 0.02, M.cyanLine, 60);
      g.add(cab.mesh);
      var cdot = dot(0.05); g.add(cdot);

      // sign-off desk
      var desk = new THREE.Group(); desk.position.set(3.2, 0, 1.75); desk.rotation.y = -0.35; g.add(desk);
      var db = Bin();
      B(db, 1.5, 0.06, 0.9, M.graphite, 0, 0.92, 0, 0, 0.02);
      B(db, 0.08, 0.92, 0.08, M.steel, -0.65, 0, -0.35, 0, 0); B(db, 0.08, 0.92, 0.08, M.steel, 0.65, 0, -0.35, 0, 0);
      B(db, 0.08, 0.92, 0.08, M.steel, -0.65, 0, 0.35, 0, 0); B(db, 0.08, 0.92, 0.08, M.steel, 0.65, 0, 0.35, 0, 0);
      db.flush(desk);
      var sheet = new THREE.Group(); sheet.position.set(0, 1.02, 0.1); sheet.rotation.x = -0.5; sheet.scale.setScalar(1.15); desk.add(sheet);
      var shb = Bin(); B(shb, 1.2, 0.85, 0.01, M.paper, 0, -0.42, 0, 0, 0); B(shb, 0.8, 0.01, 0.01, M.graphite, 0.1, -0.2, 0.008, 0, 0);
      for (i = 0; i < 3; i++) B(shb, 0.9 - i * 0.15, 0.02, 0.008, M.concrete, -0.05 - i * 0.07, 0.15 - i * 0.08, 0.008, 0, 0);
      shb.flush(sheet);
      put(sheet, L('SIGN-OFF', 1.0, 0.2, { color: INK }), 0, 0.3, 0.012);
      // signature stroke
      var sig = [];
      for (i = 0; i <= 30; i++) { var u = i / 30; sig.push(V(-0.28 + u * 0.75, 0, -(-0.12 + 0.06 * Math.sin(u * 15) * (1 - u * 0.6) + u * 0.04))); }
      var sigR = ribbon(sig, 0.018, M.cyanLine, 0); sigR.mesh.rotation.x = PI / 2; sigR.mesh.position.z = 0.012; sheet.add(sigR.mesh);
      var pen = new THREE.Group(); sheet.add(pen);
      var pnGeo = cyl(0.022, 0.006, 0.5, 10).clone(); pnGeo.translate(0, 0.25, 0);
      var pnb = Bin(); pnb.add(pnGeo, M.graphite, [0, 0, 0], [0.9, 0, -0.35]); pnb.flush(pen);
      var imp = imprint('ACCEPTED', 0.62, 0.2); imp.group.position.set(0.25, -0.1, 0.015); imp.group.rotation.z = -0.12; sheet.add(imp.group);
      var client = figure(1, false); client.position.set(3.55, 0, 0.95); client.rotation.y = -0.35; g.add(client);
      caption(g, b, -1.7, 3.85, 0.06, 'STAGE 04 / 05 · TEST & ACCEPT', 'DONE MEANS ACCEPTED. IN WRITING.', 3.6);

      b.flush(g);
      finish(g);
      var T0 = 0.1, DT = 0.065;
      return {
        group: g,
        update: function (time, p, on) {
          var n = 0, i;
          for (i = 0; i < 5; i++) {
            var k = eo(p, T0 + i * DT + 0.03, T0 + i * DT + 0.06);
            if (k > 0.5) n++;
            setI(ticks, i, -bw / 2 + 0.5, rowY[i], 0.04, k * 1.15, k * 1.15, 1);
          }
          for (i = 0; i <= 5; i++) counters[i].visible = (i === n);
          // probe scans during each test
          var active = c01((p - T0) / (DT * 5));
          var testing = p > T0 && p < T0 + DT * 5;
          var scanning = p > T0 && p < 0.64;
          var local = testing ? ((p - T0) / DT) % 1 : 0.5 + 0.5 * Math.sin(time * 1.4);
          probe.position.set(mix(-0.75, 0.45, scanning ? local : 0), 2.15, -0.4);
          beam.visible = spot.visible = scanning;
          beamMat.opacity = 0.6 + 0.4 * Math.sin(time * 20);
          cab.set(eo(p, 0.02, 0.1));
          var cu = testing ? sm(local, 0.2, 0.75) : (p > T0 + DT * 5 && on ? (time * 0.3) % 1 : 0);
          cdot.visible = p > T0 && cu > 0;
          cab.at(cu, cdot.position);
          // signature + stamp
          var sk = eio(p, 0.45, 0.55);
          sigR.set(sk);
          var hv = sm(p, 0.42, 0.45) * (1 - sm(p, 0.55, 0.6));
          var tip = sigR.at(sk, V(0, 0, 0));
          pen.position.set(tip.x, -tip.z, 0.014 + (1 - hv) * 0.3);
          pen.visible = hv > 0.02;
          imp.set(eo(p, 0.56, 0.62));
        }
      };
    }

    // ================================================================ 7. TRANSITION (gate 5)
    function transition() {
      rs(707);
      var g = new THREE.Group(), b = Bin();
      pad(b, 10, 9.6);
      var BX = -0.6, BZ = -2.3, BW = 4.6, BD = 3.0, POD = 1.25, FH = 0.88, NF = 6;
      // podium (glass lobby) + canopy
      B(b, BW + 0.4, 0.12, BD + 0.4, M.concrete, BX, 0, BZ, 0, 0.02);
      B(b, BW - 0.3, POD - 0.12, BD - 0.3, M.graphite, BX, 0.12, BZ, 0, 0.01);
      B(b, BW - 0.25, POD - 0.2, 0.02, M.glass, BX, 0.14, BZ + BD / 2 - 0.12, 0, 0);
      for (var i = 0; i < 7; i++) B(b, 0.06, POD - 0.12, 0.06, M.steel, BX - BW / 2 + 0.18 + i * (BW - 0.36) / 6, 0.12, BZ + BD / 2 - 0.1, 0, 0);
      B(b, 2.2, 0.08, 0.9, M.graphite, BX + 0.9, POD - 0.05, BZ + BD / 2 + 0.3, 0, 0.01);
      var lobbyMat = fade(M.window); lobbyMat.opacity = 0.0;
      var lobby = mesh(new THREE.PlaneGeometry(BW - 0.4, POD - 0.25), lobbyMat, BX, 0.14 + (POD - 0.25) / 2, BZ + BD / 2 - 0.14); g.add(lobby);
      // tower body
      var H = NF * FH;
      B(b, BW, H, BD, M.graphite, BX, POD, BZ, 0, 0.03);
      B(b, BW + 0.1, 0.12, BD + 0.1, M.graphite, BX, POD + H, BZ, 0, 0.02);
      B(b, 1.4, 0.45, 1.0, M.steel, BX - 0.8, POD + H + 0.12, BZ - 0.3, 0, 0.03);
      B(b, 0.8, 0.3, 0.7, M.steel, BX + 1.1, POD + H + 0.12, BZ - 0.5, 0, 0.03);
      for (i = 0; i < NF; i++) B(b, BW + 0.06, 0.05, BD + 0.06, M.steel, BX, POD + i * FH, BZ, 0, 0);
      // windows (instanced, coloured per instance)
      var cols = 7, sideCols = 4, N = NF * (cols + sideCols * 2);
      var wmat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
      var wins = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.42, FH * 0.6), wmat, N); wins.frustumCulled = false; g.add(wins);
      var thr = [], idx = 0, off = new THREE.Color('#0d1219'), on = new THREE.Color('#ffb45c'), col = new THREE.Color();
      for (var r = 0; r < NF; r++) {
        var wy = POD + r * FH + FH * 0.52;
        for (var c = 0; c < cols; c++) { setI(wins, idx, BX - BW / 2 + 0.42 + c * (BW - 0.84) / (cols - 1), wy, BZ + BD / 2 + 0.006, 1, 1, 1); thr.push(rnd() < 0.1 ? 9 : 0.43 + r * 0.012 + rnd() * 0.12); idx++; }
        for (c = 0; c < sideCols; c++) { setI(wins, idx, BX + BW / 2 + 0.006, wy, BZ - BD / 2 + 0.45 + c * (BD - 0.9) / (sideCols - 1), 1, 1, 1, 0, PI / 2, 0); thr.push(rnd() < 0.1 ? 9 : 0.45 + r * 0.012 + rnd() * 0.12); idx++; }
        for (c = 0; c < sideCols; c++) { setI(wins, idx, BX - BW / 2 - 0.006, wy, BZ - BD / 2 + 0.45 + c * (BD - 0.9) / (sideCols - 1), 1, 1, 1, 0, -PI / 2, 0); thr.push(rnd() < 0.1 ? 9 : 0.45 + r * 0.012 + rnd() * 0.12); idx++; }
      }
      for (i = 0; i < N; i++) wins.setColorAt(i, off);
      // vertical fins on the front
      var fstep = (BW - 0.84) / (cols - 1);
      for (i = 0; i <= cols; i++) B(b, 0.05, H, 0.12, M.steel, BX - BW / 2 + 0.42 - fstep / 2 + i * fstep, POD, BZ + BD / 2 + 0.04, 0, 0);
      // warm spill on the ground
      var spillMat = glowM().clone(); spillMat.color = new THREE.Color('#ff9a3c'); spillMat.opacity = 0;
      var spill = floorGlow(1, spillMat); spill.scale.set(3.2, 1.2, 1); spill.position.set(BX, G + 0.005, BZ + BD / 2 + 0.8); g.add(spill);
      // keys + runbook on a plinth
      var px = 3.0, pz = 1.7;
      var pl = new THREE.Group(); pl.position.set(px, 0, pz); pl.rotation.y = -0.3; g.add(pl);
      var plb = Bin();
      B(plb, 1.3, 1.0, 1.0, M.concrete, 0, 0, 0, 0, 0.04);
      B(plb, 1.4, 0.05, 1.1, M.graphite, 0, 1.0, 0, 0, 0.01);
      plb.flush(pl);
      var edgeMat = fade(M.cyanLine); edgeMat.opacity = 0;
      var eb = Bin(); B(eb, 1.42, 0.02, 0.02, edgeMat, 0, 1.04, 0.55, 0, 0); B(eb, 1.42, 0.02, 0.02, edgeMat, 0, 1.04, -0.55, 0, 0); B(eb, 0.02, 0.02, 1.1, edgeMat, 0.7, 1.04, 0, 0, 0); B(eb, 0.02, 0.02, 1.1, edgeMat, -0.7, 1.04, 0, 0, 0); eb.flush(pl);
      put(pl, L('KEYS · RUNBOOK · HANDOVER', 1.2, 0.13, { mono: true, color: INK, align: 'center' }), 0, 0.82, 0.505);
      var book = new THREE.Group(); book.position.set(-0.2, 1.06, 0.05); book.rotation.x = -0.9; pl.add(book);
      var bkb = Bin();
      B(bkb, 0.62, 0.8, 0.07, M.graphite, 0, 0, 0, 0, 0.012);
      B(bkb, 0.58, 0.76, 0.05, M.paper, 0.01, 0.02, 0.0, 0, 0.004);
      B(bkb, 0.62, 0.8, 0.012, M.graphite, 0, 0, 0.04, 0, 0.004);
      B(bkb, 0.1, 0.25, 0.1, M.steel, 0, -0.05, -0.12, 0, 0.01);
      bkb.flush(book);
      put(book, L('RUNBOOK', 0.5, 0.15, { color: PAPER, align: 'center' }), 0, 0.55, 0.05);
      var keys = new THREE.Group(); keys.position.set(0.36, 1.06, 0.1); keys.scale.setScalar(1.7); pl.add(keys);
      var kb = Bin();
      kb.add(new THREE.TorusGeometry(0.075, 0.012, 8, 24), M.steel, [0, 0.012, 0], [PI / 2, 0, 0]);
      for (i = 0; i < 2; i++) {
        var a = -0.5 + i * 1.0;
        kb.add(new THREE.TorusGeometry(0.04, 0.012, 8, 18), M.steel, [Math.cos(a) * 0.13, 0.012, Math.sin(a) * 0.13], [PI / 2, 0, 0]);
        R(kb, V(Math.cos(a) * 0.17, 0.012, Math.sin(a) * 0.17), V(Math.cos(a) * 0.36, 0.012, Math.sin(a) * 0.36), 0.012, M.steel);
        B(kb, 0.04, 0.01, 0.05, M.steel, Math.cos(a) * 0.32, 0.005, Math.sin(a) * 0.32 + 0.03, -a, 0);
      }
      kb.flush(keys);
      var tag = mesh(cbox(0.09, 0.012, 0.16, 0.003), M.cyanLine, -0.07, 0.012, 0.12, 0, 0.4, 0); keys.add(tag);
      // floor line from plinth to door
      var hand = ribbon(fillet([[px - 0.75, pz], [BX + 0.9, pz], [BX + 0.9, BZ + BD / 2 + 0.75]], 0.5), 0.08, M.cyanLine); g.add(hand.mesh);
      // trained team at the door + the lead at the plinth
      var team = crowd(5, 0.5, 1); team.add(g);
      [[BX + 0.55, BZ + BD / 2 + 0.85, -0.6], [BX - 0.2, BZ + BD / 2 + 0.75, 0.2], [BX - 0.7, BZ + BD / 2 + 1.0, 0.5], [BX - 1.2, BZ + BD / 2 + 0.7, 0.4], [BX + 1.6, BZ + BD / 2 + 1.6, -0.3]]
        .forEach(function (q, k) { team.set(k, q[0], G, q[1], q[2]); });
      tree(b, -3.9, 0.9, 1.0); tree(b, -4.3, -0.8, 0.8); tree(b, 4.2, -2.6, 1.0);
      caption(g, b, -2.95, 3.9, 0.1, 'STAGE 05 / 05 · HAND OVER', 'A SYSTEM YOUR TEAM CAN RUN', 3.4);

      b.flush(g);
      finish(g);
      var lastP = -1;
      return {
        group: g,
        update: function (time, p, on_) {
          if (p !== lastP) {
            var litN = 0;
            for (var i = 0; i < N; i++) {
              var k = sm(p, thr[i], thr[i] + 0.06); litN += k;
              col.copy(off).lerp(on, k); wins.setColorAt(i, col);
            }
            wins.instanceColor.needsUpdate = true;
            var lf = litN / N;
            lobbyMat.opacity = 0.75 * sm(p, 0.42, 0.5);
            spillMat.opacity = 0.16 * Math.max(lf * 1.2, sm(p, 0.42, 0.5) * 0.4);
            edgeMat.opacity = sm(p, 0.25, 0.35);
            hand.set(eio(p, 0.15, 0.4));
            lastP = p;
          }
          tag.rotation.y = 0.4 + 0.03 * Math.sin(time * 1.2);
        }
      };
    }

    // ================================================================ 8. SERVE (public + private sector)
    function serve() {
      rs(808);
      var g = new THREE.Group(), b = Bin();
      pad(b, 10, 9.6);
      // identical entrance module (same promise): door + 3 steps + warm glow
      var doorMats = [];
      function entrance(x, zDoor, zSteps) {
        for (var s = 0; s < 3; s++) { var d = 0.9 - s * 0.3; B(b, 2.2, 0.15 * (s + 1), d, M.concrete, x, 0, zSteps + d / 2, 0, 0.01); }
        B(b, 1.3, 2.25, 0.12, M.graphite, x, 0.45, zDoor - 0.06, 0, 0.02);
        var dm = fade(M.window); dm.opacity = 0.2; doorMats.push(dm);
        g.add(mesh(new THREE.PlaneGeometry(1.0, 2.0), dm, x, 0.45 + 1.0, zDoor + 0.005));
      }
      // civic building (left): podium, portico of six columns, entablature
      var cx = -2.55, cz = -2.4;
      B(b, 4.6, 0.45, 3.1, M.concrete, cx, 0, cz - 0.05, 0, 0.02);
      B(b, 4.4, 3.4, 2.4, M.concrete, cx, 0.45, cz - 0.4, 0, 0.03);
      for (var i = 0; i < 6; i++) b.add(cyl(0.14, 0.16, 2.6, 18), M.paper, [cx - 1.95 + i * 0.78, 0.45 + 1.3, cz + 1.2]);
      B(b, 4.6, 0.8, 0.6, M.paper, cx, 3.05, cz + 1.15, 0, 0.02);
      B(b, 4.75, 0.12, 3.15, M.concrete, cx, 3.85, cz - 0.08, 0, 0.02);
      B(b, 2.4, 0.55, 1.6, M.concrete, cx, 3.97, cz - 0.5, 0, 0.03);
      entrance(cx, cz + 0.8, cz + 1.5);
      put(g, L('PUBLIC SECTOR', 3.8, 0.42, { color: INK, align: 'center' }), cx, 3.6, cz + 1.456);
      put(g, L('AGENCIES · CITIES · COUNTIES · SCHOOLS', 3.6, 0.16, { mono: true, color: MUTED, align: 'center' }), cx, 3.25, cz + 1.456);
      // office tower (right): same steps, same door
      var ox = 2.6, oz = -2.6;
      B(b, 3.4, 0.45, 2.8, M.concrete, ox, 0, oz, 0, 0.02);
      B(b, 3.0, 6.1, 2.4, M.graphite, ox, 0.45, oz - 0.2, 0, 0.03);
      B(b, 3.1, 0.12, 2.5, M.steel, ox, 6.55, oz - 0.2, 0, 0.02);
      for (i = 0; i < 7; i++) B(b, 0.06, 3.75, 0.16, M.steel, ox - 1.35 + i * 0.45, 2.75, oz + 1.05, 0, 0);
      B(b, 3.2, 0.12, 1.2, M.graphite, ox, 2.45, oz + 1.4, 0, 0.02);
      B(b, 3.2, 0.62, 0.08, M.graphite, ox, 1.95, oz + 2.0, 0, 0.01);
      entrance(ox, oz + 1.0, oz + 1.4);
      put(g, L('PRIVATE SECTOR', 2.9, 0.36, { color: PAPER, align: 'center' }), ox, 2.36, oz + 2.045);
      put(g, L('MID-SIZE · ENTERPRISE · ANY INDUSTRY', 2.9, 0.14, { mono: true, color: '#a0aec0', align: 'center' }), ox, 2.06, oz + 2.045);
      // windows: civic tall windows + tower grid, instanced, light up together
      var N = 4 + 6 * 8, wmat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
      var wins = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), wmat, N); wins.frustumCulled = false; g.add(wins);
      var idx = 0, thr = [];
      [-1.6, -0.85, 0.85, 1.6].forEach(function (dx) { setI(wins, idx++, cx + dx, 1.75, cz + 0.805, 0.42, 1.7, 1); thr.push(0.25 + rnd() * 0.2); });
      for (var r = 0; r < 8; r++) for (var c = 0; c < 6; c++) { setI(wins, idx++, ox - 1.125 + c * 0.45, 3.1 + r * 0.43, oz + 1.006, 0.32, 0.28, 1); thr.push(rnd() < 0.15 ? 9 : 0.22 + rnd() * 0.3); }
      var offC = new THREE.Color('#0d1219'), onC = new THREE.Color('#ffb45c'), col = new THREE.Color();
      // Y route: one line, two doors
      var paths = [[[0, 5.0], [0, 2.2], [cx, 2.2], [cx, cz + 2.45]], [[0, 5.0], [0, 2.2], [ox, 2.2], [ox, oz + 2.35]]];
      var rl = paths.map(function (pp) { var r2 = ribbon(fillet(pp, 0.5), 0.08, M.cyanLine); g.add(r2.mesh); var d = dot(0.05); d.add(floorGlow(0.22)); g.add(d); return { r: r2, d: d }; });
      tree(b, -4.6, 1.3, 0.7); tree(b, -0.6, 0.0, 0.6); tree(b, 4.6, 1.6, 0.7);
      // small people at both doors
      var folk = crowd(6, 0.55, 0); folk.add(g);
      [[cx - 0.75, cz + 2.75, 0.3], [cx + 0.8, cz + 3.0, -0.4], [cx + 0.2, cz + 1.7, 0.1], [ox - 0.75, oz + 2.75, 0.4], [ox + 0.8, oz + 2.95, -0.2], [ox + 0.3, oz + 1.6, 0.2]].forEach(function (q, k) { folk.set(k, q[0], q[1] === cz + 1.7 || q[1] === oz + 1.6 ? 0.45 : G, q[1], q[2]); });

      b.flush(g);
      finish(g);
      var tmp = V(0, 0, 0);
      return {
        group: g,
        update: function (time, p, on) {
          for (var i = 0; i < N; i++) { col.copy(offC).lerp(onC, sm(p, thr[i], thr[i] + 0.06)); wins.setColorAt(i, col); }
          wins.instanceColor.needsUpdate = true;
          for (i = 0; i < 2; i++) {
            var k = eio(p, 0.08, 0.38); rl[i].r.set(k);
            var u = k >= 1 ? ((time * 0.2) % 1) : k;
            rl[i].r.at(u, tmp); rl[i].d.position.copy(tmp); rl[i].d.visible = k > 0.01;
            doorMats[i].opacity = 0.2 + 0.7 * sm(p, 0.3, 0.42);
          }
        }
      };
    }

    // ================================================================ 9. NEXT LOT
    function nextlot() {
      rs(909);
      var g = new THREE.Group(), b = Bin();
      pad(b, 10, 9.6);
      var i;
      // four grey corner stakes, no string yet
      var corners = [[-3.2, 1.2], [1.8, 1.2], [1.8, -3.0], [-3.2, -3.0]];
      corners.forEach(function (c) { B(b, 0.07, 0.95, 0.07, M.paper, c[0], 0, c[1], 0, 0.01); B(b, 0.08, 0.06, 0.08, M.graphite, c[0], 0.85, c[1], 0, 0); });
      // the lot's edges, unmarked yet: faint dashes
      for (i = 0; i < 4; i++) {
        var a = corners[i], e = corners[(i + 1) % 4], len = Math.hypot(e[0] - a[0], e[1] - a[1]), n = Math.floor(len / 0.4);
        for (var k = 0; k < n; k++) { var u = (k + 0.25) / n; B(b, Math.abs(e[0] - a[0]) > 0.1 ? 0.18 : 0.04, 0.004, Math.abs(e[1] - a[1]) > 0.1 ? 0.18 : 0.04, M.graphite, mix(a[0], e[0], u), G, mix(a[1], e[1], u), 0, 0); }
      }
      // the cyan stake
      var sx = -0.7, sz = -0.9;
      var stake = new THREE.Group(); g.add(stake);
      var stb = Bin();
      B(stb, 0.09, 1.8, 0.09, M.cyanLine, 0, 0, 0, 0, 0.01);
      stb.add(new THREE.ConeGeometry(0.065, 0.2, 4), M.cyanLine, [0, -0.1, 0], [PI, PI / 4, 0]);
      stb.flush(stake);
      var flag = mesh(new THREE.PlaneGeometry(0.42, 0.22), M.cyanLine, 0.23, 1.62, 0); flag.material = M.cyanLine.clone(); flag.material.side = THREE.DoubleSide; stake.add(flag);
      var halo = mesh(sph(0.08, 12, 8), glowM(), 0, 1.85, 0); stake.add(halo);
      var gl = floorGlow(0.7); gl.position.set(sx, G + 0.004, sz); g.add(gl);
      var ringMats = [glowM().clone(), glowM().clone()];
      var rings = ringMats.map(function (m) { var rg = new THREE.Mesh(new THREE.RingGeometry(0.94, 1.0, 64), m); rg.rotation.x = -PI / 2; rg.position.set(sx, G + 0.006, sz); g.add(rg); return rg; });
      // string from the stake begins to run toward the first corner
      var str = strand(V(sx, 0.9, sz), V(corners[1][0], 0.9, corners[1][1]), 0.012, M.cyanLine); g.add(str.mesh);
      // blank sign: YOUR PROJECT + empty delivery record
      var sg = new THREE.Group(); sg.position.set(3.0, 0, -1.4); sg.rotation.y = -0.32; g.add(sg);
      var sgb = Bin();
      B(sgb, 0.1, 1.6, 0.1, M.graphite, -1.25, 0, -0.06, 0, 0.02); B(sgb, 0.1, 1.6, 0.1, M.graphite, 1.25, 0, -0.06, 0, 0.02);
      B(sgb, 3.1, 1.9, 0.1, M.graphite, 0, 1.25, -0.03, 0, 0.03);
      B(sgb, 2.96, 1.76, 0.01, M.paper, 0, 1.32, 0.025, 0, 0);
      B(sgb, 0.4, 0.035, 0.01, M.cyanLine, -1.1, 2.82, 0.035, 0, 0);
      for (i = 0; i < 5; i++) {
        var bx = -1.0 + i * 0.5, s = 0.26, t = 0.025, y0 = 1.62;
        B(sgb, s, t, 0.01, M.graphite, bx, y0, 0.032, 0, 0); B(sgb, s, t, 0.01, M.graphite, bx, y0 + s - t, 0.032, 0, 0);
        B(sgb, t, s, 0.01, M.graphite, bx - s / 2 + t / 2, y0, 0.032, 0, 0); B(sgb, t, s, 0.01, M.graphite, bx + s / 2 - t / 2, y0, 0.032, 0, 0);
      }
      sgb.flush(sg);
      put(sg, L('NEXT SITE', 1.2, 0.16, { mono: true, color: MUTED }), -0.6, 2.72, 0.035);
      put(sg, L('YOUR PROJECT', 2.7, 0.62, { color: INK }), 0, 2.3, 0.035);
      for (i = 0; i < 5; i++) put(sg, L('0' + (i + 1), 0.4, 0.14, { mono: true, color: MUTED, align: 'center' }), -1.0 + i * 0.5, 1.47, 0.035);
      put(sg, L('DELIVERY RECORD · NOT STARTED', 2.6, 0.14, { mono: true, color: MUTED, align: 'center' }), 0, 1.47 - 0.2, 0.035);

      b.flush(g);
      finish(g);
      return {
        group: g,
        update: function (time, p, on) {
          var k = eo(p, 0.0, 0.3);
          stake.position.set(sx, mix(-1.8, G + 0.0, k), sz);
          var puls = 0.5 + 0.5 * Math.sin(time * 2.2);
          halo.scale.setScalar(1.6 + puls * 0.6);
          gl.scale.setScalar(k * (0.85 + 0.15 * puls));
          for (var i = 0; i < 2; i++) {
            var u = ((time * 0.35) + i * 0.5) % 1;
            rings[i].scale.setScalar(0.2 + u * 1.6); ringMats[i].opacity = 0.35 * (1 - u) * k;
          }
          flag.rotation.y = 0.25 * Math.sin(time * 1.7);
          str.set(eio(p, 0.55, 0.85));
        }
      };
    }

    return { office: office, gap: gap, mobilize: mobilize, plan: plan, execute: execute, accept: accept, transition: transition, serve: serve, nextlot: nextlot };
  };
})();
