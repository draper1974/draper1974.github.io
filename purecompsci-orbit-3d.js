// purecompsci hub: 3D mirror ball + resource orbit
// Drop-in for the homepage centrepiece. It reads everything from the page:
//   - colours from the CSS variables of the current mode (light / dark / disco)
//   - the 43 orbit dots (colour + opacity) from the spans your script puts in #ring
//   - the number and captions stay as normal HTML on top (#oCount, #oName, #oPapers)
// If WebGL is missing, nothing changes and the flat SVG version stays.
// With reduced motion on, the 3D version is drawn but holds still.

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js';

(function () {
  const orbit = document.querySelector('.orbit');
  const ringEl = document.getElementById('ring');
  if (!orbit || !ringEl) return;

  // ---------- renderer (bail out quietly if WebGL is unavailable)
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch (e) { return; }
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // colours are handled as plain sRGB numbers, like CSS
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const canvas = renderer.domElement;
  canvas.className = 'orbit3d';
  canvas.setAttribute('aria-hidden', 'true');
  orbit.insertBefore(canvas, orbit.firstChild);
  orbit.classList.add('is-3d');

  const style = document.createElement('style');
  style.textContent =
    '.orbit .orbit3d{position:absolute;inset:-9%;width:118%;height:118%;pointer-events:none;z-index:0}' +
    '.orbit.is-3d .ball,.orbit.is-3d .ring,.orbit.is-3d .spin{visibility:hidden}' +
    '.orbit.is-3d .centre{z-index:1}';
  document.head.appendChild(style);

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const M = 0.09;            // canvas margin around the orbit box (matches inset above)
  const HALF = 0.5 + M;      // half-size of what the camera shows at z = 0 (orbit box = 1 unit)
  const BALL_R = 0.35;
  const RING_R = 0.5;

  // ---------- colours from CSS
  const raw = (v) => { const c = new THREE.Color(); c.setStyle(v || '#000', THREE.LinearSRGBColorSpace); return c; };
  function cssColor(name) { return raw(getComputedStyle(document.documentElement).getPropertyValue(name).trim()); }
  function mode() { return document.documentElement.getAttribute('data-mode') || 'disco'; }

  // ---------- scene
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(22, 1, 0.1, 20);
  camera.position.set(0, 0, HALF / Math.tan(THREE.MathUtils.degToRad(11)));
  const world = new THREE.Group(); scene.add(world);

  // seeded random, so the ball looks the same on every visit
  let seed = 11;
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };

  // ---------- the mirror ball: tiles in latitude rows, like a real one
  const ROWS = 24, spacing = Math.PI * BALL_R / ROWS, tile = spacing * 0.42;
  const pos = [], pal = [], alpha = [], phase = [];
  for (let r = 0; r < ROWS; r++) {
    const lat = -Math.PI / 2 + (r + 0.5) * Math.PI / ROWS;
    const ringR = Math.cos(lat) * BALL_R;
    const n = Math.max(3, Math.round(2 * Math.PI * ringR / spacing));
    const off = rnd() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const lon = off + (i / n) * Math.PI * 2;
      pos.push(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon));
      pal.push(Math.floor(rnd() * 5));
      const glint = rnd() < 0.12;
      alpha.push(glint ? 1 : 0.2 + rnd() * 0.42);
      phase.push(glint ? rnd() * 6 : -1);
    }
  }
  const tileGeo = new THREE.InstancedBufferGeometry();
  tileGeo.index = new THREE.PlaneGeometry(1, 1).index;
  tileGeo.setAttribute('position', new THREE.PlaneGeometry(1, 1).getAttribute('position'));
  tileGeo.setAttribute('uv', new THREE.PlaneGeometry(1, 1).getAttribute('uv'));
  tileGeo.setAttribute('iDir', new THREE.InstancedBufferAttribute(new Float32Array(pos), 3));
  tileGeo.setAttribute('iPal', new THREE.InstancedBufferAttribute(new Float32Array(pal), 1));
  tileGeo.setAttribute('iAlpha', new THREE.InstancedBufferAttribute(new Float32Array(alpha), 1));
  tileGeo.setAttribute('iPhase', new THREE.InstancedBufferAttribute(new Float32Array(phase), 1));
  tileGeo.instanceCount = pal.length;

  const U = {
    uPal: { value: [0, 1, 2, 3, 4].map(() => new THREE.Color()) },
    uBg: { value: new THREE.Color() },
    uCore: { value: new THREE.Color() },
    uTime: { value: 0 },
    uR: { value: BALL_R },
    uTile: { value: tile },
    uSparkle: { value: 0 },
    uLight: { value: new THREE.Vector3(-0.4, 0.6, 0.7).normalize() },
    uRects: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }, // text boxes, device px
    uSoft: { value: 12 },
  };

  const tileMat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      attribute vec3 iDir; attribute float iPal; attribute float iAlpha; attribute float iPhase;
      uniform float uR, uTile, uTime;
      varying vec2 vUv; varying float vFacing, vAlpha, vPal; varying vec3 vN, vV;
      void main() {
        vec3 n = normalize(iDir);
        vec3 t = normalize(abs(n.y) > 0.99 ? cross(vec3(1.,0.,0.), n) : cross(vec3(0.,1.,0.), n));
        vec3 b = cross(n, t);
        vec3 p = n * (uR + 0.002) + (position.x * t + position.y * b) * uTile * 2.0;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vN = normalize(normalMatrix * n);
        vV = normalize(-mv.xyz);
        vFacing = dot(vN, vV);
        float a = iAlpha;
        if (iPhase >= 0.0) a = mix(1.0, 0.35, 0.5 - 0.5 * cos((uTime + iPhase) * 3.14159 / 3.0)); // the site's 6s glint
        vAlpha = a; vPal = iPal; vUv = uv;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uPal[5]; uniform vec3 uBg; uniform vec3 uCore; uniform float uSparkle; uniform vec3 uLight;
      uniform vec4 uRects[3]; uniform float uSoft;
      varying vec2 vUv; varying float vFacing, vAlpha, vPal; varying vec3 vN, vV;
      float rectDist(vec4 r, vec2 p) { vec2 d = max(max(r.xy - p, p - r.zw), 0.0); return length(d); }
      void main() {
        if (vFacing <= 0.0) discard;
        float d = length(vUv - 0.5) * 2.0;
        float aa = fwidth(d);
        float mask = 1.0 - smoothstep(1.0 - aa, 1.0, d);
        if (mask <= 0.0) discard;
        int k = int(vPal + 0.5);
        vec3 c = uPal[0];
        if (k == 1) c = uPal[1]; else if (k == 2) c = uPal[2]; else if (k == 3) c = uPal[3]; else if (k == 4) c = uPal[4];
        // limb: tiles toward the edge turn away from you and dim
        float limb = smoothstep(0.0, 0.55, vFacing);
        vec3 col = mix(uCore, c, vAlpha * (0.35 + 0.65 * limb));
        // mirror-ball flash where a tile reflects the light toward you
        vec3 r = reflect(-vV, vN);
        float flash = pow(max(dot(r, uLight), 0.0), 90.0) * uSparkle;
        col = mix(col, vec3(1.0), clamp(flash, 0.0, 1.0));
        // make room for the number and captions, like the site's room() does
        float room = 1.0;
        for (int i = 0; i < 3; i++) { if (uRects[i].z > uRects[i].x) room = min(room, smoothstep(0.0, uSoft, rectDist(uRects[i], gl_FragCoord.xy))); }
        col = mix(uCore, col, 0.1 + 0.9 * room);
        gl_FragColor = vec4(col, mask);
      }`,
  });
  tileMat.extensions = { derivatives: true };

  // the ball's core hides the tiles on the far side, with a soft sphere shading
  const coreMat = new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: `varying float vF; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vF = dot(normalize(normalMatrix*normal), normalize(-mv.xyz)); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uBg; uniform vec3 uCore; varying float vF; void main(){ gl_FragColor = vec4(mix(uBg, uCore, smoothstep(0.0, 0.9, vF)), 1.0); }`,
  });

  const ball = new THREE.Group();
  ball.add(new THREE.Mesh(new THREE.SphereGeometry(BALL_R * 0.99, 64, 48), coreMat));
  const tiles = new THREE.Mesh(tileGeo, tileMat); tiles.frustumCulled = false; tiles.renderOrder = 1;
  ball.add(tiles);
  ball.rotation.z = 0.26; // tilted axis, like a ball hanging slightly off true
  world.add(ball);

  // ---------- the orbit: one dot per resource, read from the page's own spans
  const spans = [].slice.call(ringEl.children);
  const N = spans.length;
  const ringTilt = new THREE.Group(), ringSpin = new THREE.Group();
  ringTilt.rotation.set(-0.66, 0, 0.2);   // lean the top away so the bottom swings toward you
  ringTilt.add(ringSpin); world.add(ringTilt);

  const dotPos = new Float32Array(N * 3), dotCol = new Float32Array(N * 3), dotA = new Float32Array(N);
  const ang = [];
  for (let k = 0; k < N; k++) {
    const a = (k / N) * Math.PI * 2 - Math.PI / 2;      // same order and start as the flat version
    ang.push(a);
    dotPos[k * 3] = Math.cos(a) * RING_R; dotPos[k * 3 + 1] = -Math.sin(a) * RING_R; dotPos[k * 3 + 2] = 0;
  }
  const dotGeo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  dotGeo.index = quad.index; dotGeo.setAttribute('position', quad.getAttribute('position')); dotGeo.setAttribute('uv', quad.getAttribute('uv'));
  const aPos = new THREE.InstancedBufferAttribute(dotPos, 3), aCol = new THREE.InstancedBufferAttribute(dotCol, 3), aA = new THREE.InstancedBufferAttribute(dotA, 1);
  dotGeo.setAttribute('iPos', aPos); dotGeo.setAttribute('iCol', aCol); dotGeo.setAttribute('iA', aA);
  dotGeo.instanceCount = N;
  const DU = { uSize: { value: 0.026 }, uBg: U.uBg, uEdge: { value: new THREE.Vector4(0, 0, 0, 0) } };
  const dotMat = new THREE.ShaderMaterial({
    uniforms: DU, transparent: true,
    vertexShader: /* glsl */`
      attribute vec3 iPos; attribute vec3 iCol; attribute float iA; uniform float uSize;
      varying vec2 vUv; varying vec3 vCol; varying float vA, vDepth;
      void main() {
        vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
        vDepth = mv.z;
        mv.xy += position.xy * uSize;          // camera-facing disc, drawn as a small sphere
        vUv = uv; vCol = iCol; vA = iA;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uBg; uniform vec4 uEdge; varying vec2 vUv; varying vec3 vCol; varying float vA, vDepth;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0; float d = length(p); float aa = fwidth(d);
        float mask = 1.0 - smoothstep(1.0 - aa, 1.0, d);
        if (mask <= 0.0) discard;
        vec3 n = vec3(p, sqrt(max(0.0, 1.0 - d * d)));
        float shade = 0.72 + 0.28 * dot(n, normalize(vec3(-0.45, 0.6, 0.65)));
        float spec = pow(max(dot(reflect(vec3(0.,0.,-1.), n), normalize(vec3(-0.45, 0.6, 0.65))), 0.0), 24.0) * 0.35;
        float back = smoothstep(-0.3, 0.3, (vDepth + ${(HALF / Math.tan(THREE.MathUtils.degToRad(11))).toFixed(4)})); // far side of the ring sits a little dimmer
        vec3 c = vCol * shade + spec;
        c = mix(uBg, c, vA * mix(0.55, 1.0, back));
        c = mix(c, uEdge.rgb, uEdge.a * smoothstep(0.72, 0.86, d)); // thin outline in light mode, as on the site
        gl_FragColor = vec4(c, mask);
      }`,
  });
  dotMat.extensions = { derivatives: true };
  const dots = new THREE.Mesh(dotGeo, dotMat); dots.frustumCulled = false; dots.renderOrder = 2;
  ringSpin.add(dots);

  // dashed track
  const track = new THREE.BufferGeometry().setFromPoints(
    Array.from({ length: 241 }, (_, i) => { const a = (i / 240) * Math.PI * 2; return new THREE.Vector3(Math.cos(a) * RING_R, Math.sin(a) * RING_R, 0); }));
  const trackMat = new THREE.LineDashedMaterial({ dashSize: 0.008, gapSize: 0.008, transparent: true });
  const trackLine = new THREE.Line(track, trackMat); trackLine.computeLineDistances();
  ringSpin.add(trackLine);

  // ---------- sync from the page
  // read each dot's colour from the style your script sets (e.g. "var(--dot-on)"),
  // not from the screen, so the dots' 0.3 s fade can't get in the way
  function dotColour(s) {
    const v = s.style.backgroundColor || '';
    const m = v.match(/var\((--[\w-]+)\)/);
    return m ? cssColor(m[1]) : raw(getComputedStyle(s).backgroundColor);
  }
  function syncDots() {
    const mine = [];
    spans.forEach((s, k) => {
      const c = dotColour(s);
      dotCol[k * 3] = c.r; dotCol[k * 3 + 1] = c.g; dotCol[k * 3 + 2] = c.b;
      dotA[k] = s.style.opacity !== '' ? parseFloat(s.style.opacity) : 1;
      if (/--dot-on\b/.test(s.style.backgroundColor)) mine.push(k);
    });
    aCol.needsUpdate = true; aA.needsUpdate = true;
    // bring the chosen course's lit arc round to the front
    if (mine.length) {
      // average angle of the arc (on the circle, so the wrap at the top is handled)
      let sx = 0, sy = 0; mine.forEach((k) => { sx += Math.cos(-ang[k]); sy += Math.sin(-ang[k]); });
      const mid = Math.atan2(sy, sx);
      let target = -Math.PI / 2 - mid;                  // the front of the tilted ring is its bottom
      while (target - spinTarget > Math.PI) target -= Math.PI * 2;
      while (target - spinTarget < -Math.PI) target += Math.PI * 2;
      spinTarget = target;
    }
    kick();
  }

  function syncTheme() {
    const m = mode();
    for (let i = 0; i < 5; i++) U.uPal.value[i].copy(cssColor('--d' + (i + 1)));
    U.uBg.value.copy(cssColor('--bg'));
    // the ball's body: a touch lighter than the page in the dark modes, a touch darker in light
    const panel = cssColor('--panel');
    U.uCore.value.copy(U.uBg.value).lerp(m === 'light' ? cssColor('--panel-2') : panel, m === 'light' ? 0.9 : 0.85);
    U.uSparkle.value = m === 'disco' ? 1.0 : m === 'dark' ? 0.45 : 0.25;
    DU.uSize.value = m === 'disco' ? 0.03 : 0.024;
    if (m === 'light') { const e = cssColor('--text'); DU.uEdge.value.set(e.r, e.g, e.b, 1); } else DU.uEdge.value.set(0, 0, 0, 0);
    const ring = cssColor('--ring'); trackMat.color.setRGB(ring.r, ring.g, ring.b, THREE.LinearSRGBColorSpace);
    trackMat.opacity = 0.9;
    syncDots();
    syncRoom();
  }

  // the text boxes, in canvas device pixels (origin bottom-left), so the ball can dim behind them
  function syncRoom() {
    const cr = canvas.getBoundingClientRect(); const dpr = renderer.getPixelRatio();
    ['oCount', 'oName', 'oPapers'].forEach((id, i) => {
      const el = document.getElementById(id); const v = U.uRects.value[i];
      if (!el || !el.textContent) { v.set(0, 0, 0, 0); return; }
      const rg = document.createRange(); rg.selectNodeContents(el); const t = rg.getBoundingClientRect();
      const trim = i ? 0 : t.height * 0.14;      // the big number's box is taller than its digits
      const pad = 3;
      v.set((t.left - cr.left - pad) * dpr, (cr.bottom - t.bottom + trim - pad) * dpr,
            (t.right - cr.left + pad) * dpr, (cr.bottom - t.top - trim + pad) * dpr);
    });
    U.uSoft.value = 14 * dpr;
    kick();
  }

  function resize() {
    const r = canvas.getBoundingClientRect();
    if (!r.width) return;
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / r.height; camera.updateProjectionMatrix();
    syncRoom();
  }

  // ---------- pointer: a gentle lean toward the cursor
  const lean = new THREE.Vector2(), leanT = new THREE.Vector2();
  window.addEventListener('pointermove', (e) => {
    const r = orbit.getBoundingClientRect();
    leanT.set(THREE.MathUtils.clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1.5, 1.5),
              THREE.MathUtils.clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1.5, 1.5));
    kick();
  }, { passive: true });

  // ---------- animation
  let spin = 0, spinTarget = 0, settle = 0, raf = 0, visible = true, last = performance.now(), t = 0;
  function frame(now) {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const still = reduce.matches;
    if (!still) t += dt;
    U.uTime.value = t;
    if (!still) ball.rotation.y += dt * (Math.PI * 2 / 40);            // one turn every 40 s
    // ring: ease to the chosen course, then drift like the flat one (a turn every 120 s)
    const diff = spinTarget - spin;
    spin += still ? diff : diff * Math.min(1, dt * 3.2);
    if (!still && Math.abs(diff) < 0.01) spinTarget -= dt * (Math.PI * 2 / 120);
    ringSpin.rotation.z = spin;
    if (still) lean.set(0, 0); else lean.lerp(leanT, Math.min(1, dt * 3));
    world.rotation.y = lean.x * 0.16; world.rotation.x = lean.y * 0.12;
    if (mode() === 'disco' && !still) U.uLight.value.set(Math.cos(t * 0.35) * 0.6, 0.55, 0.6 + Math.sin(t * 0.35) * 0.25).normalize();
    renderer.render(scene, camera);
    if (!still && visible) raf = requestAnimationFrame(frame);
  }
  function kick() { if (!raf && visible) { last = performance.now(); raf = requestAnimationFrame(frame); } }

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) kick(); }).observe(orbit);
  new MutationObserver(syncDots).observe(ringEl, { subtree: true, attributes: true, attributeFilter: ['style'] });
  ['oCount', 'oName', 'oPapers'].forEach((id) => { const el = document.getElementById(id); if (el) new MutationObserver(syncRoom).observe(el, { childList: true, characterData: true, subtree: true }); });
  window.addEventListener('cshub-mode', () => requestAnimationFrame(syncTheme));
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(syncRoom);
  reduce.addEventListener?.('change', kick);

  // start with the ring already facing the chosen course
  syncTheme(); spin = spinTarget; resize(); kick();

  // for testing: render a still at a given time
  window.__orbit3d = { renderAt(time) { t = time; ball.rotation.y = time * Math.PI * 2 / 40; U.uTime.value = time; renderer.render(scene, camera); }, stop() { visible = false; if (raf) cancelAnimationFrame(raf); raf = 0; } };
})();
