// "Shipyard" told in the Blueprint Build style. Classic script: needs THREE, K (lib/stage.js) and STROKEFONT.
{
  // ================================================================ content (change this block for a new take)
  const TITLE = ['SHIPYARD', 'SELF-HOSTED PAAS'];
  const BLOCK = ['DRG  SY-001', 'SCALE 1:500'];

  // Word times from promo/out/words.json (faster-whisper on the Chatterbox take). Every move below reads these.
  const W = {
    side: 1.74, never: 3.60,
    drew: 5.62, code: 6.84, live: 8.04, out: 8.66,
    push: 10.26, reads: 11.64, builds: 12.26, launches: 12.94, address: 13.80, eight: 14.70,
    visitors: 16.68, sleep: 18.24, no: 18.78, visitor: 20.30, wakes: 20.62, under: 21.12,
    breaks: 23.22, ai: 24.06, bug: 26.08, fixes: 26.60, one: 27.18, click: 27.34,
    yourSide: 28.28, laptop: 29.68, every: 30.58, liveEnd: 31.20,
  };
  const DURATION = 32.7;   // last word ends 31.66, plus about a second on the result

  // BEATS: one per idea. start/end are the spoken line; `show` is what the picture does.
  const BEATS = [
    { id: 'hook', start: 0.35, end: 4.25, say: 'Every developer has a graveyard of side projects. Built on a weekend... and never shipped.',
      show: 'Top view of the sheet: three unfinished, dashed hull sketches. SIDE PROJECTS is lettered as it is said; NEVER SHIPPED is stamped across them on "never".' },
    { id: 'idea', start: 5.05, end: 9.41, say: 'So I drew a shipyard. Code goes in one end, and a live app comes out the other.',
      show: 'The pen plots the yard: quay, water, build shed, crane, piers, lamps. The camera tips over and the yard rises out of its plan. CODE IN on "code"; one ship is drawn and rises with LIVE APP OUT on "live app", its lamp on "out".' },
    { id: 'deploy', start: 10.11, end: 15.63, say: 'You push your code. Shipyard reads it, builds it, and launches it at its own address, in about eight seconds.',
      show: 'A code crate pops onto the rails on "push" and rolls into the shed; a build bar fills on the shed wall; on "launches" a ship rises at berth 1; its lamp lights on "address"; note 1 OWN URL / LIVE IN 8 S, the 8 on "eight".' },
    { id: 'sleep', start: 16.43, end: 21.93, say: 'No visitors? The app goes to sleep and uses no memory at all. The next visitor wakes it in under a second.',
      show: 'Camera moves to berth 2. On "sleep" its lamp goes out and the ship sinks back into its flat plan: note 2 SLEEPS AT 0 MB. A dinghy (the visitor) glides in; on "wakes" the ship springs back up and the lamp relights: WAKES IN 0.8 S.' },
    { id: 'heal', start: 22.73, end: 27.73, say: 'And when a build breaks, AI reads the logs and your code, finds the bug, and fixes it in one click.',
      show: 'Camera moves to berth 3. A third ship rises but its cabin is knocked askew on "breaks"; a revision cloud and warning mark circle it. Note 3 AI FIX peels off on "AI", its leader lands on the cabin on "bug", the cabin snaps back on "fixes", lamp on "click": ONE CLICK.' },
    { id: 'result', start: 28.63, end: 31.66, say: 'Your side projects. One laptop. Every one of them, live.',
      show: 'Camera pulls back over the whole yard. On "laptop" the hatched section plane climbs and leaves real material; 1 LAPTOP. On "live" all three lamps flare: ALL LIVE. Hold on the lit, solid yard.' },
  ];

  // Times of every move, derived from the words above.
  const per = 0.034;                                         // seconds per plotted letter
  const T = {
    hookLabel: W.side - 0.12, stamp: W.never - 0.05,
    draw: { quay: [W.drew - 0.4, W.drew + 0.75], shed: [W.drew - 0.2, W.drew + 0.55], crane: [W.drew + 0.2, W.drew + 0.9], piers: [W.drew + 0.35, W.drew + 1.05], lamps: [W.drew + 0.6, W.drew + 1.15] },
    lift: { shed: 6.85, crane: 7.0, piers: 7.12, lamps: 7.25 }, liftDur: 0.9,
    codeIn: W.code - 0.12, liveOut: W.live - 0.12,
    ship2Draw: [W.live - 0.55, W.live - 0.05], ship2Lift: W.live - 0.05, lamp2On: W.out,
    crate: { pop: W.push - 0.12, move: [W.push + 0.05, W.reads - 0.25], gone: W.launches - 0.2 },
    build: [W.reads - 0.05, W.launches - 0.12],
    ship1Draw: [W.launches - 0.3, W.launches + 0.3], ship1Lift: W.launches, lamp1On: W.address,
    note1: W.launches + 0.15,
    sleep: W.sleep, sleepDur: 0.75, note2: W.sleep - 0.3,
    dinghy: [W.visitor - 0.55, W.wakes], wake: W.wakes,
    ship3Draw: [22.55, 23.0], ship3Lift: 22.75, brk: W.breaks,
    note3: W.ai - 0.1, mark3: W.bug - 0.3, fix: W.fixes, lamp3On: W.click,
    fill: [W.laptop, W.every + 0.45], note4: W.laptop - 0.15, flare: W.liveEnd,
  };
  T.lamp2Off = T.sleep; T.lamp2Back = T.wake + 0.12;

  const INK = '#f1f6ff', PAPER = '#1f52ad';
  const HEAVY = 3.6, LIGHT = 2.0, FINE = 1.2;   // line weights in pixels: outlines, construction and dimensions, grid

  // ================================================================ the blueprint kit (from the reference style, unchanged in look)
  function blueprintKit(S) {
    const { THREE, K, scene } = S;
    const U = {
      uTime: { value: 0 }, uRes: { value: new THREE.Vector2(S.W, S.H) },
      uLift: { value: new Array(12).fill(1) },
      uInk: { value: new THREE.Color(INK) }, uInk2: { value: new THREE.Color(PAPER).multiplyScalar(0.55) },
      uFill: { value: -10 }, uFillN: { value: new THREE.Vector3(0.22, 1, -0.16) },
      uPool: { value: new THREE.Vector4(0, 0, 3, 9) },
    };
    const QUAD = new THREE.PlaneGeometry(1, 2).translate(0.5, 0, 0);

    const LINE_VS = `
      attribute vec3 aA, aB;
      attribute vec4 aTime;
      attribute vec4 aStyle;
      attribute vec3 aKind;
      uniform float uTime, uBias, uFlat, uWidth;
      uniform vec2 uRes;
      uniform float uLift[12];
      varying float vAcross, vAlong, vAlpha, vW, vTip, vInk;
      varying vec2 vDash;
      varying vec3 vWorld;
      void main() {
        float lift = uFlat > 0.5 ? 0.0 : uLift[int(aKind.x + 0.5)];
        vec3 a = aA, b = aB; a.y *= lift; b.y *= lift;
        float p = clamp((uTime - aTime.x) / max(aTime.y, 1e-4), 0.0, 1.0);
        p = 1.0 - (1.0 - p) * (1.0 - p);
        vec3 h = mix(a, b, p);
        vec4 wa = modelMatrix * vec4(a, 1.0), wh = modelMatrix * vec4(h, 1.0);
        vec4 va = viewMatrix * wa, vh = viewMatrix * wh;
        vec4 ca = projectionMatrix * va, ch = projectionMatrix * vh;
        vec2 d = (ch.xy / ch.w - ca.xy / ca.w) * uRes * 0.5;
        float L = length(d), u = position.x, v = position.y;
        vec2 dir = L > 1e-4 ? d / L : vec2(1.0, 0.0), nrm = vec2(-dir.y, dir.x);
        float w0 = aStyle.x * uWidth, w = w0 * mix(1.0, aStyle.z, u);
        float ext = (u < 0.5 ? -aTime.z : aTime.w) * w0 * 0.5;
        vec4 c = mix(ca, ch, u);
        c.xy += (nrm * v * w * 0.5 + dir * ext) / (uRes * 0.5) * c.w;
        vec4 vb = mix(va, vh, u); vb.xyz *= 1.0 - uBias;
        vec4 cz = projectionMatrix * vb; c.z = cz.z / cz.w * c.w;
        float wl = distance(wa.xyz, wh.xyz);
        if (p <= 0.0 || aStyle.y <= 0.0 || wl < 1e-5) c = vec4(2.0, 2.0, 2.0, 1.0);
        gl_Position = c;
        vAcross = v; vW = max(w, 0.6); vAlpha = aStyle.y; vInk = aStyle.w; vDash = aKind.yz;
        vAlong = u * wl; vWorld = mix(wa.xyz, wh.xyz, u);
        vTip = p < 1.0 ? (1.0 - u) * L : 1e4;
      }`;
    const LINE_FS = `
      uniform vec3 uInk, uInk2, uFillN;
      uniform float uHidden, uGhost, uOpacity, uFill, uTipGlow;
      uniform vec4 uPool;
      varying float vAcross, vAlong, vAlpha, vW, vTip, vInk;
      varying vec2 vDash;
      varying vec3 vWorld;
      void main() {
        float a = vAlpha * uOpacity * (1.0 - smoothstep(max(0.0, 1.0 - 1.4 / vW), 1.0, abs(vAcross)));
        float period = vDash.x, style = vDash.y;
        if (uHidden > 0.5) { period = 0.075; style = 1.0; }
        if (period > 0.0) {
          float f = fract(vAlong / period);
          if (!(style < 1.5 ? f < 0.56 : (f < 0.56 || (f > 0.73 && f < 0.83)))) discard;
        }
        a *= mix(1.0, uGhost, smoothstep(0.0, 0.12, uFill - dot(uFillN, vWorld)));
        vec3 col = mix(uInk, uInk2, vInk);
        col *= 1.0 + uTipGlow * exp(-vTip / 6.0);
        col *= mix(1.0, 0.25, smoothstep(uPool.z, uPool.w, length(vWorld.xz - uPool.xy)));
        if (a < 0.004) discard;
        gl_FragColor = vec4(col, a);
      }`;

    const rec = (a, b, p = {}) => Object.assign({ a, b }, p);
    function ink(list, p = {}) {
      const n = list.length, g = new THREE.InstancedBufferGeometry();
      g.setIndex(QUAD.index); g.setAttribute('position', QUAD.attributes.position);
      const A = new Float32Array(n * 3), B = new Float32Array(n * 3), Tm = new Float32Array(n * 4), St = new Float32Array(n * 4), Kd = new Float32Array(n * 3);
      list.forEach((l, i) => {
        A.set(l.a, i * 3); B.set(l.b, i * 3);
        Tm.set([l.at == null ? -10 : l.at, l.dur == null ? 0.25 : l.dur, l.capA == null ? 1 : l.capA, l.capB == null ? 1 : l.capB], i * 4);
        St.set([l.w || LIGHT, l.alpha == null ? 1 : l.alpha, l.taper == null ? 1 : l.taper, l.ink || 0], i * 4);
        Kd.set([l.group || 0, l.dash || 0, l.dashStyle || 1], i * 3);
      });
      for (const [name, arr, size] of [['aA', A, 3], ['aB', B, 3], ['aTime', Tm, 4], ['aStyle', St, 4], ['aKind', Kd, 3]]) g.setAttribute(name, new THREE.InstancedBufferAttribute(arr, size));
      g.instanceCount = n;
      return inkMesh(g, p);
    }
    function inkMesh(g, p = {}) {
      const mat = new THREE.ShaderMaterial({
        uniforms: Object.assign({}, U, { uOpacity: { value: p.opacity == null ? 1 : p.opacity }, uGhost: { value: 1 }, uHidden: { value: p.hidden ? 1 : 0 }, uFlat: { value: p.flat ? 1 : 0 },
          uBias: { value: p.bias == null ? 0.0022 : p.bias }, uWidth: { value: p.width || 1 }, uTipGlow: { value: p.tip == null ? 1.4 : p.tip } }),
        vertexShader: LINE_VS, fragmentShader: LINE_FS, transparent: true, depthWrite: false, depthTest: !p.onTop,
        depthFunc: p.hidden ? THREE.GreaterDepth : THREE.LessEqualDepth,
      });
      const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = p.order == null ? 4 : p.order;
      (p.parent || scene).add(mesh);
      return mesh;
    }

    function edgesOf(geo, angle = 25) {
      const p = new THREE.EdgesGeometry(geo, angle).attributes.position, out = [];
      for (let i = 0; i < p.count; i += 2) out.push(rec([p.getX(i), p.getY(i), p.getZ(i)], [p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)]));
      return out;
    }
    function penOrder(list, t0, t1, dur = 0.28) {
      if (!list.length) return list;
      const d2 = (p, q) => (p[0] - q[0]) ** 2 + (p[2] - q[2]) ** 2 + 0.05 * (p[1] - q[1]) ** 2, left = list.slice(), out = [];
      left.sort((p, q) => (p.a[0] + p.a[2]) - (q.a[0] + q.a[2]));
      let cur = left.shift(); out.push(cur);
      while (left.length) {
        let bi = 0, bd = Infinity, flip = false;
        for (let i = 0; i < left.length; i++) { const da = d2(cur.b, left[i].a), db = d2(cur.b, left[i].b); if (da < bd) { bd = da; bi = i; flip = false; } if (db < bd) { bd = db; bi = i; flip = true; } }
        cur = left.splice(bi, 1)[0]; if (flip) [cur.a, cur.b] = [cur.b, cur.a]; out.push(cur);
      }
      const len = out.map((l) => 0.02 + Math.hypot(l.b[0] - l.a[0], l.b[2] - l.a[2])), total = len.reduce((s, x) => s + x, 0); let run = 0;
      out.forEach((l, i) => { l.at = t0 + (t1 - t0 - dur) * run / total; l.dur = dur; run += len[i]; });
      return out;
    }

    function letter(text, p = {}) {
      const size = p.size || 0.1, sq = p.squeeze || 0.9, map = p.map || ((x, y) => [x, y, 0]), per = p.per == null ? 0.028 : p.per, out = [];
      const lay = STROKEFONT.layout(text.replace(/°/g, ' '), { size, align: p.align || 'left', spacing: 0.2, step: p.step || 0.075 });
      const seg = (x0, y0, x1, y1, at, capA, capB) => out.push(rec(map(x0 * sq, y0), map(x1 * sq, y1), { at, dur: per * 1.2, w: p.w || LIGHT, alpha: p.alpha, ink: p.ink, capA, capB }));
      let n = 0;
      lay.glyphs.forEach((gl, i) => {
        const at = (p.at == null ? -10 : p.at) + n * per;
        if (gl.strokeIndexes.length) n++;
        gl.strokeIndexes.forEach((si) => {
          const st = lay.strokes[si], pts = st.closed ? st.points.concat([st.points[0]]) : st.points, m = pts.length - 1;
          for (let k = 0; k < m; k++) seg(pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1], at + per * 0.9 * k / m, k === 0 && !st.closed ? 1 : 0.2, k === m - 1 && !st.closed ? 1 : 0.2);
        });
      });
      out.width = lay.width * sq; out.end = (p.at == null ? -10 : p.at) + n * per + per * 1.2;
      return out;
    }
    // when does the k-th inked glyph of `text` start, if the lettering starts at `at`? (lets a number land on its word)
    const glyphTime = (text, idx, at, per = 0.028) => { let n = 0; for (let i = 0; i < idx; i++) if (/[A-Z0-9.,!?\-+:'\/&%#@=]/i.test(text[i])) n++; return at + n * per; };
    const startFor = (text, idx, want, per = 0.028) => want - (glyphTime(text, idx, 0, per));

    const add = (p, q, k = 1) => [p[0] + q[0] * k, p[1] + q[1] * k, p[2] + q[2] * k], sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
    const unit = (p) => { const l = Math.hypot(p[0], p[1], p[2]) || 1; return [p[0] / l, p[1] / l, p[2] / l]; };
    const arrow = (tip, dir, p = {}) => rec(add(tip, dir, -(p.len || 0.075)), tip, { w: p.head || 11, taper: 0, capA: 0, capB: 0, at: p.at, dur: p.dur || 0.12 });
    const cased = (list, extra = 3.6) => list.map((l) => Object.assign({}, l, { ink: 1, w: (l.w || LIGHT) + extra, alpha: 0.8 })).concat(list);

    const FILL = { uFill: U.uFill, uFillN: U.uFillN, uCutA: { value: new THREE.Color('#dbe8ff') }, uCutB: { value: new THREE.Color(PAPER).multiplyScalar(0.8) }, uTint: { value: new THREE.Color('#5d97ff') }, uBand: { value: 0.16 } };
    const CUT_VS = ['#include <common>', '#include <common>\nvarying vec3 vBW;', '#include <begin_vertex>', '#include <begin_vertex>\nvBW = (modelMatrix * vec4(transformed, 1.0)).xyz;'];
    function buildable(mat) {
      mat.side = THREE.DoubleSide;
      mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, FILL);
        sh.vertexShader = sh.vertexShader.replace(CUT_VS[0], CUT_VS[1]).replace(CUT_VS[2], CUT_VS[3]);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBW; uniform float uFill, uBand; uniform vec3 uFillN, uCutA, uCutB, uTint;')
          .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nfloat bd = uFill - dot(uFillN, vBW); if (bd < 0.0) discard;')
          .replace('#include <opaque_fragment>', `#include <opaque_fragment>
            if (!gl_FrontFacing) {
              vec3 rd = normalize(vBW - cameraPosition);
              vec3 pc = cameraPosition + rd * (uFill - dot(uFillN, cameraPosition)) / dot(uFillN, rd);
              float hs = abs(fract((pc.x + pc.z) / 0.034) - 0.5) * 2.0, aa = fwidth((pc.x + pc.z) / 0.034) * 2.0;
              gl_FragColor.rgb = mix(uCutA, uCutB, smoothstep(0.62 - aa, 0.62 + aa, hs));
            } else {
              float l = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
              gl_FragColor.rgb = mix(uTint * (0.22 + 1.5 * l), gl_FragColor.rgb, smoothstep(0.0, uBand, bd));
              gl_FragColor.rgb = mix(uCutA, gl_FragColor.rgb, smoothstep(0.004, 0.011, bd));
            }`);
      };
      return mat;
    }
    const cutShadow = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
    cutShadow.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, FILL);
      sh.vertexShader = sh.vertexShader.replace(CUT_VS[0], CUT_VS[1]).replace(CUT_VS[2], CUT_VS[3]);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBW; uniform float uFill; uniform vec3 uFillN;')
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (uFill - dot(uFillN, vBW) < 0.0) discard;');
    };
    const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true });

    function sheet(o) {
      const N = 512, grain = K.canvasTex(N, N, (ctx) => {
        const r = K.rng(7), layer = (draw) => { const c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, N, N); draw(x); return x.getImageData(0, 0, N, N).data; };
        const wrap = (x, fn) => { for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) { x.save(); x.translate(dx, dy); fn(); x.restore(); } };
        const blot = layer((x) => { x.fillStyle = '#808080'; x.fillRect(0, 0, N, N); for (let i = 0; i < 420; i++) { const px = r() * N, py = r() * N, rad = r.range(6, 46), v = r() < 0.5 ? 255 : 0; const g = x.createRadialGradient(px, py, 0, px, py, rad); g.addColorStop(0, `rgba(${v},${v},${v},0.16)`); g.addColorStop(1, `rgba(${v},${v},${v},0)`); x.fillStyle = g; wrap(x, () => x.fillRect(px - rad, py - rad, rad * 2, rad * 2)); } });
        const fibre = layer((x) => { x.lineCap = 'round'; for (let i = 0; i < 900; i++) { const px = r() * N, py = r() * N, a = r() * 6.28, l = r.range(4, 22), b = r.range(-0.5, 0.5); x.strokeStyle = `rgba(255,255,255,${r.range(0.15, 0.8)})`; x.lineWidth = r.range(0.5, 1.3); wrap(x, () => { x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + Math.cos(a + b) * l * 0.5, py + Math.sin(a + b) * l * 0.5, px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); }); } });
        const img = ctx.createImageData(N, N);
        for (let i = 0; i < N * N; i++) { img.data[i * 4] = 255 * r(); img.data[i * 4 + 1] = blot[i * 4]; img.data[i * 4 + 2] = fibre[i * 4]; img.data[i * 4 + 3] = 255; }
        ctx.putImageData(img, 0, 0);
      }, { data: true, repeat: [1, 1] });
      const mat = new THREE.MeshStandardMaterial({ color: o.color, roughness: 0.86, metalness: 0 });
      mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, { uGrain: { value: grain }, uFold: { value: new THREE.Vector4(...o.fold) }, uWear: { value: new THREE.Color(o.wear || '#7fa6ee') } });
        sh.vertexShader = sh.vertexShader.replace(CUT_VS[0], CUT_VS[1]).replace(CUT_VS[2], CUT_VS[3]);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBW; uniform sampler2D uGrain; uniform vec4 uFold; uniform vec3 uWear;')
          .replace('#include <map_fragment>', `#include <map_fragment>
            vec2 sp = vBW.xz;
            vec3 g1 = texture2D(uGrain, sp * 1.9).rgb, g2 = texture2D(uGrain, sp * 0.21 + 0.31).rgb, g3 = texture2D(uGrain, sp * 0.045 + 0.7).rgb;
            diffuseColor.rgb *= 1.0 + (g1.r - 0.5) * 0.20 + (g1.g - 0.5) * 0.22 + (g2.g - 0.5) * 0.34 + (g3.g - 0.5) * 0.5;
            diffuseColor.rgb += vec3(0.035, 0.06, 0.10) * smoothstep(0.3, 0.9, g1.b);
            vec2 fq = (sp - uFold.xy) / uFold.zw, fs = (fract(fq + 0.5) - 0.5) * uFold.zw;
            float wear = max(1.0 - smoothstep(0.0, 0.008, abs(fs.x)), 1.0 - smoothstep(0.0, 0.008, abs(fs.y)));
            wear = max(wear * (0.25 + 0.75 * smoothstep(0.25, 0.6, g2.r)), 0.35 * max(1.0 - smoothstep(0.0, 0.05, abs(fs.x)), 1.0 - smoothstep(0.0, 0.05, abs(fs.y))) * g2.g);
            diffuseColor.rgb = mix(diffuseColor.rgb, uWear, wear * 0.6);`)
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
            vec2 par = mod(floor(fq + 0.5), 2.0) * 2.0 - 1.0;
            vec2 tilt = par * sign(fs) * exp(-abs(fs) / 0.11) * 0.2 + (g3.rb - 0.5) * 0.03;
            normal = normalize((viewMatrix * vec4(normalize(vec3(tilt.x, 1.0, tilt.y)), 0.0)).xyz);`);
      };
      const [x0, z0, x1, z1] = o.rect, mesh = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2), mat);
      mesh.receiveShadow = true; scene.add(mesh);
      return mesh;
    }

    return { U, rec, ink, inkMesh, edgesOf, penOrder, letter, glyphTime, startFor, dimension: null, arrow, cased, buildable, cutShadow, depthOnly, sheet, add, sub, unit };
  }

  const style = registerStyle({
    id: 'shipyard-blueprint',
    name: 'Blueprint Build: Shipyard',
    family: 'Diagrams with depth',
    topic: 'Shipyard, a self-hosted PaaS: push code, it builds and launches; idle apps sleep at 0 MB and wake in under a second; AI fixes broken builds',
    duration: DURATION,
    beats: BEATS, words: W, times: T,
    fonts: [],
    render: { samples: 28, shutter: 0.5, tone: 'neutral', exposure: 1.0, bloom: 0.3, bloomThreshold: 1.05, vignette: 0.34, grain: 0.016, fov: 20, near: 0.5, far: 120, background: '#070a12' },

    build(S) {
      const { THREE, K, scene, camera } = S;
      const B = blueprintKit(S), { U, rec, ink, inkMesh, letter, arrow } = B;
      const v3 = (p) => new THREE.Vector3(p[0], p[1], p[2]);

      // ---------------------------------------------------------------- parts: a solid, its drawn edges, a lift group
      const GROUPS = ['paper', 'shed', 'crane', 'piers', 'lamps', 'ship1', 'ship2', 'ship3', 'crate', 'dinghy', 'cabin3'], gid = (n) => GROUPS.indexOf(n);
      const parts = [];
      const part = (group, mat, geo, wire, m, w) => {
        if (geo) geo.applyMatrix4(m);
        wire.forEach((l) => { l.a = v3(l.a).applyMatrix4(m).toArray(); l.b = v3(l.b).applyMatrix4(m).toArray(); l.group = gid(group); l.w = l.w || w || HEAVY; });
        parts.push({ group, mat, geo, wire });
      };
      const pose = (c, rot) => new THREE.Matrix4().compose(v3(c), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot || [0, 0, 0]))), new THREE.Vector3(1, 1, 1));
      const Y = new THREE.Vector3(0, 1, 0);
      const box = (group, mat, c, s, o = {}) => part(group, mat, K.roundedBox(s[0], s[1], s[2], o.r == null ? 0.004 : o.r, 3), B.edgesOf(new THREE.BoxGeometry(s[0], s[1], s[2])), pose(c, o.rot), o.w);
      const ring = (r, y, n = 24) => Array.from({ length: n }, (_, i) => rec([Math.cos(i / n * 6.2832) * r, y, Math.sin(i / n * 6.2832) * r], [Math.cos((i + 1) / n * 6.2832) * r, y, Math.sin((i + 1) / n * 6.2832) * r], { capA: 0.2, capB: 0.2 }));
      const rod = (group, mat, a, b, r0, r1 = r0, o = {}) => {
        const A = v3(a), Bv = v3(b), len = A.distanceTo(Bv);
        const m = new THREE.Matrix4().compose(A.clone().add(Bv).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(Y, Bv.clone().sub(A).normalize()), new THREE.Vector3(1, 1, 1));
        const wire = ring(r0, -len / 2, o.n || 20).concat(ring(r1, len / 2, o.n || 20), [0, 1, 2, 3].map((k) => rec([Math.cos(k * 1.5708) * r0, -len / 2, Math.sin(k * 1.5708) * r0], [Math.cos(k * 1.5708) * r1, len / 2, Math.sin(k * 1.5708) * r1], { capA: 0, capB: 0 })));
        part(group, mat, new THREE.CylinderGeometry(r1, r0, len, 32, 1), wire, m, o.w);
      };
      const ball = (group, mat, c, r, o = {}) => {
        const g = ring(r, 0), turn = (l, f) => rec(f(l.a), f(l.b), { capA: 0.2, capB: 0.2 });
        const wire = g.concat(g.map((l) => turn(l, (p) => [p[0], p[2], 0])), g.map((l) => turn(l, (p) => [0, p[2], p[0]])));
        part(group, mat, new THREE.SphereGeometry(r, 32, 20), wire, new THREE.Matrix4().compose(v3(c), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)), o.w);
      };
      // a hull: plan outline (square stern to the north, pointed bow to the south) pulled up into a solid
      const hullOutline = (L, Bm) => {
        const pts = [], hz = L / 2, shoulder = hz - 0.34 * L;
        pts.push([-Bm / 2, -hz], [Bm / 2, -hz], [Bm / 2, shoulder]);
        for (let i = 1; i <= 10; i++) { const u = i / 10; pts.push([Bm / 2 * (1 - u * u), shoulder + (hz - shoulder) * Math.sin(u * Math.PI / 2)]); }
        for (let i = 9; i >= 0; i--) { const u = i / 10; pts.push([-Bm / 2 * (1 - u * u), shoulder + (hz - shoulder) * Math.sin(u * Math.PI / 2)]); }
        return pts;   // [x, z] in plan
      };
      const hullGeo = (L, Bm, H) => {
        const s = new THREE.Shape(), pts = hullOutline(L, Bm);
        s.moveTo(pts[0][0], -pts[0][1]); pts.slice(1).forEach((p) => s.lineTo(p[0], -p[1]));
        return new THREE.ExtrudeGeometry(s, { depth: H, bevelEnabled: false }).rotateX(-Math.PI / 2);
      };
      const hull = (group, mat, c, L, Bm, H, w) => { const g = hullGeo(L, Bm, H); part(group, mat, g, B.edgesOf(g, 30), pose(c), w); };

      // ---------------------------------------------------------------- materials (restrained, real)
      const woodTex = (base, dark, seed) => K.canvasTex(512, 1024, (ctx, w, h) => {
        const r = K.rng(seed); ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 260; i++) { const x = r() * w, a = r.range(0.03, 0.16), wob = r.range(2, 14), ph = r() * 6; ctx.strokeStyle = r() < 0.75 ? `rgba(${dark},${a})` : `rgba(255,236,200,${a * 0.7})`; ctx.lineWidth = r.range(0.6, 3.2); ctx.beginPath(); for (let y = 0; y <= h; y += 24) ctx.lineTo(x + Math.sin(y / 170 + ph) * wob, y); ctx.stroke(); }
      });
      const std = (color, roughness, o = {}) => B.buildable(new THREE.MeshStandardMaterial(Object.assign({ color, roughness, metalness: 0 }, o)));
      const MAT = {
        oak: std('#ffffff', 0.55, { map: woodTex('#cda671', '120,78,36', 3) }),
        steel: std('#e9e8e4', 0.42, { metalness: 0.15 }),
        hullRed: std('#b4482a', 0.6),
        wool: std('#bb5a31', 0.9),
        graphite: std('#25282e', 0.5),
        plaster: std('#ebe6dc', 0.72),
        cream: std('#efe9dc', 0.5),
        alu: std('#b4b8bf', 0.36, { metalness: 0.9 }),
        slate: std('#4a5a6e', 0.55),
        water: std('#173f86', 0.18, { metalness: 0.0 }),
      };

      // ---------------------------------------------------------------- the yard, in plan: x east, z south (toward the camera), metres-ish
      const QZ = -0.15;                                  // quay edge; water lies south of it
      const SX = [0.05, 0.72, 1.39];                     // ship centres (berths 1..3)
      const PX = SX.map((x) => x - 0.2);                 // piers just west of each ship
      const SHIP = { L: 0.62, B: 0.2, H: 0.085, z: 0.24 };
      const SHED = { x: -1.05, z: -0.56, w: 0.5, d: 0.34, h: 0.2, ridge: 0.32 };

      // build shed: walls, gable roof, a door on the east end, a window on the south wall
      box('shed', MAT.plaster, [SHED.x, SHED.h / 2, SHED.z], [SHED.w, SHED.h, SHED.d]);
      {
        const s = new THREE.Shape(); s.moveTo(SHED.d / 2 + 0.03, SHED.h); s.lineTo(-SHED.d / 2 - 0.03, SHED.h); s.lineTo(0, SHED.ridge); s.closePath();
        const g = new THREE.ExtrudeGeometry(s, { depth: SHED.w + 0.06, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-(SHED.w + 0.06) / 2, 0, 0);
        part('shed', MAT.slate, g, B.edgesOf(g, 20), pose([SHED.x, 0, SHED.z]));
      }
      const ex = SHED.x + SHED.w / 2 + 0.001, sz = SHED.z + SHED.d / 2 + 0.001;
      part('shed', null, null, [[-0.08, 0], [-0.08, 0.13], [0.08, 0.13], [0.08, 0]].map((p, i, a) => i < 3 ? rec([ex, p[1], SHED.z + p[0]], [ex, a[i + 1][1], SHED.z + a[i + 1][0]], { w: LIGHT }) : null).filter(Boolean), new THREE.Matrix4());
      const WIN = { x0: SHED.x - 0.17, x1: SHED.x + 0.17, y0: 0.085, y1: 0.15 };
      part('shed', null, null, [[WIN.x0, WIN.y0, WIN.x1, WIN.y0], [WIN.x1, WIN.y0, WIN.x1, WIN.y1], [WIN.x1, WIN.y1, WIN.x0, WIN.y1], [WIN.x0, WIN.y1, WIN.x0, WIN.y0]].map((q) => rec([q[0], q[1], sz], [q[2], q[3], sz], { w: LIGHT })), new THREE.Matrix4());

      // tower crane between the shed and berth 1
      const CR = { x: -0.5, z: -0.42, h: 0.66 };
      box('crane', MAT.wool, [CR.x, 0.02, CR.z], [0.12, 0.04, 0.12], { w: LIGHT });
      box('crane', MAT.wool, [CR.x, CR.h / 2, CR.z], [0.045, CR.h, 0.045]);
      box('crane', MAT.wool, [CR.x + 0.16, CR.h + 0.02, CR.z], [0.62, 0.035, 0.04]);
      box('crane', MAT.graphite, [CR.x - 0.12, CR.h - 0.01, CR.z], [0.09, 0.07, 0.07], { w: LIGHT });
      box('crane', MAT.graphite, [CR.x + 0.03, CR.h - 0.04, CR.z + 0.04], [0.06, 0.06, 0.05], { w: LIGHT });
      rod('crane', MAT.alu, [CR.x + 0.4, CR.h, CR.z], [CR.x + 0.4, 0.3, CR.z], 0.004, 0.004, { w: FINE, n: 8 });
      box('crane', MAT.graphite, [CR.x + 0.4, 0.29, CR.z], [0.035, 0.025, 0.035], { w: LIGHT });

      // quay wall and three piers
      box('piers', MAT.slate, [0, 0.025, QZ - 0.02], [3.3, 0.05, 0.04]);
      PX.forEach((x) => box('piers', MAT.oak, [x, 0.03, (QZ + 0.52) / 2], [0.08, 0.025, 0.52 - QZ]));
      PX.forEach((x) => [0.05, 0.27, 0.49].forEach((z) => rod('piers', MAT.graphite, [x - 0.035, 0, z], [x - 0.035, 0.03, z], 0.008, 0.008, { w: FINE, n: 8 })));

      // a lamp post at the end of each pier, leaning over its berth
      // a lantern post at the end of each pier: the bulb sits on top, so a lit lamp reads from any angle
      const LAMP = PX.map((x) => ({ pole: [x, 0.04, 0.47], bulb: [x, 0.3, 0.47] }));
      LAMP.forEach((l) => {
        rod('lamps', MAT.cream, l.pole, [l.pole[0], 0.27, l.pole[2]], 0.008, 0.007, { w: LIGHT, n: 10 });
        rod('lamps', MAT.graphite, [l.pole[0], 0.268, l.pole[2]], [l.pole[0], 0.276, l.pole[2]], 0.02, 0.02, { w: LIGHT, n: 14 });
        rod('lamps', MAT.graphite, [l.pole[0], 0.327, l.pole[2]], [l.pole[0], 0.345, l.pole[2]], 0.032, 0.006, { w: LIGHT, n: 16 });
      });

      // the ships: hull, deck house, cargo. Ship 3's deck house is its own part (it gets knocked askew).
      const shipParts = (name, cx, cargo, cabinGroup) => {
        const z = SHIP.z, H = SHIP.H;
        hull(name, name === 'ship3' ? MAT.hullRed : MAT.steel, [cx, 0, z], SHIP.L, SHIP.B, H);
        box(name, MAT.oak, [cx, H + 0.004, z - 0.06], [SHIP.B - 0.03, 0.008, SHIP.L * 0.62], { w: FINE });
        cargo.forEach((c, i) => box(name, c, [cx, H + 0.035, z + 0.02 + i * 0.1], [0.13, 0.055, 0.085], { w: LIGHT }));
        return cabinGroup;
      };
      shipParts('ship1', SX[0], [MAT.wool, MAT.graphite]);
      shipParts('ship2', SX[1], [MAT.graphite, MAT.wool, MAT.slate]);
      shipParts('ship3', SX[2], [MAT.slate]);
      const cabin = (name, cx, local) => {
        const o = local ? [0, 0, 0] : [cx, SHIP.H, SHIP.z - 0.19];
        box(name, MAT.plaster, [o[0], o[1] + 0.045, o[2]], [0.14, 0.09, 0.1]);
        box(name, MAT.graphite, [o[0], o[1] + 0.098, o[2] + 0.005], [0.15, 0.012, 0.11], { w: LIGHT });
        rod(name, MAT.graphite, [o[0] + 0.03, o[1] + 0.1, o[2] - 0.02], [o[0] + 0.03, o[1] + 0.16, o[2] - 0.02], 0.014, 0.012, { w: LIGHT, n: 12 });
      };
      cabin('ship1', SX[0]); cabin('ship2', SX[1]); cabin('cabin3', 0, true);

      // the code crate on its rails, and the visitor's dinghy (both modelled around their own origin)
      box('crate', MAT.oak, [0, 0.04, 0], [0.08, 0.08, 0.08]);
      part('crate', null, null, [rec([-0.04, 0.0, 0.041], [0.04, 0.08, 0.041], { w: FINE }), rec([0.04, 0.0, 0.041], [-0.04, 0.08, 0.041], { w: FINE })], new THREE.Matrix4());
      hull('dinghy', MAT.wool, [0, 0, 0], 0.14, 0.06, 0.03, LIGHT);
      box('dinghy', MAT.oak, [0, 0.032, 0.0], [0.05, 0.006, 0.02], { w: FINE });

      // ---------------------------------------------------------------- lift groups: solids + depth shells, and their edges
      const MOVERS = ['crate', 'dinghy', 'cabin3'];
      const rig = {}, movers = {};
      for (const name of GROUPS.slice(1)) {
        if (MOVERS.includes(name)) { const g = new THREE.Group(), solids = new THREE.Group(); g.add(solids); scene.add(g); movers[name] = { g, solids }; }
        else { rig[name] = new THREE.Group(); scene.add(rig[name]); }
      }
      for (const p of parts) {
        if (!p.geo) continue;
        const solid = new THREE.Mesh(p.geo, p.mat); solid.castShadow = solid.receiveShadow = true; solid.customDepthMaterial = B.cutShadow; solid.userData.solid = true;
        const shell = new THREE.Mesh(p.geo, B.depthOnly); shell.renderOrder = 2;
        (rig[p.group] || movers[p.group].solids).add(solid, shell);
      }
      // water: real material that only appears under the section plane
      const water = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.01, 0.78).translate(0, 0.005, QZ + 0.39), MAT.water);
      water.receiveShadow = true; water.userData.solid = true; rig.piers.add(water);

      const DRAW = { shed: T.draw.shed, crane: T.draw.crane, piers: T.draw.piers, lamps: T.draw.lamps, ship1: T.ship1Draw, ship2: T.ship2Draw, ship3: T.ship3Draw, crate: [T.crate.pop, T.crate.pop + 0.25], dinghy: [T.dinghy[0], T.dinghy[0] + 0.3], cabin3: [T.ship3Draw[0] + 0.2, T.ship3Draw[1]] };
      const edges = {};
      for (const name of GROUPS.slice(1)) edges[name] = B.penOrder(parts.filter((p) => p.group === name).flatMap((p) => p.wire), DRAW[name][0], DRAW[name][1], name === 'crate' || name === 'dinghy' ? 0.12 : 0.28);
      const staticEdges = GROUPS.slice(1).filter((n) => !MOVERS.includes(n)).flatMap((n) => edges[n]);
      const wireMesh = ink(staticEdges, { order: 4 });
      const hiddenMesh = inkMesh(wireMesh.geometry, { hidden: true, order: 3, opacity: 0.5, width: 0.62, tip: 0 });
      const planMesh = inkMesh(wireMesh.geometry, { flat: true, order: 1, opacity: 0, bias: 0.006, width: 0.7, tip: 0 });
      const moverInk = {};
      for (const name of MOVERS) {
        const w = ink(edges[name], { order: 4, parent: movers[name].g });
        const h = inkMesh(w.geometry, { hidden: true, order: 3, opacity: 0.5, width: 0.62, tip: 0, parent: movers[name].g });
        moverInk[name] = [w, h];
      }
      // the build bar on the shed's south wall fills while Shipyard "reads it, builds it"
      const barY = [0.035, 0.06], barX = [SHED.x - 0.2, SHED.x + 0.2], NB = 12, bar = [];
      bar.push(...[[barX[0], barY[0], barX[1], barY[0]], [barX[1], barY[0], barX[1], barY[1]], [barX[1], barY[1], barX[0], barY[1]], [barX[0], barY[1], barX[0], barY[0]]].map((q) => rec([q[0], q[1], sz + 0.002], [q[2], q[3], sz + 0.002], { w: FINE, at: T.build[0], dur: 0.2, group: gid('shed') })));
      for (let i = 0; i < NB; i++) { const x = barX[0] + 0.012 + (barX[1] - barX[0] - 0.024) * (i + 0.5) / NB; bar.push(rec([x, barY[0] + 0.006, sz + 0.002], [x, barY[1] - 0.006, sz + 0.002], { w: 4.2, at: K.lerp(T.build[0] + 0.15, T.build[1] - 0.15, i / (NB - 1)), dur: 0.08, group: gid('shed') })); }
      ink(bar, { order: 5 });

      // ---------------------------------------------------------------- the sheet and everything printed on it
      const EAST = 1.95, SOUTH = 1.1, BX = 1.87, BZ = 1.03;
      B.sheet({ color: PAPER, rect: [-13, -14, EAST, SOUTH], fold: [EAST, SOUTH, 1.32, 1.33] });
      const table = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2).translate(0, -0.006, 0), new THREE.MeshStandardMaterial({ map: woodTex('#3a2414', '10,5,2', 9), roughness: 0.55 }));
      table.material.map.repeat.set(6, 3); table.material.map.wrapS = table.material.map.wrapT = THREE.RepeatWrapping; table.receiveShadow = true; scene.add(table);
      const edgeShade = (alongX) => { const t = K.canvasTex(64, 64, (ctx, w, h) => { const g = alongX ? ctx.createLinearGradient(0, 0, 0, h) : ctx.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(0,0,0,0.6)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); });
        const m = new THREE.Mesh((alongX ? new THREE.PlaneGeometry(16, 0.07).translate(EAST - 8 + 0.07, -0.035, 0) : new THREE.PlaneGeometry(0.07, 16).translate(0.035, 8, 0)).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
        m.position.set(alongX ? 0 : EAST, -0.003, SOUTH); scene.add(m); };
      edgeShade(true); edgeShade(false);

      const onSheet = (x0, z0, rot = 0) => (x, y) => { const c = Math.cos(rot), s = Math.sin(rot); return [x0 + x * c - y * s, 0, z0 - (x * s + y * c)]; };
      const print = [];
      for (let x = BX - 0.25; x > -12; x -= 0.25) print.push(rec([x, 0, BZ], [x, 0, -13], { w: FINE, alpha: Math.abs(Math.round(x) - x) < 0.01 ? 0.36 : 0.16 }));
      for (let z = BZ - 0.25; z > -13; z -= 0.25) print.push(rec([BX, 0, z], [-12, 0, z], { w: FINE, alpha: Math.abs(Math.round(z) - z) < 0.01 ? 0.36 : 0.16 }));
      print.push(rec([BX, 0, -13], [BX, 0, BZ], { w: HEAVY }), rec([BX, 0, BZ], [-12, 0, BZ], { w: HEAVY }));
      // title block in the corner of the border
      const TB = [1.0, 0.71], RULE = 0.91, MID = 1.43, TITLE_Z = 0.775, TITLE_GAP = 0.105;
      print.push(rec([TB[0], 0, BZ], [TB[0], 0, TB[1]], { w: HEAVY }), rec([TB[0], 0, TB[1]], [BX, 0, TB[1]], { w: HEAVY }), rec([TB[0], 0, RULE], [BX, 0, RULE]), rec([MID, 0, RULE], [MID, 0, BZ]));
      TITLE.forEach((s, i) => { const want = BX - TB[0] - 0.11, size = Math.min(0.074, 0.074 * want / letter(s, { size: 0.074 }).width); print.push(...letter(s, { size, w: 4.0, map: onSheet(TB[0] + 0.055, TITLE_Z + i * TITLE_GAP) })); });
      BLOCK.forEach((s, i) => print.push(...letter(s, { size: 0.03, w: 1.7, alpha: 0.9, step: 0.14, map: onSheet((i ? MID : TB[0]) + 0.045, (RULE + BZ) / 2 + 0.015) })));
      const printMesh = ink(print, { order: 1, bias: 0.006 });

      // the yard's own plan lines, plotted when the shipyard is drawn: quay, water, rails, the flow of code
      const yard = [];
      const W0 = -1.6, W1 = 1.68, WZ1 = 0.62;
      yard.push(rec([W0, 0, QZ], [W1, 0, QZ], { w: HEAVY }), rec([W0, 0, QZ], [W0, 0, WZ1], { w: LIGHT }), rec([W0, 0, WZ1], [W1, 0, WZ1], { w: LIGHT }), rec([W1, 0, WZ1], [W1, 0, QZ], { w: LIGHT }));
      { const r = K.rng(11); for (let z = QZ + 0.07; z < WZ1 - 0.03; z += 0.075) for (let x = W0 + 0.06 + r() * 0.1; x < W1 - 0.1; x += 0.2 + r() * 0.12) {
        if (SX.some((s) => Math.abs(x + 0.04 - s) < 0.14 && z > 0) || PX.some((p) => Math.abs(x + 0.04 - p) < 0.08)) continue;
        const n = 6; for (let k = 0; k < n; k++) { const x0 = x + k * 0.014, x1 = x0 + 0.014; yard.push(rec([x0, 0, z + Math.sin(k * 1.1) * 0.006], [x1, 0, z + Math.sin((k + 1) * 1.1) * 0.006], { w: FINE, alpha: 0.55, capA: 0.3, capB: 0.3 })); } } }
      const RZ = SHED.z;                                           // rails into the shed's west end
      yard.push(rec([-1.86, 0, RZ - 0.035], [SHED.x - SHED.w / 2, 0, RZ - 0.035], { w: LIGHT }), rec([-1.86, 0, RZ + 0.035], [SHED.x - SHED.w / 2, 0, RZ + 0.035], { w: LIGHT }));
      for (let x = -1.83; x < SHED.x - SHED.w / 2; x += 0.045) yard.push(rec([x, 0, RZ - 0.05], [x, 0, RZ + 0.05], { w: FINE, alpha: 0.7 }));
      B.penOrder(yard, T.draw.quay[0], T.draw.quay[1], 0.22);
      // CODE IN, on the rails, and LIVE APP OUT, along the quay toward the berths
      const ann = [];
      ann.push(rec([-1.84, 0, RZ + 0.13], [-1.4, 0, RZ + 0.13], { w: 2.6, at: T.codeIn, dur: 0.3, capA: 0 }), arrow([-1.36, 0, RZ + 0.13], [1, 0, 0], { at: T.codeIn + 0.25 }));
      ann.push(...letter('CODE IN', { size: 0.072, w: 3.4, at: T.codeIn, per, map: onSheet(-1.84, RZ + 0.255) }));
      ann.push(rec([SHED.x + 0.3, 0, QZ - 0.07], [SX[1] + 0.05, 0, QZ - 0.07], { w: 2.6, dash: 0.07, at: T.liveOut, dur: 0.5, capA: 0 }), arrow([SX[1] + 0.09, 0, QZ - 0.07], [1, 0, 0], { at: T.liveOut + 0.45 }));
      ann.push(...letter('LIVE APP OUT', { size: 0.072, w: 3.4, at: T.liveOut + 0.05, per, map: onSheet(-0.3, QZ - 0.17) }));
      ink(yard.concat(ann), { order: 1, bias: 0.006 });

      // the graveyard: three hull plans begun and abandoned, dashed; and the stamp across them
      const sketches = SX.map((cx, i) => {
        const pts = hullOutline(SHIP.L * 1.02, SHIP.B * 1.08).map(([x, z]) => [cx + x, 0, SHIP.z + z]), keep = [0.62, 0.45, 0.78][i], segs = [];
        const n = Math.floor(pts.length * keep);
        for (let k = 0; k < n; k++) segs.push(rec(pts[k], pts[(k + 1) % pts.length], { w: LIGHT, dash: 0.05, alpha: 0.85 }));
        segs.push(rec([cx - 0.06, 0, SHIP.z - 0.1], [cx + 0.05, 0, SHIP.z - 0.1], { w: FINE, alpha: 0.6 }), rec([cx - 0.06, 0, SHIP.z - 0.03], [cx + 0.02, 0, SHIP.z - 0.03], { w: FINE, alpha: 0.6 }));
        return ink(segs, { order: 1, bias: 0.006, tip: 0 });
      });
      const hook = letter('SIDE PROJECTS', { size: 0.085, w: 3.6, at: T.hookLabel, per, map: onSheet(-1.05, 0.3) });
      const hookMesh = ink(hook, { order: 1, bias: 0.006 });
      const stampLines = [], SA = -0.12, sc = [0.72, 0.33];
      const st = letter('NEVER SHIPPED', { size: 0.12, w: 5.2, at: T.stamp, per: 0.004 }), sw = st.width;
      const sMap = onSheet(sc[0] - sw / 2 * Math.cos(SA), sc[1] + sw / 2 * Math.sin(SA), SA);
      st.forEach((l) => { const a = sMap(l.a[0], l.a[1]), b = sMap(l.b[0], l.b[1]); stampLines.push(Object.assign({}, l, { a, b, dur: 0.02 })); });
      const fr = [[-0.06, -0.08], [sw + 0.06, -0.08], [sw + 0.06, 0.2], [-0.06, 0.2]];
      fr.forEach((p, i) => { const q = fr[(i + 1) % 4]; stampLines.push(rec(sMap(p[0], p[1]), sMap(q[0], q[1]), { w: 5.2, at: T.stamp, dur: 0.02 })); });
      const stampMesh = ink(stampLines, { order: 2, bias: 0.006, tip: 0 });

      // ship 3's failure: a revision cloud round the deck house, and a warning triangle with a !
      const cloud = [], CC = [SX[2], SHIP.z - 0.19], CR3 = [0.17, 0.13];
      for (let k = 0; k < 14; k++) {
        const a0 = k / 14 * 6.2832, a1 = (k + 1) / 14 * 6.2832, p0 = [CC[0] + Math.cos(a0) * CR3[0], CC[1] + Math.sin(a0) * CR3[1]], p1 = [CC[0] + Math.cos(a1) * CR3[0], CC[1] + Math.sin(a1) * CR3[1]];
        const m = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2], o = [Math.cos((a0 + a1) / 2) * 0.035, Math.sin((a0 + a1) / 2) * 0.035];
        for (let j = 0; j < 6; j++) { const u0 = j / 6, u1 = (j + 1) / 6, P = (u) => { const b = 4 * u * (1 - u); return [p0[0] + (p1[0] - p0[0]) * u + o[0] * b, 0.004, p0[1] + (p1[1] - p0[1]) * u + o[1] * b]; }; cloud.push(rec(P(u0), P(u1), { w: 3.0, at: T.brk + 0.1 + k * 0.03, dur: 0.05, capA: 0.3, capB: 0.3 })); }
      }
      const TRI = [SX[2] + 0.27, -0.05], ts = 0.13;
      [[0, ts * 0.87], [ts / 2, 0], [-ts / 2, 0]].forEach((p, i, a) => { const q = a[(i + 1) % 3]; cloud.push(rec([TRI[0] + p[0], 0.004, TRI[1] - p[1]], [TRI[0] + q[0], 0.004, TRI[1] - q[1]], { w: 3.0, at: T.brk + 0.4, dur: 0.12 })); });
      cloud.push(...letter('!', { size: 0.06, w: 3.4, at: T.brk + 0.5, map: onSheet(TRI[0] - 0.004, TRI[1] - 0.012) }));
      const cloudMesh = ink(cloud, { order: 5, bias: 0.006 });

      // ---------------------------------------------------------------- the notes: a numbered balloon and lettering that peel off the sheet
      // A note appears just before its beat, flies up to face the lens, and is cleared away when its beat is over.
      const FLAT = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), flyers = [];
      const NS = 0.09, RB = 0.085;
      const note = (num, lines, lineAt, home, away, at, pulse, retire, lead) => {
        const txt = [];
        if (num) txt.push(...letter(String(num), { size: 0.095, w: 4.8, ink: 1, align: 'center', at: at - 0.3, per: 0.02 }));
        lines.forEach((s, k) => txt.push(...letter(s, { size: NS, squeeze: 0.84, w: 4.2, at: lineAt[k], per, map: (x, y) => [(num ? RB + 0.05 : 0) + x, y + (0.5 - k) * NS * 1.6 + (lines.length === 1 ? -NS * 0.8 : 0), 0] })));
        const g = new THREE.Group(); scene.add(g);
        const words = ink(txt, { parent: g, order: 8, onTop: true });
        let disc = null;
        if (num) { disc = new THREE.Mesh(new THREE.CircleGeometry(RB, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(INK), depthTest: false, transparent: true })); disc.renderOrder = 7; g.add(disc); }
        // the leader tying the note to its subject
        let leadMesh = null;
        if (lead) { const d = B.unit(B.sub(lead.to, away)); leadMesh = ink(B.cased([rec(away, lead.to, { at: lead.at, dur: 0.3, capA: 0 }), arrow(lead.to, d, { at: lead.at + 0.24, len: 0.06, head: 9 })]), { order: 6, onTop: true }); }
        flyers.push({ g, words, disc, leadMesh, home: v3(home), away: v3(away), at, dur: 0.8, pulse, retire: retire == null ? 1e6 : retire });
      };
      // 1  beside berth 1: OWN URL / LIVE IN 8 S, the 8 landing on "eight"
      const L1 = 'LIVE IN 8 S';
      note(1, ['OWN URL', L1], [W.address - 0.1, B.startFor(L1, L1.indexOf('8'), W.eight - 0.08, per)], [0.3, 0.004, 0.84], [0.32, 0.5, 0.02], T.note1, W.address, W.visitors - 0.55,
        { to: [SX[0] + 0.02, SHIP.H + 0.12, SHIP.z - 0.19], at: W.address - 0.15 });
      // 2  beside berth 2: SLEEPS AT 0 MB (0 on "no") / WAKES IN 0.8 S (0.8 on "under")
      const L2a = 'SLEEPS AT 0 MB', L2b = 'WAKES IN 0.8 S';
      note(2, [L2a, L2b], [B.startFor(L2a, L2a.indexOf('0'), W.no - 0.05, per), B.startFor(L2b, L2b.indexOf('0'), W.under - 0.05, per)], [0.95, 0.004, 0.84], [0.98, 0.52, -0.05], T.note2, W.sleep, 22.35,
        { to: [SX[1] + 0.04, 0.04, SHIP.z - 0.02], at: W.sleep + 0.1 });
      // 3  above berth 2, pointing at ship 3's deck house: AI FIX / ONE CLICK (on "one click")
      note(3, ['AI FIX', 'ONE CLICK'], [W.ai, W.one - 0.08], [0.3, 0.004, 0.84], [0.28, 0.56, -0.08], T.note3, W.bug, 27.95,
        { to: [SX[2] - 0.06, SHIP.H + 0.12, SHIP.z - 0.19], at: T.mark3 });
      // the result, over the whole yard
      note(0, ['1 LAPTOP', 'ALL LIVE'], [W.laptop - 0.05, W.liveEnd - 0.12], [-0.75, 0.004, 0.84], [-1.62, 0.6, -0.25], T.note4, W.liveEnd);

      // ---------------------------------------------------------------- light
      K.env(S, { top: '#9aa6bd', horizon: '#7f8aa3', bottom: '#1c2c4d', intensity: 0.3, panels: [{ pos: [9, 9, -7], size: [9, 9], color: '#fff2df', power: 3.5 }, { pos: [-8, 5, 9], size: [8, 6], color: '#cfe0ff', power: 1.2 }] });
      K.spot(S, { pos: [4.6, 8.6, -5.4], target: [0, 0.2, 0], color: '#fff3e2', power: 440, angle: 0.4, penumbra: 1, soft: 0.55, mapSize: 4096, near: 4, far: 30 });
      K.spot(S, { pos: [-5, 6, 9], target: [0, 0.4, 0], color: '#dfe9ff', power: 60, angle: 0.5, penumbra: 1, shadow: false });
      // the berth lamps: a glowing bulb and a warm pool of light on the sheet
      const bulbs = LAMP.map((l) => {
        const glow = new THREE.Mesh(new THREE.SphereGeometry(0.024, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd49a') }));
        glow.position.set(...l.bulb); scene.add(glow);
        const p = new THREE.PointLight('#ffc98a', 0, 1.6, 2); p.position.set(...l.bulb); scene.add(p);
        return { glow, p, y: l.bulb[1] };
      });
      const shedGlow = new THREE.Mesh(new THREE.PlaneGeometry(WIN.x1 - WIN.x0 - 0.01, WIN.y1 - WIN.y0 - 0.01), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd49a') }));
      shedGlow.position.set(SHED.x, (WIN.y0 + WIN.y1) / 2, sz + 0.001); scene.add(shedGlow);
      const shedLight = new THREE.PointLight('#ffc98a', 0, 1.2, 2); shedLight.position.set(SHED.x, 0.12, sz + 0.12); scene.add(shedLight);

      // ---------------------------------------------------------------- camera: one crane move. [target x, y, z, elevation, azimuth, frame height, lens]
      const CAM = K.path([
        [0, [0.25, 0, 0.3, 89.6, 0, 1.62, 0.085]],
        [W.drew - 0.3, [0.22, 0, 0.27, 88.5, 0, 1.55, 0.086]],
        [7.0, [-0.08, 0.05, 0.0, 70, 4, 2.25, 0.1]],
        [9.0, [-0.32, 0.18, -0.12, 44, 9, 2.15, 0.13]],
        [11.2, [-0.55, 0.2, -0.15, 36, 12, 1.75, 0.16]],
        [14.6, [-0.2, 0.22, -0.02, 33, 13, 1.78, 0.17]],
        [18.0, [0.8, 0.2, 0.04, 31, 12, 1.66, 0.18]],
        [21.6, [0.84, 0.2, 0.06, 30, 12, 1.6, 0.18]],
        [24.2, [0.84, 0.22, 0.04, 30, 11, 1.58, 0.18]],
        [27.4, [0.86, 0.24, 0.04, 29, 12, 1.52, 0.18]],
        [29.6, [0.12, 0.24, -0.05, 31, 15, 2.45, 0.17]],
        [DURATION, [0.12, 0.24, -0.06, 29, 17, 2.3, 0.18]],
      ]);
      const RAD = Math.PI / 180;
      const liftEase = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
      const rise = (t, at, dur = T.liftDur) => liftEase(K.seg(t, at, at + dur));
      const on = (t, at, len = 0.25) => K.seg(t, at, at + len, K.ease.out);

      const lift = {
        shed: (t) => rise(t, T.lift.shed), crane: (t) => rise(t, T.lift.crane), piers: (t) => rise(t, T.lift.piers), lamps: (t) => rise(t, T.lift.lamps),
        ship1: (t) => rise(t, T.ship1Lift, 0.8),
        ship2: (t) => {
          if (t < T.sleep) return rise(t, T.ship2Lift, 0.8);
          if (t < T.wake) return 1 - liftEase(K.seg(t, T.sleep, T.sleep + T.sleepDur));
          return K.clamp(K.spring(t - T.wake, 2.6, 0.42), 0, 1.25);
        },
        ship3: (t) => rise(t, T.ship3Lift, 0.5),
        crate: (t) => K.ease.outBack(K.seg(t, T.crate.pop, T.crate.pop + 0.3)) * (1 - K.seg(t, T.crate.gone, T.crate.gone + 0.3)),
        dinghy: (t) => K.ease.outBack(K.seg(t, T.dinghy[0], T.dinghy[0] + 0.3)),
      };
      lift.cabin3 = lift.ship3;
      const lampLevel = [
        (t) => on(t, T.lamp1On),
        (t) => on(t, T.lamp2On) * (1 - K.seg(t, T.lamp2Off, T.lamp2Off + 0.35)) + (t > T.lamp2Back ? on(t, T.lamp2Back, 0.2) : 0),
        (t) => on(t, T.lamp3On, 0.15),
      ];

      return {
        update(t) {
          U.uTime.value = t;
          for (const name of GROUPS.slice(1)) {
            const k = Math.max(1e-4, lift[name](t));
            U.uLift.value[gid(name)] = k;
            if (rig[name]) rig[name].scale.y = k; else movers[name].solids.scale.y = k;
          }
          // the crate rolls into the shed; the dinghy glides in to berth 2
          movers.crate.g.position.set(K.lerp(-1.8, SHED.x - 0.08, K.seg(t, T.crate.move[0], T.crate.move[1], K.ease.inOut)), 0, RZ);
          movers.dinghy.g.position.set(SX[1] + 0.17, 0, K.lerp(0.74, 0.32, K.seg(t, T.dinghy[0], T.dinghy[1], K.ease.out)));
          movers.dinghy.g.rotation.y = 0.08 * Math.sin(K.seg(t, T.dinghy[0], T.dinghy[1]) * Math.PI);
          // ship 3's deck house is knocked askew when the build breaks, and snaps back when it is fixed
          const knock = (t < T.brk ? 0 : K.spring(t - T.brk, 3.2, 0.38)) * (t < T.fix ? 1 : 1 - K.clamp(K.spring(t - T.fix, 2.8, 0.55), 0, 1.2));
          movers.cabin3.g.position.set(SX[2] + 0.075 * knock, SHIP.H * lift.ship3(t) + 0.02 * knock, SHIP.z - 0.19 + 0.03 * knock);
          movers.cabin3.g.rotation.set(0.12 * knock, 0.55 * knock, -0.32 * knock);

          // the section plane climbs through the yard, frame-snapped so the cut face stays crisp
          const tf = Math.round(t * 30) / 30, f = K.seg(tf, T.fill[0], T.fill[1], (x) => x * x * (3 - 2 * x)), fill = K.lerp(-0.25, 0.95, f);
          U.uFill.value = t < T.fill[0] ? -10 : fill;
          const solidOn = t >= T.fill[0];
          for (const g of [...Object.values(rig), ...Object.values(movers).map((m) => m.solids)]) g.children.forEach((m) => { if (m.userData.solid) m.visible = solidOn; });
          planMesh.material.uniforms.uOpacity.value = 0.34 * K.seg(t, T.lift.shed, T.lift.shed + 0.25) * K.lerp(1, 0.55, f);
          wireMesh.material.uniforms.uGhost.value = 0.34; hiddenMesh.material.uniforms.uGhost.value = 0.1;
          for (const [w, h] of Object.values(moverInk)) { w.material.uniforms.uGhost.value = 0.34; h.material.uniforms.uGhost.value = 0.1; }
          printMesh.material.uniforms.uOpacity.value = K.lerp(1, 0.6, K.seg(t, T.lift.shed, T.lift.shed + 1.5));

          // the graveyard fades as the real ships are drawn over it; the stamp lifts away when the yard is drawn
          [T.ship1Draw[0], T.ship2Draw[0], T.ship3Draw[0]].forEach((a, i) => { sketches[i].material.uniforms.uOpacity.value = 1 - K.seg(t, a, a + 0.5); });
          stampMesh.material.uniforms.uOpacity.value = K.seg(t, T.stamp, T.stamp + 0.04) * (1 - K.seg(t, W.drew - 0.2, W.drew + 0.5));
          hookMesh.material.uniforms.uOpacity.value = 1 - K.seg(t, W.drew, W.drew + 0.9);
          cloudMesh.material.uniforms.uOpacity.value = 1 - K.seg(t, T.fix + 0.1, T.fix + 0.6);

          // lamps: on when the app is live; all three flare on the last word
          const flare = 1 + 0.9 * Math.exp(-Math.max(0, t - T.flare) * 2.2) * (t >= T.flare ? 1 : 0);
          bulbs.forEach((b, i) => {
            const k = K.clamp(lampLevel[i](t)) * (t >= T.flare ? flare : 1), lk = Math.max(1e-4, lift.lamps(t));
            b.glow.visible = k > 0.01; b.glow.material.color.set('#ffd49a').multiplyScalar(0.4 + 5 * k);
            b.glow.position.y = b.y * lk; b.p.position.y = b.y * lk; b.p.intensity = (0.11 + 0.14 * K.seg(t, T.fill[0], T.fill[1])) * k;
          });
          const build = K.seg(t, T.build[0], T.build[0] + 0.2) * (1 - K.seg(t, T.build[1], T.build[1] + 0.4));
          const busy = build * (0.75 + 0.25 * Math.sin(t * 21) * Math.sin(t * 7.3));
          shedGlow.visible = busy > 0.01; shedGlow.material.color.set('#ffd49a').multiplyScalar(0.3 + 3.5 * busy); shedGlow.position.y = (WIN.y0 + WIN.y1) / 2 * Math.max(1e-4, lift.shed(t));
          shedLight.intensity = 0.08 * busy;

          const [tx, ty, tz, el, az, H, lens] = CAM(t), e = Math.min(el, 89.6) * RAD, a = az * RAD, d = H / (2 * lens);
          K.look(camera, [tx + d * Math.sin(a) * Math.cos(e), ty + d * Math.sin(e), tz + d * Math.cos(a) * Math.cos(e)], [tx, ty, tz], 2 * Math.atan(lens) / RAD);
          camera.updateMatrixWorld();
          for (const n of flyers) {
            const k = K.smooth(n.at, n.at + n.dur, t), gone = K.seg(t, n.retire, n.retire + 0.35, K.ease.in), show = t >= n.at - 0.35 && gone < 1;
            n.g.visible = show; if (n.leadMesh) n.leadMesh.visible = show;
            if (!show) continue;
            n.g.position.lerpVectors(n.home, n.away, k); n.g.quaternion.copy(FLAT).slerp(camera.quaternion, k);
            n.g.scale.setScalar((1 + 0.1 * Math.sin(Math.PI * k) + 0.14 * Math.sin(Math.PI * K.seg(t, n.pulse, n.pulse + 0.4))) * (1 - 0.5 * gone));
            const op = (1 - gone) * K.seg(t, n.at - 0.35, n.at - 0.1);
            n.words.material.uniforms.uOpacity.value = op; if (n.disc) n.disc.material.opacity = op;
            if (n.leadMesh) n.leadMesh.material.uniforms.uOpacity.value = 1 - gone;
          }
        },
      };
    },

    sound(k) {
      k.bed('room', 0, DURATION, { gain: 0.9 });
      k.music('pad', 0, DURATION, { bpm: 60, chords: [['D3', 'A3', 'F#4', 'A4'], ['B2', 'F#3', 'D4', 'A4']], gain: 0.5 });
      // hook: the lettering is plotted, then the stamp comes down on "never"
      k.play('stroke', T.hookLabel, { dur: 0.5, material: 'pen', gain: 1.0, pan: -0.4, minor: true });
      k.play('stamp', T.stamp, { gain: 0.9 });
      // the shipyard is drawn: the plotter runs, a servo chirp between parts
      for (const [name, [t0, t1]] of Object.entries(T.draw)) {
        k.play('stroke', t0, { dur: t1 - t0, material: 'pen', gain: 1.0, pan: -0.2 });
        k.withMinor(() => k.tone(t0, { f: [[0, 520], [0.09, 780]], type: 'triangle', dur: 0.1, gain: 0.05, pan: -0.2 }));
      }
      k.play('paper', W.drew - 0.3, { dur: 0.3, gain: 0.4, pan: 0.3 });
      k.play('whoosh', T.lift.shed - 0.15, { gain: 0.35 });
      Object.values(T.lift).forEach((t, i) => { k.play('click', t, { gain: 0.5, pan: -0.3 + i * 0.15 }); k.tone(t, { f: [[0, 196 * Math.pow(1.122, i)], [T.liftDur, 392 * Math.pow(1.122, i)]], type: 'sine', dur: T.liftDur, gain: 0.03, a: 0.35, verb: 0.3 }); });
      k.play('stroke', T.codeIn, { dur: 0.35, material: 'pen', gain: 0.9, pan: -0.5, minor: true });
      k.play('stroke', T.ship2Draw[0], { dur: 0.5, material: 'pen', gain: 1.0, pan: 0.2 });
      k.play('stroke', T.liveOut, { dur: 0.5, material: 'pen', gain: 0.9, pan: 0.1, minor: true });
      k.play('click', T.lamp2On, { gain: 0.8, pan: 0.2 }); k.play('ding', T.lamp2On + 0.03, { gain: 0.3, f: 'A5', pan: 0.2 });
      // deploy: crate pops on, rolls in, the shed works, the ship launches, the lamp lights, the 8 lands
      k.play('pop', T.crate.pop, { gain: 0.8, f: 480, pan: -0.6 });
      k.play('roller', T.crate.move[0], { dur: T.crate.move[1] - T.crate.move[0], gain: 0.6, pan: -0.5 });
      k.play('thud', T.crate.move[1] - 0.05, { gain: 0.35, pan: -0.5 });
      k.withMinor(() => { for (let i = 0; i < 12; i++) k.play('tick', K_lerp(T.build[0] + 0.15, T.build[1] - 0.15, i / 11), { gain: 0.5, f: 3800 + i * 120, pan: -0.45 }); });
      k.play('riser', T.ship1Lift - 0.3, { dur: 0.6, gain: 0.5 });
      k.play('stroke', T.ship1Draw[0], { dur: 0.6, material: 'pen', gain: 1.0, pan: -0.1 });
      k.play('click', T.lamp1On, { gain: 0.8, pan: -0.2 }); k.play('ding', T.lamp1On + 0.03, { gain: 0.32, f: 'C6', pan: -0.2 });
      k.play('paper', T.note1, { dur: 0.3, gain: 0.5, pan: -0.3 }); k.play('pop', W.address - 0.15, { gain: 0.7, f: 560, pan: -0.2 });
      k.play('tock', W.eight - 0.08, { gain: 0.7, f: 900, pan: -0.2 });
      // sleep: the lamp goes out and the ship settles into its plan; the dinghy arrives; it springs back
      k.play('paper', T.note2, { dur: 0.3, gain: 0.5, pan: 0.2 });
      k.play('click', T.lamp2Off, { gain: 0.6, pan: 0.2 });
      k.tone(T.sleep, { f: [[0, 392], [T.sleepDur, 147]], type: 'sine', dur: T.sleepDur + 0.2, gain: 0.07, a: 0.05, verb: 0.35 });
      k.play('tock', W.no - 0.05, { gain: 0.6, f: 700, pan: 0.2 });
      k.play('swish', T.dinghy[0], { dur: T.dinghy[1] - T.dinghy[0], gain: 0.7, pan: 0.35 });
      k.play('jump', T.wake, { gain: 0.5 }); k.play('click', T.lamp2Back, { gain: 0.8, pan: 0.2 }); k.play('ding', T.lamp2Back + 0.03, { gain: 0.3, f: 'E6', pan: 0.2 });
      k.play('tock', W.under - 0.05, { gain: 0.6, f: 900, pan: 0.2 });
      // heal: the build breaks, the cloud is drawn, the AI note is tied on, the fix snaps in, the lamp lights
      k.play('stroke', T.ship3Draw[0], { dur: 0.45, material: 'pen', gain: 1.0, pan: 0.5 });
      k.play('error', T.brk, { gain: 0.8, pan: 0.5 }); k.play('glitch', T.brk + 0.02, { gain: 0.5, pan: 0.5 });
      k.play('stroke', T.brk + 0.1, { dur: 0.5, material: 'pen', gain: 0.9, pan: 0.5, minor: true });
      k.play('paper', T.note3, { dur: 0.3, gain: 0.5, pan: 0.4 });
      k.play('stroke', T.mark3, { dur: 0.35, material: 'pen', gain: 0.9, pan: 0.4 }); k.play('pop', W.bug, { gain: 0.8, f: 650, pan: 0.45 });
      k.play('tock', T.fix, { gain: 0.8, f: 760, pan: 0.5 }); k.play('erase', T.fix + 0.1, { dur: 0.5, gain: 0.5, pan: 0.5, minor: true });
      k.play('click', T.lamp3On, { gain: 1.0, pan: 0.5 }); k.play('success', T.lamp3On + 0.04, { gain: 0.45, pan: 0.5 });
      // result: the section plane climbs, everything becomes real; all lamps flare on "live"
      k.play('whoosh', 27.9, { dur: 0.9, gain: 0.3 });
      const [f0, f1] = T.fill, fd = f1 - f0;
      k.noise(f0, { dur: fd, color: 'pink', filter: 'bandpass', f: [[0, 350], [fd, 2400]], q: 3.5, gain: 0.2, a: 0.35, verb: 0.25 });
      k.tone(f0, { f: [[0, 98], [fd, 196]], type: 'triangle', dur: fd, gain: 0.08, a: 0.5 });
      k.play('thud', f1 - 0.06, { gain: 0.25 });
      k.play('sparkle', T.flare, { gain: 0.8, n: 8 }); k.play('ding', T.flare + 0.02, { gain: 0.45, f: 'D6' });
      function K_lerp(a, b, u) { return a + (b - a) * u; }
    },
  });
  window.SHIPYARD_STYLE = style;
}
