/* ---------- Builds itself: Tinkercad OBJ zips (7 Dec, from the AR Panorama tool and Ev's OBJ Exploder) ----------
   A 3D model made in Tinkercad (Export → .OBJ gives a zip: the .obj with one object per shape, and the .mtl
   with their colours) can build itself on the poster: each shape flies into place, or the model comes
   apart, or both. It always stands up on the poster (drawn by the 3D stage, see makeStage), because
   <model-viewer> can't open a zip.
   - In the link: the item's 3D object (see withSpace) gets k: "<what><style><order>[f][p][,distance×10][,seconds×10]",
     e.g. "bkl" or "xtof,15,40". The letters are the same as the AR Panorama tool's, and must never change
     meaning (printed QR codes depend on them):
       what: b builds itself · x comes apart · r comes apart, then back together
       style: m layers + outward · r from the middle · v stacked layers · a along its length · c from the sides ·
              s spiral · t tumble · k from the sky
       order: l layer by layer · o one part at a time · a all at once;  f the parts fade · p keeps doing it
   - In the viewer it starts when the poster is found, plays again when the poster is found again after being
     lost (or the model is tapped), and keeps going with "Keep doing it". Reduced motion: just how it ends.
   - In the editor's 3D view it stays together (so it can be placed) until "▶ Try it in the 3D view". */
const BUILD_STYLES = { m: 'mixed', r: 'radial', v: 'vertical', a: 'along', c: 'across', s: 'spiral', t: 'tumble', k: 'sky' };
const BUILD_DIRS = { b: 'in', x: 'out', r: 'both' }, BUILD_ORDERS = { l: 'layer', o: 'seq', a: 'all' };
const BUILD_DEFAULT = { dir: 'in', style: 'sky', order: 'layer', fade: true, repeat: false, dist: 1, secs: 3 };
const buildKeyOf = (map, v) => Object.keys(map).find(k => map[k] === v);
function decodeBuild(str) {
  const m = /^([bxr])([mrvacstk])([loa])([fp]*)(?:,(\d*))?(?:,(\d*))?$/.exec(String(str || '').trim());
  if (!m) return null;
  return { dir: BUILD_DIRS[m[1]], style: BUILD_STYLES[m[2]], order: BUILD_ORDERS[m[3]], fade: m[4].includes('f'), repeat: m[4].includes('p'),
    dist: m[5] ? Math.max(0.2, Math.min(5, +m[5] / 10)) : 1, secs: m[6] ? Math.max(0.5, Math.min(20, +m[6] / 10)) : 3 };
}
function encodeBuild(b) {
  if (!b || !buildKeyOf(BUILD_DIRS, b.dir)) return '';
  const dist = Math.round((b.dist || 1) * 10), secs = Math.round((b.secs || 3) * 10);
  return (buildKeyOf(BUILD_DIRS, b.dir) + (buildKeyOf(BUILD_STYLES, b.style) || 'k') + (buildKeyOf(BUILD_ORDERS, b.order) || 'l') +
    (b.fade ? 'f' : '') + (b.repeat ? 'p' : '') + ',' + (dist !== 10 ? dist : '') + ',' + (secs !== 30 ? secs : '')).replace(/,+$/, '');
}

// Is this 3D model a Tinkercad OBJ zip? Known from its name (…zip), or once its first bytes have been read
// (e._zip, set by probeZip in the editor and by the 3D stage when it loads it: Google Drive links have no name).
const ZIP_NAME = /\.zip([?#]|$)/i, GLTF_NAME = /\.(glb|gltf)([?#]|$)/i;
const isZipModel = e => !!e && e.t === 'm' && !!e.url && (ZIP_NAME.test(e.url) || e._zip === true);
const isZipBytes = buf => !!buf && buf.byteLength > 4 && new Uint8Array(buf, 0, 4).join() === '80,75,3,4';
const zipProbes = new Map();
function probeZip(url) {
  if (ZIP_NAME.test(url)) return Promise.resolve(true);
  if (GLTF_NAME.test(url)) return Promise.resolve(false);
  if (!zipProbes.has(url)) zipProbes.set(url, fetch(fileSrc(url)).then(r => r.ok ? r.arrayBuffer() : null).then(isZipBytes).catch(() => false));
  return zipProbes.get(url);
}

// A small zip reader: files stored or deflated (what Tinkercad and computers make), using the browser's own
// DecompressionStream, so there's no library to load (Safari 16.4+). Only .obj and .mtl files are kept.
async function readZip(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf), out = {};
  let e = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65558); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('not a zip');
  const count = dv.getUint16(e + 10, true);
  let p = dv.getUint32(e + 16, true);
  for (let n = 0; n < count && dv.getUint32(p, true) === 0x02014b50; n++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true), extraLen = dv.getUint16(p + 30, true), commentLen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (!/\.(obj|mtl)$/i.test(name)) continue;
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    const data = u8.subarray(start, start + csize);
    if (method === 0) out[name] = data;
    else if (method === 8) out[name] = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  }
  return out;
}
// The zip → a three.js group (Y up, like a glTF scene) with one mesh per Tinkercad shape, coloured from the .mtl,
// each turning about its own centre. For the animation each part knows its height layer, where it is from the
// middle, and a spin of its own (the same sums as the OBJ Exploder). Returns null when there's nothing in it.
async function loadTinkercad(T, buf) {
  const files = await readZip(buf);
  const name = ext => Object.keys(files).find(n => n.toLowerCase().endsWith(ext) && !/(^|\/)__MACOSX\//.test(n));
  if (!name('.obj')) throw new Error('This zip has no 3D model in it. In Tinkercad choose Export → .OBJ, and use the zip it gives you.');
  const text = f => f ? new TextDecoder().decode(f) : '';
  const objText = text(files[name('.obj')]), mtlText = text(files[name('.mtl')]);
  const cols = {};
  let cur = null;
  mtlText.split(/\r?\n/).forEach(l => {
    const p = l.trim().split(/\s+/);
    if (p[0] === 'newmtl') cur = p[1];
    else if (p[0] === 'Kd' && cur) cols[cur] = [+p[1], +p[2], +p[3]];
  });
  const V = [], objs = [];
  cur = null;
  const begin = n => { cur = { name: n, mat: null, tris: [] }; objs.push(cur); };
  objText.split(/\r?\n/).forEach(l => {
    const p = l.trim().split(/\s+/);
    if (p[0] === 'v') V.push([+p[1], +p[2], +p[3]]);
    else if (p[0] === 'o') begin(p[1] || 'part');
    else if (p[0] === 'usemtl') { if (!cur) begin('part'); cur.mat = p[1]; }
    else if (p[0] === 'f') {
      if (!cur) begin('part');
      const ix = p.slice(1).map(x => { const i = parseInt(x, 10); return i < 0 ? V.length + i : i - 1; });
      for (let k = 1; k < ix.length - 1; k++) cur.tris.push(ix[0], ix[k], ix[k + 1]);
    }
  });
  const list = objs.filter(o => o.tris.length).map(o => {
    const pos = new Float32Array(o.tris.length * 3);
    o.tris.forEach((vi, j) => { const v = V[vi] || [0, 0, 0]; pos[j * 3] = v[0]; pos[j * 3 + 1] = v[1]; pos[j * 3 + 2] = v[2]; });
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.computeVertexNormals(); g.computeBoundingBox();
    return { geo: g, col: cols[o.mat] || [0.75, 0.78, 0.8] };
  });
  if (!list.length) throw new Error('This zip has no 3D model in it. In Tinkercad choose Export → .OBJ, and use the zip it gives you.');
  const all = new T.Box3();
  list.forEach(p => all.union(p.geo.boundingBox));
  const C = all.getCenter(new T.Vector3()), S = all.getSize(new T.Vector3()), size = Math.max(S.x, S.y, S.z) || 1;
  const tol = size * 0.004, levels = [];
  list.map(p => p.geo.boundingBox.min.z).sort((a, b) => a - b).forEach(b => { if (!levels.length || b - levels[levels.length - 1] > tol) levels.push(b); });
  const longX = S.x >= S.y, group = new T.Group();
  group.rotation.x = -Math.PI / 2;                                // Tinkercad is Z-up; three.js is Y-up
  const parts = list.map((p, i) => {
    const c = p.geo.boundingBox.getCenter(new T.Vector3());
    const layer = levels.findIndex(l => Math.abs(l - p.geo.boundingBox.min.z) <= tol);
    p.geo.translate(-c.x, -c.y, -c.z);
    const mat = new T.MeshStandardMaterial({ roughness: 0.55, metalness: 0.05, flatShading: true });
    mat.color.setRGB(p.col[0], p.col[1], p.col[2], T.SRGBColorSpace);   // Tinkercad's colours, as picked
    const mesh = new T.Mesh(p.geo, mat);
    mesh.position.copy(c); mesh.castShadow = true;
    group.add(mesh);
    const radial = c.clone().sub(C), flat = new T.Vector3(radial.x, radial.y, 0);
    const r = k => { const x = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
    return { mesh, mat, c, layer, radial, flat,
      spinAxis: new T.Vector3(r(1) - 0.5, r(2) - 0.5, r(3) - 0.5).normalize(), spinAmt: (0.6 + r(4)) * Math.PI,
      along: longX ? new T.Vector3(radial.x, 0, 0) : new T.Vector3(0, radial.y, 0),
      across: longX ? new T.Vector3(0, radial.y, 0) : new T.Vector3(radial.x, 0, 0) };
  });
  const n = levels.length;
  parts.slice().sort((p, q) => q.layer - p.layer || (q.c.x - p.c.x) || (q.c.y - p.c.y))
    .forEach((p, k, seq) => { p.seq = seq.length > 1 ? k / (seq.length - 1) : 0; });
  parts.forEach(p => { p.order = n > 1 ? p.layer / (n - 1) : 0; });
  const root = new T.Group(); root.add(group);
  return { scene: root, parts, size };
}

// ---- the animation (offsets in the model's own Z-up units; t: 0 together, 1 apart; g: a layer's lift)
const BUILD_HOLD = 0.4, BUILD_PAUSE = 0.8, BUILD_GAP = 1.2;   // seconds: before it starts, between apart and together, between repeats
const BUILD_REDUCED = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
function buildMoves(T) {
  const Z = new T.Vector3(0, 0, 1);
  return {
    mixed: (p, t, g) => [p.flat.clone().multiplyScalar(t * 0.6).add(new T.Vector3(0, 0, p.layer * g * t))],
    radial: (p, t) => [p.radial.clone().multiplyScalar(t * 1.1)],
    vertical: (p, t, g) => [new T.Vector3(0, 0, p.layer * g * t)],
    along: (p, t) => [p.along.clone().multiplyScalar(t * 1.2)],
    across: (p, t, g, size) => [p.across.clone().multiplyScalar(t * 2.2).add(new T.Vector3(0, 0, p.layer * size * 0.06 * t))],
    spiral: (p, t, g) => {
      const h = p.flat.clone().multiplyScalar(1 + 0.7 * t).applyAxisAngle(Z, t * Math.PI * 0.6);
      return [h.sub(p.flat).add(new T.Vector3(0, 0, p.layer * g * t)), new T.Quaternion().setFromAxisAngle(Z, t * Math.PI * 0.6)];
    },
    tumble: (p, t, g) => [p.radial.clone().multiplyScalar(t * 0.9).add(new T.Vector3(0, 0, (p.layer + 1) * g * 0.6 * t)),
      new T.Quaternion().setFromAxisAngle(p.spinAxis, p.spinAmt * t)],
    sky: (p, t, g, size) => [new T.Vector3(0, 0, size * 1.1 * t)]
  };
}
const buildLength = B => BUILD_HOLD + B.secs + (B.dir === 'both' ? BUILD_PAUSE + B.secs : 0);
// How far apart the parts are now (0 together, 1 apart). it: { buildT0, buildTest }. live: playing now.
function buildAmount(B, it, live, editor, now) {
  if (!B) return 0;
  if (!live) { it.buildT0 = 0; return editor ? 0 : B.dir === 'in' ? 1 : 0; }
  if (BUILD_REDUCED) return B.dir === 'out' ? 1 : 0;
  if (!it.buildT0) it.buildT0 = now;
  let t = (now - it.buildT0) / 1000;
  const len = buildLength(B), c = x => Math.min(1, Math.max(0, x));
  if (B.repeat && !editor) t %= len + BUILD_GAP;
  else if (editor && t > len + 1) { it.buildTest = 0; it.buildT0 = 0; }
  if (B.dir === 'in') return 1 - c((t - BUILD_HOLD) / B.secs);
  if (B.dir === 'out') return c((t - BUILD_HOLD) / B.secs);
  return t < BUILD_HOLD + B.secs + BUILD_PAUSE ? c((t - BUILD_HOLD) / B.secs) : 1 - c((t - BUILD_HOLD - B.secs - BUILD_PAUSE) / B.secs);
}
// Put the parts where they are at v. Returns false when nothing moved since last time.
function placeParts(T, moves, it, B, v) {
  const key = v + '|' + (B ? B.style + B.order + B.dist + B.fade : '');
  if (it.buildKey === key) return false;
  it.buildKey = key;
  const order = B ? B.order : 'all', span = order === 'layer' ? 0.4 : order === 'seq' ? 0.8 : 0;
  const move = moves[B ? B.style : 'sky'] || moves.sky, size = it.partSize || 1, dist = B ? B.dist : 1;
  for (const p of it.parts) {
    const k0 = order === 'layer' ? 1 - p.order : order === 'seq' ? p.seq : 0;
    const k = Math.min(1, Math.max(0, (v - k0 * span) / (1 - span)));
    const t = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;   // ease in and out
    const [off, turn] = t ? move(p, t, size * 0.16, size) : [null, null];
    p.mesh.position.copy(p.c);
    if (off) p.mesh.position.add(off.multiplyScalar(dist));
    if (turn) p.mesh.quaternion.copy(turn); else p.mesh.quaternion.identity();
    const a = B && B.fade ? 1 - t : 1;                           // fades as it travels; gone once it's fully away
    if (p.mat.transparent !== a < 1) { p.mat.transparent = a < 1; p.mat.needsUpdate = true; }
    p.mat.opacity = a;
    p.mesh.visible = a > 0.01;
    p.mesh.castShadow = a > 0.5;
  }
  return true;
}
