/* ---------- Editor ---------- */
let saveTimer = null, pvZ = 1, pvTx = 0, pvTy = 0, zoomF = 1, sel = -1;
const ICON = t => `<svg aria-hidden="true"><use href="#i-${t}"/></svg>`;
// Each kind of thing has one colour everywhere in the editor (see the style A CSS): picture blue, video red,
// sound purple, words gold, 3D orange, button green.
const KIND = { t: 'text', i: 'image', y: 'video', v: 'video', g: 'video', o: 'video', a: 'audio', m: 'model', b: 'link', l: 'link' };
const kindOf = e => e.t === 'b' && (e.f & SOUND) ? 'audio' : KIND[e.t] || 'link';
// The Add tiles. "Video" covers YouTube, Google Drive, OneDrive and video files: the link decides which
// (see videoKind). The other video types stay in TYPES for the library, old links and the settings' heading.
const TILES = [
  { t: 't', kind: 'text', name: 'Words', sub: 'A caption, label or explanation' },
  { t: 'i', kind: 'image', name: 'Picture', sub: 'A photo, drawing or GIF' },
  { t: 'v', kind: 'video', name: 'Video', sub: 'YouTube, Drive, OneDrive or a file' },
  { t: 'a', kind: 'audio', name: 'Sound', sub: 'A recording, e.g. you explaining' },
  { t: 'm', kind: 'model', name: '3D model', sub: 'Stands on the poster' },
  { t: 'b', kind: 'link', name: 'Button', sub: 'Opens a web page or plays a sound' },
];
// The kind of video a link is: y YouTube, g Google Drive, o OneDrive / SharePoint, v a video file. '' = can't tell yet.
function videoKind(u) {
  u = String(u || '').trim();
  if (!u) return '';
  if (/youtu\.?be/i.test(u) && ytId(u)) return 'y';
  if (/drive\.google\.com|docs\.google\.com/i.test(u) && driveId(u)) return 'g';
  if (/^<iframe/i.test(u) || /1drv\.ms|onedrive\.live\.com|sharepoint\.com|microsoftstream\.com/i.test(u)) return 'o';
  if (/^https?:\/\/|^resources\//i.test(u)) return 'v';
  return '';
}
// Change a video item to another kind of video, keeping what it can of its settings.
function setVideoKind(e, nt) {
  if (!nt || nt === e.t || !'ygov'.includes(e.t)) return false;
  if ((e.f & AUDIO) && nt !== 'y' && e._box) { e.w = e._box.w; e.h = e._box.h; }
  const wasDefault = ((e.f || 0) & (OPEN | FULL)) === (TYPES[e.t].f || 0);
  e.f = (e.f || 0) & ~(nt === 'y' ? 0 : AUDIO);
  if (wasDefault) e.f = (e.f & ~(OPEN | FULL)) | (TYPES[nt].f || 0);   // e.g. Drive and OneDrive play full-screen at first
  e.t = nt;
  return true;
}
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 1800); }
function changed(rebuildPreview) {
  if (rebuildPreview) renderPreview();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(updateExport, 250);
}
const snap = n => Math.round(n * 1000) / 1000;
function label(e) {
  const T = TYPES[e.t];
  // From the class link library: its name, as pupils chose it (names only, as in the Class library tab)
  if (e.ref) return e.t === 'b' && e.txt ? e.txt : e.libName || (e.t === 't' && e.txt ? e.txt.split('\n')[0].slice(0, 40) : T.name + ' ' + e.ref);
  if (e.t === 'b' || e.t === 'l') return e.txt || T.name;
  if (e.t === 't') return (e.txt || '').split('\n')[0].slice(0, 40) || T.name;
  if (e.t === 'y' && ytId(e.url)) return 'YouTube ' + ytId(e.url);
  if (e.url) { try { const u = new URL(e.url); return T.name + ': ' + (u.pathname.split('/').filter(Boolean).pop() || u.hostname); } catch (x) {} }
  return T.name;
}
// What still needs filling in (shown in the layers list and inspector).
function problem(e) {
  if (e.ref && !(e.t === 't' ? e.txt : e.url))
    return !libValue ? 'Choose again: no class link library is set' : lib ? e.ref + ' isn’t in the class link library' : 'Waiting for the class link library…';
  if (e.t === 't') return (e.txt || '').trim() ? '' : 'Type your text';
  if (e.t === 'y' && !ytId(e.url)) return e.url ? "That isn't a YouTube link" : 'Paste a YouTube link';
  if (e.t === 'g' && !driveId(e.url)) return e.url ? "That isn't a Google Drive file link" : 'Paste a Google Drive share link';
  if (e.t === 'o' && !oneDriveSource(e.url)) return e.url ? "That isn't a OneDrive or SharePoint link" : 'Paste a OneDrive share link or embed code';
  if (e.t === 'l' && !e.url) return 'Add the link address';
  if ('ivam'.includes(e.t) && !e.url) return e.t === 'm' ? 'Pick a 3D model, or add its address' : 'Add the address';
  if (e.t === 'b' && (e.f & SOUND) && !e.url) return 'Pick a sound, or add its address';
  if (e.url && !/^https?:\/\//i.test(e.url) && !/^resources\//.test(e.url) && !'yg'.includes(e.t)) return 'Addresses start with https://';
  return '';
}

function drawPreviewPoster() {
  const g = geo(), cv = $('#pvPoster');
  drawPoster(cv, UNIT * (1 + 2 * g.M), { preview: true });
  Object.assign(cv.style, { left: -g.M * UNIT + 'px', top: -g.M * UNIT + 'px', width: UNIT * (1 + 2 * g.M) + 'px', height: UNIT * (g.Hf + 2 * g.M) + 'px' });
}
function renderPreview() {
  const layer = $('#pvLayer'), layer3 = $('#pvLayer3d');
  layer.querySelectorAll('.ar-el').forEach(n => n.remove());
  layer3.innerHTML = '';
  scene.forEach((e, i) => {
    const wrap = makeEl(e, false);
    wrap.dataset.i = i;
    if (isStand(e)) wrap.dataset.stand = '1';
    if (isFlat3d(e) || (isStand(e) && e.z)) wrap.classList.add('is3d');   // raised or standing: marked in the flat view
    if (i === sel) wrap.classList.add('sel');
    // Images: the first time an address is set, match the box to the picture's shape.
    const img = wrap.querySelector('img');
    if (img && e._fit) img.onload = () => { if (!e._fit) return; e._fit = false; e.h = snap(e.w * img.naturalHeight / img.naturalWidth); renderPreview(); changed(false); };
    wrap.addEventListener('pointerdown', ev => pv3d ? down3d(ev, i) : startDrag(ev, wrap, e, i));
    if (pv3d && isFlat3d(e)) { if (i === sel) wrap.classList.add('sel3d'); layer3.appendChild(wrap); }   // placed in 3D (apply3d)
    else layer.appendChild(wrap);
  });
  // The selected item's outline and handles sit above every layer (its picture stays in its own
  // layer), so an item underneath others can still be moved, resized and turned.
  layer.querySelectorAll('.ar-sel').forEach(n => n.remove());
  const e = scene[sel];
  if (e) {
    const f = document.createElement('div');
    f.className = 'ar-sel';
    Object.assign(f.style, { left: e.x * UNIT + 'px', top: e.y * UNIT + 'px', width: e.w * UNIT + 'px', height: e.h * UNIT + 'px' });
    if (e.r) f.style.transform = `rotate(${e.r}deg)`;
    for (const d of ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w', 'rot']) {
      const h = document.createElement('div'); h.className = 'hd ' + d; h.dataset.d = d; f.appendChild(h);
    }
    f.addEventListener('pointerdown', ev => startDrag(ev, layer.querySelector(`.ar-el[data-i="${sel}"]`), e, sel));
    layer.appendChild(f);
  }
  applyZoom();
  if (pv3d) refresh3dPreview();
}
function applyZoom() {
  if (pv3d) { apply3d(); return; }
  const g = geo(), pv = $('#preview');
  const W = pv.clientWidth, H = pv.clientHeight;
  const fit = Math.min((W - 60) / (UNIT * (1 + 2 * g.M)), (H - 90) / (UNIT * (g.Hf + 2 * g.M)));
  pvZ = Math.max(0.05, fit * zoomF);
  pvTx = (W - UNIT * pvZ) / 2; pvTy = (H - UNIT * g.Hf * pvZ) / 2 - 16;
  const L = $('#pvLayer');
  L.style.transform = `translate(${pvTx}px, ${pvTy}px) scale(${pvZ})`;
  // Keep handles and outlines the same size on screen whatever the zoom.
  L.style.setProperty('--hs', 14 / pvZ + 'px');
  L.style.setProperty('--hb', 2 / pvZ + 'px');
  L.style.setProperty('--sw', 2 / pvZ + 'px');
  L.style.setProperty('--hov', 2 / pvZ + 'px');
}

function select(i, scroll) {
  sel = i;
  renderPreview();
  renderList();
  renderInspector();
  const side = $('#aSide'), editing = i >= 0;
  if (side) {
    const was = side.classList.contains('editing');
    side.classList.toggle('editing', editing);
    $('#aEditingBar').hidden = !editing;
    if (editing && (!was || scroll)) side.scrollTop = 0;
  }
  syncStage();
}

// Move (drag the element), resize (drag a square handle) or turn it (drag the round handle on top).
function startDrag(ev, wrap, e, i) {
  if (ev.button > 0) return;
  ev.preventDefault(); ev.stopPropagation();
  const d = ev.target.classList.contains('hd') ? ev.target.dataset.d : null;
  if (sel !== i) select(i);
  wrap = $(`#pvLayer .ar-el[data-i="${i}"]`);
  const frame = $('#pvLayer .ar-sel');
  const target = d ? frame.querySelector('.hd.' + d) : frame;
  target.setPointerCapture(ev.pointerId);
  const sx = ev.clientX, sy = ev.clientY, o = { x: e.x, y: e.y, w: e.w, h: e.h, r: e.r || 0 };
  const box = wrap.getBoundingClientRect(), ccx = box.left + box.width / 2, ccy = box.top + box.height / 2; // centre on screen
  const th = o.r * Math.PI / 180, cos = Math.cos(th), sin = Math.sin(th);
  const MIN = 0.02, keep = TYPES[e.t].keep && d && d.length === 2, ratio = o.h / o.w;
  let movedFar = false;
  const move = m => {
    const dx = (m.clientX - sx) / (UNIT * pvZ), dy = (m.clientY - sy) / (UNIT * pvZ);
    if (Math.abs(m.clientX - sx) + Math.abs(m.clientY - sy) > 3) movedFar = true;
    if (!d) { e.x = snap(o.x + dx); e.y = snap(o.y + dy); }
    else if (d === 'rot') {
      // Angle from the centre; steps of 15 degrees unless Shift is held.
      const a0 = Math.atan2(sy - ccy, sx - ccx), a1 = Math.atan2(m.clientY - ccy, m.clientX - ccx);
      let r = o.r + (a1 - a0) * 180 / Math.PI;
      r = m.shiftKey ? Math.round(r) : Math.round(r / 15) * 15;
      r = ((r % 360) + 540) % 360 - 180;           // -180..180
      e.r = r === -180 ? 180 : r;
      wrap.style.transform = frame.style.transform = e.r ? `rotate(${e.r}deg)` : '';
      syncNums(); return;
    } else {
      // Work in the item's own (turned) directions, so handles behave the same at any angle.
      const lx = dx * cos + dy * sin, ly = -dx * sin + dy * cos;
      let { w, h } = o;
      if (d.includes('e')) w = o.w + lx;
      if (d.includes('w')) w = o.w - lx;
      if (d.includes('s')) h = o.h + ly;
      if (d.includes('n')) h = o.h - ly;
      if (keep && !m.shiftKey) { // corner on a picture/video: keep its shape
        if (Math.abs(w - o.w) * ratio > Math.abs(h - o.h)) h = w * ratio; else w = h / ratio;
      } else if (d.length === 2 && 'bl'.includes(e.t) && !m.shiftKey) { // corner on text: grow evenly
        const f = Math.max(w / o.w, h / o.h); w = o.w * f; h = o.h * f;
      }
      w = snap(Math.max(MIN, w)); h = snap(Math.max(MIN, h));
      // The opposite side stays put: the centre moves by half the change, along the turned directions.
      const kx = d.includes('e') ? 0.5 : d.includes('w') ? -0.5 : 0, ky = d.includes('s') ? 0.5 : d.includes('n') ? -0.5 : 0;
      const cx = (w - o.w) * kx, cy = (h - o.h) * ky;
      const ncx = o.x + o.w / 2 + cx * cos - cy * sin, ncy = o.y + o.h / 2 + cx * sin + cy * cos;
      Object.assign(e, { x: ncx - w / 2, y: ncy - h / 2, w, h });
    }
    const pos = { left: e.x * UNIT + 'px', top: e.y * UNIT + 'px', width: e.w * UNIT + 'px', height: e.h * UNIT + 'px' };
    Object.assign(wrap.style, pos); Object.assign(frame.style, pos);
    if (d && 'bly'.includes(e.t)) { const c = wrap.firstElementChild; if (c && c.style.fontSize) c.style.fontSize = e.h * UNIT * (e.t === 'l' ? 0.6 : 0.45) + 'px'; }
    syncNums();
  };
  const up = () => {
    target.removeEventListener('pointermove', move);
    target.removeEventListener('pointerup', up);
    target.removeEventListener('pointercancel', up);
    if (movedFar) { if (d) renderPreview(); changed(false); }
  };
  target.addEventListener('pointermove', move);
  target.addEventListener('pointerup', up);
  target.addEventListener('pointercancel', up);
}
// Empty part of the mat: deselect, or move the poster image in "Move image" mode.
function stageDown(ev) {
  if (pv3d) { down3d(ev); return; }
  if (posterMode && poster.img) {
    ev.preventDefault();
    const pv = $('#preview');
    pv.setPointerCapture(ev.pointerId);
    const sx = ev.clientX, sy = ev.clientY, ox = poster.ox, oy = poster.oy;
    const move = m => { poster.ox = ox + (m.clientX - sx) / (UNIT * pvZ); poster.oy = oy + (m.clientY - sy) / (UNIT * pvZ); drawPreviewPoster(); };
    const up = () => { pv.removeEventListener('pointermove', move); pv.removeEventListener('pointerup', up); pv.removeEventListener('pointercancel', up); savePosterLocal(); };
    pv.addEventListener('pointermove', move); pv.addEventListener('pointerup', up); pv.addEventListener('pointercancel', up);
    return;
  }
  if (sel >= 0) select(-1);
}

// Layers: listed top first (the last item in the scene is drawn on top). Drag the grip to reorder.
function renderList() {
  const ol = $('#list');
  ol.innerHTML = '';
  for (let i = scene.length - 1; i >= 0; i--) {
    const e = scene[i], li = document.createElement('li'), p = problem(e);
    li.dataset.i = i;
    li.innerHTML = `<span class="grip" title="Drag to change the layer order" aria-hidden="true">⠿</span><button type="button" data-kind="${kindOf(e)}" class="${i === sel ? 'on' : ''}">${ICON(e.t)}<span>${esc(label(e))}</span>${p ? '<span class="warn">' + (e.t === 't' ? 'Needs words' : 'Needs a link') + '</span>' : ''}</button>`;
    li.querySelector('button').onclick = () => select(i, true);
    li.querySelector('.grip').addEventListener('pointerdown', ev => dragLayer(ev, li));
    ol.appendChild(li);
  }
  $('#layersHead').hidden = scene.length < 2;
  $('#layersEmpty').hidden = scene.length > 0;
  $('#aCount').textContent = scene.length ? '(' + scene.length + ')' : '';
  syncStage();
}
function dragLayer(ev, li) {
  ev.preventDefault();
  const ol = $('#list'), grip = ev.currentTarget, rows = [...ol.children], from = rows.indexOf(li), y0 = ev.clientY;
  const mids = rows.map(r => { const b = r.getBoundingClientRect(); return b.top + b.height / 2; });
  let to = from;
  grip.setPointerCapture(ev.pointerId);
  li.classList.add('dragging');
  const move = m => {
    const dy = m.clientY - y0, y = mids[from] + dy;
    li.style.transform = `translateY(${dy}px)`;
    to = mids.filter((c, k) => k !== from && c < y).length;
    rows.forEach((r, k) => { if (r === li) return; const shift = from < to ? (k > from && k <= to ? -1 : 0) : (k >= to && k < from ? 1 : 0); r.style.transform = shift ? `translateY(${shift * (li.offsetHeight + 4)}px)` : ''; });
  };
  const up = () => {
    grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up);
    rows.forEach(r => { r.style.transform = ''; }); li.classList.remove('dragging');
    if (to === from) return;
    const n = scene.length, item = scene.splice(n - 1 - from, 1)[0];   // list position -> scene position (top first)
    scene.splice(n - 1 - to, 0, item);
    select(scene.indexOf(item)); changed(false);
  };
  grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
}
// Move the selected item up or down the layers: 'top', 'up', 'down', 'bottom'.
function moveLayer(how) {
  if (sel < 0) return;
  const item = scene[sel], n = scene.length;
  const to = how === 'top' ? n - 1 : how === 'bottom' ? 0 : Math.max(0, Math.min(n - 1, sel + (how === 'up' ? 1 : -1)));
  if (to === sel) return;
  scene.splice(sel, 1); scene.splice(to, 0, item);
  select(to); changed(false);
}
function syncNums() {
  const e = scene[sel], box = $('#inspector');
  if (!e || box.hidden) return;
  for (const k of ['x', 'y', 'w', 'h', 'z']) { const inp = box.querySelector(`[data-k=${k}]`); if (inp && document.activeElement !== inp) inp.value = ((e[k] || 0) * 100).toFixed(1); }
  for (const k of ['a', 'b']) { const inp = box.querySelector(`[data-k=${k}]`); if (inp && document.activeElement !== inp) inp.value = Math.round(e[k] || 0); }
  const lift = box.querySelector('[data-lift]'); if (lift && document.activeElement !== lift) { lift.value = Math.round((e.z || 0) * 100); box.querySelector('[data-liftv]').textContent = lift.value + '%'; }
  const ri = box.querySelector('[data-k=r]'); if (ri && document.activeElement !== ri) ri.value = Math.round(e.r || 0);
}
function renderInspector() {
  const box = $('#inspector');
  const e = scene[sel];
  if (!e) { box.hidden = true; box.innerHTML = ''; return; }
  const T = TYPES[e.t];
  box.hidden = false;
  box.dataset.kind = kindOf(e);
  const isVid = 'ygov'.includes(e.t), needsLink = !'tb'.includes(e.t) && !e.url, zip = isZipModel(e), B = e.build;
  // Builds itself (Tinkercad zips only): see 35-builds
  const bsel = (k, list) => `<select data-bk="${k}">${list.map(([v, t]) => `<option value="${v}" ${B && B[k] === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  const buildBox = !zip ? '' : `<label class="toggle"><input type="checkbox" data-build ${B ? 'checked' : ''}><span>Build it in front of the viewer, each shape flying into place</span></label>
    ${B ? `<label class="field"><span>What it does</span>${bsel('dir', [['in', 'Builds itself'], ['out', 'Comes apart'], ['both', 'Comes apart, then back together']])}</label>
    <label class="field"><span>How the parts move</span>${bsel('style', [['sky', 'Drop in from the sky'], ['vertical', 'Stacked layers'], ['mixed', 'Layers and outwards'], ['radial', 'From the middle'], ['along', 'Along its length'], ['across', 'From the sides'], ['spiral', 'Spiral'], ['tumble', 'Tumble']])}</label>
    <label class="field"><span>Which parts go first</span>${bsel('order', [['layer', B.dir === 'in' ? 'Layer by layer, from the bottom up' : 'Layer by layer'], ['seq', 'One part at a time'], ['all', 'All at once']])}</label>
    <label class="field"><span>How far the parts travel <output data-bko="dist">×${B.dist}</output></span><input type="range" min="0.5" max="3" step="0.1" data-bkr="dist" value="${B.dist}"></label>
    <label class="field"><span>How long it takes <output data-bko="secs">${B.secs} s</output></span><input type="range" min="1" max="12" step="0.5" data-bkr="secs" value="${B.secs}"></label>
    <label class="toggle"><input type="checkbox" data-bkc="fade" ${B.fade ? 'checked' : ''}><span>The parts fade as they travel</span></label>
    <label class="toggle"><input type="checkbox" data-bkc="repeat" ${B.repeat ? 'checked' : ''}><span>Keep doing it</span></label>
    <button class="btn" type="button" data-act="buildtry">▶ Try it in the 3D view</button>` : ''}
    <small class="hint" data-buildmsg style="display:block;margin:6px 0 10px">${B ? 'It starts when the poster is found, and plays again when the poster is found again or the model is tapped.' : 'Tinkercad models can build themselves (or come apart) when the poster is found.'}</small>`;
  const optHtml = o => o === 'look'
      ? `<div class="field"><span>Look</span>${LOOKS.map(c => `<label class="toggle"><input type="radio" name="look" data-look="${c.bit}" ${((e.f || 0) & LOOK) === c.bit ? 'checked' : ''}><span>${c.label}</span></label>`).join('')}</div>`
      : OPTS[o].choice
      ? `<div class="field"><span>When it's tapped</span>${PLAY.map(c => `<label class="toggle"><input type="radio" name="play" data-play="${c.bit}" ${((e.f || 0) & (OPEN | FULL)) === c.bit ? 'checked' : ''}><span>${c.label}</span></label>`).join('')}${e.t === 'g' ? '<small class="hint" style="margin:0">Google Drive videos play in Google\'s own player, which can\'t start by itself or loop (unless the site has a Drive API key: see Check this link). For a video that starts by itself, use OneDrive or a video file on GitHub. Full-screen works best: Google\'s player is heavy and can slow the tracking on some phones.</small>' : e.t === 'o' ? '<small class="hint" style="margin:0">Full-screen works best for embed codes: OneDrive\'s player is heavy, and on the poster it can slow the tracking on some phones.</small>' : ''}</div>`
      : `<label class="toggle"><input type="checkbox" data-opt="${o}" ${((e.f || 0) & OPTS[o].bit) ? 'checked' : ''}><span>${OPTS[o].label}</span></label>`;
  const opts = (T.opts || []).filter(o => o !== 'btn');
  const playOpts = opts.filter(o => o !== 'look' && o !== 'spin'), lookOpts = opts.filter(o => o === 'look' || o === 'spin');
  // A group of settings in a tinted box (blue: when it plays · purple: how it looks · gold: size and place)
  const group = (cls, title, inner) => inner.trim() ? `<div class="sc-box ${cls}" role="group" aria-label="${title}"><p class="sc-box-h" aria-hidden="true">${title}</p>${inner}</div>` : '';
  box.innerHTML = `
    <h3 data-kind="${kindOf(e)}">${ICON(e.t)}${T.name}</h3>
    ${libField(e)}
    ${T.text === 'area' ? `<label class="field"><span>Words</span><textarea data-k="txt" rows="3" placeholder="Type here. Press Enter for a new line.">${esc(e.txt)}</textarea><small class="err" data-err></small></label>`
      : T.text ? `<label class="field"><span>Words on it</span><input type="text" data-k="txt" value="${esc(e.txt)}"></label>` : ''}
    ${e.t === 'b' ? `<div class="field"><span>When it's tapped</span>
      <label class="toggle"><input type="radio" name="btnDo" data-btn="0" ${(e.f & SOUND) ? '' : 'checked'}><span>Opens a web page</span></label>
      <label class="toggle"><input type="radio" name="btnDo" data-btn="1" ${(e.f & SOUND) ? 'checked' : ''}><span>Plays a sound</span></label></div>` : ''}
    ${(e.t === 'a' || e.t === 'm' || (e.t === 'b' && (e.f & SOUND))) ? `<div class="field"><span>${e.t === 'm' ? '3D models' : 'Sounds'} in your site's ${e.t === 'm' ? MODEL_DIR : AUDIO_DIR} folder</span>
      <div class="row" style="gap:6px;flex-wrap:nowrap"><select data-pick style="flex:1;min-width:0"><option value="">Looking…</option></select><button class="btn" type="button" data-act="relist" title="Look again">↻</button>${e.t === 'm' ? '' : '<button class="btn" type="button" data-act="listen" title="Listen">▶</button>'}</div>
      <small class="hint" data-pickmsg style="margin:0"></small></div>` : ''}
    ${T.url ? `<label class="field"><span>${e.t === 'b' && (e.f & SOUND) ? 'Or a sound file\'s web address' : e.t === 'm' ? 'Or the web address of a .glb file or Tinkercad\'s OBJ zip, or a Google Drive share link' : isVid ? 'The video\'s link: YouTube, Google Drive or OneDrive, or a video file\'s address' : T.url}</span><input type="url" data-k="url" value="${esc(e.url)}" placeholder="https://"><small class="err" data-err></small></label>` : ''}
    ${e.t === 'o' || e.t === 'g' ? `<div class="row" style="margin:-4px 0 8px"><button class="btn" data-act="check">Check this link</button><small data-check aria-live="polite"></small></div>
      <details style="margin-bottom:10px"><summary>How to get a OneDrive link</summary>
        <p class="hint" style="margin:6px 0">Most reliable: open the video in OneDrive, choose <b>Embed</b> (or in Stream: <b>Share → Embed code</b>), copy the code and paste it here.</p>
        <p class="hint" style="margin:0">Or choose <b>Share</b>, set it to <b>Anyone with the link</b>, and copy the link. School accounts may not allow "Anyone" links; if so, ask your IT team or use the embed code.</p>
      </details>` : ''}
    ${e.t === 'm' ? `<details style="margin-bottom:10px"><summary>Getting a 3D model</summary>
        <p class="hint" style="margin:6px 0">Use a <b>.glb</b> file. Tinkercad: <b>Export → .GLTF (.glb)</b>. Other apps: export as glTF binary. For a model that <b>builds itself</b>, use Tinkercad's <b>Export → .OBJ</b> zip instead (ungroup the shapes that should move on their own first). An .stl or .obj file (3D printing) can be turned into .glb by importing it into Tinkercad and exporting again.</p>
        <p class="hint" style="margin:0">Put it in your site's <b>${MODEL_DIR}</b> folder on GitHub (then press ↻), or share it from Google Drive (<b>Anyone with the link</b>) and paste the link. Files on other sites only work if that site allows it; GitHub and Google Drive files do. Keep files under about 10 MB so they load quickly on phones.</p>
      </details>` : ''}
    ${needsLink ? '<p class="sc-later">Its other settings appear here once it has a link.</p>' : group('sc-play', 'When it plays', playOpts.map(optHtml).join('')) + group('sc-build', 'Builds itself', buildBox) + group('sc-look', 'How it looks', lookOpts.map(optHtml).join('') + `${e.t === 'm' ? `${zip ? '<p class="hint" style="margin:0 0 10px">A Tinkercad model always stands up on the poster in 3D. Press <b>3D view</b> under the poster to see it.</p>' : `<div class="field"><span>On the poster</span>
        <label class="toggle"><input type="radio" name="mshow" data-mshow="1" ${(e.f & STAND) ? 'checked' : ''}><span>Stands up on the poster in 3D: look from the side to see its side</span></label>
        <label class="toggle"><input type="radio" name="mshow" data-mshow="0" ${(e.f & STAND) ? '' : 'checked'}><span>In a box, like a picture</span></label></div>`}
      <div class="field" data-viewbox ${e.url ? '' : 'hidden'}><span>Position the model</span>
      <div class="m-pick" ${zip ? 'hidden' : ''}><model-viewer data-view camera-controls touch-action="none" interaction-prompt="none" shadow-intensity="0.8" environment-image="neutral"></model-viewer></div>
      ${['Turn', 'Tip forward or back', 'Tip sideways'].map((lab, k) => `<div class="m-rot${k ? ' adv-only' : ''}"><span>${lab}</span>
        <button class="btn" type="button" data-q="${k}" data-d="-90" aria-label="${lab} −90°">−90</button><button class="btn" type="button" data-q="${k}" data-d="-15" aria-label="${lab} −15°">−15</button>
        <label class="deg"><input type="number" step="1" data-qv="${k}" aria-label="${lab} in degrees" value="${(e.q || [0, 0, 0])[k]}">°</label>
        <button class="btn" type="button" data-q="${k}" data-d="15" aria-label="${lab} +15°">+15</button><button class="btn" type="button" data-q="${k}" data-d="90" aria-label="${lab} +90°">+90</button></div>`).join('')}
      <div class="row" style="margin-top:6px"><button class="btn" type="button" data-act="q0">Straighten</button>${(e.f & STAND) ? '' : '<button class="btn" type="button" data-act="view0">Reset view</button>'}</div>
      <small class="hint" style="margin:4px 0 0;display:block">${(e.f & STAND) ? 'Turn and tip the model until it stands the way you want; it always rests on the poster. Drag the picture above to look around it (that isn\'t saved). The box on the poster sets its size and place; use <b>3D preview</b> under the poster to see it from an angle.' : 'Turn and tip the model, then drag the picture above to choose how it first faces people (zoom isn\'t saved).'}</small></div>
      ` : ''}
`)}
    ${group('sc-place', 'Size and place', `${isStand(e) ? '' : `<div class="field"><span>Turn</span>
      <div class="row turn-row">
        <button class="btn" type="button" data-turn="-15" title="Turn left 15°">⟲ 15°</button>
        <label class="deg"><input type="number" step="1" data-k="r" aria-label="Angle in degrees">°</label>
        <button class="btn" type="button" data-turn="15" title="Turn right 15°">15° ⟳</button>
        <button class="btn" type="button" data-turn="0">Straighten</button>
      </div>
    </div>`}
    ${e.t === 'm' ? '' : `<div class="field"><span>How it sits</span>
      <label class="toggle"><input type="radio" name="sit" data-sit="0" ${(e.a || 0) === 0 ? 'checked' : ''}><span>Lies flat on the poster</span></label>
      <label class="toggle"><input type="radio" name="sit" data-sit="90" ${(e.a || 0) !== 0 ? 'checked' : ''}><span>Stands up${(e.a || 0) !== 0 && e.a !== 90 ? ' (tilted ' + Math.round(e.a) + '°)' : ''}</span></label></div>`}
    <div class="field"><span>Height above the poster</span>
      <div class="row lift-row"><input type="range" min="0" max="100" step="1" data-lift value="${Math.round((e.z || 0) * 100)}" aria-label="Height above the poster, as a percentage of its width"><output data-liftv>${Math.round((e.z || 0) * 100)}%</output></div>
      ${pv3d ? '' : '<button class="btn link-btn" type="button" data-act="see3d">See it in 3D</button>'}</div>
    <details class="adv-only"><summary>Fine tune</summary>
      <p class="hint" style="margin-bottom:6px">Sizes and heights as a percentage of the poster's width; angles in degrees.</p>
      <div class="nums">
        <label>Left<input type="number" step="0.5" data-k="x"></label><label>Top<input type="number" step="0.5" data-k="y"></label>
        <label>Width<input type="number" step="0.5" min="2" data-k="w"></label><label>Height<input type="number" step="0.5" min="2" data-k="h"></label>
        <label>Above the poster<input type="number" step="0.5" min="0" data-k="z"></label>
        ${e.t === 'm' ? '' : '<label>Tilt (0 flat, 90 standing)<input type="number" step="1" data-k="a"></label><label>Lean<input type="number" step="1" data-k="b"></label>'}
      </div>
    </details>
    <div class="field" style="margin-top:12px"><span>Layer <small class="hint" style="font-weight:400">(${scene.length - sel} of ${scene.length}, from the top)</small></span>
      <div class="row layer-row">
        <button class="btn" type="button" data-layer="top" ${sel === scene.length - 1 ? 'disabled' : ''} title="In front of everything">To front</button>
        <button class="btn" type="button" data-layer="up" ${sel === scene.length - 1 ? 'disabled' : ''} title="One layer up">Forward</button>
        <button class="btn" type="button" data-layer="down" ${sel === 0 ? 'disabled' : ''} title="One layer down">Backward</button>
        <button class="btn" type="button" data-layer="bottom" ${sel === 0 ? 'disabled' : ''} title="Behind everything">To back</button>
      </div></div>
    `)}
    <div class="sc-acts">
      <button class="btn" type="button" data-act="dup">Duplicate</button>
      <button class="btn danger" type="button" data-act="del">Delete</button>
    </div>
    <p class="hint" style="margin:10px 0 0">Drag the handles on the poster to resize it, or the round one on top to turn it. Hold Shift to stretch or turn freely.</p>`;
  const err = box.querySelector('[data-err]');
  const showErr = () => { err.textContent = problem(e); };
  showErr();
  box.querySelectorAll('input[data-k], textarea[data-k]').forEach(inp => {
    const k = inp.dataset.k;
    inp.addEventListener('input', () => {
      if (k === 'r') {
        const v = parseFloat(inp.value);
        if (isNaN(v)) return;
        e.r = ((Math.round(v) % 360) + 540) % 360 - 180;
      } else if ('xywh'.includes(k)) {
        const v = parseFloat(inp.value);
        if (isNaN(v)) return;
        e[k] = Math.max(k === 'w' || k === 'h' ? 0.02 : -5, v / 100);
      } else if (k === 'z') {
        const v = parseFloat(inp.value); if (isNaN(v)) return;
        e.z = Math.max(0, Math.min(3, v / 100)); if (!e.z) delete e.z;
      } else if (k === 'a' || k === 'b') {
        const v = parseFloat(inp.value); if (isNaN(v)) return;
        e[k] = ((Math.round(v) % 360) + 540) % 360 - 180; if (!e[k]) delete e[k];
      } else {
        e[k] = inp.value.trim();
        if (k === 'url' || (k === 'txt' && e.t === 't')) dropRef(e, box);
        if (k === 'url' && e.t === 'i') e._fit = true;
        if (k === 'url' && e.t === 'm') {
          delete e.o; delete e._zip;
          if (ZIP_NAME.test(e.url)) e.f = (e.f || 0) | STAND;   // a Tinkercad zip always stands up
          const vb = box.querySelector('[data-viewbox]'), v = box.querySelector('[data-view]');
          if (vb && v) { vb.hidden = !e.url; if (e.url && !isZipModel(e)) { v.setAttribute('camera-orbit', orbitOf(e)); v.setAttribute('src', fileSrc(e.url)); } }
        }
        // A Video: the link says which kind (YouTube, Google Drive, OneDrive or a file), so the tile needn't ask.
        const switched = k === 'url' && isVid && setVideoKind(e, videoKind(e.url));
        if (k === 'url' && e.t === 'o') { e.url = cleanOneDrive(inp.value); if (e.url !== inp.value.trim()) inp.value = e.url; }
        // Its other settings appear (or go) when it gets (or loses) its link: draw the settings again, keeping the cursor.
        if (k === 'url' && (switched || needsLink !== (!'tb'.includes(e.t) && !e.url) || zip !== isZipModel(e))) {
          renderPreview(); renderList(); changed(false); renderInspector();
          const u = $('#inspector [data-k=url]');
          if (u) { u.focus(); const n = u.value.length; try { u.setSelectionRange(n, n); } catch (x) {} }
          if (switched) toast('Got it: ' + TYPES[e.t].name);
          return;
        }
        showErr();
      }
      renderPreview(); renderList(); changed(false);
    });
  });
  // How it sits (flat or standing) and its height above the poster.
  box.querySelectorAll('input[data-sit]').forEach(rb => { rb.onchange = () => { const a = +rb.dataset.sit; if (a) e.a = a; else delete e.a; renderPreview(); changed(false); syncNums(); }; });
  const liftIn = box.querySelector('[data-lift]');
  if (liftIn) liftIn.addEventListener('input', () => { const v = +liftIn.value / 100; if (v) e.z = v; else delete e.z; box.querySelector('[data-liftv]').textContent = liftIn.value + '%'; renderPreview(); changed(false); syncNums(); });
  const see = box.querySelector('[data-act=see3d]'); if (see) see.onclick = () => set3dPreview(true);
  box.querySelectorAll('[data-turn]').forEach(b => {
    b.onclick = () => {
      const t = +b.dataset.turn;
      e.r = t === 0 ? 0 : ((Math.round((e.r || 0) + t) % 360) + 540) % 360 - 180;
      renderPreview(); syncNums(); changed(false);
    };
  });
  box.querySelectorAll('input[data-btn]').forEach(rb => {
    rb.onchange = () => { e.f = +rb.dataset.btn ? ((e.f || 0) | SOUND) : ((e.f || 0) & ~SOUND); e.url = ''; delete e.ref; delete e.libName; changed(true); renderInspector(); };
  });
  const pick = box.querySelector('[data-pick]');
  if (pick) fillSoundPicker(e, box, false);
  const lp = box.querySelector('[data-libpick]');
  if (lp) lp.onchange = () => {
    const en = lib && lib.entries[+lp.value];
    if (!en) return;
    if ('ygov'.includes(e.t) && 'ygov'.includes(en.item)) e.t = en.item;   // a different kind of video
    applyEntry(e, en);
    renderInspector(); renderPreview(); renderList(); changed(false);
  };
  const view = box.querySelector('[data-view]');
  if (view) {
    ensureModelViewer().catch(() => {});
    const standing = !!(e.f & STAND);
    if (e.url && !zip) view.setAttribute('src', fileSrc(e.url));
    view.setAttribute('orientation', orientOf(e));
    view.setAttribute('camera-orbit', standing ? '30deg 70deg auto' : orbitOf(e));
    let t = 0;
    const later = () => { clearTimeout(t); t = setTimeout(() => { renderPreview(); changed(false); }, 300); };
    // Turning the model: buttons in steps, or exact degrees.
    const setQ = (k, v) => {
      const q = (e.q || [0, 0, 0]).slice();
      q[k] = ((Math.round(v) % 360) + 540) % 360 - 180; if (q[k] === -180) q[k] = 180;
      e.q = q; view.setAttribute('orientation', orientOf(e));
      const inp = box.querySelector(`[data-qv="${k}"]`); if (document.activeElement !== inp) inp.value = q[k];
      later();
    };
    box.querySelectorAll('[data-q]').forEach(b => { b.onclick = () => setQ(+b.dataset.q, (e.q || [0, 0, 0])[+b.dataset.q] + +b.dataset.d); });
    box.querySelectorAll('[data-qv]').forEach(inp => inp.addEventListener('input', () => { const v = parseFloat(inp.value); if (!isNaN(v)) setQ(+inp.dataset.qv, v); }));
    box.querySelector('[data-act=q0]').onclick = () => { delete e.q; view.setAttribute('orientation', orientOf(e)); box.querySelectorAll('[data-qv]').forEach(i => { i.value = 0; }); later(); };
    box.querySelectorAll('input[data-mshow]').forEach(rb => { rb.onchange = () => { e.f = +rb.dataset.mshow ? ((e.f || 0) | STAND) : ((e.f || 0) & ~STAND); changed(true); renderInspector(); }; });
    view.addEventListener('camera-change', ev => {
      if (standing || ev.detail.source !== 'user-interaction') return;
      const o = view.getCameraOrbit(), d = r => Math.round(r * 180 / Math.PI);
      e.o = [((d(o.theta) % 360) + 360) % 360, Math.max(0, Math.min(180, d(o.phi)))];
      clearTimeout(t); t = setTimeout(() => { renderPreview(); changed(false); }, 400);
    });
    const v0 = box.querySelector('[data-act=view0]');
    if (v0) v0.onclick = () => { delete e.o; view.cameraOrbit = orbitOf(e); view.fieldOfView = 'auto'; view.jumpCameraToGoal(); renderPreview(); changed(false); };
  }
  box.querySelectorAll('input[data-look]').forEach(rb => {
    rb.onchange = () => { e.f = ((e.f || 0) & ~LOOK) | +rb.dataset.look; changed(true); };
  });
  box.querySelectorAll('input[data-play]').forEach(rb => {
    rb.onchange = () => { e.f = ((e.f || 0) & ~(OPEN | FULL)) | +rb.dataset.play; changed(true); renderInspector(); };
  });
  box.querySelectorAll('input[data-opt]').forEach(cb => {
    const bit = OPTS[cb.dataset.opt].bit;
    cb.onchange = () => {
      e.f = cb.checked ? (e.f || 0) | bit : (e.f || 0) & ~bit;
      if (bit === AUDIO) { // sound-only shows a button, so use a button-sized box
        if (cb.checked) { e._box = { w: e.w, h: e.h }; e.h = 0.06; e.w = 0.26; }
        else if (e._box) { e.w = e._box.w; e.h = e._box.h; }
      }
      changed(true);
      if (bit === AUDIO) renderInspector();
    };
  });
  const chk = box.querySelector('[data-act=check]');
  if (chk) chk.onclick = () => (e.t === 'g' ? checkDrive : checkOneDrive)(e, box.querySelector('[data-check]'));
  box.querySelector('[data-act=dup]').onclick = () => { const c = JSON.parse(JSON.stringify(e)); c.x = snap(c.x + 0.03); c.y = snap(c.y + 0.03); scene.push(c); select(scene.length - 1); changed(false); toast('Duplicated'); };
  box.querySelectorAll('[data-layer]').forEach(b => { b.onclick = () => moveLayer(b.dataset.layer); });
  box.querySelector('[data-act=del]').onclick = deleteSelected;
  // Builds itself
  const bOn = box.querySelector('[data-build]');
  if (bOn) bOn.onchange = () => {
    if (bOn.checked) { e.build = Object.assign({}, e.buildWas || BUILD_DEFAULT); e.f = (e.f || 0) | STAND; }
    else { e.buildWas = e.build; delete e.build; }
    changed(true); renderInspector();
    if (bOn.checked) tryBuild(e);
  };
  box.querySelectorAll('[data-bk]').forEach(m => { m.onchange = () => { e.build[m.dataset.bk] = m.value; changed(false); if (m.dataset.bk === 'dir') renderInspector(); tryBuild(e); }; });
  box.querySelectorAll('[data-bkr]').forEach(r => {
    const k = r.dataset.bkr;
    r.oninput = () => { e.build[k] = +r.value; box.querySelector(`[data-bko="${k}"]`).textContent = k === 'dist' ? '×' + r.value : r.value + ' s'; changed(false); };
    r.onchange = () => tryBuild(e);
  });
  box.querySelectorAll('[data-bkc]').forEach(c => { c.onchange = () => { e.build[c.dataset.bkc] = c.checked; changed(false); tryBuild(e); }; });
  const bTry = box.querySelector('[data-act=buildtry]'); if (bTry) bTry.onclick = () => tryBuild(e);
  // A Google Drive link (no name to go by): read its first bytes to see whether it's a Tinkercad zip
  if (e.t === 'm' && e.url && e._zip === undefined && !ZIP_NAME.test(e.url) && !GLTF_NAME.test(e.url)) {
    const url = e.url;
    probeZip(url).then(z => {
      if (e.url !== url || e._zip !== undefined) return;
      e._zip = z;
      if (!z) return;
      e.f = (e.f || 0) | STAND;
      renderPreview(); changed(false);
      if (scene[sel] === e && !$('#inspector').contains(document.activeElement)) renderInspector();
    });
  }
  syncNums();
}
// Play a Tinkercad model's build once in the editor's 3D view (it opens the 3D view if needed).
function tryBuild(e) {
  if (!e.build) return;
  if (!pv3d) set3dPreview(true);
  let n = 0;
  const go = () => {
    if (!editorStage || !pv3d) return;
    const parts = editorStage.partsOf(e), msg = $('#inspector [data-buildmsg]');
    if (parts === null) { if (++n < 60) setTimeout(go, 250); return; }
    if (parts < 2) { if (msg) msg.textContent = 'This model is all one piece, so it can’t build itself. In Tinkercad, ungroup the shapes that should move separately, then export as .OBJ again.'; return; }
    editorStage.testBuild(e);
  };
  setTimeout(go, 50);
}
// Tries the link in this browser and says whether it will play.
// Can this Google Drive video play directly (so it can start by itself and loop on the poster)?
function checkDrive(e, out) {
  const id = driveId(e.url);
  if (!id) { out.textContent = 'Paste a Google Drive share link first.'; return; }
  if (!driveDirect(id)) { out.textContent = "It will play in Google's own player when tapped. Starting by itself and looping need a Google Drive API key in the site's code (see DRIVE_API_KEY), or put the video on OneDrive or GitHub instead."; return; }
  out.textContent = 'Checking…';
  const v = document.createElement('video');
  v.muted = true; v.preload = 'metadata';
  let done = false;
  const finish = msg => { if (done) return; done = true; out.textContent = msg; v.removeAttribute('src'); v.load(); };
  v.onloadedmetadata = () => finish(`Works directly: a ${Math.round(v.duration || 0)}-second video. On the poster it can start by itself and loop.`);
  v.onerror = () => finish("Google won't send this one directly (usually: not shared with \"Anyone with the link\", or the API key isn't allowed for this site). It will still play in Google's own player, but can't start by itself.");
  setTimeout(() => finish('No answer from Google Drive. Check the sharing setting.'), 12000);
  v.src = driveDirect(id);
}
function checkOneDrive(e, out) {
  const od = oneDriveSource(e.url);
  if (!od) { out.textContent = 'Paste a OneDrive link or embed code first.'; return; }
  if (od.kind === 'iframe') { out.textContent = "Embed code found. It plays in Microsoft's player; try it in the viewer to be sure."; return; }
  out.textContent = 'Checking…';
  const v = document.createElement('video');
  v.muted = true; v.preload = 'metadata';
  let done = false;
  const finish = msg => { if (done) return; done = true; out.textContent = msg; v.removeAttribute('src'); v.load(); };
  v.onloadedmetadata = () => finish(`Works: a ${Math.round(v.duration || 0)}-second video.`);
  v.onerror = () => finish(od.school
    ? "Couldn't play it. Make sure it's shared with \"Anyone with the link\" (your school may block that), or paste the embed code instead."
    : "Couldn't play it. Make sure it's shared with \"Anyone with the link\", or paste the embed code (OneDrive → Embed) instead.");
  setTimeout(() => finish("No answer from OneDrive. Check the sharing setting, or use the embed code."), 12000);
  v.src = od.src;
}
// Only shown for a poster made with an earlier, smaller QR code. It now gets the bigger one, which
// is fine when the QR holds the scene link (old printouts keep their own link). With "My own link",
// printed copies show whatever link is on the Slide, so someone not reprinting can keep the old size.
function showLayoutNote() {
  const n = $('#layoutNote');
  n.hidden = loadedLayout >= LAYOUT_NOW;
  if (n.hidden) return;
  n.innerHTML = layout >= LAYOUT_NOW
    ? 'Updated to the bigger QR code: print the poster again. If it is already printed with <b>My own link</b> and you won\'t reprint, <button type="button" class="btn" data-layout="old">keep the old QR size</button>.'
    : 'Keeping the old, smaller QR code to match copies already printed. <button type="button" class="btn" data-layout="new">Use the bigger QR code</button>';
}
// Show the shape choices, with the current one selected (an older link's 16:9 shape is listed too
// while it's in use, so it isn't changed without asking).
function syncShapeUI() {
  const list = SHAPE_CHOICES.slice();
  if (!list.some(c => c.i === shapeIdx)) list.push({ i: shapeIdx, label: SHAPES[shapeIdx].name });
  $('#shapePick').innerHTML = list.map(c => `<label><input type="radio" name="shape" value="${c.i}" ${c.i === shapeIdx ? 'checked' : ''}><span>${c.label}</span></label>`).join('');
}
// The sound list for a Sound file or a sound Button: files in the site's resources/audio folder,
// grouped by the folders inside it.
let previewSnd = null;
function fillSoundPicker(e, box, fresh) {
  const M = e.t === 'm', DIR = M ? MODEL_DIR : AUDIO_DIR, EXT = M ? /\.(glb|gltf|zip)$/i : AUDIO_EXT, noun = M ? '3D model' : 'sound';
  const sel = box.querySelector('[data-pick]'), msg = box.querySelector('[data-pickmsg]');
  const urlIn = box.querySelector('[data-k=url]');
  box.querySelector('[data-act=relist]').onclick = () => fillSoundPicker(e, box, true);
  const listen = box.querySelector('[data-act=listen]');
  if (listen) listen.onclick = () => {
    if (previewSnd) { previewSnd.pause(); previewSnd = null; return; }
    if (!e.url) return;
    previewSnd = new Audio(fileSrc(e.url)); previewSnd.onended = () => { previewSnd = null; }; previewSnd.play().catch(() => { previewSnd = null; msg.textContent = "Couldn't play that sound here."; });
  };
  sel.onchange = () => { if (!sel.value) return; e.url = sel.value; delete e.ref; delete e.libName; if (urlIn) urlIn.value = e.url; renderPreview(); renderList(); changed(false); if (M) { delete e.o; renderInspector(); return; } box.querySelector('[data-err]') && (box.querySelector('[data-err]').textContent = problem(e)); };
  if (!SITE_REPO) {
    sel.innerHTML = '<option value="">(only on the published site)</option>'; sel.disabled = true;
    msg.textContent = 'Once this page is on GitHub Pages, ' + noun + ' files you put in its ' + DIR + ' folder appear here.';
    return;
  }
  sel.disabled = true; sel.innerHTML = '<option value="">Looking…</option>'; msg.textContent = '';
  siteFiles(DIR, EXT, fresh).then(list => {
    if (!sel.isConnected) return;
    sel.disabled = false;
    if (!list.length) { sel.innerHTML = '<option value="">No ' + noun + 's found</option>'; msg.textContent = (M ? 'Put .glb files' : 'Put .mp3 (or .m4a, .wav, .ogg) files') + ' in the ' + DIR + ' folder of the site\'s GitHub repository, then press ↻.'; return; }
    let html = '<option value="">Choose a ' + noun + '…</option>', group = null;
    for (const f of list) {
      if (f.group !== group) { if (group !== null) html += '</optgroup>'; group = f.group; if (group) html += `<optgroup label="${esc(group)}">`; }
      html += `<option value="${esc(f.path)}" ${e.url === f.path ? 'selected' : ''}>${esc(prettyName(f.name))}</option>`;
    }
    if (group) html += '</optgroup>';
    sel.innerHTML = html;
    msg.textContent = list.length + ' ' + noun + (list.length === 1 ? '' : 's') + ' found.';
  }).catch(err => { if (!sel.isConnected) return; sel.innerHTML = '<option value="">Not available</option>'; msg.textContent = err.message; });
}
function deleteSelected() {
  if (sel < 0) return;
  scene.splice(sel, 1);
  select(-1); changed(false);
  toast('Deleted');
}
function addType(t) {
  const T = TYPES[t], g = geo();
  // Drop it near the middle of the poster, nudged so several don't stack exactly.
  const n = scene.length % 5;
  const e = { t, x: snap(0.5 - T.w / 2 + n * 0.02), y: snap(g.Hf * 0.4 - T.h / 2 + n * 0.02), w: T.w, h: T.h, txt: t === 'b' ? 'Tap me' : t === 'l' ? 'Find out more' : t === 't' ? 'Your text here' : '', url: '', f: T.f || 0 };
  scene.push(e);
  select(scene.length - 1, true);
  changed(false);
  const first = $('#inspector input');
  if (first) first.focus({ preventScroll: true });
}

async function updateExport() {
  packed = scene.length ? await pack(scene) : '';
  const keep = scene.length ? await pack(scene, true) : '';   // the editor's own address also keeps the library
  $('#libLinkNote').hidden = !(libValue && scene.some(e => e.ref));
  const base = location.href.split('#')[0];
  const link = packed ? base + '#d=' + packed : '';
  $('#longLink').value = link;
  $('#linkLen').textContent = link.length;
  $('#testLink').href = link || '#';
  history.replaceState(null, '', keep ? '#e=' + keep : libValue ? '#lib=' + encodeURIComponent(libValue) : location.pathname + location.search);
  const own = document.querySelector('input[name=qrsrc]:checked').value === 'own';
  const qrText = own ? $('#ownLink').value.trim() : link;
  const info = $('#qrInfo');
  qrObj = null;
  if (!qrText) {
    info.textContent = own ? 'Paste your link above to make the QR code.' : 'Add something to your poster to make its QR code.';
  } else {
    try {
      qrObj = buildQR(qrText);
      const n = qrObj.getModuleCount(), g = geo(), sh = SHAPES[shapeIdx];
      const sideMm = g.qr.s * sh.mm / (1 + 2 * g.M), modMm = sideMm / n;
      info.textContent = `Printed on ${sh.name}, the QR code is about ${sideMm.toFixed(0)} mm wide. ` +
        (modMm >= 0.6 ? 'Easy to scan.' : modMm >= 0.4 ? 'It scans best up close.' : 'It is very detailed. Choose "My own link" for an easier QR code.');
    } catch (err) {
      info.textContent = 'There is too much for one QR code. Choose "My own link" instead.';
    }
  }
  drawPreviewPoster();
  drawShareViews();
  syncStage();
}

function download(canvas, name) {
  canvas.toBlob(b => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }, 'image/png');
}

let posterMode = false;
function setPosterMode(on) {
  posterMode = on && !!poster.img;
  $('#movePoster').setAttribute('aria-pressed', posterMode);
  $('#preview').classList.toggle('posterMode', posterMode);
  $('#posterChip').hidden = !posterMode;
  if (posterMode) select(-1);
}
function posterUi() {
  $('#posterCtl').hidden = !poster.img;
  $('#uploadLabel').textContent = poster.img ? 'Choose a different picture' : 'Choose your poster picture';
  document.body.classList.toggle('has-picture', !!poster.img);
  syncStage();
}
function loadPosterFile(f) {
  if (!f || !f.type.startsWith('image/')) { toast('That file is not an image'); return; }
  const img = new Image();
  img.onload = () => { poster.img = img; poster.scale = 1; poster.ox = poster.oy = 0; $('#posterScale').value = 1; posterUi(); drawPreviewPoster(); savePosterLocal(); };
  img.src = URL.createObjectURL(f);
}

function initEditor() {
  $('#shapePick').addEventListener('change', ev => {
    const i = +ev.target.value;
    if (i === shapeIdx) return;
    shapeIdx = i; poster.ox = poster.oy = 0; savePosterLocal(); syncShapeUI(); drawPreviewPoster(); renderPreview(); changed(false);
  });
  $('#posterFile').onchange = () => loadPosterFile($('#posterFile').files[0]);
  $('#layoutNote').onclick = ev => {
    const b = ev.target.closest('button'); if (!b) return;
    layout = b.dataset.layout === 'old' ? loadedLayout : LAYOUT_NOW;
    showLayoutNote(); drawPreviewPoster(); renderPreview(); changed(false);
  };
  const dz = $('#dropZone');
  dz.addEventListener('dragover', ev => { ev.preventDefault(); dz.classList.add('drag'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('drag'));
  dz.addEventListener('drop', ev => { ev.preventDefault(); dz.classList.remove('drag'); loadPosterFile(ev.dataTransfer.files[0]); });
  $('#posterScale').oninput = () => { poster.scale = +$('#posterScale').value; drawPreviewPoster(); };
  $('#posterScale').onchange = savePosterLocal;
  $('#fillBtn').onclick = () => { poster.scale = 1; poster.ox = poster.oy = 0; $('#posterScale').value = 1; drawPreviewPoster(); savePosterLocal(); };
  $('#fitBtn').onclick = () => {
    if (!poster.img) return;
    const g = geo(), iw = poster.img.naturalWidth, ih = poster.img.naturalHeight;
    poster.scale = Math.min(g.A.w / iw, g.A.h / ih) / Math.max(g.A.w / iw, g.A.h / ih);
    poster.ox = poster.oy = 0; $('#posterScale').value = poster.scale; drawPreviewPoster(); savePosterLocal();
  };
  $('#removePoster').onclick = () => { poster.img = null; $('#posterFile').value = ''; setPosterMode(false); posterUi(); drawPreviewPoster(); savePosterLocal(); };
  $('#movePoster').onclick = () => setPosterMode(!posterMode);
  $('#posterDone').onclick = () => setPosterMode(false);
  // "Move image" stays on only while working on the poster picture: a click anywhere else turns it off.
  document.addEventListener('pointerdown', ev => {
    if (posterMode && !ev.target.closest('#preview, #posterCtl, #posterChip')) setPosterMode(false);
  }, true);
  $('#preview').addEventListener('pointerdown', stageDown);
  $('#preview').addEventListener('wheel', ev => { if (!ev.ctrlKey) return; ev.preventDefault(); zoomF = Math.min(3, Math.max(0.4, zoomF * (ev.deltaY < 0 ? 1.1 : 0.9))); applyZoom(); }, { passive: false });
  $('#zoomIn').onclick = () => { zoomF = Math.min(3, zoomF * 1.2); applyZoom(); };
  $('#zoomOut').onclick = () => { zoomF = Math.max(0.4, zoomF / 1.2); applyZoom(); };
  $('#zoomFit').onclick = () => { zoomF = 1; applyZoom(); };
  // Simple / Advanced: how many options the item settings show (Simple at first; remembered here).
  const setMode = adv => {
    document.body.classList.toggle('adv', adv);
    document.querySelectorAll('.mode-switch button').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.mode === 'adv') === adv)));
    try { localStorage.setItem('arMode', adv ? 'adv' : 'simple'); } catch (e) {}
  };
  let adv = false; try { adv = localStorage.getItem('arMode') === 'adv'; } catch (e) {}
  setMode(adv);
  document.querySelectorAll('.mode-switch button').forEach(b => { b.onclick = () => setMode(b.dataset.mode === 'adv'); });
  $('#view3d').onclick = () => set3dPreview(!pv3d);
  $('#pv3dBar').querySelectorAll('[data-cam]').forEach(b => { b.onclick = () => setView(b.dataset.cam); });
  $('#pv3dHandles').addEventListener('pointerdown', ev => down3d(ev));
  addEventListener('resize', () => { if (pv3d) apply3d(); });
  addEventListener('resize', () => { if (!$('#editor').hidden) applyZoom(); });

  const pal = $('#palette');
  for (const tile of TILES) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'add-kind'; b.dataset.kind = tile.kind;
    b.innerHTML = `<span class="ak-ico" aria-hidden="true">${ICON(tile.t)}</span>${tile.name}<small>${tile.sub}</small>`;
    b.onclick = () => addType(tile.t);
    pal.appendChild(b);
  }
  initLibrary();
  $('#sampleBtn').onclick = () => {
    if (scene.length && !confirm('Replace what you have added with the example?')) return;
    scene = [
      { t: 'b', x: 0.08, y: 0.08, w: 0.3, h: 0.07, txt: 'Visit NASA', url: 'https://www.nasa.gov' },
      { t: 't', x: 0.08, y: 0.17, w: 0.62, h: 0.1, txt: 'Tap the button to visit NASA', f: 256 },
      { t: 'i', x: 0.56, y: 0.32, w: 0.36, h: 0.27, url: 'https://picsum.photos/id/1025/400/300' },
      { t: 'y', x: 0.1, y: 0.68, w: 0.6, h: 0.3375, url: 'https://youtu.be/aqz-KE-bpKQ', f: 0 },
    ];
    select(-1); changed(true);
  };

  // Keyboard: Delete removes, arrows nudge, Escape deselects.
  document.addEventListener('keydown', ev => {
    if ($('#editor').hidden || sel < 0 || document.querySelector('dialog[open]')) return;
    if (ev.target.closest('input, textarea, select')) return;
    const e = scene[sel], step = ev.shiftKey ? 0.02 : 0.005;
    if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); deleteSelected(); }
    else if (ev.key === 'Escape') select(-1);
    else if (ev.key.startsWith('Arrow')) {
      ev.preventDefault();
      if (ev.key === 'ArrowLeft') e.x -= step; if (ev.key === 'ArrowRight') e.x += step;
      if (ev.key === 'ArrowUp') e.y -= step; if (ev.key === 'ArrowDown') e.y += step;
      e.x = snap(e.x); e.y = snap(e.y); renderPreview(); syncNums(); changed(false);
    }
  });

  $('#copyBtn').onclick = async () => {
    try { await navigator.clipboard.writeText($('#longLink').value); toast('Link copied'); }
    catch (e) { $('#longLink').select(); toast('Press Ctrl+C (or Cmd+C) to copy'); }
  };
  document.querySelectorAll('input[name=qrsrc]').forEach(r => r.onchange = () => {
    $('#ownWrap').hidden = document.querySelector('input[name=qrsrc]:checked').value !== 'own';
    updateExport();
  });
  $('#ownLink').oninput = () => changed(false);
  const printPx = () => Math.round(SHAPES[shapeIdx].mm / 25.4 * 300); // about 300 dots per inch
  $('#dlPoster').onclick = () => { const c = document.createElement('canvas'); drawPoster(c, printPx()); download(c, 'ar-poster.png'); toast('Poster downloaded'); };
  $('#dlFrame').onclick = () => { const c = document.createElement('canvas'); drawPoster(c, printPx(), { seeThrough: true }); download(c, 'ar-frame.png'); toast('Frame downloaded'); };
  $('#testLink').addEventListener('click', ev => { if (!packed) { ev.preventDefault(); toast('Add something to your poster first'); } });
  posterUi();
  loadPosterLocal();
}

