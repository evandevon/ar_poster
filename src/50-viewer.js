/* ---------- Viewer ---------- */
let stream = null, running = false, held = false, lastSeen = 0, pose = null;
const work = document.createElement('canvas');
const wctx = work.getContext('2d', { willReadFrequently: true });

function solve(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-10) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}
function homography(src, dst) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i], { x: u, y: v } = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  return solve(A, b);
}
function toCss(h) {
  return `matrix3d(${h[0]},${h[3]},0,${h[6]},${h[1]},${h[4]},0,${h[7]},0,0,1,0,${h[2]},${h[5]},0,1)`;
}

function videoToScreen(p, vw, vh) {
  const W = innerWidth, H = innerHeight;
  const s = Math.max(W / vw, H / vh);
  return { x: p.x * s + (W - vw * s) / 2, y: p.y * s + (H - vh * s) / 2 };
}

/* ---------- Media: YouTube players, autoplay, "Tap for sound" ---------- */
let ytQueue = [], ytPlayers = [], ytApi = null, autoStarted = false;
function loadYouTubeApi() {
  if (window.YT && YT.Player) return Promise.resolve();
  if (!ytApi) ytApi = new Promise(res => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { if (prev) prev(); res(); };
    const sc = document.createElement('script');
    sc.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(sc);
  });
  return ytApi;
}
function clearMedia() {
  ytPlayers.forEach(p => { try { p.player && p.player.destroy(); } catch (e) {} if (p.host) p.host.remove(); });
  ytPlayers = []; ytQueue = []; autoStarted = false;
  $('#layer').innerHTML = ''; $('#layer3d').innerHTML = '';
}
function addUnmute(wrap, fn) {
  if (wrap.querySelector('.unmute')) return;
  const b = document.createElement('button');
  b.className = 'unmute'; b.textContent = '🔇 Tap for sound';
  b.style.fontSize = Math.max(16, (wrap.offsetWidth || 300) * 0.06) + 'px';
  b.onclick = () => { fn(); b.remove(); };
  wrap.appendChild(b);
}
function playYT(entry) {
  const p = entry.player;
  try { p.playVideo(); } catch (e) { return; }
  // If the browser blocked playing with sound, play muted and offer a sound button.
  setTimeout(() => {
    const st = p.getPlayerState ? p.getPlayerState() : -1;
    if (st !== 1 && st !== 3) {
      if (entry.hidden) return; // audio only: leave the Play button for the user to tap
      p.mute(); p.playVideo(); addUnmute(entry.wrap, () => { p.unMute(); p.playVideo(); }); }
  }, 1500);
}
function setupYouTube() {
  const list = ytQueue; ytQueue = [];
  if (!list.length) return;
  loadYouTubeApi().then(() => {
    list.forEach(entry => {
      if (!entry.wrap.isConnected) return;
      ytPlayers.push(entry);
      let target = entry.div, w = entry.w, h = entry.h;
      if (entry.hidden) {
        // Audio only: the player sits off-screen; the AR button controls it.
        entry.host = document.createElement('div');
        entry.host.style.cssText = 'position:fixed;left:-10000px;top:0;width:320px;height:180px;';
        target = document.createElement('div');
        entry.host.appendChild(target);
        document.body.appendChild(entry.host);
        w = 320; h = 180;
        entry.btn.onclick = () => {
          if (!entry.ready) return;
          const st = entry.player.getPlayerState();
          if (st === 1 || st === 3) entry.player.pauseVideo(); else { entry.player.unMute(); entry.player.playVideo(); }
        };
      }
      entry.player = new YT.Player(target, {
        videoId: entry.id, width: w, height: h,
        playerVars: { playsinline: 1, rel: 0 },
        events: {
          onReady: () => { entry.ready = true; if (autoStarted && entry.auto) playYT(entry); },
          onStateChange: ev => {
            if (entry.onPlaying) entry.onPlaying(ev.data === 1 || ev.data === 3, null);
            if (entry.btn) entry.btn.textContent = (ev.data === 1 || ev.data === 3) ? '⏸ Pause audio' : '▶ Play audio';
          },
        },
      });
    });
  });
}
// Called on the Start camera tap: lets phones play these with sound later.
function unlockMedia() {
  document.querySelectorAll('#layer [data-auto]').forEach(m => {
    m.play().then(() => { if (!autoStarted) { m.pause(); m.currentTime = 0; } }).catch(() => {});
  });
}
// Called the first time the poster is found.
function startAutoplay() {
  if (autoStarted) return;
  autoStarted = true;
  document.querySelectorAll('#layer [data-auto]').forEach(m => {
    m.play().catch(() => {
      m.muted = true;
      m.play().then(() => addUnmute(m.closest('.ar-el') || m.parentElement, () => { m.muted = false; })).catch(() => {});
    });
  });
  ytPlayers.forEach(entry => { if (entry.auto && entry.ready) playYT(entry); });
}


// The poster's overlays: flat on the poster (#layer), placed in 3D (#layer3d) and standing models (#stand3d).
const layerEls = sel => [...$('#layer').querySelectorAll(sel), ...$('#layer3d').querySelectorAll(sel)];
function showOverlays(v) { for (const id of ['layer', 'layer3d', 'stand3d']) $('#' + id).style.visibility = v ? 'visible' : 'hidden'; }
function buildLayer() {
  modelsSpinning = null;
  clearMedia();
  const layer = $('#layer'), g = geo();
  layer.style.width = UNIT + 'px'; layer.style.height = UNIT * g.Hf + 'px';
  // Skip unfinished items. Items raised or stood up go in their own layer, each placed in 3D (33-space).
  (scene || []).filter(e => !problem(e)).forEach(e => {
    const w = makeEl(e, true);
    if (isFlat3d(e)) { w.dataset.k = scene.indexOf(e); $('#layer3d').appendChild(w); } else layer.appendChild(w);
  });
  const yt = ytQueue.slice();
  setupYouTube();
  layerStand = setupStandModels();
  browserAdvice(false);
  return yt;
}
// While the loading screen shows: wait for the poster's pictures, videos and players (each at most 8 s,
// so a slow or blocked site can't hold everything up). Returns how many there were.
let layerStand = null;
function trackLayerMedia(yt) {
  const layer = $('#layer'), once = (n, evs) => new Promise(r => evs.forEach(ev => n.addEventListener(ev, r, { once: true })));
  let n = 0;
  if (layerStand && Array.isArray(scene) && scene.some(isStand)) { n++; boot.wait(layerStand, 3, 20000); }
  layerEls('img').forEach(i => { if (!i.complete) { n++; boot.wait(once(i, ['load', 'error']), 1); } });
  layerEls('iframe').forEach(f => { n++; boot.wait(once(f, ['load', 'error']), 2); });
  layerEls('model-viewer').forEach(m => { n++; boot.wait(once(m, ['load', 'error']), 2, 15000); });
  layerEls('video,audio').forEach(m => { if (m.readyState < 1) { n++; boot.wait(once(m, ['loadedmetadata', 'error']), 1); } });
  if (yt && yt.length) {
    n += yt.length;
    boot.wait(loadYouTubeApi().then(() => new Promise(r => {
      const check = () => yt.every(e => e.ready || !e.wrap.isConnected) ? r() : setTimeout(check, 150);
      check();
    })), 2 * yt.length);
  }
  return n;
}
/* OneDrive videos only play inside this page when the browser sends Microsoft's cookie with them
   (a "third-party" cookie). Chrome on Android does; Samsung Internet, Firefox, Brave, private tabs,
   apps' built-in browsers and every iPhone browser don't. On Android the page can be reopened in
   Chrome (an intent: link). iPhones can't be helped this way: all their browsers block it. */
function browserInfo() {
  const ua = navigator.userAgent;
  const android = /Android/i.test(ua);
  const ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const inApp = /; wv\)|FBAN|FBAV|Instagram|Line\/|Snapchat/i.test(ua);
  const other = /SamsungBrowser|EdgA|OPR\/|Firefox|UCBrowser|YaBrowser|MiuiBrowser|HeyTapBrowser|DuckDuckGo|Vivaldi/i.test(ua) || !!navigator.brave;
  const name = (ua.match(/SamsungBrowser/) && 'Samsung Internet') || (ua.match(/Firefox/) && 'Firefox') || (ua.match(/EdgA/) && 'Edge') ||
               (ua.match(/OPR\//) && 'Opera') || (navigator.brave && 'Brave') || (inApp && "this app's built-in browser") || 'this browser';
  return { android, ios, chrome: android && /Chrome\/\d/.test(ua) && !other && !inApp, name };
}
let adviceShown = false;
function browserAdvice(failed) {
  if (adviceShown) return;
  const b = browserInfo();
  const hasOneDrive = Array.isArray(scene) && scene.some(e => e.t === 'o' && !problem(e) && playMode(e) !== 'tab');
  if (!hasOneDrive && !failed) return;
  let msg, btn = null;
  if (b.android && !b.chrome) {
    msg = 'The videos on this poster play best in Chrome. They may stay black in ' + b.name + '.';
    // Reopen this same poster in Chrome. (The page address, with the scene, goes before "#Intent".)
    const here = location.origin + location.pathname + (packed ? '#d=' + packed : location.hash);
    btn = { text: 'Open in Chrome', href: 'intent://' + here.replace(/^https?:\/\//, '') + '#Intent;scheme=https;package=com.android.chrome;end' };
  } else if (b.chrome && failed) {
    msg = "The video couldn't play. If this is a private (incognito) tab, open the poster in a normal Chrome tab: OneDrive videos don't play in private tabs.";
  } else if (b.ios && failed) {
    msg = "OneDrive videos can't play on the poster on iPhones and iPads. Tap the video to watch it in OneDrive.";
  } else return;
  adviceShown = true;
  const d = document.createElement('div'); d.id = 'browserTip'; d.setAttribute('role', 'status');
  const p = document.createElement('p'); p.textContent = msg; d.appendChild(p);
  const row = document.createElement('div');
  if (btn) { const a = document.createElement('a'); a.className = 'btn-primary'; a.textContent = btn.text; a.href = btn.href; row.appendChild(a); }
  const x = document.createElement('button'); x.type = 'button'; x.textContent = btn ? 'Not now' : 'OK'; x.onclick = () => d.remove(); row.appendChild(x);
  d.appendChild(row); document.body.appendChild(d);
}
const frameModel = () => { const g = geo(); return [{ x: 0, y: 0 }, { x: UNIT, y: 0 }, { x: UNIT, y: UNIT * g.Hf }, { x: 0, y: UNIT * g.Hf }]; };
const applyH = (h, x, y) => { const w = h[6] * x + h[7] * y + 1; return { x: (h[0] * x + h[1] * y + h[2]) / w, y: (h[3] * x + h[4] * y + h[5]) / w }; };

/* ---------- 3D models standing on the poster ----------
   A 3D model set to "stands up on the poster" is drawn in real 3D over the camera picture: from the
   poster's four corners on screen (and a typical phone lens), the camera's position relative to the
   poster is worked out, and the model is drawn as if it were standing on the paper. Looked at from the
   side, it is seen from the side. The editor's "3D preview" uses the same drawing, with a pretend camera
   that can be turned around the poster.
   Poster coordinates: frame widths, x to the right, y down the poster, z into the paper (so "up out of
   the paper" is -z). Uses three.js (shared with <model-viewer> through the page's import map). */
let threeLoad = null;
function ensureThree() {
  if (!threeLoad) threeLoad = Promise.all([import('three'), import('three/addons/loaders/GLTFLoader.js'), import('three/addons/environments/RoomEnvironment.js')])
    .then(([T, G, R]) => ({ T, GLTFLoader: G.GLTFLoader, RoomEnvironment: R.RoomEnvironment }))
    .catch(err => { threeLoad = null; throw err; });
  return threeLoad;
}
const isStand = e => e.t === 'm' && !!(e.f & STAND) && !!e.url;
// A typical phone camera: the focal length is about 0.77 x the long side of the picture.
const PHONE_F = 0.77;

// Camera pose from a homography (poster units -> screen pixels): rotation rows and translation, in the
// usual camera convention (x right, y down, z forward). f: focal length in screen pixels.
function poseFromH(h, f, cx, cy) {
  const a1 = [(h[0] - cx * h[6]) / f, (h[3] - cy * h[6]) / f, h[6]];
  const a2 = [(h[1] - cx * h[7]) / f, (h[4] - cy * h[7]) / f, h[7]];
  const a3 = [(h[2] - cx) / f, (h[5] - cy) / f, 1];
  const n = v => Math.hypot(v[0], v[1], v[2]), l = 2 / (n(a1) + n(a2));
  let r1 = a1.map(v => v * l), r2 = a2.map(v => v * l);
  const t = a3.map(v => v * l);
  const norm = v => { const k = n(v); return v.map(x => x / k); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // Make the axes exactly square to each other (measurements are never perfect).
  r1 = norm(r1); const d = r1[0] * r2[0] + r1[1] * r2[1] + r1[2] * r2[2]; r2 = norm(r2.map((v, i) => v - d * r1[i]));
  const r3 = cross(r1, r2);
  return { R: [r1, r2, r3], t };   // columns of the rotation: r1, r2, r3 (poster x, y, z in camera space)
}

// editor: the editor's 3D view (models that build themselves stay together until testBuild).
function makeStage(canvas, editor) {
  let L = null, renderer, scene, camera, root, sun, shade, env, moves = null;
  const items = new Map();   // element -> { stand, spin, e }
  let wantRender = true, spinning = false, last = 0, lastCall = 0;
  const st = {
    ready: false, count: 0,
    async init() {
      if (L) return;
      L = await ensureThree();
      const T = L.T;
      renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true });
      renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
      renderer.outputColorSpace = T.SRGBColorSpace;
      renderer.toneMapping = T.NeutralToneMapping;
      renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
      scene = new T.Scene();
      const pm = new T.PMREMGenerator(renderer);
      env = pm.fromScene(new L.RoomEnvironment(), 0.04).texture; scene.environment = env; pm.dispose();
      camera = new T.PerspectiveCamera(50, 1, 0.01, 1000);
      root = new T.Group(); root.matrixAutoUpdate = false; scene.add(root);
      sun = new T.DirectionalLight(0xffffff, 1.6);
      sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.002;
      root.add(sun); root.add(sun.target);
      shade = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShadowMaterial({ opacity: 0.3, side: T.DoubleSide }));
      shade.receiveShadow = true; root.add(shade);
      st.ready = true;
    },
    // Load the poster's standing models (again, when the poster or its items change).
    async setItems(els) {
      await st.init();
      const T = L.T, g = geo();
      // The paper that catches the shadows, and a light from above the poster's top-left.
      shade.position.set(0.5, g.Hf / 2, -0.0005); shade.scale.set(1.4, g.Hf + 0.4, 1);
      sun.position.set(0.1, -0.35, -1.6); sun.target.position.set(0.5, g.Hf / 2, 0);
      const sc = sun.shadow.camera; sc.left = sc.bottom = -1.2; sc.right = sc.top = 1.2; sc.near = 0.1; sc.far = 4; sc.updateProjectionMatrix();
      const keep = new Set(els);
      for (const [e, it] of items) if (!keep.has(e) || it.url !== e.url) { root.remove(it.stand); items.delete(e); }
      const jobs = els.filter(e => !items.has(e)).map(async e => {
        const it = { e, url: e.url, stand: new T.Group(), spin: new T.Group(), fit: new T.Group(), turn: new T.Group() };
        it.stand.matrixAutoUpdate = false;
        it.stand.add(it.spin); it.spin.add(it.fit); it.fit.add(it.turn);
        items.set(e, it); root.add(it.stand);
        try {
          let model;
          if (GLTF_NAME.test(e.url)) model = (await new L.GLTFLoader().loadAsync(fileSrc(e.url))).scene;
          else {
            // No .glb/.gltf in the name (a Tinkercad zip, or a Google Drive link): the first bytes say which it is.
            const r = await fetch(fileSrc(e.url));
            if (!r.ok) throw new Error('error ' + r.status);
            const buf = await r.arrayBuffer();
            e._zip = isZipBytes(buf);
            if (e._zip) {
              const tc = await loadTinkercad(T, buf);
              model = tc.scene; it.parts = tc.parts; it.partSize = tc.size;
              if (!moves) moves = buildMoves(T);
            } else model = (await new L.GLTFLoader().parseAsync(buf, fileSrc(e.url).replace(/[^\/]*([?#].*)?$/, ''))).scene;
          }
          model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
          it.turn.add(model); it.model = model;
          st.place(e);
        } catch (err) { it.failed = true; e._why = err && /zip|Tinkercad/.test(err.message) ? err.message : ''; mediaIssues.push({ t: Math.round(performance.now()), code: '3d-stand', msg: String(err && err.message || err).slice(0, 80) }); }
      });
      await Promise.all(jobs);
      for (const e of els) st.place(e);   // turned or moved since
      st.count = items.size; spinning = [...items.values()].some(it => it.e.f & AUTO);
      wantRender = true;
      return [...items.values()].filter(it => it.failed).map(it => it.e);
    },
    // Where a model sits: centred on its box, resting on the paper, turned as the author chose,
    // and as big as the box allows (its footprint fits the box).
    place(e) {
      const it = items.get(e); if (!it || !it.model) return;
      const T = L.T, q = (e.q || [0, 0, 0]).map(v => v * Math.PI / 180);
      it.turn.rotation.set(q[1], q[0], q[2], 'YXZ');
      // A model that builds itself is measured with its parts together (they may be apart just now).
      if (it.parts) { it.buildKey = ''; placeParts(T, moves, it, null, 0); }
      it.fit.position.set(0, 0, 0); it.fit.scale.setScalar(1); it.fit.updateMatrixWorld(true);
      const tmp = new T.Group(); tmp.add(it.fit); tmp.updateMatrixWorld(true);
      const box = new T.Box3().setFromObject(it.turn), size = box.getSize(new T.Vector3()), mid = box.getCenter(new T.Vector3());
      it.spin.add(it.fit);
      const s = Math.min(e.w / Math.max(1e-6, size.x), e.h / Math.max(1e-6, size.z));
      it.fit.scale.setScalar(s);
      it.fit.position.set(-mid.x * s, -box.min.y * s, -mid.z * s);
      // Model axes -> poster: model up (+Y) out of the paper (-z), model front (+Z) towards the
      // poster's bottom edge (+y); turned on the paper with the item's own turn.
      const r = (e.r || 0) * Math.PI / 180, c = Math.cos(r), sn = Math.sin(r);
      const B = new T.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1);
      const Rz = new T.Matrix4().set(c, -sn, 0, 0, sn, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
      it.stand.matrix.copy(new T.Matrix4().makeTranslation(e.x + e.w / 2, e.y + e.h / 2, -(e.z || 0)).multiply(Rz).multiply(B));
      it.stand.matrixWorldNeedsUpdate = true;
      if (it.parts) it.buildKey = '';   // (the parts go back where the build has them on the next frame)
      wantRender = true;
    },
    // Builds itself: play it once in the editor's 3D view, or again in the viewer (a tap on the model).
    testBuild(e) { const it = items.get(e); if (it && it.parts && e.build) { it.buildTest = 1; it.buildT0 = 0; wantRender = true; } return !!(it && it.parts); },
    replay(e) { const it = items.get(e); if (it && it.parts && e.build) { it.buildT0 = 0; wantRender = true; } },
    // Is this item a Tinkercad model with separate parts? (null: not loaded yet)
    partsOf(e) { const it = items.get(e); return it && it.model ? (it.parts ? it.parts.length : 0) : null; },
    // The camera, from rotation rows R (poster axes in camera space, as columns) and translation t,
    // focal length f and the canvas size in CSS pixels.
    setCamera(R, t, f, W, H) {
      if (!st.ready) return;
      const T = L.T;
      if (canvas.width !== Math.round(W * renderer.getPixelRatio()) || canvas.height !== Math.round(H * renderer.getPixelRatio())) renderer.setSize(W, H, false);
      camera.fov = 2 * Math.atan(H / 2 / f) * 180 / Math.PI; camera.aspect = W / H;
      const near = Math.max(0.005, Math.abs(t[2]) * 0.05); camera.near = near; camera.far = Math.abs(t[2]) * 20 + 10;
      camera.updateProjectionMatrix();
      const [r1, r2, r3] = R;   // columns
      // Camera convention (y down, z forward) -> three.js (y up, z backward): flip y and z.
      root.matrix.set(r1[0], r2[0], r3[0], t[0], -r1[1], -r2[1], -r3[1], -t[1], -r1[2], -r2[2], -r3[2], -t[2], 0, 0, 0, 1);
      root.matrixWorldNeedsUpdate = true;
      wantRender = true;
    },
    // From the poster's corners on screen (frame corners, clockwise from top-left).
    setCorners(pts, f, W, H) {
      const g = geo(), h = homography([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: g.Hf }, { x: 0, y: g.Hf }], pts);
      if (!h) return;
      const p = poseFromH(h, f, W / 2, H / 2);
      st.setCamera(p.R, p.t, f, W, H);
    },
    render(now) {
      if (!st.ready || !items.size) return;
      // Builds itself. The viewer only draws while the poster is in view, so a gap means it was lost (or
      // hidden): it plays again from the start when the poster is found again.
      const gap = lastCall && now - lastCall > 1000;
      lastCall = now;
      for (const it of items.values()) {
        if (!it.parts || !it.model) continue;
        if (gap) it.buildT0 = 0;
        const B = it.e.build, v = buildAmount(B, it, editor ? !!it.buildTest : true, editor, now);
        if (placeParts(L.T, moves, it, B, v)) wantRender = true;
        if (B && (editor ? it.buildTest : (B.repeat || !it.buildT0 || now - it.buildT0 < buildLength(B) * 1000 + 200))) wantRender = true;
      }
      if (spinning) {
        const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
        for (const it of items.values()) if (it.e.f & AUTO) it.spin.rotation.y += dt * 20 * Math.PI / 180;
        wantRender = true;
      }
      last = now;
      if (!wantRender) return;
      wantRender = false;
      renderer.render(scene, camera);
    },
    // For testing: draw the frame's outline in 3D (should sit exactly on the printed frame).
    outline() {
      const T = L.T, g = geo(), pts = [[0, 0], [1, 0], [1, g.Hf], [0, g.Hf], [0, 0]].map(([x, y]) => new T.Vector3(x, y, 0));
      root.add(new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: 0xff0000 })));
      const post = new T.Mesh(new T.CylinderGeometry(0.01, 0.01, 0.3), new T.MeshBasicMaterial({ color: 0x00ff00 }));
      post.rotation.x = Math.PI / 2; post.position.set(0.5, g.Hf / 2, -0.15); root.add(post);   // a stick standing up from the middle
      wantRender = true;
    },
    clear() { for (const it of items.values()) root.remove(it.stand); items.clear(); st.count = 0; spinning = false; if (renderer) renderer.clear(); },
    // Which standing model (if any) is at this screen point (CSS pixels relative to the canvas)?
    hit(x, y, W, H) {
      if (!st.ready || !items.size) return null;
      const T = L.T, ray = new T.Raycaster();
      ray.setFromCamera(new T.Vector2(x / W * 2 - 1, -(y / H) * 2 + 1), camera);
      scene.updateMatrixWorld(true);
      for (const it of items.values()) if (it.model && ray.intersectObject(it.model, true).length) return it.e;
      return null;
    }
  };
  return st;
}

// The viewer's stage: a see-through canvas over the camera picture.
let viewStage = null;
async function setupStandModels() {
  const els = Array.isArray(scene) ? scene.filter(e => isStand(e) && !problem(e)) : [];
  if (!els.length) { if (viewStage) viewStage.clear(); return; }
  if (!viewStage) viewStage = makeStage($('#stand3d'));
  try {
    const failed = await viewStage.setItems(els);
    failed.forEach(e => { const w = $('#layer').querySelector(`.ar-el[data-mid="${scene.indexOf(e)}"]`); if (w && e._why) showTrouble(w, e._why, '3d', null, e.w * UNIT, e.h * UNIT); else if (w) whyFailed(fileSrc(e.url), '3D model').then(m => showTrouble(w, m || "This 3D model couldn't be loaded.", '3d', null, e.w * UNIT, e.h * UNIT)); });
  } catch (err) {
    mediaIssues.push({ t: Math.round(performance.now()), code: '3d-lib', msg: String(err && err.message || err).slice(0, 80) });
    $('#layer').querySelectorAll('.ar-el[data-mid]').forEach(w => showTrouble(w, "This browser couldn't start the 3D view. Updating the phone's software may help.", '3d', null, w.offsetWidth, w.offsetHeight));
  }
}
/* ---------- Items in 3D space ----------
   Every item can be raised above the poster (z: height, in frame widths), stood up (a: tilt in degrees,
   0 = lying flat on the poster, 90 = standing up on its bottom edge) and leaned (b: turned within its
   own surface), on top of its place (x, y), turn (r) and size (w, h). All zero = lying flat, as always.
   A flat item that is raised or tilted is still an ordinary page element (so videos and buttons keep
   working): its four corners are worked out in 3D, seen through the camera, and the element is
   stretched onto them with a CSS perspective transform, one per item.
   Poster coordinates: frame widths, x right, y down the poster, z into the paper (up = -z).
   A camera: { M (poster axes seen from the camera, as columns), t, f (focal length, px), W, H }. */
const isFlat3d = e => !isStand(e) && !!(e.z || e.a || e.b);
const D2R = Math.PI / 180;
// The item's corners in 3D (top-left, top-right, bottom-right, bottom-left).
function flatCorners(e) {
  const r = (e.r || 0) * D2R, a = (e.a || 0) * D2R, b = (e.b || 0) * D2R;
  const cr = Math.cos(r), sr = Math.sin(r), ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
  const cx = e.x + e.w / 2, cy = e.y + e.h / 2, z = -(e.z || 0);
  // Turned on the poster about the item's middle; it stands up (tilts) about its bottom edge.
  const ax = cx + (-sr) * (e.h / 2), ay = cy + cr * (e.h / 2);          // middle of the bottom edge
  return [[0, 0], [e.w, 0], [e.w, e.h], [0, e.h]].map(([u, v]) => {
    let du = u - e.w / 2, dv = v - e.h;                                 // from the bottom edge's middle
    [du, dv] = [du * cb - dv * sb, du * sb + dv * cb];                  // lean, within its surface
    const lx = du, ly = dv * ca, lz = dv * sa;                          // tilted up out of the paper
    return [ax + lx * cr - ly * sr, ay + lx * sr + ly * cr, z + lz];
  });
}
function camProject(cam, P) {
  const M = cam.M, c = [0, 1, 2].map(i => M[0][i] * P[0] + M[1][i] * P[1] + M[2][i] * P[2] + cam.t[i]);
  return { x: cam.f * c[0] / c[2] + cam.W / 2, y: cam.f * c[1] / c[2] + cam.H / 2, z: c[2] };
}
// The camera from the frame's corners on screen (and a focal length).
function camFromCorners(pts, f, W, H) {
  const g = geo(), h = homography([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: g.Hf }, { x: 0, y: g.Hf }], pts);
  if (!h) return null;
  const p = poseFromH(h, f, W / 2, H / 2);
  return { M: p.R, t: p.t, f, W, H };
}
// Put a flat item's element onto its place in 3D, as seen by the camera.
function placeFlat3d(wrap, e, cam) {
  const P = flatCorners(e).map(c => camProject(cam, c));
  if (P.some(p => !(p.z > 0.01))) { wrap.style.visibility = 'hidden'; return; }   // behind the camera
  const W = e.w * UNIT, H = e.h * UNIT;
  const h = homography([{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }], P);
  if (!h) { wrap.style.visibility = 'hidden'; return; }
  wrap.style.visibility = '';
  Object.assign(wrap.style, { left: '0px', top: '0px', transformOrigin: '0 0', transform: toCss(h) });
}
// Where a screen point lands on the flat level at height `lift` (a ray from the camera).
function rayToLevel(cam, sx, sy, lift) {
  const M = cam.M, d = [(sx - cam.W / 2) / cam.f, (sy - cam.H / 2) / cam.f, 1];
  // In poster coordinates: camera position C = -M^T t, direction M^T d.
  const mt = v => [0, 1, 2].map(j => M[j][0] * v[0] + M[j][1] * v[1] + M[j][2] * v[2]);
  const C = mt(cam.t).map(v => -v), dir = mt(d), z = -(lift || 0);
  if (Math.abs(dir[2]) < 1e-6) return null;
  const s = (z - C[2]) / dir[2];
  if (s <= 0) return null;
  return { x: C[0] + s * dir[0], y: C[1] + s * dir[1] };
}
// The point an item stands on (its base), in 3D: where the move/raise/turn handles go.
function itemBase(e) {
  if (isStand(e)) return [e.x + e.w / 2, e.y + e.h / 2, -(e.z || 0)];
  const c = flatCorners(e);
  return [(c[2][0] + c[3][0]) / 2, (c[2][1] + c[3][1]) / 2, (c[2][2] + c[3][2]) / 2];
}
function itemTop(e) {
  if (isStand(e)) return [e.x + e.w / 2, e.y + e.h / 2, -(e.z || 0) - Math.max(e.w, e.h) * 0.8];
  const c = flatCorners(e);
  return [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2, (c[0][2] + c[1][2]) / 2];
}
/* ---------- The editor's 3D view ----------
   The poster seen from an angle (as if lying on a table), with everything in its place in 3D. Items
   can still be picked and arranged here, with three simple handles instead of a full 3D gizmo:
     drag the item       slides it around (at its height), like moving a toy across a table
     ↕ handle            raises or lowers it
     ⟲ handle            turns it
     ⤢ handle            makes it bigger or smaller
   Drag empty space to look around; the view buttons jump to set angles. A pretend camera gives both
   the poster's corners on screen (flat items move with it) and the 3D camera for models. */
let pv3d = null, editorStage = null, pv3dRaf = 0;
const VIEWS = { front: [0, 89.9], angle: [20, 48], low: [0, 16], side: [90, 18] };
function set3dPreview(on) {
  const pv = $('#preview'), b = $('#view3d');
  if (on && !pv3d) {
    if (typeof setPosterMode === 'function') setPosterMode(false);
    pv3d = { az: 20, el: 48 };
    pv.classList.add('pv3d'); b.setAttribute('aria-pressed', 'true'); b.textContent = '2D view';
    if (!editorStage) editorStage = makeStage($('#pvStand'), true);
    $('#pvStand').hidden = false; $('#pv3dBar').hidden = false;
    renderPreview(); renderInspector();
    const loop = now => { if (!pv3d) return; editorStage.render(now); pv3dRaf = requestAnimationFrame(loop); };
    pv3dRaf = requestAnimationFrame(loop);
  } else if (!on && pv3d) {
    pv3d = null; cancelAnimationFrame(pv3dRaf);
    pv.classList.remove('pv3d'); b.setAttribute('aria-pressed', 'false'); b.textContent = '3D view';
    $('#pvStand').hidden = true; $('#pv3dBar').hidden = true; $('#pv3dHandles').hidden = true;
    $('#pvLayer3d').innerHTML = '';
    renderPreview(); renderInspector();
  }
}
function setView(name) {
  if (!pv3d) set3dPreview(true);
  [pv3d.az, pv3d.el] = VIEWS[name];
  apply3d();
}
function refresh3dPreview() {
  if (!pv3d) return;
  editorStage.setItems(scene.filter(e => isStand(e) && !problem(e))).then(() => apply3d())
    .catch(() => { $('#pv3dMsg').textContent = "3D models can't be shown in this browser."; });
  apply3d();
}
function apply3d() {
  if (!pv3d) return;
  const g = geo(), pv = $('#preview'), W = pv.clientWidth, H = pv.clientHeight;
  const f = 0.9 * Math.max(W, H), az = pv3d.az * D2R, el = Math.min(89.9, pv3d.el) * D2R;
  const C = [0.5, g.Hf / 2, 0];
  const span = Math.max((1 + 2 * g.M) * f / (0.8 * W), (g.Hf + 2 * g.M) * f / (0.75 * H));
  const d = span / zoomF;
  // Camera on a sphere around the poster's middle; "up" is out of the paper (-z).
  const P = [C[0] + d * Math.cos(el) * Math.sin(az), C[1] + d * Math.cos(el) * Math.cos(az), C[2] - d * Math.sin(el)];
  const sub = (a, b) => a.map((v, i) => v - b[i]), nrm = v => { const k = Math.hypot(...v); return v.map(x => x / k); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const fwd = nrm(sub(C, P)), right = nrm(cross(fwd, [0, 0, -1])), down = cross(fwd, right);
  const rows = [right, down, fwd], t = rows.map(r => -(r[0] * P[0] + r[1] * P[1] + r[2] * P[2]));
  // Columns: the poster's axes seen from the camera.
  const cam = pv3d.cam = { M: [[right[0], down[0], fwd[0]], [right[1], down[1], fwd[1]], [right[2], down[2], fwd[2]]], t, f, W, H };
  const corners = [[0, 0], [1, 0], [1, g.Hf], [0, g.Hf]].map(([x, y]) => camProject(cam, [x, y, 0]));
  const h = homography(frameModel(), corners);
  if (h) $('#pvLayer').style.transform = toCss(h);
  $('#pvLayer3d').querySelectorAll('.ar-el').forEach(w => { const e = scene[+w.dataset.i]; if (e) placeFlat3d(w, e, cam); });
  for (const e of scene) if (isStand(e)) editorStage.place(e);
  editorStage.setCamera(cam.M, t, f, W, H);
  draw3dHandles();
}
// The handles for the selected item, placed around where it stands.
function draw3dHandles() {
  const box = $('#pv3dHandles'), e = scene[sel];
  if (!pv3d || !e || !pv3d.cam) { box.hidden = true; return; }
  const cam = pv3d.cam, B = camProject(cam, itemBase(e)), T = camProject(cam, itemTop(e));
  if (!(B.z > 0 && T.z > 0)) { box.hidden = true; return; }
  box.hidden = false;
  const put = (k, x, y) => { const n = box.querySelector(`[data-h="${k}"]`); n.style.left = x + 'px'; n.style.top = y + 'px'; };
  const topY = Math.min(T.y, B.y) - 34;
  put('base', B.x, B.y);
  put('lift', T.x, topY);
  put('turn', B.x + 52, B.y + 6);
  put('size', B.x - 52, B.y + 6);
  $('#pv3dHandles .h-stem').style.cssText = `left:${T.x}px;top:${topY}px;height:${Math.max(0, B.y - topY)}px`;
}
// Pointer down on the preview in 3D: a handle, an item (pick it and slide it), or empty space (look around).
function down3d(ev, i) {
  if (ev.target.closest && ev.target.closest('#pv3dBar')) return;   // the view buttons handle themselves
  ev.preventDefault(); ev.stopPropagation();
  const pv = $('#preview'), r = pv.getBoundingClientRect(), sx = ev.clientX - r.left, sy = ev.clientY - r.top;
  const knob = ev.target.closest && ev.target.closest('[data-h]');
  if (knob && sel >= 0 && knob.dataset.h !== 'base') return drag3d(ev, scene[sel], knob.dataset.h);
  if (i === undefined) {
    const m = editorStage && editorStage.hit(sx, sy, r.width, r.height);
    if (m) i = scene.indexOf(m);
  }
  if (i !== undefined && i >= 0) { if (sel !== i) select(i); return drag3d(ev, scene[i], 'move'); }
  orbit3d(ev);
}
function drag3d(ev, e, what) {
  const pv = $('#preview'), r = pv.getBoundingClientRect(), cam = pv3d.cam;
  pv.setPointerCapture(ev.pointerId);
  const o = { x: e.x, y: e.y, w: e.w, h: e.h, r: e.r || 0, z: e.z || 0 };
  const sx = ev.clientX - r.left, sy = ev.clientY - r.top;
  const p0 = rayToLevel(cam, sx, sy, o.z);
  const B = camProject(cam, itemBase(e)), U = camProject(cam, itemBase(e).map((v, k) => k === 2 ? v - 0.1 : v));
  const up = [U.x - B.x, U.y - B.y], up2 = up[0] * up[0] + up[1] * up[1] || 1;
  const d0 = Math.hypot(sx - B.x, sy - B.y) || 1;
  let moved = false;
  const move = m => {
    const x = m.clientX - r.left, y = m.clientY - r.top;
    if (Math.abs(x - sx) + Math.abs(y - sy) > 3) moved = true;
    if (what === 'move' && p0) {
      const p = rayToLevel(cam, x, y, o.z); if (!p) return;
      e.x = snap(o.x + p.x - p0.x); e.y = snap(o.y + p.y - p0.y);
    } else if (what === 'lift') {
      const dz = ((x - sx) * up[0] + (y - sy) * up[1]) / up2 * 0.1;
      e.z = Math.max(0, Math.min(3, Math.round((o.z + dz) * 200) / 200)); if (!e.z) delete e.z;
    } else if (what === 'turn') {
      let a = o.r + (x - sx) * 0.6;
      a = m.shiftKey ? Math.round(a) : Math.round(a / 15) * 15;
      e.r = ((a % 360) + 540) % 360 - 180; if (e.r === -180) e.r = 180;
    } else if (what === 'size') {
      const k = Math.max(0.1, Math.min(10, Math.hypot(x - B.x, y - B.y) / d0));
      const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
      e.w = snap(Math.max(0.02, Math.min(3, o.w * k))); e.h = snap(Math.max(0.02, Math.min(3, o.h * k)));
      e.x = cx - e.w / 2; e.y = cy - e.h / 2;
    }
    apply3d(); syncNums();
  };
  const end = () => {
    pv.removeEventListener('pointermove', move); pv.removeEventListener('pointerup', end); pv.removeEventListener('pointercancel', end);
    if (moved) { renderPreview(); changed(false); }
  };
  pv.addEventListener('pointermove', move); pv.addEventListener('pointerup', end); pv.addEventListener('pointercancel', end);
}
// Dragging empty space looks around the poster (a tap on empty space unselects).
function orbit3d(ev) {
  const pv = $('#preview'); pv.setPointerCapture(ev.pointerId);
  let x = ev.clientX, y = ev.clientY, moved = false;
  const sx = x, sy = y;
  const move = m => {
    if (Math.abs(m.clientX - sx) + Math.abs(m.clientY - sy) > 3) moved = true;
    pv3d.az -= (m.clientX - x) * 0.4; pv3d.el = Math.max(8, Math.min(89.9, pv3d.el + (m.clientY - y) * 0.3));
    x = m.clientX; y = m.clientY; apply3d();
  };
  const up = () => {
    pv.removeEventListener('pointermove', move); pv.removeEventListener('pointerup', up); pv.removeEventListener('pointercancel', up);
    if (!moved && sel >= 0) select(-1);
  };
  pv.addEventListener('pointermove', move); pv.addEventListener('pointerup', up); pv.addEventListener('pointercancel', up);
}
/* ---------- Finding the poster's black frame ----------
   Works on a small copy of the camera picture. Finds dark blobs, takes the outline
   (convex hull) of each, and looks for the frame's shape: four long straight sides
   plus one short diagonal side where the QR corner cuts the frame (bottom-left).
   The four sides are fitted as straight lines and the corners are where they meet.
   Returns the frame's corners [TL, TR, BR, BL] in video pixels, or null. */
const fCanvas = document.createElement('canvas');
const fCtx = fCanvas.getContext('2d', { willReadFrequently: true });
function convexHull(pts) {
  pts.sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lo = [], up = [];
  for (const p of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  up.pop(); lo.pop();
  return lo.concat(up);
}
// Simplify a closed outline to its main corners (Douglas-Peucker).
function simplifyClosed(poly, eps) {
  const n = poly.length;
  if (n < 4) return poly;
  let a = 0, b = 0, best = -1;
  for (let i = 0; i < n; i++) { const d = (poly[i].x - poly[0].x) ** 2 + (poly[i].y - poly[0].y) ** 2; if (d > best) { best = d; b = i; } }
  const dp = (pts) => {
    if (pts.length < 3) return pts;
    const A = pts[0], B = pts[pts.length - 1], L = Math.hypot(B.x - A.x, B.y - A.y) || 1;
    let idx = -1, dmax = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const d = Math.abs((B.x - A.x) * (A.y - pts[i].y) - (A.x - pts[i].x) * (B.y - A.y)) / L;
      if (d > dmax) { dmax = d; idx = i; }
    }
    if (dmax <= eps) return [A, B];
    const l = dp(pts.slice(0, idx + 1)), r = dp(pts.slice(idx));
    return l.slice(0, -1).concat(r);
  };
  const half1 = dp(poly.slice(a, b + 1)), half2 = dp(poly.slice(b).concat([poly[a]]));
  return half1.slice(0, -1).concat(half2.slice(0, -1));
}
function fitLine(pts, P, Q) {
  // Least-squares line through the outline points lying along segment P-Q.
  const dx = Q.x - P.x, dy = Q.y - P.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
  const sel = pts.filter(p => {
    const t = ((p.x - P.x) * ux + (p.y - P.y) * uy) / L;
    const d = Math.abs((p.x - P.x) * uy - (p.y - P.y) * ux);
    return t > 0.08 && t < 0.92 && d < 2.5;
  });
  if (sel.length < 6) return { px: P.x, py: P.y, ux, uy };
  let mx = 0, my = 0; sel.forEach(p => { mx += p.x; my += p.y; }); mx /= sel.length; my /= sel.length;
  let sxx = 0, sxy = 0, syy = 0; sel.forEach(p => { const a = p.x - mx, b = p.y - my; sxx += a * a; sxy += a * b; syy += b * b; });
  const th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  let vx = Math.cos(th), vy = Math.sin(th);
  if (vx * ux + vy * uy < 0) { vx = -vx; vy = -vy; }
  return { px: mx, py: my, ux: vx, uy: vy };
}
function meet(l1, l2) {
  const d = l1.ux * l2.uy - l1.uy * l2.ux;
  if (Math.abs(d) < 1e-6) return null;
  const t = ((l2.px - l1.px) * l2.uy - (l2.py - l1.py) * l2.ux) / d;
  return { x: l1.px + t * l1.ux, y: l1.py + t * l1.uy };
}
// The QR-corner cut must be where it should be. Just inside the poster's edge (between the edge
// and the QR) it's white paper in the QR corner, but black frame just above and just to the right.
// Several samples are compared as ratios, so it works in dim, bright or uneven light.
// Returns true/false, or null if the poster is too small in the picture to tell.
// `hm` maps layout (frame widths x S) to image pixels.
// Reads a small patch of the camera picture at full resolution (for checks that need fine detail).
// Coordinates are video pixels; `region` is a list of layout points [u, v] whose area to read.
const nCanvas = document.createElement('canvas');
const nCtx = nCanvas.getContext('2d', { willReadFrequently: true });
/* ---------- Getting the camera picture ----------
   Each detection attempt needs the camera picture in memory. Two ways:
   1. Fast way (Chrome/Android): each camera picture is handed to us directly (MediaStreamTrackProcessor),
      and only the part we need is copied, in the background (VideoFrame.copyTo), as brightness values -
      the page doesn't freeze while it waits. Phones often deliver pictures turned sideways and with
      a slightly different brightness scale, so the first pictures are compared with the normal way to
      learn the turn and the scale; if they don't match well, the fast way is switched off.
   2. Normal way (iPhone, or if the fast way isn't available): draw the video into a memory canvas and
      read it back - once per attempt, never more.
   Either way the tracking reads brightness through snapCanvas.gray(X, Y), in the copy's pixels. */
const snapCanvas = document.createElement('canvas');
const snapCtx = snapCanvas.getContext('2d', { willReadFrequently: true });
// The copy is at most 1280 pixels on its long side (some phones deliver more): all the tracking
// works in the copy's pixels, and the overlay only needs the shape of the picture, so nothing else changes.
const SNAP_MAX = 1280;
const vfs = { reader: null, latest: null, ok: null, cal: null, tries: 0, note: '' };
function startFrameReader(track) {
  stopFrameReader();
  if (vfs.ok === false || !window.MediaStreamTrackProcessor || !track) return;
  let reader;
  try { reader = new MediaStreamTrackProcessor({ track }).readable.getReader(); } catch (e) { vfs.note = 'no processor'; return; }
  vfs.reader = reader;
  (async () => {
    while (vfs.reader === reader) {
      let res;
      try { res = await reader.read(); } catch (e) { break; }
      if (res.done) break;
      if (vfs.reader !== reader) { res.value.close(); break; }
      if (vfs.latest) vfs.latest.close();     // keep only the newest picture
      vfs.latest = res.value;
      if (rec.on) rec.perf.cam++;
    }
    if (vfs.reader === reader) vfs.reader = null;   // the camera stopped: fall back to the normal way until restarted
  })();
}
function stopFrameReader() {
  const r = vfs.reader; vfs.reader = null;
  if (r) { try { r.cancel(); } catch (e) {} }
  if (vfs.latest) { vfs.latest.close(); vfs.latest = null; }
  vfs.cal = null;
}
const vfActive = () => !!vfs.reader && vfs.ok !== false;
// Copies part of a VideoFrame (frame pixels) as brightness, in the background.
const Y_FORMATS = ['I420', 'I420A', 'I422', 'I444', 'NV12', 'NV12A', 'I420P10', 'I444P10'];
async function vfCopy(frame, x0, y0, x1, y1) {
  const vr = frame.visibleRect, fw = vr.width, fh = vr.height;
  x0 = Math.max(0, Math.floor(x0 / 2) * 2); y0 = Math.max(0, Math.floor(y0 / 2) * 2);
  x1 = Math.min(fw, Math.ceil(x1 / 2) * 2); y1 = Math.min(fh, Math.ceil(y1 / 2) * 2);
  if (x1 - x0 < 2 || y1 - y0 < 2) return null;
  const rect = { x: vr.x + x0, y: vr.y + y0, width: x1 - x0, height: y1 - y0 };
  const fmt = frame.format, yuv = Y_FORMATS.includes(fmt);
  if (!yuv && !/^(RGBA|RGBX|BGRA|BGRX)$/.test(fmt || '')) throw new Error('format ' + fmt);
  const buf = new Uint8Array(frame.allocationSize({ rect }));
  const lay = await frame.copyTo(buf, { rect });
  const off = lay[0].offset, st = lay[0].stride, bgr = fmt && fmt[0] === 'B';
  const w = x1 - x0;
  // Brightness at frame pixel (fx, fy), or NaN outside the copied part.
  const get = yuv
    ? (fx, fy) => (fx < x0 || fy < y0 || fx >= x1 || fy >= y1) ? NaN : buf[off + (fy - y0) * st + (fx - x0)]
    : (fx, fy) => {
        if (fx < x0 || fy < y0 || fx >= x1 || fy >= y1) return NaN;
        const i = off + (fy - y0) * st + (fx - x0) * 4;
        return bgr ? buf[i + 2] * 0.3 + buf[i + 1] * 0.59 + buf[i] * 0.11 : buf[i] * 0.3 + buf[i + 1] * 0.59 + buf[i + 2] * 0.11;
      };
  return { get, w, fw, fh };
}
// The four ways a camera picture can be turned relative to what's shown. Returns a function from
// shown-picture pixels (x, y in the video's own size vw x vh) to frame pixels, or null if the sizes don't fit.
function vfMapper(rot, vw, vh, fw, fh) {
  const odd = rot === 90 || rot === 270;
  const s = fw / (odd ? vh : vw);
  if (Math.abs(fh / (odd ? vw : vh) - s) > 0.02 * s) return null;
  if (rot === 0) return (x, y) => [Math.round(x * s), Math.round(y * s)];
  if (rot === 90) return (x, y) => [Math.round(y * s), Math.round((vw - 1 - x) * s)];
  if (rot === 180) return (x, y) => [Math.round((vw - 1 - x) * s), Math.round((vh - 1 - y) * s)];
  return (x, y) => [Math.round((vh - 1 - y) * s), Math.round(x * s)];
}
// Learn the turn and brightness scale by comparing a picture both ways (done when the camera starts).
async function vfCalibrate(video, frame) {
  vfs.tries++;
  const vw = video.videoWidth, vh = video.videoHeight;
  const full = await vfCopy(frame, 0, 0, frame.visibleRect.width, frame.visibleRect.height);
  const c = document.createElement('canvas'); c.width = vw; c.height = vh;
  const cx = c.getContext('2d', { willReadFrequently: true }); cx.drawImage(video, 0, 0);
  const d = cx.getImageData(0, 0, vw, vh).data;
  let best = null;
  for (const rot of [0, 90, 180, 270]) {
    const map = vfMapper(rot, vw, vh, full.fw, full.fh);
    if (!map) continue;
    let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
    for (let k = 0; k < 600; k++) {
      const x = 4 + ((k * 7919) % (vw - 8)), y = 4 + ((k * 104729) % (vh - 8));
      const [fx, fy] = map(x, y), Y = full.get(fx, fy);
      if (isNaN(Y)) continue;
      const i = (y * vw + x) * 4, G = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
      n++; sx += Y; sy += G; sxx += Y * Y; syy += G * G; sxy += Y * G;
    }
    if (n < 100) continue;
    const vx = sxx - sx * sx / n, vy = syy - sy * sy / n, cov = sxy - sx * sy / n;
    const r = cov / Math.sqrt(Math.max(1e-9, vx * vy));
    if (!best || r > best.r) best = { rot, r, a: cov / Math.max(1e-9, vx), b: (sy - cov / Math.max(1e-9, vx) * sx) / n };
  }
  if (best && best.r > 0.8) { vfs.cal = best; vfs.ok = true; }
  else if (vfs.tries >= 4) { vfs.ok = false; vfs.note = 'mismatch ' + (best ? best.r.toFixed(2) : '-'); stopFrameReader(); }
}
// Take the newest camera picture. `around`: just that area is needed (while following the poster).
async function snapshot(video, around, tight) {
  const k = Math.min(1, SNAP_MAX / Math.max(video.videoWidth, video.videoHeight));
  const w = Math.round(video.videoWidth * k), h = Math.round(video.videoHeight * k);
  if (snapCanvas.width !== w || snapCanvas.height !== h) { snapCanvas.width = w; snapCanvas.height = h; }
  snapCanvas.videoWidth = w; snapCanvas.videoHeight = h; snapCanvas.src = video; snapCanvas.k = k;
  if (snapCanvas.frame) { snapCanvas.frame.close(); snapCanvas.frame = null; }
  snapCanvas.vf = false;
  if (vfActive() && vfs.latest) {
    const frame = vfs.latest; vfs.latest = null;
    try {
      if (!vfs.cal) await vfCalibrate(video, frame);
      if (vfs.cal) { snapCanvas.frame = frame; snapCanvas.vf = true; await readPixels(around, tight); return snapCanvas; }
    } catch (e) { vfs.ok = false; vfs.note = String(e.message || e); stopFrameReader(); }
    frame.close();
  }
  await readPixels(around, tight);
  return snapCanvas;
}
// Copy the picture: the whole of it when searching, or the area around the poster while following it
// (`tight`: a good prediction exists, so a narrower margin is enough). One copy, never several.
async function readPixels(around, tight) {
  const w = snapCanvas.videoWidth, h = snapCanvas.videoHeight, k = snapCanvas.k;
  let x0 = 0, y0 = 0, x1 = w, y1 = h;
  if (around) {
    const xs = around.map(p => p.x), ys = around.map(p => p.y);
    const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const pad = tight ? span * (0.06 + 0.03 * (tight === true ? 1 : tight)) + 16 : span * 0.4 + 30;
    x0 = Math.max(0, Math.floor(Math.min(...xs) - pad)); y0 = Math.max(0, Math.floor(Math.min(...ys) - pad));
    x1 = Math.min(w, Math.ceil(Math.max(...xs) + pad)); y1 = Math.min(h, Math.ceil(Math.max(...ys) + pad));
    if (x1 - x0 < 8 || y1 - y0 < 8) { x0 = 0; y0 = 0; x1 = w; y1 = h; }
  }
  snapCanvas.partial = !(x0 === 0 && y0 === 0 && x1 === w && y1 === h);
  snapCanvas.pixels = true;
  if (snapCanvas.vf) {
    const frame = snapCanvas.frame, cal = vfs.cal, vw = snapCanvas.src.videoWidth, vh = snapCanvas.src.videoHeight;
    const fw = frame.visibleRect.width, fh = frame.visibleRect.height, map = vfMapper(cal.rot, vw, vh, fw, fh);
    // The frame area covering this part of the picture (its corners, mapped).
    const cs = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([X, Y]) => map(X / k, Y / k));
    const part = await vfCopy(frame, Math.min(...cs.map(c => c[0])) - 2, Math.min(...cs.map(c => c[1])) - 2, Math.max(...cs.map(c => c[0])) + 2, Math.max(...cs.map(c => c[1])) + 2);
    const A = cal.a, B = cal.b, get = part ? part.get : () => NaN;
    snapCanvas.gray = (X, Y) => {
      if (X < x0 || Y < y0 || X >= x1 || Y >= y1) return NaN;
      const [fx, fy] = map(X / k, Y / k), v = get(fx, fy);
      return v !== v ? NaN : A * v + B;
    };
    // The searches (whole picture) read a canvas: fill it from the brightness values.
    if (!snapCanvas.partial) {
      const img = snapCtx.createImageData(w, h), o = img.data, rot = cal.rot;
      const sc = fw / ((rot === 90 || rot === 270) ? vh : vw) / k;   // copy pixels -> frame pixels
      for (let Y = 0, i = 0; Y < h; Y++) for (let X = 0; X < w; X++, i += 4) {
        let fx, fy;   // same as vfMapper, written out (this runs for every pixel)
        if (rot === 0) { fx = Math.round(X * sc); fy = Math.round(Y * sc); }
        else if (rot === 90) { fx = Math.round(Y * sc); fy = Math.round((vw - 1 - X / k) * sc * k); }
        else if (rot === 180) { fx = Math.round((vw - 1 - X / k) * sc * k); fy = Math.round((vh - 1 - Y / k) * sc * k); }
        else { fx = Math.round((vh - 1 - Y / k) * sc * k); fy = Math.round(X * sc); }
        const v = get(fx, fy), g = v !== v ? 0 : A * v + B;
        o[i] = o[i + 1] = o[i + 2] = g; o[i + 3] = 255;
      }
      snapCtx.putImageData(img, 0, 0);
    }
    return;
  }
  const src = snapCanvas.src;
  if (k === 1) snapCtx.drawImage(src, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
  else snapCtx.drawImage(src, x0 / k, y0 / k, (x1 - x0) / k, (y1 - y0) / k, x0, y0, x1 - x0, y1 - y0);
  const d = snapCtx.getImageData(x0, y0, x1 - x0, y1 - y0).data, rw = x1 - x0;
  // Brightness at a whole pixel, or NaN if that pixel wasn't copied.
  snapCanvas.gray = (X, Y) => {
    if (X < x0 || Y < y0 || X >= x1 || Y >= y1) return NaN;
    const i = ((Y - y0) * rw + X - x0) * 4; return d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
  };
}
function nativeSampler(video, hm, S, region) {
  // All four corners of the region's box: under tilt, two opposite corners don't bound it.
  const [[ua, va], [ub, vb]] = region;
  const P = [[ua, va], [ub, va], [ub, vb], [ua, vb]].map(([u, v]) => applyH(hm, u * S, v * S)), xs = P.map(p => p.x), ys = P.map(p => p.y);
  const x0 = Math.max(0, Math.floor(Math.min(...xs)) - 3), y0 = Math.max(0, Math.floor(Math.min(...ys)) - 3);
  const x1 = Math.min(video.videoWidth, Math.ceil(Math.max(...xs)) + 3), y1 = Math.min(video.videoHeight, Math.ceil(Math.max(...ys)) + 3);
  const w = x1 - x0, h = y1 - y0;
  if (!(w > 2 && h > 2 && w < 1600 && h < 1600)) return () => NaN;
  if (video.pixels) {                                   // read straight from the snapshot
    const G = video.gray;
    return (x, y) => {
      const X = Math.round(x), Y = Math.round(y);
      if (X < x0 || Y < y0 || X >= x1 || Y >= y1) return NaN;
      return G(X, Y);
    };
  }
  if (nCanvas.width < w || nCanvas.height < h) { nCanvas.width = Math.max(nCanvas.width, w); nCanvas.height = Math.max(nCanvas.height, h); }
  nCtx.drawImage(video, x0, y0, w, h, 0, 0, w, h);
  const d = nCtx.getImageData(0, 0, w, h).data;
  return (x, y) => {
    const X = Math.round(x) - x0, Y = Math.round(y) - y0;
    if (X < 0 || Y < 0 || X >= w || Y >= h) return NaN;
    const i = (Y * w + X) * 4; return d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
  };
}
function cutLooksRight(hm, S, sample, video) {
  const g = geo();
  if (!sample) sample = nativeSampler(video, hm, S, [[-0.01, g.Hf - g.C * 1.7], [g.C * 1.7, g.Hf + 0.01]]);
  const at = (u, v) => { const p = applyH(hm, u * S, v * S); return sample(p.x, p.y); };
  const len = d => { const a = applyH(hm, 0, g.Hf * S), b = applyH(hm, d * S, g.Hf * S); return Math.hypot(b.x - a.x, b.y - a.y); };
  const med = arr => { const c = arr.slice().sort((x, y) => x - y); return c[Math.floor(c.length / 2)]; };
  const mean = arr => arr.reduce((t, x) => t + x, 0) / arr.length;
  // Best: the thin white strip between the poster's edge and the QR (pure paper). If that strip is too
  // thin to read in this picture, look where the frame's black band would be instead: in the corner
  // that's paper and QR (a light-and-dark mix, so compare averages), elsewhere it's solid black.
  let xin, stat, ts;
  if (!g.out && len(g.q * 0.5) >= 1.2) { xin = g.q * 0.5; stat = med; ts = [0.25, 0.4, 0.55, 0.7, 0.85]; }
  else if (len(g.T * 0.5) >= 1.5) { xin = g.T * 0.5; stat = mean; ts = [0.2, 0.28, 0.36, 0.44, 0.52, 0.6, 0.68, 0.76, 0.84]; }
  else return null;
  const groups = [
    [ts.map(t => at(xin, g.Hf - g.C * t)), ts.map(t => at(xin, g.Hf - g.C - g.C * 0.6 * t))],        // left edge: cut vs frame above
    [ts.map(t => at(g.C * (1 - t), g.Hf - xin)), ts.map(t => at(g.C + g.C * 0.6 * t, g.Hf - xin))], // bottom edge: cut vs frame to the right
  ].filter(([w, d]) => !w.some(isNaN) && !d.some(isNaN));
  if (!groups.length) return 'offscreen';   // can't see that corner (not the same as "too small to tell")
  return groups.every(([w, d]) => { const W = stat(w), D = stat(d); return W > D * 1.6 && W - D > 10; });
}
// The QR code must be in the corner: white paper around it and a fine mix of black and
// white inside it (any QR, however dense). Returns null if it's too small in the picture to tell.
function qrLooksRight(hm, S, sample, video) {
  const g = geo(), q = g.qr, gp = q.gap;
  if (!sample) sample = nativeSampler(video, hm, S, [[q.x - gp.l - 0.01, q.y - gp.t - 0.01], [q.x + q.s + gp.r + 0.01, q.y + q.s + gp.b + 0.01]]);
  const at = (u, v) => { const p = applyH(hm, u * S, v * S); return sample(p.x, p.y); };
  const a = applyH(hm, q.x * S, q.y * S), b = applyH(hm, (q.x + q.s) * S, q.y * S);
  const size = Math.hypot(b.x - a.x, b.y - a.y);
  if (size < 18) return null;
  // The white gap around it, sampled half-way across on each side.
  const quiet = [at(q.x - gp.l / 2, q.y + q.s * 0.3), at(q.x - gp.l / 2, q.y + q.s * 0.7), at(q.x + q.s * 0.3, q.y - gp.t / 2), at(q.x + q.s * 0.7, q.y - gp.t / 2),
                 at(q.x + q.s + gp.r / 2, q.y + q.s * 0.5), at(q.x + q.s * 0.5, q.y + q.s + gp.b / 2)];
  const inside = [];
  for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) inside.push(at(q.x + (0.06 + i * 0.11) * q.s, q.y + (0.06 + j * 0.11) * q.s));
  if (inside.some(isNaN) || quiet.filter(x => !isNaN(x)).length < 4) return null;
  const qv = quiet.filter(x => !isNaN(x)), paper = qv.reduce((x, y) => x + y) / qv.length;
  const ink = Math.min(...inside);
  if (paper < ink * 1.6 || paper - ink < 12) return false;
  const half = ink + (paper - ink) / 2;
  if (qv.some(x => x < half)) return false;                       // paper around it
  const darkFrac = inside.filter(x => x < half).length / inside.length;
  if (darkFrac >= 0.2 && darkFrac <= 0.8) return true;            // black-and-white mix
  const mean = inside.reduce((x, y) => x + y) / inside.length;    // small and blurry: at least grey, not blank
  return size < 45 && mean > ink + 0.2 * (paper - ink) && mean < paper - 0.15 * (paper - ink);
}
// The four corners must make a sensible poster outline: convex, in clockwise order,
// and with side lengths roughly in the poster's proportions (allowing for tilt).
function quadOk(c) {
  const g = geo();
  for (let i = 0; i < 4; i++) {
    const A = c[i], B = c[(i + 1) % 4], C = c[(i + 2) % 4];
    if ((B.x - A.x) * (C.y - B.y) - (B.y - A.y) * (C.x - B.x) <= 0) return false;
  }
  const L = c.map((p, i) => Math.hypot(c[(i + 1) % 4].x - p.x, c[(i + 1) % 4].y - p.y));
  const across = (L[0] + L[2]) / 2, down = (L[1] + L[3]) / 2;
  const ratio = (down / across) / g.Hf;
  return ratio > 0.4 && ratio < 2.5 && Math.min(L[0], L[2]) / Math.max(L[0], L[2]) > 0.3 && Math.min(L[1], L[3]) / Math.max(L[1], L[3]) > 0.3;
}
// Search for the frame: first with the shadow-proof dark test, then (only while searching) with the
// plain one, which keeps the thin frame line of a distant poster.
function findFrame(video, prev) {
  if (prev) {
    const f = findFrameWith(video, prev, true); if (rec.on) rec.d.near = !!f;
    if (f) return f;
    // Not near where it was: search everywhere straight away, rather than waiting until it counts as lost.
  }
  // Searching the whole picture: one method per camera picture, taking turns, so no single picture
  // takes long (the screen stays smooth on slow phones) and every method still gets tried often.
  // The middle of the picture comes first (that's where people point the phone, and a smaller area is
  // quicker and seen in more detail), then the whole picture. One method per camera picture, in turn:
  //   0 middle: dark-ring search   1 middle: straight-edge search
  //   2 whole:  dark-ring search   3 whole:  straight-edge search   4 whole: plain dark-ring search
  const vw = video.videoWidth, vh = video.videoHeight;
  const mid = { x: Math.round(vw * 0.15), y: Math.round(vh * 0.15), w: Math.round(vw * 0.7), h: Math.round(vh * 0.7) };
  const turn = searchTurn++ % 5, region = turn < 2 ? mid : null;
  if (rec.on) rec.d.turn = turn;
  if (turn === 0 || turn === 2) { lastRoughs = []; const a = findFrameWith(video, null, true, region); if (rec.on) rec.d.ring = !!a; return a; }
  if (turn === 1 || turn === 3) { const c = snapRoughs(video, region); if (rec.on) rec.d.lines = !!c; return c; }
  const b = findFrameWith(video, null, false); if (rec.on) rec.d.ring2 = !!b;
  return b;
}
let searchTurn = 0;
// Working arrays for the search, kept between pictures (making new ones every time keeps a phone's
// memory clean-up busy).
let ringB = null;
function ringBufs(N, W, H) {
  if (!ringB || ringB.N !== N || ringB.W !== W) {
    ringB = { N, W, gr: new Float32Array(N), ii: new Float64Array((W + 1) * (H + 1)), dark: new Uint8Array(N), lab: new Int32Array(N), stack: new Int32Array(N) };
  }
  return ringB;
}
function findFrameWith(video, prev, shadowProof, region) {
  const g = geo();
  const vw = video.videoWidth, vh = video.videoHeight;
  // Near the last position, look at just that patch in more detail.
  let ox = 0, oy = 0, cw = vw, ch = vh;
  if (prev) {
    const xs = prev.map(p => p.x), ys = prev.map(p => p.y);
    const m = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 60) * 0.35;
    ox = Math.max(0, Math.floor(Math.min(...xs) - m)); oy = Math.max(0, Math.floor(Math.min(...ys) - m));
    cw = Math.min(vw, Math.ceil(Math.max(...xs) + m)) - ox; ch = Math.min(vh, Math.ceil(Math.max(...ys) + m)) - oy;
    if (cw < 32 || ch < 32) { ox = 0; oy = 0; cw = vw; ch = vh; }
  } else if (region) { ox = region.x; oy = region.y; cw = region.w; ch = region.h; }
  const sc = Math.min(1, 640 / Math.max(cw, ch));
  const W = Math.max(1, Math.round(cw * sc)), H = Math.max(1, Math.round(ch * sc)), N = W * H;
  if (fCanvas.width !== W || fCanvas.height !== H) { fCanvas.width = W; fCanvas.height = H; }
  fCtx.drawImage(video, ox, oy, cw, ch, 0, 0, W, H);
  const d = fCtx.getImageData(0, 0, W, H).data;
  const B = ringBufs(N, W, H), gr = B.gr;
  for (let i = 0, j = 0; i < N; i++, j += 4) gr[i] = d[j] * 0.3 + d[j + 1] * 0.59 + d[j + 2] * 0.11;
  // Dark = clearly darker than its surroundings (copes with uneven lighting).
  const W1 = W + 1, ii = B.ii;
  for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += gr[y * W + x]; ii[(y + 1) * W1 + x + 1] = ii[y * W1 + x + 1] + row; } }
  // Dark = clearly darker than both its wider surroundings and its close surroundings.
  // The close check stops a shadow edge or a dim corner from turning white paper "dark".
  const r = Math.max(8, Math.round(Math.max(W, H) / 8)), r2 = Math.max(6, Math.round(Math.max(W, H) / 20));
  const dark = B.dark;
  for (let y = 0; y < H; y++) {
    const ya = Math.max(0, y - r), yb = Math.min(H, y + r + 1), yc = Math.max(0, y - r2), yd = Math.min(H, y + r2 + 1);
    const ra = ya * W1, rb = yb * W1, rc = yc * W1, rd = yd * W1;
    for (let x = 0; x < W; x++) {
      const v = gr[y * W + x];
      const xa = x - r < 0 ? 0 : x - r, xb = x + r + 1 > W ? W : x + r + 1;
      const m1 = (ii[rb + xb] - ii[ra + xb] - ii[rb + xa] + ii[ra + xa]) / ((xb - xa) * (yb - ya));
      let dk = v < m1 * 0.72;
      if (dk && shadowProof) {
        const xc = x - r2 < 0 ? 0 : x - r2, xd = x + r2 + 1 > W ? W : x + r2 + 1;
        dk = v < (ii[rd + xd] - ii[rc + xd] - ii[rd + xc] + ii[rc + xc]) / ((xd - xc) * (yd - yc)) * 0.8;
      }
      dark[y * W + x] = dk ? 1 : 0;
    }
  }
  // Blobs.
  const lab = B.lab, stack = B.stack, blobs = [];
  lab.fill(0);
  let id = 0;
  for (let i = 0; i < N; i++) {
    if (!dark[i] || lab[i]) continue;
    id++; let sp = 0; stack[sp++] = i; lab[i] = id;
    let area = 0, minx = W, miny = H, maxx = 0, maxy = 0;
    while (sp) {
      const p = stack[--sp], x = p % W, y = (p / W) | 0;
      area++;
      if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y;
      if (x > 0 && dark[p - 1] && !lab[p - 1]) { lab[p - 1] = id; stack[sp++] = p - 1; }
      if (x < W - 1 && dark[p + 1] && !lab[p + 1]) { lab[p + 1] = id; stack[sp++] = p + 1; }
      if (y > 0 && dark[p - W] && !lab[p - W]) { lab[p - W] = id; stack[sp++] = p - W; }
      if (y < H - 1 && dark[p + W] && !lab[p + W]) { lab[p + W] = id; stack[sp++] = p + W; }
    }
    const bw = maxx - minx + 1, bh = maxy - miny + 1;
    if (bw < 28 || bh < 28 || area < 120) continue;
    if (area > 0.95 * bw * bh) continue; // completely solid shapes aren't frames
    if (minx <= 0 || miny <= 0 || maxx >= W - 1 || maxy >= H - 1) continue; // cut off by the picture's edge: can't trust its shape
    blobs.push({ id, minx, miny, maxx, maxy, size: bw * bh });
  }
  blobs.sort((a, b) => b.size - a.size);
  const avg = a => a.reduce((t, x) => t + x, 0) / a.length;
  const toVid = p => ({ x: p.x / sc + ox, y: p.y / sc + oy });
  const prevC = prev ? { x: avg(prev.map(p => p.x)), y: avg(prev.map(p => p.y)) } : null;
  let best = null, refines = 0;   // refines: careful full-picture snaps allowed per search (they cost time)
  const roughs = [];
  for (const bl of blobs.slice(0, 8)) {
    // Outline points: leftmost/rightmost per row and topmost/bottommost per column.
    const pts = [];
    for (let y = bl.miny; y <= bl.maxy; y++) {
      let a = -1, b = -1;
      for (let x = bl.minx; x <= bl.maxx; x++) if (lab[y * W + x] === bl.id) { a = x; break; }
      if (a < 0) continue;
      for (let x = bl.maxx; x >= a; x--) if (lab[y * W + x] === bl.id) { b = x; break; }
      pts.push({ x: a, y: y + 0.5 }, { x: b + 1, y: y + 0.5 });
    }
    for (let x = bl.minx; x <= bl.maxx; x++) {
      let a = -1, b = -1;
      for (let y = bl.miny; y <= bl.maxy; y++) if (lab[y * W + x] === bl.id) { a = y; break; }
      if (a < 0) continue;
      for (let y = bl.maxy; y >= a; y--) if (lab[y * W + x] === bl.id) { b = y; break; }
      pts.push({ x: x + 0.5, y: a }, { x: x + 0.5, y: b + 1 });
    }
    let hull = convexHull(pts.slice());
    if (hull.length < 4) continue;
    if (!prev && roughs.length < 4) { const rq = extremeQuad(hull); if (rq) roughs.push(rq.map(toVid)); }
    let area2 = 0; for (let i = 0; i < hull.length; i++) { const p = hull[i], q = hull[(i + 1) % hull.length]; area2 += p.x * q.y - q.x * p.y; }
    if (area2 < 0) hull.reverse(); // clockwise on screen
    const per = hull.reduce((t, p, i) => t + Math.hypot(hull[(i + 1) % hull.length].x - p.x, hull[(i + 1) % hull.length].y - p.y), 0);
    let poly = null;
    for (const f of [0.004, 0.007, 0.011, 0.016, 0.022, 0.03]) { poly = simplifyClosed(hull, Math.max(1.2, per * f)); if (poly.length <= 5) break; }
    if (!poly || poly.length < 4 || poly.length > 8) continue;
    const n = poly.length;
    const len = poly.map((p, i) => Math.hypot(poly[(i + 1) % n].x - p.x, poly[(i + 1) % n].y - p.y));
    // Four straight sides -> four corners. The outline may or may not show the QR corner's cut
    // (glare, shadow and blur can hide it), so which corner is which is decided afterwards by looking.
    const cands = []; // [corners, true if they came from the outline's visible cut]
    const badPt = p => !p || !isFinite(p.x) || !isFinite(p.y);
    if (n >= 5) {
      let k = 0, c = Math.min(2, n - 4);
      if (c === 1) k = len.indexOf(Math.min(...len));
      else { let bestSum = Infinity; for (let i = 0; i < n; i++) { const sum = len[i] + len[(i + 1) % n]; if (sum < bestSum) { bestSum = sum; k = i; } } }
      const cutIdx = Array.from({ length: c }, (_, j) => (k + j) % n);
      const others = len.filter((_, i) => !cutIdx.includes(i));
      // Seen at an angle the cut can look long next to a foreshortened side, so be generous here;
      // the corner checks below decide whether it really was the cut.
      if (n <= 6 && Math.max(...cutIdx.map(i => len[i])) <= 0.9 * Math.min(...others)) {
        const side = j => [poly[(k + c + j) % n], poly[(k + c + j + 1) % n]];
        const L = [0, 1, 2, 3].map(j => { const [P, Q] = side(j); return fitLine(pts, P, Q); });   // left, top, right, bottom
        cands.push([[meet(L[0], L[1]), meet(L[1], L[2]), meet(L[2], L[3]), meet(L[3], L[0])], true]);
      }
      {
        // No clear cut in the outline (small or blurred): try every set of four edges as the sides and
        // keep the four-sided shape that best matches the outline's area.
        const areaOf = q => Math.abs(q.reduce((t, p, i) => t + p.x * q[(i + 1) % q.length].y - q[(i + 1) % q.length].x * p.y, 0)) / 2;
        const hullArea = areaOf(poly);
        const lines = poly.map((p, i) => fitLine(pts, p, poly[(i + 1) % n]));
        let bestQ = null, bestE = Infinity;
        for (let a1 = 0; a1 < n; a1++) for (let a2 = a1 + 1; a2 < n; a2++) for (let a3 = a2 + 1; a3 < n; a3++) for (let a4 = a3 + 1; a4 < n; a4++) {
          const L = [a1, a2, a3, a4].map(i => lines[i]);
          const q = [meet(L[3], L[0]), meet(L[0], L[1]), meet(L[1], L[2]), meet(L[2], L[3])];
          if (q.some(badPt) || !quadOk(q)) continue;
          const e = Math.abs(areaOf(q) - hullArea);
          if (e < bestE) { bestE = e; bestQ = q; }
        }
        if (bestQ && bestE < 0.08 * hullArea) cands.push([bestQ, false]);
      }
    } else {
      const L = [0, 1, 2, 3].map(j => fitLine(pts, poly[j], poly[(j + 1) % 4]));
      cands.push([[meet(L[3], L[0]), meet(L[0], L[1]), meet(L[1], L[2]), meet(L[2], L[3])], false]);
    }
    for (let [quad4, hullCut] of cands) {
    if (!quad4 || quad4.some(badPt)) continue;
    // A small (distant) outline is only roughly placed in the shrunk picture; snap it onto the edges in
    // the full picture before checking the corners (tried both ways round, as the QR corner isn't known yet).
    const small = Math.min(...quad4.map((p, i) => Math.hypot(quad4[(i + 1) % 4].x - p.x, quad4[(i + 1) % 4].y - p.y))) < 70;
    if (small && !prev && quadOk(quad4) && refines < 3) {
      refines++;
      const v4 = quad4.map(toVid), r4 = [1, 2, 3, 0].map(j => v4[j]);
      const base = shapeError(r4, video) < shapeError(v4, video) ? r4 : v4;
      const fine = trackEdges(video, base, false, true);
      if (fine) quad4 = fine.map(p => ({ x: (p.x - ox) * sc, y: (p.y - oy) * sc }));
    }
    if (!prev && roughs.length < 6 && quadOk(quad4)) roughs.unshift(quad4.map(toVid)); // line-fitted guesses first
    // Which corner holds the QR? Look in each corner for the white cut-out with a QR in it.
    const S = 1000;
    const model = [{ x: 0, y: 0 }, { x: S, y: 0 }, { x: S, y: S * g.Hf }, { x: 0, y: S * g.Hf }];
    const smp = (x, y) => { const X = Math.round(x), Y = Math.round(y); return (X < 0 || Y < 0 || X >= W || Y >= H) ? NaN : gr[Y * W + X]; };
    const pv = prev ? prev.map(p => ({ x: (p.x - ox) * sc, y: (p.y - oy) * sc })) : null;
    let pick = null;
    for (let k = 0; k < 4; k++) {
      const c4 = [0, 1, 2, 3].map(j => quad4[(k + j) % 4]);
      if (!quadOk(c4)) continue;
      const h = homography(model, c4), hv = homography(model, c4.map(toVid));
      if (!h || !hv) continue;
      const cut = cutLooksRight(hv, S, null, video), qr = qrLooksRight(hv, S, null, video);
      if (cut === false || qr === false) continue;
      let score;
      if (pv) {
        const sz = Math.hypot(pv[1].x - pv[0].x, pv[1].y - pv[0].y);
        const dmax = Math.max(...c4.map((p, i) => Math.hypot(p.x - pv[i].x, p.y - pv[i].y)));
        if (cut !== true && dmax > 0.15 * sz + 6) continue;   // can't see the corner: only trust it right where it was
        score = dmax + (cut === true ? 0 : 5);
      } else {
        // First find: the QR corner must show. A distant poster (too small to inspect) is allowed only if
        // its proportions closely match the poster shape; then the outline's cut, or "upright", decides.
        if (cut !== true) {
          if (cut !== null) continue;
          // Must be the poster's shape seen through a real lens. Small outlines are measured less precisely,
          // so refine the corners on the full picture first, and allow a little more for small ones.
          const cv = c4.map(toVid), fine = (refines++ < 4 && trackEdges(video, cv)) || cv;
          const side = Math.min(...fine.map((p, i) => Math.hypot(fine[(i + 1) % 4].x - p.x, fine[(i + 1) % 4].y - p.y)));
          if (shapeError(fine, video) > 0.12 + 4 / Math.max(side, 1)) continue;
          const up = (c4[1].x - c4[0].x) / (Math.hypot(c4[1].x - c4[0].x, c4[1].y - c4[0].y) || 1);
          score = 10 + (hullCut && k === 0 ? 0 : 1 - up);
        } else score = (qr === true ? 0 : 1) + (hullCut && k === 0 ? 0 : 0.5);
      }
      if (!pick || score < pick.score) pick = { score, c: c4, h, cut };
    }
    if (!pick) continue;
    const corners = pick.c, hm = pick.h;
    const sides = corners.map((p, i) => Math.hypot(corners[(i + 1) % 4].x - p.x, corners[(i + 1) % 4].y - p.y));
    if (Math.min(...sides) < 25 || Math.max(...sides) / Math.min(...sides) > 6) continue;
    // Read the full-resolution picture: on a small (distant) poster the frame is only a pixel or two wide
    // in the shrunk search picture.
    const hvp = homography(model, corners.map(toVid));
    if (!hvp) continue;
    const smpN = nativeSampler(video, hvp, S, [[-0.1, -0.1], [1.1, g.Hf + 0.1]]);
    const at = (u, v) => { const p = applyH(hvp, u * S, v * S); return smpN(p.x, p.y); };
    const band = [], outside = [];
    const fr = [0.15, 0.3, 0.5, 0.7, 0.85];
    fr.forEach(t => {
      band.push(at(t, g.T / 2), at(1 - g.T / 2, t * g.Hf), at(g.C + t * (1 - g.C), g.Hf - g.T / 2), at(g.T / 2, t * (g.Hf - g.C)));
      outside.push(at(t, -g.M * 0.6), at(1 + g.M * 0.6, t * g.Hf), at(t, g.Hf + g.M * 0.6), at(-g.M * 0.6, t * g.Hf));
    });
    // Compare each bit of frame with the paper just outside it (works in uneven light).
    const pairs = band.map((x, i) => [x, outside[i]]).filter(([a, b]) => !isNaN(a) && !isNaN(b));
    if (pairs.length < 10 || band.filter(x => !isNaN(x)).length < 16) continue;
    if (pairs.filter(([a, b]) => a < 0.6 * b && b - a > 10).length < pairs.length * 0.75) continue;
    if (!prev && pick.cut !== true) {
      // Too small to see the QR cut-out properly: make sure it's a ring, not a dark doorway or window.
      // The QR corner must be clearly lighter than the frame (white paper around the QR), and some of
      // the picture inside must be clearly lighter too.
      const med = a => { const b = a.filter(x => !isNaN(x)).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : NaN; };
      const bandM = med(band), fr3 = [0.3, 0.5, 0.7], fr4 = [0.25, 0.42, 0.58, 0.75];
      const corner = []; fr3.forEach(a => fr3.forEach(b => corner.push(at(g.C * a, g.Hf - g.C * b))));
      const inner = []; fr4.forEach(a => fr4.forEach(b => inner.push(at(a, b * g.Hf))));
      const cm = corner.filter(x => !isNaN(x)), im = inner.filter(x => !isNaN(x));
      if (cm.length < 6 || im.length < 10) continue;
      if (cm.reduce((t, x) => t + x, 0) / cm.length < 1.35 * bandM) continue;
      if (im.filter(x => x > 1.6 * bandM).length < 0.25 * im.length) continue;
    }
    const vid = corners.map(toVid);
    const c = { x: avg(vid.map(p => p.x)), y: avg(vid.map(p => p.y)) };
    const score = prevC ? Math.hypot(c.x - prevC.x, c.y - prevC.y) : -bl.size;
    if (!best || score < best.score) best = { score, pts: vid };
    }
  }
  if (best) return best.pts;
  if (shadowProof) lastRoughs = roughs;
  return null;
}
// Nothing clean found (e.g. glare or a dark surround has spoiled the outline). Use each big outline as
// a rough guess, try it each way round, and let the edge-follower snap onto the real frame edges.
// Accept only if the result has the poster's proportions and the QR corner shows exactly where it should.
// This is slow-ish, so it runs at most a few times a second.
let lastRoughs = [], snapT = 0;
function snapRoughs(video, region) {
  snapT = performance.now();
  const viaLines = lineFind(video, region);
  if (rec.on) rec.d.linesRan = true;
  if (viaLines) return viaLines;
  const g = geo(), S = 1000, model = [{ x: 0, y: 0 }, { x: S, y: 0 }, { x: S, y: S * g.Hf }, { x: 0, y: S * g.Hf }];
  for (const rq of lastRoughs.slice(0, 3)) for (let k = 0; k < 4; k++) {
    const guess = [0, 1, 2, 3].map(j => rq[(k + j) % 4]);
    let snapped = trackEdges(video, guess, true);
    if (!snapped) continue;
    snapped = trackEdges(video, snapped) || snapped;
    if (shapeError(snapped, video) > 0.15) continue;
    const hv = homography(model, snapped);
    if (hv && cutLooksRight(hv, S, null, video) === true && qrLooksRight(hv, S, null, video) === true) return snapped;
  }
  return null;
}
/* Finding the frame by its straight edges (a back-up for when the dark-ring search fails: the poster
   picture runs right up to the frame, a screen makes the black look grey, or the frame is thin).
   The frame's outer edge is a long straight step from dark ink to light paper. Every strong step in the
   picture votes for the straight line it could lie on (and which side is the light side); the lines with
   most votes are combined four at a time into outlines. Each outline is snapped onto the real edges
   and must show the QR corner in exactly the right place before it's believed. */
const lCanvas = document.createElement('canvas');
const lCtx = lCanvas.getContext('2d', { willReadFrequently: true });
function lineFind(video, region) {
  const vw = video.videoWidth, vh = video.videoHeight;
  // region: just part of the picture (e.g. the middle), looked at in more detail; else all of it.
  const ox = region ? region.x : 0, oy = region ? region.y : 0, rw = region ? region.w : vw, rh = region ? region.h : vh;
  const sc = Math.min(1, 400 / Math.max(rw, rh));
  const W = Math.round(rw * sc), H = Math.round(rh * sc), N = W * H;
  if (lCanvas.width !== W || lCanvas.height !== H) { lCanvas.width = W; lCanvas.height = H; }
  lCtx.drawImage(video, ox, oy, rw, rh, 0, 0, W, H);
  const d = lCtx.getImageData(0, 0, W, H).data, gr = new Float32Array(N);
  for (let i = 0, j = 0; i < N; i++, j += 4) gr[i] = d[j] * 0.3 + d[j + 1] * 0.59 + d[j + 2] * 0.11;
  // Votes: angle of the light side (2-degree steps round the circle) x distance from the middle (2px steps).
  const NA = 180, cx = W / 2, cy = H / 2, RMAX = Math.ceil(Math.hypot(cx, cy) / 2) + 2, NR = RMAX * 2 + 1;
  const acc = new Float32Array(NA * NR), cosA = new Float32Array(NA), sinA = new Float32Array(NA);
  for (let a = 0; a < NA; a++) { cosA[a] = Math.cos(a * 2 * Math.PI / NA); sinA[a] = Math.sin(a * 2 * Math.PI / NA); }
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    const gx = gr[i - W + 1] + 2 * gr[i + 1] + gr[i + W + 1] - gr[i - W - 1] - 2 * gr[i - 1] - gr[i + W - 1];
    const gy = gr[i + W - 1] + 2 * gr[i + W] + gr[i + W + 1] - gr[i - W - 1] - 2 * gr[i - W] - gr[i - W + 1];
    const m = Math.hypot(gx, gy);
    if (m < 120) continue;                                   // only clear steps
    // Ink-to-paper steps only: the dark side must be clearly darker than the light side, as a ratio.
    const ux = gx / m, uy = gy / m;
    const lo = gr[Math.round(y - uy * 2) * W + Math.round(x - ux * 2)], hi = gr[Math.round(y + uy * 2) * W + Math.round(x + ux * 2)];
    if (!(lo < 0.65 * hi)) continue;
    let ab = Math.round(Math.atan2(gy, gx) / (2 * Math.PI) * NA); ab = ((ab % NA) + NA) % NA;
    const w = Math.min(m, 400);
    for (let k = -2; k <= 2; k++) {
      const a = (ab + k + NA) % NA, r = Math.round(((x - cx) * cosA[a] + (y - cy) * sinA[a]) / 2) + RMAX;
      if (r >= 0 && r < NR) acc[a * NR + r] += w / (1 + Math.abs(k));
    }
  }
  // Strongest lines (each the best in its neighbourhood).
  const peaks = [];
  for (let a = 0; a < NA; a++) for (let r = 1; r < NR - 1; r++) {
    const v = acc[a * NR + r];
    if (v < 400 * 25) continue;                              // at least ~25 strong edge pixels
    let isMax = true;
    for (let da = -4; da <= 4 && isMax; da++) for (let dr = -3; dr <= 3; dr++) {
      if (!da && !dr) continue;
      const a2 = (a + da + NA) % NA, r2 = r + dr;
      if (r2 >= 0 && r2 < NR && acc[a2 * NR + r2] > v) { isMax = false; break; }
    }
    if (isMax) peaks.push({ a, v, th: a * 2 * Math.PI / NA, rho: (r - RMAX) * 2 });
  }
  peaks.sort((p, q) => q.v - p.v);
  const lines = peaks.slice(0, 24).map(p => {
    const nx = Math.cos(p.th), ny = Math.sin(p.th);         // points to the light (outer) side
    return { a: p.a, v: p.v, nx, ny, px: cx + nx * p.rho, py: cy + ny * p.rho, ux: -ny, uy: nx };
  });
  // Outlines: four lines whose light sides face up, right, down, left (turned together by any angle).
  const quads = [];
  const near = (a, b) => { const d = Math.abs(((a - b) % NA + NA + NA / 2) % NA - NA / 2); return d <= 20; }; // within 40 degrees
  for (const T of lines) for (const R of lines) {
    if (!near(R.a, T.a + NA / 4)) continue;
    for (const B of lines) {
      if (!near(B.a, T.a + NA / 2)) continue;
      for (const L of lines) {
        if (!near(L.a, T.a + 3 * NA / 4)) continue;
        const c = [meet(L, T), meet(T, R), meet(R, B), meet(B, L)];
        if (c.some(p => !p || !isFinite(p.x) || !isFinite(p.y))) continue;
        const mx = (c[0].x + c[1].x + c[2].x + c[3].x) / 4, my = (c[0].y + c[1].y + c[2].y + c[3].y) / 4;
        // The middle must be on the dark (inner) side of all four lines.
        if ([T, R, B, L].some(l => (mx - l.px) * l.nx + (my - l.py) * l.ny > -4)) continue;
        if (!quadOk(c)) continue;
        const sides = c.map((p, i) => Math.hypot(c[(i + 1) % 4].x - p.x, c[(i + 1) % 4].y - p.y));
        if (Math.min(...sides) < 20) continue;
        quads.push({ c: c.map(p => ({ x: p.x / sc + ox, y: p.y / sc + oy })), v: T.v + R.v + B.v + L.v });
      }
    }
  }
  quads.sort((p, q) => q.v - p.v);
  const g = geo(), S = 1000, model = [{ x: 0, y: 0 }, { x: S, y: 0 }, { x: S, y: S * g.Hf }, { x: 0, y: S * g.Hf }];
  // The same outline turns up once per choice of "top" line: keep one of each.
  const seen = new Set(), uniq = [];
  for (const q of quads) {
    const key = q.c.map(p => Math.round(p.x / 6) + ',' + Math.round(p.y / 6)).sort().join(' ');
    if (!seen.has(key)) { seen.add(key); uniq.push(q); }
  }
  // Snap each plausible outline onto the real edges, then see which corner (if any) is the QR corner.
  // Most poster-like shapes first (strong lines break ties).
  const vmax = uniq.length ? uniq[0].v : 1;
  const ranked = [];
  for (const q of uniq) {
    // Turn it so its long sides match the poster's long sides.
    const r = [1, 2, 3, 0].map(j => q.c[j]), e0 = shapeError(q.c, video), e1 = shapeError(r, video);
    const e = Math.min(e0, e1);
    if (e < 0.3) ranked.push({ q: { c: e1 < e0 ? r : q.c, v: q.v }, key: e + 0.15 * (1 - q.v / vmax) });
  }
  ranked.sort((a, b) => a.key - b.key);
  // Cheap check on the small picture: ink just inside each side, lighter paper just outside it.
  const looksFramed = c => {
    const h = homography(model, c.map(p => ({ x: (p.x - ox) * sc, y: (p.y - oy) * sc })));
    if (!h) return false;
    const at = (u, v) => { const p = applyH(h, u * S, v * S), X = Math.round(p.x), Y = Math.round(p.y); return (X < 0 || Y < 0 || X >= W || Y >= H) ? NaN : gr[Y * W + X]; };
    let ok = 0, n = 0;
    for (const t of [0.3, 0.4, 0.5, 0.6, 0.7]) {
      for (const [a, b] of [[at(t, g.T / 2), at(t, -g.M * 0.5)], [at(1 - g.T / 2, t * g.Hf), at(1 + g.M * 0.5, t * g.Hf)],
                            [at(t, g.Hf - g.T / 2), at(t, g.Hf + g.M * 0.5)], [at(g.T / 2, t * g.Hf), at(-g.M * 0.5, t * g.Hf)]]) {
        if (isNaN(a) || isNaN(b)) continue;
        n++; if (a < 0.7 * b) ok++;
      }
    }
    return n >= 12 && ok >= 0.7 * n;
  };
  let snaps = 0;
  for (const { q } of ranked) {
    if (!looksFramed(q.c)) continue;
    if (++snaps > 6) break;
    let snapped = trackEdges(video, q.c, false, true);
    if (!snapped) continue;
    for (let k = 0; k < 4; k += 2) {                  // the QR corner is one of the two ends of a short side
      let c4 = [0, 1, 2, 3].map(j => snapped[(k + j) % 4]);
      const h0 = homography(model, c4);
      if (!h0 || cutLooksRight(h0, S, null, video) !== true) continue;
      c4 = trackEdges(video, c4) || null;            // again, now knowing where the QR corner is
      if (!c4 || shapeError(c4, video) > 0.15) continue;
      const hv = homography(model, c4);
      const qr = hv && cutLooksRight(hv, S, null, video) === true ? qrLooksRight(hv, S, null, video) : false;
      if (qr !== false) { c4.sure = qr === true; return c4; }   // "sure": the QR itself was seen in place
    }
  }
  return null;
}
// Could these four corners be the poster, seen at some angle by a phone camera?
// Seen at an angle a rectangle's outline changes proportions, so side lengths can't be compared
// directly. Instead, undo the camera's perspective (trying a range of lens widths) and see whether
// the shape becomes a rectangle with the poster's proportions. 0 = perfect; ~0.1 = a bit off.
function shapeError(pts, video) {
  const g = geo(), cx = video.videoWidth / 2, cy = video.videoHeight / 2, M = Math.max(video.videoWidth, video.videoHeight);
  const h = homography([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: g.Hf }, { x: 0, y: g.Hf }], pts.map(p => ({ x: p.x - cx, y: p.y - cy })));
  if (!h) return Infinity;
  let best = Infinity;
  for (let f = 0.5 * M; f <= 1.7 * M; f *= 1.08) {
    const r1 = [h[0] / f, h[3] / f, h[6]], r2 = [h[1] / f, h[4] / f, h[7]];
    const n1 = Math.hypot(...r1), n2 = Math.hypot(...r2);
    const cos = Math.abs(r1[0] * r2[0] + r1[1] * r2[1] + r1[2] * r2[2]) / (n1 * n2);
    best = Math.min(best, Math.max(Math.abs(Math.log(n1 / n2)), cos));
  }
  return best;
}
// Four corners of an outline: the farthest-apart points, in clockwise screen order.
function extremeQuad(h) {
  let cx = 0, cy = 0; h.forEach(p => { cx += p.x; cy += p.y; }); cx /= h.length; cy /= h.length;
  const far = (x, y) => h.reduce((b, p) => ((p.x - x) ** 2 + (p.y - y) ** 2 > (b.x - x) ** 2 + (b.y - y) ** 2 ? p : b), h[0]);
  const p1 = far(cx, cy), p3 = far(p1.x, p1.y), ex = p3.x - p1.x, ey = p3.y - p1.y;
  let p2 = null, p4 = null, d2 = 0, d4 = 0;
  for (const p of h) { const d = ex * (p.y - p1.y) - ey * (p.x - p1.x); if (d > d2) { d2 = d; p2 = p; } if (d < d4) { d4 = d; p4 = p; } }
  if (!p2 || !p4) return null;
  const q = [p1, p2, p3, p4], mx = (p1.x + p2.x + p3.x + p4.x) / 4, my = (p1.y + p2.y + p3.y + p4.y) / 4;
  q.sort((a, b) => Math.atan2(a.y - my, a.x - mx) - Math.atan2(b.y - my, b.x - mx));
  return q;
}

/* ---------- Following the frame once found ----------
   Starting from the last known position, look along each of the four sides for the
   frame's outer edge (dark frame -> light paper) at many points. Points hidden by a
   hand, or off-screen, are dropped; a straight line is fitted to the rest of each side.
   Copes with partial cover and with corners leaving the picture. */
const eCanvas = document.createElement('canvas');
const eCtx = eCanvas.getContext('2d', { willReadFrequently: true });
function robustLine(pts) {
  let use = pts;
  for (let it = 0; it < 3; it++) {
    if (use.length < 5) return null;
    let mx = 0, my = 0; use.forEach(p => { mx += p.x; my += p.y; }); mx /= use.length; my /= use.length;
    let sxx = 0, sxy = 0, syy = 0; use.forEach(p => { const a = p.x - mx, b = p.y - my; sxx += a * a; sxy += a * b; syy += b * b; });
    const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), ux = Math.cos(th), uy = Math.sin(th);
    const res = pts.map(p => Math.abs((p.x - mx) * uy - (p.y - my) * ux));
    const sorted = res.slice().sort((a, b) => a - b), med = sorted[Math.floor(sorted.length / 2)];
    const lim = Math.max(1.2, med * 3);
    const next = pts.filter((p, i) => res[i] <= lim);
    if (it === 2 || next.length === use.length) return next.length >= 5 ? { px: mx, py: my, ux, uy, n: next.length } : null;
    use = next;
  }
  return null;
}
function trackEdges(video, prev, wide = false, anyCorner = false, fast = false) {
  const g = geo();
  const vw = video.videoWidth, vh = video.videoHeight;
  const xs = prev.map(p => p.x), ys = prev.map(p => p.y);
  const span0 = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const pad = span0 * (wide ? 0.35 : 0.15) + 20;
  const ox = Math.max(0, Math.floor(Math.min(...xs) - pad)), oy = Math.max(0, Math.floor(Math.min(...ys) - pad));
  const cw = Math.min(vw, Math.ceil(Math.max(...xs) + pad)) - ox, ch = Math.min(vh, Math.ceil(Math.max(...ys) + pad)) - oy;
  if (cw < 32 || ch < 32) return null;
  const sc = Math.min(1, 640 / Math.max(cw, ch));
  const W = Math.max(1, Math.round(cw * sc)), H = Math.max(1, Math.round(ch * sc));
  let val;
  if (video.pixels) {
    // Read the snapshot directly (no copying): positions are in the scaled crop, as below.
    // When the crop is shrunk a lot, average a small patch so it behaves like the shrunk picture.
    const g1 = video.gray, k = 1 / sc, VW = vw, VH = vh;   // pixels that weren't copied read as NaN (off-screen)
    const bil = (X, Y) => {
      const x0 = X | 0, y0 = Y | 0, fx = X - x0, fy = Y - y0;
      return g1(x0, y0) * (1 - fx) * (1 - fy) + g1(x0 + 1, y0) * fx * (1 - fy) + g1(x0, y0 + 1) * (1 - fx) * fy + g1(x0 + 1, y0 + 1) * fx * fy;
    };
    const h = k > 1.6 ? k * 0.25 : 0;
    val = (x, y) => {
      if (x < 0 || y < 0 || x >= W - 1 || y >= H - 1) return NaN;
      const X = x * k + ox, Y = y * k + oy;
      if (X < 1 || Y < 1 || X >= VW - 2 || Y >= VH - 2) return NaN;
      if (!h) return bil(X, Y);
      return (bil(Math.max(0, X - h), Math.max(0, Y - h)) + bil(Math.min(VW - 2, X + h), Math.max(0, Y - h)) +
              bil(Math.max(0, X - h), Math.min(VH - 2, Y + h)) + bil(Math.min(VW - 2, X + h), Math.min(VH - 2, Y + h))) / 4;
    };
  } else {
    if (eCanvas.width !== W || eCanvas.height !== H) { eCanvas.width = W; eCanvas.height = H; }
    eCtx.drawImage(video, ox, oy, cw, ch, 0, 0, W, H);
    const d = eCtx.getImageData(0, 0, W, H).data;
    const gr = new Float32Array(W * H);
    for (let i = 0, j = 0; i < W * H; i++, j += 4) gr[i] = d[j] * 0.3 + d[j + 1] * 0.59 + d[j + 2] * 0.11;
    val = (x, y) => {
      if (x < 0 || y < 0 || x >= W - 1 || y >= H - 1) return NaN;
      const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * W + x0;
      return gr[i] * (1 - fx) * (1 - fy) + gr[i + 1] * fx * (1 - fy) + gr[i + W] * (1 - fx) * fy + gr[i + W + 1] * fx * fy;
    };
  }
  const P = prev.map(p => ({ x: (p.x - ox) * sc, y: (p.y - oy) * sc }));
  const topLen = Math.hypot(P[1].x - P[0].x, P[1].y - P[0].y);
  // Sides: top TL->TR, right TR->BR, bottom BR->BL, left BL->TL. Skip the QR-corner cut.
  // Points are placed through the perspective of the last position, so seen at an angle the samples
  // stay evenly spread over the real poster and the frame's thickness is right at each point
  // (the near end of a tilted side looks thicker than the far end).
  const S = 1000, MS = [{ x: 0, y: 0 }, { x: S, y: 0 }, { x: S, y: S * g.Hf }, { x: 0, y: S * g.Hf }];
  const hp = homography(MS, P);
  if (!hp) return null;
  const inward = [[0, 1], [-1, 0], [0, -1], [1, 0]];
  // (anyCorner: we don't know yet which corner is the QR's, so stay clear of all four corners' cut-outs.)
  const sides = anyCorner
    ? [[0, 1, g.C + 0.03, 1 - g.C - 0.03], [1, 2, g.C / g.Hf + 0.03, 1 - (g.C + 0.03) / g.Hf], [2, 3, g.C + 0.03, 1 - g.C - 0.03], [3, 0, (g.C + 0.03) / g.Hf, 1 - (g.C + 0.03) / g.Hf]]
    : [[0, 1, 0.04, 0.96], [1, 2, 0.04, 0.96], [2, 3, 0.04, 1 - g.C - 0.03], [3, 0, g.C / g.Hf + 0.03, 0.96]];
  const lines = [], allFound = [];
  for (let si = 0; si < 4; si++) {
    const [a, b, t0, t1] = sides[si], MA = MS[a], MB = MS[b], [ix, iy] = inward[si];
    const mlen = Math.hypot(MB.x - MA.x, MB.y - MA.y), tx = (MB.x - MA.x) / mlen, ty = (MB.y - MA.y) / mlen;
    const found = [];
    const N = fast ? 16 : 40;   // 16 points per side are plenty to fit a straight line; 40 when searching harder
    let tried = 0;
    for (let k = 0; k <= N; k++) {
      const t = t0 + (t1 - t0) * k / N;
      const mx = MA.x + (MB.x - MA.x) * t, my = MA.y + (MB.y - MA.y) * t;
      const sp = applyH(hp, mx, my), sx = sp.x, sy = sp.y;
      if (isNaN(val(sx, sy))) continue; // this part of the side is off-screen
      const e1 = applyH(hp, mx + tx * 5, my + ty * 5), e0 = applyH(hp, mx - tx * 5, my - ty * 5);
      const el = Math.hypot(e1.x - e0.x, e1.y - e0.y) || 1, ux = (e1.x - e0.x) / el, uy = (e1.y - e0.y) / el;
      const nx = uy, ny = -ux; // outward normal (clockwise outline)
      const ip = applyH(hp, mx + ix * g.T * S, my + iy * g.T * S);
      const band = Math.max(1.5, Math.abs((ip.x - sx) * nx + (ip.y - sy) * ny)); // frame thickness here, in pixels
      // How far to search either side. `fast`: we have a good prediction, so look only a few pixels either side.
      const R = fast ? Math.max(5, 0.025 * topLen * (fast === true ? 1 : fast)) : Math.max(6, (wide ? 0.3 : 0.06) * topLen + band);
      tried++;
      let bestS = null, bestG = 0;
      for (let s = -R; s <= R; s += 0.5) {
        const g1 = val(sx + nx * (s + 1), sy + ny * (s + 1)), g0 = val(sx + nx * (s - 1), sy + ny * (s - 1));
        if (isNaN(g1) || isNaN(g0)) continue;
        const gd = g1 - g0; // brighter outside = frame's outer edge
        if (gd > bestG) { bestG = gd; bestS = s; }
      }
      if (bestS === null || bestG < 8) continue;
      // Sub-pixel: fit a curve through the strongest edge and its neighbours.
      const gAt = s => val(sx + nx * (s + 1), sy + ny * (s + 1)) - val(sx + nx * (s - 1), sy + ny * (s - 1));
      const gm = gAt(bestS - 0.5), gp = gAt(bestS + 0.5), den = gm - 2 * bestG + gp;
      if (!isNaN(gm) && !isNaN(gp) && den < 0) bestS += 0.5 * 0.5 * (gm - gp) / den;
      // Must be dark just inside (the frame) and light just outside (paper).
      const inside = val(sx + nx * (bestS - band * 0.5 - 0.5), sy + ny * (bestS - band * 0.5 - 0.5));
      const outside = val(sx + nx * (bestS + Math.max(1.5, band * 0.5)), sy + ny * (bestS + Math.max(1.5, band * 0.5)));
      const inside2 = val(sx + nx * (bestS - band * 0.7 - 0.5), sy + ny * (bestS - band * 0.7 - 0.5));
      // Lighting-proof test: black ink reflects far less than the paper beside it, however bright or dim.
      if (isNaN(inside) || isNaN(outside) || isNaN(inside2)) continue;
      if (!(inside < 0.6 * outside && inside2 < 0.7 * outside && outside - inside > 10)) continue;
      found.push({ x: sx + nx * bestS, y: sy + ny * bestS, inside, outside });
    }
    // Need most of the visible part of each side, with white paper outside it.
    // A side can be partly washed out by glare or covered by a hand; a third of it is enough if it's straight.
    if (tried < 10 || found.length < Math.max(8, 0.33 * tried)) return null;
    const line = robustLine(found);
    if (!line || line.n < 8) return null;
    lines.push(line);
    allFound.push(found);
  }
  // Each side on its own must be clearly dark ink against lighter paper (no cross-side comparison,
  // so a shadow or window light falling on one side doesn't matter).
  const med = a => { const b = a.slice().sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
  // (0.6: a screen's black, or a poster in glare, only gets to about half as bright as the paper.)
  if (allFound.some(f => med(f.map(p => p.inside)) > 0.6 * med(f.map(p => p.outside)))) return null;
  const [top, right, bottom, left] = lines;
  const c = [meet(left, top), meet(top, right), meet(right, bottom), meet(bottom, left)];
  if (c.some(p => !p || !isFinite(p.x) || !isFinite(p.y)) || !quadOk(c)) return null;
  // Sanity: shouldn't jump far from where it was.
  const moved = Math.max(...c.map((p, i) => Math.hypot(p.x - P[i].x, p.y - P[i].y)));
  if (moved > (wide ? 0.6 : 0.3) * topLen + 10) return null;
  const sidesLen = c.map((p, i) => Math.hypot(c[(i + 1) % 4].x - p.x, c[(i + 1) % 4].y - p.y));
  if (Math.min(...sidesLen) < 15) return null;
  // If the QR corner is in view, the cut must be in the right place.
  const hm = homography(MS, c);
  const hv = homography([{ x: 0, y: 0 }, { x: S, y: 0 }, { x: S, y: S * g.Hf }, { x: 0, y: S * g.Hf }], c.map(p => ({ x: p.x / sc + ox, y: p.y / sc + oy })));
  if (!hm || !hv || (!anyCorner && (cutLooksRight(hv, S, null, video) === false || qrLooksRight(hv, S, null, video) === false))) return null;
  return c.map(p => ({ x: p.x / sc + ox, y: p.y / sc + oy }));
}

/* ---------- Learning the poster's own picture (natural features) ----------
   Once the frame has been found confidently, the poster's picture is copied "flattened" (as if seen
   face-on) into a small reference image, and ~100 distinctive spots (corners, blobs, text) are picked
   from it, spread over the whole poster. From then on, when the frame's edges can't be followed
   (the phone is close and the frame is off-screen, a hand or glare covers a side, steep angles), the
   spots are looked for near where they should be: the camera picture is flattened through the
   predicted position, each spot's little patch is compared with what is there (normalised
   correlation, so brightness and contrast don't matter), and the poster's position is fitted to the
   spots that agree with each other (wrong matches are voted out). Spots are always compared with the
   learned reference, not with the last picture, so errors don't build up. When the frame's edges
   become visible again they take over (they are the most precise).
   Model units: frame widths, (0,0) = frame's outer top-left corner, (1, Hf) = bottom-right. */
const feat = { busy: false, triedAt: 0, model: null, scene: null, learnedAt: 0, size: 0, steady: 0, stat: '' };
const F_STEP = 1 / 240;           // fine reference: 240 pixels per frame width
const F_DOWN = 4;                 // coarse reference: 4x smaller (60 per frame width)
const F_P = 3;                    // patches are 7x7
const F_MAX = 110;                // most spots kept
function featReset() { feat.model = null; feat.scene = null; feat.size = 0; feat.steady = 0; }
// Brightness at a point of the snapshot, averaged over a k x k grid spread `spread` pixels apart (so a
// sparse sample of a big poster image doesn't pick out single pixels).
function fSample(G, x, y, k, spread) {
  if (k <= 1) {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    return G(x0, y0) * (1 - fx) * (1 - fy) + G(x0 + 1, y0) * fx * (1 - fy) + G(x0, y0 + 1) * (1 - fx) * fy + G(x0 + 1, y0 + 1) * fx * fy;
  }
  let s = 0;
  for (let j = 0; j < k; j++) for (let i = 0; i < k; i++)
    s += G(Math.round(x + ((i + 0.5) / k - 0.5) * spread), Math.round(y + ((j + 0.5) / k - 0.5) * spread));
  return s / (k * k);
}
// Model point -> camera point.
const fMap = (H, u, v) => { const w = H[6] * u + H[7] * v + 1; return { x: (H[0] * u + H[1] * v + H[2]) / w, y: (H[3] * u + H[4] * v + H[5]) / w }; };
// Camera pixels per model unit near (u, v) (the larger of the two directions).
function fScale(H, u, v) {
  const a = fMap(H, u, v), b = fMap(H, u + 0.01, v), c = fMap(H, u, v + 0.01);
  return Math.max(Math.hypot(b.x - a.x, b.y - a.y), Math.hypot(c.x - a.x, c.y - a.y)) / 0.01;
}
function fPoints(g) { return [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: g.Hf }, { x: 0, y: g.Hf }]; }
// Least-squares homography (model -> camera) from many matches, with both sides normalised first.
function homographyLS(src, dst) {
  const n = src.length; if (n < 4) return null;
  const norm = P => {
    let mx = 0, my = 0; P.forEach(p => { mx += p.x; my += p.y; }); mx /= n; my /= n;
    let d = 0; P.forEach(p => { d += Math.hypot(p.x - mx, p.y - my); }); const s = Math.SQRT2 / Math.max(1e-9, d / n);
    return { mx, my, s, P: P.map(p => ({ x: (p.x - mx) * s, y: (p.y - my) * s })) };
  };
  const A = norm(src), B = norm(dst);
  const N = Array.from({ length: 8 }, () => new Float64Array(8)), r = new Float64Array(8);
  for (let i = 0; i < n; i++) {
    const { x, y } = A.P[i], { x: u, y: v } = B.P[i];
    const rows = [[x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]];
    for (const R of rows) for (let a = 0; a < 8; a++) { r[a] += R[a] * R[8]; for (let b = 0; b < 8; b++) N[a][b] += R[a] * R[b]; }
  }
  const h = solve(N.map(row => Array.from(row)), Array.from(r));
  if (!h || h.some(v => !isFinite(v))) return null;
  // Undo the normalisation: H = Tb^-1 * Hn * Ta.
  const Hn = [[h[0], h[1], h[2]], [h[3], h[4], h[5]], [h[6], h[7], 1]];
  const Ta = [[A.s, 0, -A.s * A.mx], [0, A.s, -A.s * A.my], [0, 0, 1]];
  const Tbi = [[1 / B.s, 0, B.mx], [0, 1 / B.s, B.my], [0, 0, 1]];
  const mul = (X, Y) => X.map((row, i) => Y[0].map((_, j) => row[0] * Y[0][j] + row[1] * Y[1][j] + row[2] * Y[2][j]));
  const M = mul(mul(Tbi, Hn), Ta), z = M[2][2];
  if (!z) return null;
  return [M[0][0] / z, M[0][1] / z, M[0][2] / z, M[1][0] / z, M[1][1] / z, M[1][2] / z, M[2][0] / z, M[2][1] / z];
}
// Learn the poster from a confident view (pts = frame corners in the snapshot). Two steps: the
// flattened copy is made now (it needs this camera picture); picking the spots happens just after,
// between camera pictures, so no single picture is held up for long.
function featLearn(video, pts) {
  const t0 = performance.now(), g = geo(), H = homography(fPoints(g), pts);
  if (!H || feat.busy) return false;
  // The area to learn: the frame and a little white around it (and the QR's box in layouts where it
  // pokes out of the frame — although the QR itself is left out, its many look-alike squares fool matching).
  const u0 = g.out ? g.qr.x - 0.01 : -0.02, u1 = 1.02, v0 = -0.02, v1 = Math.max(g.Hf + 0.02, g.qr.y + g.qr.s + 0.01);
  const W = Math.round((u1 - u0) / F_STEP), Ht = Math.round((v1 - v0) / F_STEP);
  const ref = new Float32Array(W * Ht), G = video.gray;
  const spx = fScale(H, 0.5, g.Hf / 2) * F_STEP, k = Math.max(1, Math.min(2, Math.round(spx / 1.2)));
  let bad = 0;
  for (let j = 0; j < Ht; j++) for (let i = 0; i < W; i++) {
    const p = fMap(H, u0 + (i + 0.5) * F_STEP, v0 + (j + 0.5) * F_STEP);
    const val = fSample(G, p.x, p.y, k, spx);
    if (val !== val) { bad++; ref[j * W + i] = 128; } else ref[j * W + i] = val;
  }
  if (bad > W * Ht * 0.02) { feat.stat = 'learn: part of the poster not in the picture'; return false; }
  const ms0 = performance.now() - t0, sc = scene, size = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  feat.busy = true;
  setTimeout(() => { feat.busy = false; if (feat.scene === sc) featStudy(ref, W, Ht, u0, v0, g, ms0, size); }, 0);
  return true;
}
function featStudy(ref, W, Ht, u0, v0, g, ms0, size) {
  const t2 = performance.now(), sc = feat.scene;
  // Coarse copy (box average).
  const Wc = Math.floor(W / F_DOWN), Hc = Math.floor(Ht / F_DOWN), refC = new Float32Array(Wc * Hc);
  for (let j = 0; j < Hc; j++) for (let i = 0; i < Wc; i++) {
    let s = 0; for (let b = 0; b < F_DOWN; b++) for (let a = 0; a < F_DOWN; a++) s += ref[(j * F_DOWN + b) * W + i * F_DOWN + a];
    refC[j * Wc + i] = s / (F_DOWN * F_DOWN);
  }
  // Corner strength (smallest eigenvalue of the local gradient structure, 5x5 window).
  const gx = new Float32Array(W * Ht), gy = new Float32Array(W * Ht), score = new Float32Array(W * Ht);
  for (let j = 1; j < Ht - 1; j++) for (let i = 1; i < W - 1; i++) {
    const o = j * W + i; gx[o] = (ref[o + 1] - ref[o - 1]) / 2; gy[o] = (ref[o + W] - ref[o - W]) / 2;
  }
  // (5x5 sums done as a row pass then a column pass: much quicker than adding up 25 each time.)
  const box5 = src => {
    const tmp = new Float32Array(W * Ht), out = new Float32Array(W * Ht);
    for (let j = 0; j < Ht; j++) for (let i = 2; i < W - 2; i++) { const o = j * W + i; tmp[o] = src[o - 2] + src[o - 1] + src[o] + src[o + 1] + src[o + 2]; }
    for (let j = 2; j < Ht - 2; j++) for (let i = 0; i < W; i++) { const o = j * W + i; out[o] = tmp[o - 2 * W] + tmp[o - W] + tmp[o] + tmp[o + W] + tmp[o + 2 * W]; }
    return out;
  };
  const xx = new Float32Array(W * Ht), xy = new Float32Array(W * Ht), yy = new Float32Array(W * Ht);
  for (let o = 0; o < W * Ht; o++) { xx[o] = gx[o] * gx[o]; xy[o] = gx[o] * gy[o]; yy[o] = gy[o] * gy[o]; }
  const A = box5(xx), B = box5(xy), C = box5(yy);
  for (let j = 3; j < Ht - 3; j++) for (let i = 3; i < W - 3; i++) {
    const o = j * W + i, a = A[o], b = B[o], c = C[o];
    score[o] = (a + c) / 2 - Math.sqrt(((a - c) / 2) ** 2 + b * b);
  }
  // Keep out of the QR (repeating squares) and the reference's own edge.
  const inQR = (u, v) => u > g.qr.x - 0.01 && u < g.qr.x + g.qr.s + 0.01 && v > g.qr.y - 0.01 && v < g.qr.y + g.qr.s + 0.01;
  const patch = (img, w, h, x, y) => {      // 7x7 patch around (x, y) (reference pixels), zero-mean, unit length
    const p = new Float32Array(49); let m = 0, n = 0;
    for (let b = -F_P; b <= F_P; b++) for (let a = -F_P; a <= F_P; a++) {
      const X = x + a, Y = y + b, x0 = Math.floor(X), y0 = Math.floor(Y), fx = X - x0, fy = Y - y0;
      if (x0 < 0 || y0 < 0 || x0 >= w - 1 || y0 >= h - 1) return null;
      const o = y0 * w + x0, v = img[o] * (1 - fx) * (1 - fy) + img[o + 1] * fx * (1 - fy) + img[o + w] * (1 - fx) * fy + img[o + w + 1] * fx * fy;
      p[n++] = v; m += v;
    }
    m /= 49; let s = 0; for (let i = 0; i < 49; i++) { p[i] -= m; s += p[i] * p[i]; }
    s = Math.sqrt(s); if (s < 7 * 3) return null;       // too plain (std under 3 grey levels)
    for (let i = 0; i < 49; i++) p[i] /= s;
    return { p, sd: s / 7 };
  };
  // Is the patch unlike its own surroundings? (a spot on a repeating pattern would be matched to its
  // neighbour.) Best correlation with the same-sized patches a few pixels away.
  const unique = (x, y, P, R) => {
    let best = -1;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) continue;
      const X = x + dx - F_P, Y = y + dy - F_P;
      if (X < 0 || Y < 0 || X + 7 > W || Y + 7 > Ht) continue;
      let s = 0, s2 = 0, sp = 0, q = 0;
      for (let bb = 0; bb < 7; bb++) { const row = (Y + bb) * W + X; for (let aa = 0; aa < 7; aa++, q++) { const v = ref[row + aa]; s += v; s2 += v * v; sp += v * P[q]; } }
      const vr = s2 - s * s / 49, c = vr > 1 ? sp / Math.sqrt(vr) : 0;
      if (c > best) best = c;
    }
    return best;
  };
  const t3 = performance.now();
  // Picking the spots: again a moment later, so the work is spread over a few camera pictures.
  feat.busy = true;
  setTimeout(() => { feat.busy = false; if (feat.scene === sc) pick(); }, 0);
  function pick() {
  const t3b = performance.now();
  let maxS = 0; for (let i = 0; i < score.length; i++) if (score[i] > maxS) maxS = score[i];
  const cells = 12, cw = W / cells, rows = Math.max(1, Math.round(cells * Ht / W)), ch = Ht / rows;
  // Candidates: the best three separate spots in each cell of a grid, so they're spread over the whole poster.
  const picks = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cells; c++) {
    const cand = [];
    for (let j = Math.max(4, Math.floor(r * ch)); j < Math.min(Ht - 4, Math.floor((r + 1) * ch)); j++)
      for (let i = Math.max(4, Math.floor(c * cw)); i < Math.min(W - 4, Math.floor((c + 1) * cw)); i++) {
        const o = j * W + i, s = score[o];
        if (s < maxS * 0.03 || s < 30) continue;
        if (s < score[o - 1] || s < score[o + 1] || s < score[o - W] || s < score[o + W]) continue;   // local maximum only
        cand.push({ i, j, s });
      }
    cand.sort((a, b) => b.s - a.s);
    const mine = [];
    for (const q of cand) {
      if (mine.length >= 4) break;
      q.u = u0 + (q.i + 0.5) * F_STEP; q.v = v0 + (q.j + 0.5) * F_STEP;
      if (inQR(q.u, q.v) || mine.some(f => Math.hypot(f.i - q.i, f.j - q.j) < 6)) continue;
      q.rank = mine.length; mine.push(q);
    }
    picks.push(...mine);
  }
  // Each cell's best first, then second best..., keeping only distinctive ones, at most F_MAX
  // (so following stays quick on busy pictures).
  const t4 = performance.now();
  picks.sort((a, b) => a.rank - b.rank || b.s - a.s);
  const feats = [];
  for (const q of picks) {
    if (feats.length >= F_MAX) break;
    if (feats.some(f => Math.abs(f.i - q.i) < 6 && Math.abs(f.j - q.j) < 6 && Math.hypot(f.i - q.i, f.j - q.j) < 6)) continue;
    const P = patch(ref, W, Ht, q.i, q.j); if (!P) continue;
    if (unique(q.i, q.j, P.p, 4) > 0.85) continue;
    const PC = patch(refC, Wc, Hc, (q.i + 0.5) / F_DOWN - 0.5, (q.j + 0.5) / F_DOWN - 0.5);
    feats.push({ i: q.i, j: q.j, u: q.u, v: q.v, s: q.s, p: P.p, pc: PC ? PC.p : null, sdc: PC ? PC.sd : 0 });
  }
  if (feats.length < 20) { feat.stat = 'learn: only ' + feats.length + ' spots'; return; }
  // Coarse spots: the most distinctive at the coarse size.
  const coarse = feats.filter(f => f.pc).sort((a, b) => b.sdc - a.sdc).slice(0, 48);
  feat.model = { feats, coarse, g, W, Ht, u0, v0, ms: Math.round(ms0 + t3 - t2 + performance.now() - t3b), parts: [ms0, t3 - t2, t4 - t3b, performance.now() - t4].map(Math.round), picks: picks.length };
  feat.learnedAt = performance.now(); feat.size = size;
  feat.stat = 'learned ' + feats.length + ' spots in ' + feat.model.ms + ' ms';
  }
}
// Called after each confident frame lock: learn once the view is steady and big enough, and again
// later from a closer view (more detail).
function featMaybeLearn(video, pts, isEdges) {
  if (feat.scene !== scene) { featReset(); feat.scene = scene; }
  if (pc.other) return;   // looking at a different poster: don't learn its picture as this one's
  if (!isEdges) { feat.steady = 0; return; }
  const size = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  feat.steady++;
  if (feat.steady < 3 || size < 170) return;
  if (feat.model && !(size > feat.size * 1.6 && feat.size < 700)) return;
  if (shapeError(pts, video) > 0.15 || performance.now() - feat.triedAt < 2000) return;
  feat.triedAt = performance.now();
  featLearn(video, pts);
  if (rec.on && rec.d) rec.d.learn = feat.stat;
}
// Find the spots near where `H` (model -> camera) says they are. level: 'fine' or 'coarse'.
function featMatch(video, H, list, coarse, R) {
  const step = coarse ? F_STEP * F_DOWN : F_STEP, G = video.gray, n = 2 * (F_P + R) + 1;
  const win = new Float32Array(n * n), out = [];
  out.tried = 0;                                                     // spots in view (whether found or not)
  for (const f of list) {
    const P = coarse ? f.pc : f.p; if (!P) continue;
    const spx = fScale(H, f.u, f.v) * step;
    if (!(spx > 0.25)) continue;                                   // far too small to see
    const k = Math.max(1, Math.min(coarse ? 3 : 2, Math.round(spx / 1.2)));
    let ok = true;
    // Flattened camera window around the spot's predicted place.
    for (let b = 0; b < n && ok; b++) for (let a = 0; a < n; a++) {
      const p = fMap(H, f.u + (a - F_P - R) * step, f.v + (b - F_P - R) * step);
      const v = fSample(G, p.x, p.y, k, spx);
      if (v !== v) { ok = false; break; }
      win[b * n + a] = v;
    }
    if (!ok) continue;                                             // off-screen (or not copied)
    out.tried++;
    const sc = new Float32Array((2 * R + 1) * (2 * R + 1)); let best = -2, bx = 0, by = 0;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      let s = 0, s2 = 0, sp = 0, q = 0;
      for (let b = 0; b < 7; b++) { const row = (b + R + dy) * n + R + dx; for (let a = 0; a < 7; a++, q++) { const v = win[row + a]; s += v; s2 += v * v; sp += v * P[q]; } }
      const vr = s2 - s * s / 49, c = vr > 49 * 4 ? sp / Math.sqrt(vr) : -1;   // (P has zero mean, so sp needs no mean term)
      sc[(dy + R) * (2 * R + 1) + dx + R] = c;
      if (c > best) { best = c; bx = dx; by = dy; }
    }
    if (best < (coarse ? 0.65 : 0.72)) continue;
    // Sub-pixel: a curve through the best score and its neighbours.
    const at = (dx, dy) => (Math.abs(dx) > R || Math.abs(dy) > R) ? NaN : sc[(dy + R) * (2 * R + 1) + dx + R];
    let sx = bx, sy = by;
    const l = at(bx - 1, by), r = at(bx + 1, by), u = at(bx, by - 1), d = at(bx, by + 1);
    if (l === l && r === r) { const den = l - 2 * best + r; if (den < 0) sx += Math.max(-0.5, Math.min(0.5, 0.5 * (l - r) / den)); }
    if (u === u && d === d) { const den = u - 2 * best + d; if (den < 0) sy += Math.max(-0.5, Math.min(0.5, 0.5 * (u - d) / den)); }
    if (Math.abs(bx) === R || Math.abs(by) === R) continue;         // at the edge of the search: may be beyond it
    out.push({ m: { x: f.u, y: f.v }, c: fMap(H, f.u + sx * step, f.v + sy * step), score: best });
  }
  return out;
}
// Fit the poster's position to the matches, ignoring ones that disagree (RANSAC, then least squares).
function featFit(matches, tol) {
  const n = matches.length; if (n < 8) return null;
  let bestIn = null;
  const err = (H, m) => { const p = fMap(H, m.m.x, m.m.y); return Math.hypot(p.x - m.c.x, p.y - m.c.y); };
  let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let it = 0; it < 150; it++) {
    const s = new Set(); while (s.size < 4) s.add(Math.floor(rnd() * n));
    const q = [...s].map(i => matches[i]);
    // Skip near-degenerate samples (three in a line).
    let degenerate = false;
    for (let a = 0; a < 4 && !degenerate; a++) for (let b = a + 1; b < 4; b++) for (let c = b + 1; c < 4; c++) {
      const A = q[a].m, B = q[b].m, C = q[c].m;
      if (Math.abs((B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x)) < 0.002) degenerate = true;
    }
    if (degenerate) continue;
    const H = homography(q.map(m => m.m), q.map(m => m.c)); if (!H) continue;
    const inl = matches.filter(m => err(H, m) < tol);
    if (!bestIn || inl.length > bestIn.length) { bestIn = inl; if (inl.length > 0.9 * n) break; }
  }
  if (!bestIn || bestIn.length < 8) return null;
  let H = homographyLS(bestIn.map(m => m.m), bestIn.map(m => m.c)); if (!H) return null;
  // Once more with the refined fit.
  const inl = matches.filter(m => err(H, m) < tol);
  if (inl.length >= bestIn.length) { const H2 = homographyLS(inl.map(m => m.m), inl.map(m => m.c)); if (H2) { H = H2; bestIn = inl; } }
  const res = bestIn.map(m => err(H, m)).sort((a, b) => a - b);
  return { H, inl: bestIn, med: res[Math.floor(res.length / 2)] };
}
// Follow the poster by its learned spots, starting from a predicted position (frame corners).
function featTrack(video, guess) {
  const M = feat.model; if (!M || feat.scene !== scene) return null;
  const t0 = performance.now(), g = M.g;
  let H = homography(fPoints(g), guess); if (!H) return null;
  const size = Math.hypot(guess[1].x - guess[0].x, guess[1].y - guess[0].y);
  const judge = (fit, tried) => {
    if (!fit) return false;
    const k = fit.inl.length;
    if (k < Math.max(12, 0.4 * tried)) return false;                 // most of the spots in view must agree
    const xs = fit.inl.map(m => m.m.x), ys = fit.inl.map(m => m.m.y);
    if (Math.max(...xs) - Math.min(...xs) < 0.18 || Math.max(...ys) - Math.min(...ys) < 0.18 * g.Hf) return false;  // spread out
    return true;
  };
  let tried = 0, fit = null, way = 'fine';
  // 1. Fine search around the prediction (enough when the phone moves smoothly).
  let mt = featMatch(video, H, M.feats, false, 5); tried = mt.tried;
  const tolFine = Math.max(2, size * 0.006);
  fit = featFit(mt, tolFine);
  if (!judge(fit, tried)) {
    // 2. Coarse search over a wider area, then fine again from there.
    way = 'coarse';
    const mc = featMatch(video, H, M.coarse, true, 6);
    const fc = featFit(mc, Math.max(4, size * 0.02));
    if (!fc || fc.inl.length < 8) { feat.stat = 'lost (' + mt.length + '/' + mc.length + ' matched)'; return null; }
    H = fc.H;
    mt = featMatch(video, H, M.feats, false, 3); tried = mt.tried;
    fit = featFit(mt, tolFine);
    if (!judge(fit, tried)) { feat.stat = 'lost after coarse (' + (fit ? fit.inl.length : 0) + '/' + mt.length + ')'; return null; }
    // Once more, flattened through the better position (the patches then line up more exactly).
    const m2 = featMatch(video, fit.H, M.feats, false, 2), f2 = featFit(m2, tolFine);
    if (judge(f2, m2.tried) && f2.med <= fit.med * 1.2) { fit = f2; tried = m2.tried; }
  }
  const pts = fPoints(g).map(p => fMap(fit.H, p.x, p.y));
  if (pts.some(p => !isFinite(p.x) || !isFinite(p.y)) || !quadOk(pts) || shapeError(pts, video) > 0.3) { feat.stat = 'odd shape'; return null; }
  if (fit.med > Math.max(1.5, size * 0.004)) { feat.stat = 'loose fit'; return null; }
  feat.stat = way + ': ' + fit.inl.length + '/' + tried + ' spots, ' + Math.round(performance.now() - t0) + ' ms';
  pts.spots = fit.inl.length;
  return pts;
}
/* ---------- QR code (close up, and for loading a scene) ---------- */
let lastSource = 'frame';
let worker = null, detecting = false, roi = null, misses = 0, modules = 0, qrJob = null, qrDone = null;
let detCount = 0, rate = 0, rateT = 0;
let fStreak = 0, fPrev = null, fLast = 0, lastPts = null;
// The QR's corners on the poster, in layer pixels.
const qrModel = () => { const g = geo(), q = g.qr; return [[q.x, q.y], [q.x + q.s, q.y], [q.x + q.s, q.y + q.s], [q.x, q.y + q.s]].map(([u, v]) => ({ x: u * UNIT, y: v * UNIT })); };
function qrToFrame(qpts) {
  const h = homography(qrModel(), qpts);
  return h ? frameModel().map(p => applyH(h, p.x, p.y)) : null;
}
function qrBoxFromFrame(fpts) {
  const h = homography(frameModel(), fpts);
  if (!h) return null;
  const q = qrModel().map(p => applyH(h, p.x, p.y)), xs = q.map(p => p.x), ys = q.map(p => p.y);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

function initWorker() {
  if (worker || !window.Worker) return;
  try {
    // The QR library as downloaded by the loading screen (or, if that failed, by its address).
    const tag = document.querySelector('script[src*="jsQR"]');
    const lib = boot.jsqrText ? boot.jsqrText + '\n' : tag ? 'importScripts(' + JSON.stringify(new URL(tag.getAttribute('src'), location.href).href) + ');' : null;
    if (!lib) return;
    const code = lib +
      'onmessage=function(e){var d=e.data;var c=jsQR(new Uint8ClampedArray(d.buf),d.w,d.h,{inversionAttempts:"dontInvert"});' +
      'postMessage(c?{data:c.data,v:c.version,pts:[c.location.topLeftCorner,c.location.topRightCorner,c.location.bottomRightCorner,c.location.bottomLeftCorner]}:null);};';
    worker = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
    worker.onerror = () => { worker = null; };
  } catch (e) { worker = null; }
}
function decodeMain(img) {
  const c = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
  if (!c) return null;
  const L = c.location;
  return { data: c.data, v: c.version, pts: [L.topLeftCorner, L.topRightCorner, L.bottomRightCorner, L.bottomLeftCorner] };
}
function decodeWorker(img) {
  if (qrJob) return qrJob.then(() => null);           // one at a time: the background search is still running
  return new Promise(res => {
    const w = worker;
    w.onmessage = e => res(e.data);
    w.onerror = () => { worker = null; res(null); };
    w.postMessage({ buf: img.data.buffer, w: img.width, h: img.height }, [img.data.buffer]);
  });
}

async function detectOnce(video) {
  const r = await detectOnce2(video);
  if (rec.on) rec.note(r);
  // Following a poster: now and then, read its QR code in the background to check it's still the
  // same poster (every poster has the same black frame).
  if (r && r.pts && r.src !== 'QR') { const now = performance.now(); verifyPoster(r.pts, now); checkPosterQR(video, r.pts, now); }
  return r;
}
/* ---------- Moving on to another poster ----------
   All posters share the same black frame, so the frame alone can't tell them apart: the QR code can.
   While following a poster, its QR code is read about once a second (just that small area, in the
   background). If it holds a different scene, that scene is loaded straight away, in the same tab with
   the camera still running, so people can walk from poster to poster.
   From further away the QR code is too small to read, but the poster's picture still tells: the spots
   learned from this poster's picture (47-features) should be where the frame says they are. If most of
   them are missing three times running, it's another poster: its overlays are hidden and people are asked to
   move closer to its QR code. */
const pc = { t: 0, bad: 0, other: false };
function verifyPoster(pts, now) {
  const M = feat.model;
  if (!M || feat.scene !== scene || feat.busy || switching) return;
  if (now - pc.t < (pc.other ? 400 : 700)) return;
  pc.t = now;
  const H = homography(fPoints(M.g), pts); if (!H) return;
  // The coarse (blurred) versions of the spots: still recognisable when the picture is blurry.
  const mt = featMatch(snapCanvas, H, M.coarse, true, 1);
  if (mt.tried < 10) return;                                   // too little of it in view to tell
  const ratio = mt.length / mt.tried;
  if (rec.on && rec.d) rec.d.same = Math.round(ratio * 100) / 100;
  if (ratio < 0.2) { if (++pc.bad >= 3 && !pc.other) setOtherPoster(true); }
  else if (ratio > 0.4) { pc.bad = 0; if (pc.other) setOtherPoster(false); }
}
function setOtherPoster(on) {
  pc.other = on; pc.bad = 0;
  if (on) showOverlays(false);
  const n = $('#hudNote');
  if (on) { clearTimeout(showNote.timer); n.textContent = 'This looks like a different poster. Move closer to its QR code to open it.'; n.hidden = false; }
  else n.hidden = true;
}
let qrCheckT = 0, switching = false, ownLinks = {};
const qcv = document.createElement('canvas'), qctx = qcv.getContext('2d', { willReadFrequently: true });
function checkPosterQR(cam, pts, now) {
  if (!worker || qrJob || switching || now - qrCheckT < (pc.other ? 400 : 1000) || !Array.isArray(scene)) return;
  const b = qrBoxFromFrame(pts);
  if (!b || Math.max(b.w, b.h) < 28) return;                   // too small to read from here
  qrCheckT = now;
  // The QR's area (and a margin), from the camera picture at its full size.
  const k = snapCanvas.k || 1, m = Math.max(b.w, b.h) * 0.3, vw = cam.videoWidth, vh = cam.videoHeight;
  const x0 = Math.max(0, (b.x - m) / k), y0 = Math.max(0, (b.y - m) / k);
  const x1 = Math.min(vw, (b.x + b.w + m) / k), y1 = Math.min(vh, (b.y + b.h + m) / k);
  if (x1 - x0 < 24 || y1 - y0 < 24) return;
  const sc = Math.min(1, 520 / Math.max(x1 - x0, y1 - y0)), w = Math.round((x1 - x0) * sc), h = Math.round((y1 - y0) * sc);
  if (qcv.width !== w || qcv.height !== h) { qcv.width = w; qcv.height = h; }
  try { qctx.drawImage(cam, x0, y0, x1 - x0, y1 - y0, 0, 0, w, h); } catch (e) { return; }
  const job = decodeWorker(qctx.getImageData(0, 0, w, h));
  qrJob = job.then(res => { if (qrJob === job2) qrJob = null; if (res && res.data) posterQR(res.data); });
  const job2 = qrJob;
}
// A QR code was read while a poster's scene is showing.
function posterQR(data) {
  const m = String(data).match(/#[de]=([\w-]+)/);
  if (m) { if (m[1] !== packed) switchPoster(m[1]); else if (pc.other) { setOtherPoster(false); featReset(); feat.scene = scene; } return; }
  // A poster made with "My own link" (e.g. a Google Slide): its scene can't be read from here. The first
  // such link seen is taken to be this poster's own; a different one means another poster: offer it.
  if (!/^https?:\/\//i.test(data)) return;
  if (!ownLinks[packed]) { ownLinks[packed] = data; return; }
  if (ownLinks[packed] !== data) offerPoster(data);
}
async function switchPoster(d) {
  switching = true;
  try {
    const u = await openScene(d);
    shapeIdx = u.shape; layout = u.layout; scene = viewable(u.els); packed = d;
    history.replaceState(null, '', location.pathname + location.search + '#d=' + d);   // (no reload)
    resetTracking(); lastSeen = 0; adviceShown = false; setOtherPoster(false);
    showOverlays(false);
    buildLayer();
    showNote(u.missing.length ? libNote(u) : 'New poster found');
  } catch (e) { showNote("Found another poster, but couldn't read its link."); }
  switching = false;
}
let offered = '';
function offerPoster(url) {
  if (offered === url) return;
  offered = url;
  let d = $('#posterOffer');
  if (!d) {
    d = document.createElement('div'); d.id = 'posterOffer'; d.setAttribute('role', 'status');
    d.innerHTML = '<p>This looks like a different poster.</p><div><a class="go">Open it</a><button type="button">Not now</button></div>';
    d.querySelector('button').onclick = () => { d.hidden = true; };
    $('#viewer').appendChild(d);
  }
  d.querySelector('a').href = url; d.hidden = false;
}
/* Motion prediction: phones move smoothly, so where the poster was in the last two pictures says
   where it will be in this one, to within a few pixels. Then only a few pixels either side of the
   predicted edges need looking at (and only those strips of the picture need copying). */
let hist = [], featTurn = false;   // the last two tracked positions, with their times
function remember(t, pts) { hist.push({ t, pts }); if (hist.length > 2) hist.shift(); }
function predictPts(now) {
  const b = hist[hist.length - 1];
  if (!b || now - b.t > 600 || !Array.isArray(scene)) return null;
  const a = hist[hist.length - 2];
  if (!a || b.t - a.t > 600 || b.t <= a.t) return b.pts;          // no speed known: assume it stays put
  const f = Math.min(2, (now - b.t) / (b.t - a.t));
  return b.pts.map((p, i) => ({ x: p.x + (p.x - a.pts[i].x) * f, y: p.y + (p.y - a.pts[i].y) * f }));
}
async function detectOnce2(cam) {
  const now = performance.now();
  const recent = (now - lastSeen < 1500) ? lastPts : null;
  const pred = recent ? predictPts(now) : null;
  if (rec.on) rec.begin();
  const video = await snapshot(cam, Array.isArray(scene) ? (pred || recent) : null, pred ? (hist.length ? Math.min(4, Math.max(1, (now - hist[hist.length - 1].t) / 60)) : 1) : false);
  if (rec.on) { rec.d.snap = Math.round(performance.now() - rec.d.t0); rec.d.way = video.vf ? 'fast' : 'canvas'; }
  const vw = video.videoWidth, vh = video.videoHeight;
  // The longer since the last picture, the further the poster may have moved: widen the quick search.
  const gapF = hist.length ? Math.min(4, Math.max(1, (now - hist[hist.length - 1].t) / 60)) : 1;
  const found = pts => { remember(now, pts); return pts; };
  // 1. The frame (once we know the poster shape from the scene).
  if (Array.isArray(scene)) {
    // Already following it: track the edges (copes with hands and corners off-screen).
    if (recent) {
      // Normal search first; if the phone moved a lot since the last picture (slow phones see fewer
      // pictures per second), search further out and tighten again.
      // Quick look around the predicted position first; if that fails, the normal search, then a wider one.
      let t = null;
      // Following by the poster's own picture (frame out of view or covered): try that straight after the
      // quick edge look, and skip the slower edge searches.
      const learned = feat.model && feat.scene === scene, byFeat = learned && lastSource === 'features';
      const byPicture = guess => {
        const tf = performance.now(), ft = featTrack(video, guess);
        if (rec.on) { rec.d.feat = feat.stat; rec.d.featMs = Math.round(performance.now() - tf); }
        if (!ft) return null;
        const e = trackEdges(video, ft, false, false, true);   // the frame's edges are more precise when they can be seen
        lastPts = found(e || ft); roi = qrBoxFromFrame(lastPts); misses = 0;
        featMaybeLearn(video, lastPts, false);
        return { data: '', pts: lastPts, vw, vh, src: e ? 'frame' : 'features' };
      };
      if (pred) { t = trackEdges(video, pred, false, false, gapF); if (rec.on) rec.d.fast = !!t; }
      if (!t && byFeat) { const r = byPicture(pred || recent); if (r) return r; }
      if (!t && pred) await readPixels(recent);
      if (!t) t = trackEdges(video, recent);
      if (!t && !byFeat) { t = trackEdges(video, recent, true); if (t) t = trackEdges(video, t) || t; if (rec.on) rec.d.wide = !!t; }
      if (rec.on) rec.d.track = !!t;
      if (t) { lastPts = found(t); roi = qrBoxFromFrame(t); misses = 0; featMaybeLearn(video, t, true); return { data: '', pts: t, vw, vh, src: 'frame' }; }
      // The edges can't be followed: look for the learned spots of the poster's picture instead
      // (again, if that was already tried: more of the picture has been copied since).
      if (learned && (!byFeat || pred)) { const r = byPicture(pred || recent); if (r) return r; }
    }
    if (video.partial) await readPixels(null);                  // lost it: the search needs the whole picture
    // Lost for a moment: look for the learned picture around where the poster was (every other picture,
    // taking turns with the full search below).
    if (!recent && lastPts && feat.model && feat.scene === scene && now - lastSeen < 6000 && (featTurn = !featTurn)) {
      const ft = featTrack(video, lastPts);
      if (rec.on) rec.d.feat = 'recover: ' + feat.stat;
      if (ft) {
        const e = trackEdges(video, ft);
        lastPts = found(e || ft); roi = qrBoxFromFrame(lastPts); misses = 0;
        return { data: '', pts: lastPts, vw, vh, src: e ? 'frame' : 'features' };
      }
    }
    const f = findFrame(video, recent);
    if (f) {
      const c = { x: (f[0].x + f[2].x) / 2, y: (f[0].y + f[2].y) / 2 }, size = Math.hypot(f[1].x - f[0].x, f[1].y - f[0].y);
      fStreak = (fPrev && Math.hypot(c.x - fPrev.x, c.y - fPrev.y) < size * 0.3) ? fStreak + 1 : 1;
      fPrev = c; fLast = now;
      // Trust it if it's where we were just tracking, or it has been seen steadily for a few frames.
      const near = recent && Math.hypot(c.x - (recent[0].x + recent[2].x) / 2, c.y - (recent[0].y + recent[2].y) / 2) < size * 0.4;
      if (near || fStreak >= 3 || f.sure) {
        lastPts = found(f);
        roi = qrBoxFromFrame(f); misses = 0; featMaybeLearn(video, f, false);
        return { data: '', pts: f, vw, vh, src: 'frame' };
      }
    } else if (now - fLast > 700) { fStreak = 0; fPrev = null; }  // the search methods take turns, so allow gaps
  }
  // 2. The QR code (close up, or to load a scene).
  // Searching (nothing locked): read the QR at full resolution so it can be found further away.
  let cx = 0, cy = 0, cw = vw, ch = vh, max = recent ? 720 : 1280;
  if (roi && misses < 2 && roi.w > 4) {
    const m = Math.max(roi.w, roi.h) * 0.6;
    cx = Math.max(0, Math.floor(roi.x - m)); cy = Math.max(0, Math.floor(roi.y - m));
    cw = Math.min(vw, Math.ceil(roi.x + roi.w + m)) - cx;
    ch = Math.min(vh, Math.ceil(roi.y + roi.h + m)) - cy;
    max = 560;
    if (cw < 8 || ch < 8) { cx = 0; cy = 0; cw = vw; ch = vh; max = 720; }
  }
  let sc = Math.min(1, max / Math.max(cw, ch));
  if (roi && misses < 2 && modules) sc = Math.min(sc, Math.max(0.25, modules * 4 / Math.max(roi.w, roi.h, 1)));
  const grabQR = () => {
    const w = Math.max(1, Math.round(cw * sc)), h = Math.max(1, Math.round(ch * sc));
    if (work.width !== w || work.height !== h) { work.width = w; work.height = h; }
    wctx.drawImage(video, cx, cy, cw, ch, 0, 0, w, h);
    return wctx.getImageData(0, 0, w, h);
  };
  let r;
  if (worker && Array.isArray(scene) && cw === vw && ch === vh) {
    // Searching the whole picture for the QR is slow on phones. Don't wait for it: let it run in the
    // background while the frame search carries on with new pictures, and use its answer when it's ready.
    if (qrDone) { ({ r, sc, cx, cy } = qrDone); qrDone = null; }
    else {
      if (!qrJob) { const job = { sc, cx, cy }; qrJob = decodeWorker(grabQR()).then(res => { job.r = res; qrDone = job; qrJob = null; }); }
      return null;
    }
  } else r = worker ? await decodeWorker(grabQR()) : decodeMain(grabQR());
  if (rec.on) rec.d.qr = !!r;
  if (!r) { misses++; return null; }
  misses = 0;
  if (r.v) modules = 17 + 4 * r.v;
  const qpts = r.pts.map(p => ({ x: p.x / sc + cx, y: p.y / sc + cy }));
  const xs = qpts.map(p => p.x), ys = qpts.map(p => p.y);
  roi = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  const pts = Array.isArray(scene) ? qrToFrame(qpts) : null;
  if (pts) {
    // The QR only gives a rough idea of where the whole frame is; snap that onto the frame's real edges.
    // The QR is small compared with the poster, so the size estimate can be well off far from it.
    // Try a few sizes around the QR with a wide search; the frame and QR-corner checks reject wrong
    // ones. Then a normal pass tightens the fit.
    let snapped = null;
    if (!recent || now - lastSeen > 300) {
      const qc = { x: (qpts[0].x + qpts[2].x) / 2, y: (qpts[0].y + qpts[2].y) / 2 };
      for (const f of [1, 0.85, 1.18, 0.72, 1.4]) {
        const guess = pts.map(p => ({ x: qc.x + (p.x - qc.x) * f, y: qc.y + (p.y - qc.y) * f }));
        snapped = trackEdges(video, guess, true);
        if (snapped) break;
      }
    } else snapped = trackEdges(video, pts, true);
    if (snapped) snapped = trackEdges(video, snapped) || snapped;
    if (snapped) { lastPts = found(snapped); return { data: r.data, pts: snapped, vw, vh, src: 'frame' }; }
    lastPts = pts;
  }
  return { data: r.data, pts, vw, vh, src: 'QR' };
}

/* One-euro filter: steady when still, responsive when moving. */
class OneEuro {
  constructor(minCut = 1.2, beta = 0.02, dCut = 1) { Object.assign(this, { minCut, beta, dCut }); this.reset(); }
  reset() { this.x = null; this.dx = 0; this.t = 0; }
  a(cut, dt) { const tau = 1 / (2 * Math.PI * cut); return 1 / (1 + tau / dt); }
  f(x, t) {
    if (this.x === null) { this.x = x; this.t = t; return x; }
    const dt = Math.max(0.001, (t - this.t) / 1000); this.t = t;
    this.dx += this.a(this.dCut, dt) * ((x - this.x) / dt - this.dx);
    this.x += this.a(this.minCut + this.beta * Math.abs(this.dx), dt) * (x - this.x);
    return this.x;
  }
}
const filters = Array.from({ length: 8 }, () => new OneEuro());
function resetTracking() { hist = []; qrDone = null; pose = null; roi = null; misses = 0; modules = 0; fStreak = 0; fPrev = null; lastPts = null; filters.forEach(f => f.reset()); }

function onDetect(r, now) {
  if (!r) return;
  if (!scene && /#[de]=/.test(r.data)) {
    const data = r.data.split(/#[de]=/)[1];
    scene = 'loading';
    openScene(data).then(u => { shapeIdx = u.shape; layout = u.layout; scene = viewable(u.els); packed = data; buildLayer(); if (u.missing.length) showNote(libNote(u)); })
      .catch(() => { scene = null; setStatus("Found a scene link, but couldn't read it."); });
  }
  if (Array.isArray(scene) && r.data) posterQR(r.data);
  if (!r.pts || switching) return;
  const pts = r.pts.map(p => videoToScreen(p, r.vw, r.vh));
  if (pose && (now - lastSeen > 500 || Math.hypot(pts[0].x - pose[0].x, pts[0].y - pose[0].y) > 250)) filters.forEach(f => f.reset());
  // Switching between frame and QR can shift things slightly: let the filter blend it.
  pose = pts.map((p, i) => ({ x: filters[i * 2].f(p.x, now), y: filters[i * 2 + 1].f(p.y, now) }));
  const h = homography(frameModel(), pose);
  if (h) {
    const layer = $('#layer');
    layer.style.transform = toCss(h);
    showOverlays(!pc.other);
    // Items in 3D: the camera's position from the poster's corners (and a typical phone lens).
    const W = innerWidth, H = innerHeight, cam = camFromCorners(pose, PHONE_F * Math.max(r.vw, r.vh) * Math.max(W / r.vw, H / r.vh), W, H);
    if (cam) {
      $('#layer3d').querySelectorAll('.ar-el[data-k]').forEach(w => { const e = scene[+w.dataset.k]; if (e) placeFlat3d(w, e, cam); });
      if (viewStage && viewStage.count) viewStage.setCamera(cam.M, cam.t, cam.f, W, H);
    }
  }
  lastSeen = now;
  lastSource = r.src;
  detCount++;
  if (Array.isArray(scene)) startAutoplay();
}

// Each camera picture is checked once. The screen redraws 60 times a second but most phone cameras
// deliver 30 pictures, so without this every picture would be checked twice for nothing.
let freshFrame = true, frameWatch = false;
function watchFrames(video) {
  if (frameWatch || !video.requestVideoFrameCallback) return;
  frameWatch = true; freshFrame = false;
  const on = () => { freshFrame = true; if (rec.on && !vfActive()) rec.perf.cam++; if (running) video.requestVideoFrameCallback(on); else frameWatch = false; };
  video.requestVideoFrameCallback(on);
}
function tick() {
  if (!running) return;
  const video = $('#cam');
  const now = performance.now();
  watchFrames(video);
  if (rec.on) rec.perf.ticks++;
  const ready = vfActive() ? !!vfs.latest : freshFrame;   // a new camera picture to look at
  if (!held && !detecting && ready && video.readyState >= 2 && video.videoWidth) {
    if (frameWatch) freshFrame = false;
    detecting = true;
    detectOnce(video).then(r => { if (running && !held) { const t0 = performance.now(); onDetect(r, t0); if (rec.on) rec.perf.show += performance.now() - t0; } })
      .catch(() => {}).finally(() => { detecting = false; });
  }
  if (now - rateT >= 1000) { rate = Math.round(detCount * 1000 / (now - rateT || 1)); detCount = 0; rateT = now; }
  const layer = $('#layer');
  showGuide(!held && (!lastSeen || now - lastSeen > 700), now);
  // Standing 3D models: redrawn while the poster is in view (dimmed with the rest when it's lost).
  if (viewStage && viewStage.count && layer.style.visibility === 'visible' && !layer.classList.contains('lost')) viewStage.render(now);
  $('#stand3d').classList.toggle('lost', layer.classList.contains('lost')); $('#layer3d').classList.toggle('lost', layer.classList.contains('lost'));
  if (now < noteUntil) setStatus(note);
  else if (held) setStatus('Holding position — tap Resume to track again.');
  else if (!lastSeen) setStatus(Array.isArray(scene) ? 'Looking for the poster…' : 'Point at the QR code on a poster.');
  else if (now - lastSeen > 700) { layer.classList.add('lost'); spinModels(false); setStatus('Poster lost — step back so the whole black frame (or the QR code) is in view.'); }
  else { layer.classList.remove('lost'); spinModels(true); setStatus(Array.isArray(scene) ? 'Tracking (' + ({ features: 'poster picture' }[lastSource] || lastSource) + ') · ' + rate + ' fps' : 'Loading scene…'); }
  requestAnimationFrame(tick);
}

let lastStatus = '';
let note = '', noteUntil = 0;
function showNote(t) {
  note = t; noteUntil = performance.now() + 2500; setStatus(t);
  const n = $('#hudNote'); n.textContent = t; n.hidden = false;
  clearTimeout(showNote.timer); showNote.timer = setTimeout(() => { n.hidden = true; }, 2500);
}
// The "stats" button: shows or hides the tracking details (remembered on this phone).
function showStats(on) {
  $('#statsPanel').hidden = !on; $('#statsBtn').setAttribute('aria-expanded', on);
  try { localStorage.setItem('arStats', on ? '1' : ''); } catch (e) {}
}
function watchEnded(st) {
  st.getVideoTracks().forEach(t => t.onended = () => {
    if (stream === st && running) { stopCamera(); $('#startPanel').hidden = false; $('#startMsg').textContent = 'The camera was taken by another app. Tap Start camera to try again.'; }
  });
}
async function videoCams() {
  try { return (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'); } catch (e) { return []; }
}
async function updateCamBtn() { $('#camBtn').hidden = (await videoCams()).length < 2; }
function setStatus(t) { if (t !== lastStatus) { $('#status').textContent = t; lastStatus = t; } }

const RES = { width: { ideal: 1280 }, height: { ideal: 720 } };
function savedCam() { try { return localStorage.getItem('arCam'); } catch (e) { return null; } }
function saveCam(id) { try { if (id) localStorage.setItem('arCam', id); else localStorage.removeItem('arCam'); } catch (e) {} }
// Most preferred first: the camera chosen with the Camera button, then a back camera, then any camera.
function cameraChoices() {
  const list = [];
  const id = savedCam();
  if (id) list.push({ video: { deviceId: { exact: id }, ...RES }, audio: false });
  list.push({ video: { facingMode: { exact: 'environment' }, ...RES }, audio: false });
  list.push({ video: { facingMode: { ideal: 'environment' }, ...RES }, audio: false });
  list.push({ video: true, audio: false });
  return list;
}
const BUSY_MSG = "Your camera is still being used by another app — probably the camera app you scanned the QR with. Close that app (swipe it away in your recent apps), then come back here. The camera will start by itself.";
let camAttempt = 0; // bumps to cancel an in-progress start


// Turning 3D models redraw constantly: only while the poster is in view (and visible), so they don't
// take time from the tracking while it's searching.
let modelsSpinning = null;
function spinModels(on) {
  on = on && $('#layer').style.visibility === 'visible';
  if (on === modelsSpinning) return;
  modelsSpinning = on;
  layerEls('model-viewer[data-spin]').forEach(m => { if (on) m.setAttribute('auto-rotate', ''); else m.removeAttribute('auto-rotate'); });
}

// The aiming guide: an outline of the whole poster (its shape, black frame and QR corner), shown while
// looking for it, so people step back to fit the whole poster in instead of zooming in on the QR code.
let guideShape = null, guideOn = false, searchSince = 0;
function drawGuide() {
  const known = Array.isArray(scene), key = (known ? shapeIdx : 0) + ':' + layout;
  if (guideShape === key) return;
  guideShape = key;
  const keep = shapeIdx; if (!known) shapeIdx = 0;
  const g = geo(); shapeIdx = keep;
  const M = g.M, W = 1 + 2 * M, H = g.Hf + 2 * M, T = g.T, C = g.C, k = 0.09 * Math.min(1, g.Hf);   // k: bracket length
  const q = g.qr, cells = [];
  // A few squares suggesting the QR code (its three corner markers).
  for (const [cx, cy] of [[0, 0], [1, 0], [0, 1]]) { const s = q.s * 0.3; cells.push(`<rect x="${q.x + q.s * 0.06 + cx * q.s * 0.58}" y="${q.y + q.s * 0.06 + cy * q.s * 0.58}" width="${s}" height="${s}" fill="none" stroke="#fff" stroke-width="${s * 0.22}"/>`); }
  const br = (x, y, dx, dy) => `<path class="br" d="M${x + dx * k} ${y}H${x}V${y + dy * k}" fill="none" stroke="#ffe53b" stroke-width="${0.018}" stroke-linecap="round"/>`;
  $('#guideSvg').setAttribute('viewBox', `${-M - 0.03} ${-M - 0.03} ${W + 0.06} ${H + 0.06}`);
  $('#guideSvg').innerHTML =
    `<rect x="${-M}" y="${-M}" width="${W}" height="${H}" fill="#ffffff14" stroke="#ffffffb0" stroke-width="0.006" stroke-dasharray="0.02 0.015"/>` +
    // the black frame (drawn white so it shows over the camera), with the QR corner cut out
    `<path d="M0 0H1V${g.Hf}H${C}V${g.Hf - C}H0Z M${T} ${T}V${g.Hf - C - 0.0001}H${C}V${g.Hf - T}H${1 - T}V${T}Z" fill="#ffffffd9" fill-rule="evenodd"/>` +
    cells.join('') +
    br(-M, -M, 1, 1) + br(1 + M, -M, -1, 1) + br(1 + M, g.Hf + M, -1, -1) + br(-M, g.Hf + M, 1, -1);
}
function showGuide(on, now) {
  const open = id => { const n = document.getElementById(id); return n && !n.hidden; };
  on = on && running && $('#startPanel').hidden && !open('modelSheet') && !open('mediaSheet');
  if (on && !guideOn) searchSince = now;
  if (on !== guideOn) { guideOn = on; $('#guide').hidden = !on; }
  if (!on) return;
  drawGuide();
  const long = now - searchSince > 6000;
  $('#guideMsg').textContent = !Array.isArray(scene) ? 'Point at the QR code in the poster\'s corner.'
    : long ? 'Step back so the whole black frame is in view. Close up on the QR code isn\'t enough.'
    : 'Fit the whole poster inside the outline.';
}
// getUserMedia that gives up after ms; if the camera arrives late, it is released again.
function gumWithTimeout(c, ms) {
  return new Promise((resolve, reject) => {
    let done = false;
    const t = setTimeout(() => { done = true; const e = new Error('Camera did not respond'); e.name = 'TimeoutError'; reject(e); }, ms);
    navigator.mediaDevices.getUserMedia(c).then(st => {
      if (done) { st.getTracks().forEach(tr => tr.stop()); return; }
      clearTimeout(t); resolve(st);
    }, err => { if (!done) { clearTimeout(t); reject(err); } });
  });
}
async function openCamera(skip = 0) {
  let last;
  const all = cameraChoices();
  const preferred = all.slice(0, -1); // everything except "any camera"
  const list = preferred.slice(skip % preferred.length).concat(preferred.slice(0, skip % preferred.length), all.slice(-1));
  for (const c of list) {
    try { return await gumWithTimeout(c, 4000); }
    catch (e) {
      last = e;
      // Only move on to a less-preferred camera if this one doesn't exist.
      // A busy camera is retried later instead of falling back to the front camera.
      if (!['OverconstrainedError', 'NotFoundError', 'TypeError'].includes(e.name)) throw e;
    }
  }
  throw last;
}
// Resolves true once the video is actually showing frames.
function waitForFrames(video, ms) {
  return new Promise(resolve => {
    const t0 = performance.now();
    (function check() {
      if (video.readyState >= 2 && video.videoWidth > 0) return resolve(true);
      if (performance.now() - t0 > ms) return resolve(false);
      setTimeout(check, 150);
    })();
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Camera is up and showing a picture: switch to the AR view.
function goLive(st) {
  stream = st;
  const video = $('#cam');
  if (video.srcObject !== st) { video.srcObject = st; video.play().catch(() => {}); }
  watchEnded(st);
  updateCamBtn();
  $('#startPanel').hidden = true;
  $('#otherCamBtn').hidden = true;
  const btn = $('#startBtn'); btn.disabled = false; btn.textContent = 'Start camera';
  running = true; lastSeen = 0; resetTracking(); initWorker();
  startFrameReader(st.getVideoTracks()[0]);
  requestAnimationFrame(tick);
}
// Open one specific camera and check it really shows a picture. Returns the stream or null.
async function tryCamera(constraints) {
  let st;
  try { st = await gumWithTimeout(constraints, 4000); } catch (e) { return { err: e }; }
  const video = $('#cam');
  video.srcObject = st; video.play().catch(() => {});
  if (await waitForFrames(video, 3500)) return { st };
  st.getTracks().forEach(t => t.stop()); video.srcObject = null;
  return { err: { name: 'NoFrames' } };
}

async function startCamera() {
  const btn = $('#startBtn'), msg = $('#startMsg');
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    msg.textContent = "This browser can't use the camera here. If you opened this from inside another app (e.g. Google Slides), use its menu to 'Open in browser' (Safari or Chrome), and make sure the address starts with https://";
    return;
  }
  const my = ++camAttempt;
  btn.disabled = true; btn.textContent = 'Starting…';
  msg.textContent = 'Allow camera access if your phone asks.';
  const video = $('#cam');
  const deadline = performance.now() + 60000;
  let noPicture = 0;
  while (my === camAttempt) {
    let err = null, st = null;
    try { st = await openCamera(noPicture); } catch (e) { err = e; }
    if (my !== camAttempt) { if (st) st.getTracks().forEach(t => t.stop()); return; }
    if (st) {
      video.srcObject = st; video.play().catch(() => {});
      if (await waitForFrames(video, 3500)) {
        if (my !== camAttempt) { st.getTracks().forEach(t => t.stop()); return; }
        goLive(st);
        return;
      }
      st.getTracks().forEach(t => t.stop()); video.srcObject = null;
      err = { name: 'NoFrames' };
    }
    if (err.name === 'NotAllowedError' || err.name === 'SecurityError') {
      msg.textContent = 'Camera access was blocked. Allow the camera for this site in your browser settings, then tap Start camera.';
      break;
    }
    if (err.name === 'NotFoundError') { msg.textContent = 'No camera was found on this device.'; break; }
    if (err.name === 'NoFrames' || err.name === 'TimeoutError') {
      // That camera gave no picture: forget it if it was the saved choice, and try the next one.
      noPicture++;
      if (savedCam()) saveCam('');
    }
    $('#otherCamBtn').hidden = false;
    if (performance.now() > deadline) {
      msg.textContent = BUSY_MSG.replace('The camera will start by itself.', 'Then tap Start camera, or Try another camera.');
      break;
    }
    msg.textContent = BUSY_MSG;
    btn.textContent = 'Waiting for camera…';
    await sleep(document.hidden ? 500 : 1500);
  }
  if (my === camAttempt) { btn.disabled = false; btn.textContent = 'Start camera'; }
}

// Step through the phone's cameras, skipping any that give no picture.
let camCursor = -1;
async function cycleCamera(fromHud) {
  const msg = $('#startMsg');
  camAttempt++; // stop any waiting loop
  const cams = await videoCams();
  if (!cams.length || !cams[0].deviceId) { // labels/ids not available yet: just start normally
    if (!fromHud) startCamera();
    return;
  }
  const cur = stream && stream.getVideoTracks()[0] ? stream.getVideoTracks()[0].getSettings().deviceId : null;
  if (cur) { const i = cams.findIndex(d => d.deviceId === cur); if (i >= 0) camCursor = i; }
  if (stream) { running = false; stream.getTracks().forEach(t => t.stop()); stream = null; } // phones open one camera at a time
  const my = camAttempt;
  // From the start screen, try back cameras first; the Camera button just steps to the next one.
  let order = cams.map((_, k) => (camCursor + 1 + k) % cams.length);
  if (!fromHud) {
    const back = i => /back|rear|environment/i.test(cams[i].label) ? 0 : 1;
    order = order.sort((x, y) => back(x) - back(y));
  }
  for (const i of order) {
    const cam = cams[i];
    if (fromHud) showNote('Trying camera ' + (i + 1) + ' of ' + cams.length + '…'); else msg.textContent = 'Trying camera ' + (i + 1) + ' of ' + cams.length + '…';
    const r = await tryCamera({ video: { deviceId: { exact: cam.deviceId }, ...RES }, audio: false });
    if (my !== camAttempt) { if (r.st) r.st.getTracks().forEach(t => t.stop()); return; }
    if (r.st) {
      camCursor = i; saveCam(cam.deviceId);
      goLive(r.st);
      showNote('Camera ' + (i + 1) + ' of ' + cams.length + (cam.label ? ': ' + cam.label : ''));
      return;
    }
  }
  // None worked right now (probably still busy).
  running = false;
  $('#startPanel').hidden = false; $('#otherCamBtn').hidden = false;
  msg.textContent = "Couldn't get a picture from any camera. " + BUSY_MSG.replace('The camera will start by itself.', 'Then tap Start camera.');
}
function stopCamera() {
  running = false;
  guideOn = false; $('#guide').hidden = true;
  stopFrameReader();
  camAttempt++;
  if (stream) stream.getTracks().forEach(t => t.stop());
  stream = null;
}

/* ---------- Test recorder (for diagnosing tracking on a real phone) ----------
   Hidden unless the page address has ?test (before the #), or the status text (under "stats") is tapped 3 times.
   Records ~30 s: a few camera pictures per second plus a line for every detection attempt, then
   downloads one .json file that can be sent to whoever is improving the tracking. */
const rec = {
  on: false, t0: 0, perf: { ticks: 0, cam: 0, long: [], show: 0 }, d: null, events: [], frames: [], timer: 0, endAt: 0,
  begin() { this.d = { t: Math.round(performance.now() - this.t0), t0: performance.now() }; },
  note(r) {
    const d = this.d; if (!d) return;
    d.ms = Math.round(performance.now() - d.t0); delete d.t0;
    d.src = r ? r.src : null; d.vw = r ? r.vw : null;
    d.pts = r && r.pts ? r.pts.map(p => [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]) : null;
    d.streak = fStreak;
    this.events.push(d); this.d = null;
  },
  async start() {
    const v = $('#cam');
    if (!v.videoWidth) { showNote('Start the camera first.'); return; }
    this.on = true; this.t0 = performance.now(); this.events = []; this.frames = [];
    // How busy is the phone? Screen redraws, camera pictures, and stretches where the page was frozen.
    this.perf = { ticks: 0, cam: 0, long: [], show: 0 };
    try {
      this.po = new PerformanceObserver(l => l.getEntries().forEach(e => this.perf.long.push([Math.round(e.startTime - this.t0), Math.round(e.duration)])));
      this.po.observe({ type: 'longtask', buffered: false });
    } catch (e) { this.po = null; }
    this.endAt = this.t0 + 30000;
    $('#recBtn').classList.add('on');
    const c = document.createElement('canvas'), cx = c.getContext('2d');
    const grab = () => {
      if (!this.on) return;
      const now = performance.now();
      if (now >= this.endAt) { this.stop(); return; }
      $('#recBtn').textContent = '■ Stop (' + Math.ceil((this.endAt - now) / 1000) + 's)';
      const sc = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));   // small and not too often: the recorder mustn't slow what it measures
      c.width = Math.round(v.videoWidth * sc); c.height = Math.round(v.videoHeight * sc);
      cx.drawImage(v, 0, 0, c.width, c.height);
      const ks = c.width / (snapCanvas.videoWidth || c.width);   // tracking works in the smaller copy's pixels
      const f = { t: Math.round(now - this.t0), w: c.width, h: c.height, scale: sc, src: lastSource,
                  seen: Math.round(now - lastSeen), pts: lastPts ? lastPts.map(p => [Math.round(p.x * ks), Math.round(p.y * ks)]) : null };
      this.frames.push(f);
      c.toBlob(b => { if (!b) return; const fr = new FileReader(); fr.onload = () => { f.jpg = fr.result; }; fr.readAsDataURL(b); }, 'image/jpeg', 0.85);
      this.timer = setTimeout(grab, 700);
    };
    grab();
  },
  async stop() {
    if (!this.on) return;
    this.on = false; clearTimeout(this.timer); if (this.po) this.po.disconnect();
    $('#recBtn').classList.remove('on'); $('#recBtn').textContent = 'Saving…';
    await new Promise(r => setTimeout(r, 800));          // let the last pictures finish encoding
    const v = $('#cam'), track = stream && stream.getVideoTracks()[0];
    let settings = {}, caps = {};
    try { settings = track.getSettings(); } catch (e) {}
    try { caps = track.getCapabilities ? track.getCapabilities() : {}; } catch (e) {}
    const data = {
      kind: 'poster-ar-test', version: 1, when: new Date().toISOString(),
      page: location.href, shape: shapeIdx, geo: geo(),
      device: { ua: navigator.userAgent, screen: [screen.width, screen.height, devicePixelRatio], inner: [innerWidth, innerHeight] },
      video: { w: v.videoWidth, h: v.videoHeight, settings, caps },
      perf: { seconds: Math.round((performance.now() - this.t0) / 100) / 10, screenRedraws: this.perf.ticks, cameraPictures: this.perf.cam, longTasks: this.perf.long,
              showingMs: Math.round(this.perf.show), pictureWay: vfActive() ? 'fast' : 'canvas', fastWay: { supported: !!window.MediaStreamTrackProcessor, ok: vfs.ok, turn: vfs.cal && vfs.cal.rot, match: vfs.cal && +vfs.cal.r.toFixed(3), scale: vfs.cal && [+vfs.cal.a.toFixed(3), +vfs.cal.b.toFixed(1)], note: vfs.note } },
      mediaIssues, events: this.events, frames: this.frames.filter(f => f.jpg)
    };
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'poster-ar-test-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    $('#recBtn').textContent = '● Record test';
    showNote('Saved ' + data.frames.length + ' pictures (' + Math.round(blob.size / 1e6 * 10) / 10 + ' MB) to your downloads.');
  }
};

function initViewer() {
  if (/[?&]test\b/.test(location.search)) { $('#recBtn').hidden = false; showStats(true); }
  let taps = 0, tapT = 0;
  $('#status').addEventListener('click', () => {
    const now = performance.now(); taps = now - tapT < 600 ? taps + 1 : 1; tapT = now;
    if (taps >= 3) { $('#recBtn').hidden = false; taps = 0; }
  });
  $('#recBtn').onclick = () => rec.on ? rec.stop() : rec.start();
  $('#statsBtn').onclick = () => showStats($('#statsPanel').hidden);
  // Tapping a standing 3D model (drawn over the camera picture) opens it full-screen.
  $('#viewer').addEventListener('click', ev => {
    if (!viewStage || !viewStage.count || ev.target.closest('button, a, #hud, #statsPanel, #startPanel, .ar-el, #modelSheet, #mediaSheet')) return;
    const e = viewStage.hit(ev.clientX, ev.clientY, innerWidth, innerHeight);
    if (e) openModelSheet(e);
  });
  $('#statsHide').onclick = () => showStats(false);
  try { if (localStorage.getItem('arStats')) showStats(true); } catch (e) {}
  $('#startBtn').onclick = () => { unlockMedia(); startCamera(); };
  $('#camBtn').onclick = () => cycleCamera(true);
  $('#otherCamBtn').onclick = () => cycleCamera(false);
  // Coming back from the camera app: try again straight away.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !$('#viewer').hidden && !running && $('#startBtn').disabled) { startCamera(); }
  });
  $('#holdBtn').onclick = () => {
    held = !held;
    $('#holdBtn').textContent = held ? 'Resume' : 'Hold';
    if (held) $('#layer').classList.remove('lost');
  };
  $('#editBtn').onclick = async () => {
    if (Array.isArray(scene) && scene.length && !packed) packed = await pack(scene);
    location.hash = packed ? '#e=' + packed : '';
  };
}

