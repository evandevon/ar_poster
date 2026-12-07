/* =====================================================================================
   POSTER AR — a serverless augmented-reality poster tool (single file, GitHub Pages).

   HOW IT WORKS
   - Editor: choose a poster shape, upload the poster image (kept on this device only), add
     overlays (buttons, links, images, YouTube, video/audio files, Google Drive, OneDrive),
     then download a printable poster. The poster has a thick black frame with the QR code in
     a white cut-out at its bottom-left corner; the cut-out also tells the camera which way is up.
   - Everything the viewer needs (shape + overlays) is compressed into the link (#d=…).
     The QR holds that link, or the creator's own link (e.g. a Google Slide holding it).
   - Viewer: follows the black frame with the camera. Main parts:
       findFrame      whole-picture search (dark blobs -> outline -> four sides -> which corner
                      holds the QR), used when nothing is locked.
       trackEdges     follows the frame's four outer edges from the last position; copes with
                      hands, glare and corners going off-screen.
       QR (jsQR)      loads the scene when scanning, and gives a starting estimate close up that
                      trackEdges then snaps onto the real frame edges.
       lineFind       back-up search by long straight ink-to-paper edges (picture runs up to the
                      frame, screens, thin frames).
       features       learns the poster's own picture after the first confident lock (~100 spots),
                      then follows it when the frame's edges can't be seen (close up, off the side,
                      a hand or glare over the frame), and finds it again after a short loss (47-features).
     Speed: on Chrome/Android camera pictures come straight from the camera (MediaStreamTrackProcessor)
     and only the needed part is copied in the background (see 42-snapshot); elsewhere via a canvas.
     Each camera picture is copied once and checked once; while following, the
     next position is predicted from the last two, so only thin strips along the predicted edges
     are copied and searched (16 points per side), with fuller searches as fall-backs.
     All brightness tests compare ink with the paper right next to it (ratios), so they work in
     dim, bright, uneven or coloured light.
   - Links carry a layout number (the QR size, see CUT): 7 = current, 3 to 6 = earlier posters.
     Old links keep their layout so posters already printed from them still work.
   - Media items have a big tap-to-play button over the whole item (Drive/OneDrive open full-screen).
   - 3D models (.glb), downloaded only when a poster has one. "Stands up on the poster" (the default):
     drawn in real 3D over the camera picture from the poster's position (32-stand3d), so seen from the
     side it's seen from the side. "In a box": Google's <model-viewer> on the poster like a picture. Either
     way a tap opens it full-screen to turn, zoom and move with fingers. The author turns/tips the model
     in 15-degree steps, and the editor's "3D preview" shows the poster from an angle. One copy of
     three.js is shared by both (the import map in <head>); it needs iOS 16.4+ or a recent Chrome. Files come from resources/models/, any web
     address that allows it, or Google Drive (through DRIVE_API_KEY, like sounds and video files).
   - Several posters: while following one, its QR code is read now and then; a different poster's
     scene loads in the same tab (camera still running). From too far to read the QR, the learned
     picture shows it's a different poster: its overlays are hidden and people are asked to move closer.
   - 3D space: any item can be raised above the poster, stood up, tilted and leaned (33-space), and placed
     off the poster's edge. The editor's 3D view (34-edit3d) arranges things with simple handles (slide,
     raise, turn, size) and set camera angles. A Simple / Advanced switch hides the fine-tuning numbers.
   - Layers: items are drawn in scene order (later = in front); the editor's layer list and Layer
     buttons change the order.
   - Class link library (see "Class link library" below): a teacher lists a class's links and longer text
     in a Google Sheet (Number | Type | Name | Link or text) and pupils choose from it. Items chosen from it
     are stored as "#3" with the LIBREF flag, and the sheet's id rides along in the link, so QR codes stay
     small and fixing the sheet fixes printed posters. The viewer looks the numbers up before showing the
     poster (keeping a copy of the sheet on the phone for when it can't be reached). Same sheet layout as
     the AR Panorama tool, plus a "text" type. Editor links: #lib=<sheet> opens the editor with it set.
     Since 7 Dec (as in AR Panorama): a Class library tab of names, What's in it, Check every link, a live
     re-read every 30 s, and every link carries the library once the editor has one.
   - Builds itself (7 Dec, from AR Panorama / the OBJ Exploder): a Tinkercad OBJ zip stands on the poster and its
     shapes fly into place (see 35-builds; carried in the item's 3D object as k).
   - Editor layout, "style A" (7 Dec, the same as the AR Panorama tour maker): a top bar (Poster, Settings,
     Scan, Try it, Share), the poster as a workplane in the middle, and a side panel with big coloured tiles
     (Words, Picture, Video, Sound, 3D model, Button) that turns into the chosen thing's settings, with Done.
     Poster, Settings, Try it and Share are <dialog>s. Video works out its kind from the link (videoKind).

   SOURCE: this file is built from the parts in src/ by build.py (edit the parts, then build).

   FUTURE FEATURES (ideas and lessons so far)
   - See-through ("green screen") video, removed for now because it didn't work well enough in
     real use. What was learned:
       * WebM with built-in transparency works in Chrome/Android only; iPhones and iPads need
         HEVC-with-alpha .mov files. No single format works on both.
       * Colour removal can be done as an SVG display filter (feColorMatrix/feComposite), which
         even works on YouTube/Drive frames because no pixels are read. Quality and Safari support
         were the problems.
       * "Packed" video (picture on top, black-and-white mask below, ordinary MP4) is the usual
         cross-platform answer; a standalone "Cutout" tool could make these, with in-browser
         background removal so no green screen is needed.
       * Animated WebP/APNG/GIF images with transparency already work everywhere (Image element)
         for short silent loops.
   - Record audio commentary inside the tool (needs somewhere to store the recording).
   - Save/open a project file (overlays + poster image + arrangement in one file).
   - Templates (science investigation, book report, artwork statement).
   - Tracking: glare on a distant poster can still prevent the first lock (close up, the QR
     start-up handles it). The learned picture could also be used for the very first lock (no frame
     needed) if it were learned in the editor from the uploaded poster image and carried with the scene.
   ===================================================================================== */
const $ = s => document.querySelector(s);
// Google Drive videos can only start by themselves (and loop) when played as a plain video file, and
// Google only serves them that way through its Drive API with a key. To turn this on for the whole
// site: Google Cloud console -> new project -> enable "Google Drive API" -> Credentials -> API key;
// restrict the key to the Drive API and to this site's address (e.g. https://YOURNAME.github.io/*),
// then paste it here. Videos must be shared with "Anyone with the link". Without a key, Drive videos
// play in Google's own player, which can't be started automatically.
const DRIVE_API_KEY = 'AIzaSyCxm18OpGYyXjBOMU4UIMlp9FQWC7-Risw';
const UNIT = 1000; // layer pixels per poster-frame width

/* ---------- Poster shapes and frame geometry (all in frame widths) ---------- */
// The list order is stored in links, so new shapes go on the end.
const SHAPES = [
  { name: 'A4 portrait', r: 210 / 297, mm: 210, size: 'a4', o: 'p' },
  { name: 'A4 landscape', r: 297 / 210, mm: 297, size: 'a4', o: 'l' },
  { name: 'Square', r: 1, mm: 200, size: 'sq', o: '' },
  { name: '16:9 landscape (slide or screen)', r: 16 / 9, mm: 297, size: 'wide', o: 'l' },
  { name: '9:16 portrait (phone or story)', r: 9 / 16, mm: 167, size: 'wide', o: 'p' },
];
// Shapes offered in the editor (A3 has the same shape as A4). The 16:9 shapes still work in old links.
const SHAPE_CHOICES = [{ i: 0, label: 'A4 Portrait' }, { i: 1, label: 'A4 Landscape' }, { i: 2, label: 'Square' }];
let shapeIdx = 0;
// Poster layout (stored in each link). Old links keep their layout so posters already printed from
// them still match. CUT: the white QR corner's size; PAD: white around the QR inside it (frame widths).
//   3 = first posters, 4 = QR 20% bigger, 5 = another 20%, 6 = same corner, QR fills more of it,
//   7 = same corner and gap to the black frame as 5, but the QR grows out to the left and bottom into
//       the white page edge (leaving EDGE of white at the paper's edge): about 23% bigger than 5.
let layout = 7, loadedLayout = 7;
const LAYOUT_NOW = 7;
const CUT = { 3: 0.2, 4: 0.232, 5: 0.2704, 6: 0.2704, 7: 0.2704 };
const PAD = { 3: 0.02, 4: 0.02, 5: 0.02, 6: 0.011, 7: 0.02 };
const EDGE = 0.012;
// The printed page has exactly the chosen shape; the frame is inset from the page edge by a white margin.
// The QR sits in a white cut-out in the frame's bottom-left corner, which also shows which way is up.
function geo(i = shapeIdx) {
  const r = SHAPES[i].r, Ph = 1 / r, Mp = 0.04 * Math.min(1, Ph);
  const Fw = 1 - 2 * Mp, Hf = (Ph - 2 * Mp) / Fw, M = Mp / Fw;
  const m = Math.min(1, Hf);
  const T = 0.035 * m, G = 0.012 * m, C = (CUT[layout] || CUT[LAYOUT_NOW]) * m, q = (PAD[layout] || PAD[LAYOUT_NOW]) * m;
  // The QR square, and the white gap on each side of it (top/right: to the black frame; left/bottom:
  // to the frame line in older layouts, to the paper's edge from layout 7).
  const out = layout >= 7;
  const qx = out ? -(M - EDGE) : q, s = (C - q) - qx;
  const gap = out ? { t: q, r: q, l: EDGE, b: EDGE } : { t: q, r: q, l: q, b: q };
  return { r, Hf, m, T, G, C, q, M, out, A: { x: T + G, y: T + G, w: 1 - 2 * (T + G), h: Hf - 2 * (T + G) },
    qr: { x: qx, y: Hf - C + q, s, gap } };
}

/* ---------- Things you can add ---------- */
// w, h: default size in frame widths. keep: corner handles keep the proportions.
// name: short name (lists, headings); sub: one line on the "Add" tiles saying what it is for.
// The order here is the order of the "Add" tiles.
const TYPES = {
  t: { name: 'Words', sub: 'Words, a caption or a label', w: 0.5, h: 0.14, text: 'area', keep: false, opts: ['look'] },
  b: { name: 'Button', sub: 'A tappable button that opens a web page or plays a sound', w: 0.24, h: 0.06, text: true, url: 'Opens this link (optional)', keep: false, opts: ['btn'] },
  // Text links are no longer offered (a button does the same); older links still show them.
  l: { name: 'Text link', sub: 'Underlined words that open a web page', w: 0.4, h: 0.045, text: true, url: 'Link address', keep: false, hidden: true },
  i: { name: 'Picture', sub: 'A photo, drawing or GIF from the web', w: 0.32, h: 0.24, url: 'Picture address (PNG, JPG or GIF online)', keep: true },
  m: { name: '3D model', sub: 'A 3D model that stands on the poster; people can turn and zoom it (.glb)', w: 0.4, h: 0.4, url: '3D model address (.glb or .gltf)', keep: true, opts: ['spin'], f: 2048 },
  y: { name: 'YouTube video', sub: 'Plays a YouTube video, or just its sound', w: 0.52, h: 0.2925, url: 'YouTube link', keep: true, opts: ['play', 'audio', 'auto'] },
  v: { name: 'Video file', sub: 'An .mp4 or .webm video with its own web address', w: 0.52, h: 0.2925, url: 'Video file address (.mp4 or .webm), or a Google Drive share link', keep: true, opts: ['play', 'auto', 'loop'] },
  a: { name: 'Sound file', sub: 'An .mp3 or other sound, e.g. a spoken explanation', w: 0.46, h: 0.075, url: 'Sound file address (.mp3 etc.), or a Google Drive share link', keep: false, opts: ['auto'] },
  g: { name: 'Google Drive video', sub: 'A video shared from your Google Drive', w: 0.52, h: 0.2925, url: 'Google Drive share link', keep: true, opts: ['play', 'auto', 'loop'], f: 128 },
  o: { name: 'OneDrive video', sub: 'A video shared from OneDrive or school SharePoint', w: 0.52, h: 0.2925, url: 'OneDrive share link, or its embed code', keep: true, opts: ['play', 'auto', 'loop'], f: 128 },
};
const AUTO = 1, OPEN = 2, AUDIO = 4, LOOP = 64, FULL = 128, LOOK = 256 | 512, SOUND = 1024, STAND = 2048;   // STAND: 3D model stands up on the poster
// Flags 8, 16 and 32 were used by the see-through video experiment (see FUTURE FEATURES). Links made
// then still open; those flags and their extra settings are ignored.
const OPTS = {
  // 'play' is a choice of three (see PLAY): on the poster, full-screen, or in a new tab.
  play: { choice: true },
  look: { choice: true },
  btn: { choice: true },
  audio: { bit: AUDIO, label: 'Sound only (shows a play button instead of the video). YouTube asks for players to stay visible, so use this sparingly.' },
  loop: { bit: LOOP, label: 'Play on repeat' },
  spin: { bit: AUTO, label: 'Turns slowly on the poster (on older phones this can make the tracking a little less smooth)' },
  auto: { bit: AUTO, label: 'Start playing when the poster is found (may start muted with a "Tap for sound" button)' },
};
// When a video is tapped. Full-screen gives normal-sized controls; Google Drive and OneDrive players
// are heavy, so full-screen is their default (on the poster they can slow the tracking on some phones).
const PLAY = [
  { bit: 0, label: 'Play on the poster' },
  { bit: FULL, label: 'Play full-screen' },
  { bit: OPEN, label: 'Open in a new tab' },
];
// How a Text item looks (two bits of its settings).
const LOOKS = [
  { bit: 0, label: 'Dark text' },
  { bit: 768, label: 'White text' },
  { bit: 256, label: 'Dark text on a white panel' },
  { bit: 512, label: 'White text on a dark panel' },
];
let scene = [];
let packed = '';

/* ---------- Encoding: JSON -> deflate -> base64url ---------- */
const k3 = n => Math.round(n * 1000);
function ytId(u) {
  if (!u) return '';
  if (/^[\w-]{11}$/.test(u)) return u;
  const m = u.match(/(?:youtu\.be\/|[?&]v=|embed\/|shorts\/|live\/)([\w-]{11})/);
  return m ? m[1] : '';
}
function driveId(u) {
  if (!u) return '';
  if (/^[\w-]{25,}$/.test(u)) return u;
  const m = u.match(/\/d\/([\w-]{20,})|[?&]id=([\w-]{20,})/);
  return m ? (m[1] || m[2]) : '';
}
/* OneDrive / SharePoint. Accepts:
   - an embed code or embed address (OneDrive "Embed", or Stream on SharePoint "Embed code"): plays in
     Microsoft's own player. The most reliable option.
   - a school/work share link (…sharepoint.com/…): "download=1" turns it into a direct video file.
   - a personal share link (1drv.ms or onedrive.live.com): fetched as a direct file through OneDrive's
     public sharing address (api.onedrive.com/v1.0/shares/u!…/root/content).
   The file must be shared with "Anyone with the link"; school accounts may not allow that. */
function cleanOneDrive(text) {
  text = (text || '').trim();
  const m = text.match(/<iframe[^>]*\ssrc=["']([^"']+)["']/i);
  if (m) text = m[1];
  return text.replace(/&amp;/g, '&');
}
function oneDriveSource(u) {
  let url;
  try { url = new URL(u); } catch (e) { return null; }
  const host = url.hostname.toLowerCase(), path = url.pathname.toLowerCase();
  if (/embed/.test(path) || path.endsWith('/embed') || /_layouts\/15\/embed\.aspx/.test(path)) {
    if (/onedrive\.live\.com$|sharepoint\.com$|1drv\.ms$|microsoftstream\.com$/.test(host)) return { kind: 'iframe', src: url.href };
  }
  if (/sharepoint\.com$/.test(host)) { url.searchParams.set('download', '1'); return { kind: 'file', src: url.href, school: true }; }
  if (/(^|\.)1drv\.ms$|(^|\.)onedrive\.live\.com$/.test(host)) {
    const b = btoa(unescape(encodeURIComponent(url.href))).replace(/=+$/, '').replace(/\//g, '_').replace(/\+/g, '-');
    return { kind: 'file', src: 'https://api.onedrive.com/v1.0/shares/u!' + b + '/root/content' };
  }
  return null;
}
function toB64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64url(str) {
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(str);
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}
async function streamBytes(bytes, transform) {
  const s = new Blob([bytes]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(s).arrayBuffer());
}
// One item -> its list of values (type-specific).
function packOne(e, useLib) {
  // An item chosen from the class link library stores its reference ("#3") instead of its address (or
  // its text, for Text items), with the LIBREF flag, when the scene carries the library.
  if (useLib && e.ref) {
    const c = Object.assign({}, e, { f: (e.f || 0) | LIBREF });
    if (e.t === 't') c.txt = e.ref; else c.url = e.ref;
    if (e.t === 'y' || e.t === 'g') c.t = 'v';   // (their ids are stored short: keep the reference as it is)
    const a = packOne(c, false);
    if (e.t === 'y' || e.t === 'g') a[0] = String(a[0]).replace(/^v/, e.t);
    return a;
  }
  // A turned item stores its angle with its type letter ("y@15" = YouTube turned 15 degrees).
  const rot = Math.round(e.r || 0) % 360;
  const base = [rot ? e.t + '@' + rot : e.t, k3(e.x), k3(e.y), k3(e.w), k3(e.h)];
  if (e.t === 'b' || e.t === 'l') return [...base, e.txt || '', e.url || '', ...(e.f ? [e.f] : [])];
  if (e.t === 't') return [...base, e.txt || '', ...(e.f ? [e.f] : [])];
  const f = e.f ? [e.f] : [];
  if (e.t === 'y') return [...base, ytId(e.url), ...f];
  if (e.t === 'g') return [...base, driveId(e.url), ...f];
  if (e.t === 'm') {
    const q = e.q && e.q.some(v => v) ? e.q : null;
    if (e.o || q) return [...base, e.url || '', e.f || 0, ...(e.o || [0, 75]), ...(q || [])];
  }
  return [...base, e.url || '', ...f];
}
// Position in 3D (height, tilt, lean): a small object at the end, only when used.
function withSpace(e, a) {
  const x = {};
  if (e.z) x.z = k3(e.z); if (e.a) x.a = Math.round(e.a); if (e.b) x.b = Math.round(e.b);
  if (e.t === 'm' && e.build) x.k = encodeBuild(e.build);   // Builds itself (Tinkercad zips): see 35-builds
  return Object.keys(x).length ? [...a, x] : a;
}
// Once the editor has a class link library, every link carries it (7 Dec, as in the AR Panorama tool), even
// before anything uses it: a pupil who comes back to their poster (the viewer's Edit button) still has it.
// The viewer only reads the sheet when something on the poster uses it, so it costs nothing else.
// (keepLib is no longer needed: kept so older calls still work.)
async function pack(sc, keepLib) {
  const useLib = !!libValue && sc.some(e => e.ref);
  const arr = sc.map(e => withSpace(e, packOne(e, useLib)));
  const head = [CUT[layout] ? Math.max(3, layout) : LAYOUT_NOW, shapeIdx, arr];
  if (libValue) head.push(libValue);
  const bytes = new TextEncoder().encode(JSON.stringify(head));
  if ('CompressionStream' in window) {
    try { return 'z' + toB64url(await streamBytes(bytes, new CompressionStream('deflate-raw'))); } catch (e) {}
  }
  return 'j' + toB64url(bytes);
}
// Returns { shape, els }. Also reads links from the previous version (single size value).
async function unpack(str) {
  let bytes = fromB64url(str.slice(1));
  if (str[0] === 'z') bytes = await streamBytes(bytes, new DecompressionStream('deflate-raw'));
  const [ver, shape, arr, libv] = JSON.parse(new TextDecoder().decode(bytes));
  if (!(ver >= 2 && ver <= LAYOUT_NOW)) throw new Error('This link was made with a different version of the tool.');
  const els = arr.map(a => {
    let e, rest;
    if (ver >= 3) { e = { t: a[0], x: a[1] / 1000, y: a[2] / 1000, w: a[3] / 1000, h: a[4] / 1000 }; rest = a.slice(5); }
    else rest = null;
    const last = rest && rest[rest.length - 1];
    if (last && typeof last === 'object' && !Array.isArray(last)) {   // position in 3D
      rest = rest.slice(0, -1);
      if (last.z) e.z = last.z / 1000; if (last.a) e.a = +last.a || 0; if (last.b) e.b = +last.b || 0;
      if (last.k && /^m(@|$)/.test(e.t)) e.build = decodeBuild(last.k);
    }
    if (rest === null) { e = { t: a[0], x: a[1] / 1000, y: a[2] / 1000, s: a[3] / 1000 }; rest = a.slice(4); }
    if (typeof e.t === 'string' && e.t.includes('@')) { const [t, r] = e.t.split('@'); e.t = t; e.r = +r || 0; }
    if (e.t === 'b' || e.t === 'l') { e.txt = rest[0]; e.url = rest[1]; e.f = rest[2] | 0; }
    else if (e.t === 't') { e.txt = rest[0] || ''; e.f = rest[1] | 0; }
    else if (e.t === 'y') { e.url = 'https://youtu.be/' + rest[0]; e.f = rest[1] | 0; }
    else if (e.t === 'g') { e.url = 'https://drive.google.com/file/d/' + rest[0] + '/view'; e.f = rest[1] | 0; }
    else { e.url = rest[0]; e.f = rest[1] | 0; if (e.t === 'm' && rest.length >= 4) e.o = [+rest[2] || 0, +rest[3] || 75]; if (e.t === 'm' && rest.length >= 7) e.q = [+rest[4] || 0, +rest[5] || 0, +rest[6] || 0]; }
    if (e.f & LIBREF) {   // from the class link library: the address (or text) is a reference
      if (e.t === 't') { e.ref = e.txt; e.txt = ''; }
      else { e.ref = e.t === 'y' || e.t === 'g' ? rest[0] : e.url; e.url = ''; }
    }
    if (e.f) e.f &= (AUTO | OPEN | AUDIO | LOOP | FULL | LOOK | SOUND | STAND); // ignore settings from the see-through video experiment
    if (ver === 2) { // old single size -> box
      const s = e.s, n = (e.txt || '').length || 6;
      if (e.t === 'b') { e.h = s * 2; e.w = s * (n * 0.62 + 1.4); }
      else if (e.t === 'l') { e.h = s * 1.6; e.w = s * n * 0.58; }
      else if (e.t === 'i') { e.w = s; e.h = s * 0.75; }
      else if (e.t === 'a') { e.w = s; e.h = 0.075; }
      else if (e.t === 'y' && (e.f & AUDIO)) { e.w = s * 0.5; e.h = s * 0.16; }
      else { e.w = s; e.h = s * 9 / 16; }
      delete e.s;
    }
    return e;
  });
  return { shape: SHAPES[shape] ? shape : 0, els, layout: Math.max(3, ver), lib: typeof libv === 'string' ? libv : '' };
}

/* ---------- Building overlay elements (editor and viewer) ---------- */
// A big play button over a video or audio item. `ctl` (viewer only): { toggle(), watch(cb) } where
// watch calls cb(playing, progress 0-1) whenever that changes. Without ctl it is just the picture.
const PLAY_SVG = '<svg viewBox="0 0 24 24"><path d="M7 4.5v15l12.5-7.5z"/></svg>';
function addTap(wrap, W, H, ctl, label) {
  const t = document.createElement('div');
  t.className = 'tap' + (ctl ? '' : ' passive');
  // Big: about two-thirds of the item's height (it's all tappable anyway). Audio bars: icon plus a label.
  const s = label ? Math.max(28, Math.min(H * 0.78, W * 0.3)) : Math.max(28, Math.min(H * 0.7, W * 0.6));
  t.style.fontSize = Math.min(H * 0.42, W * 0.1) + 'px';
  t.innerHTML = '<span class="tap-ic" style="width:' + s + 'px;height:' + s + 'px">' + PLAY_SVG + '</span>' +
    (label ? '<span class="tap-lb"></span>' : '') + '<span class="tap-bar"></span>';
  if (label) t.querySelector('.tap-lb').textContent = label[0];
  if (ctl) {
    t.onclick = ev => { ev.stopPropagation(); ev.preventDefault(); const u = wrap.querySelector('.unmute'); if (u) u.remove(); ctl.toggle(); };
    ctl.watch((playing, prog) => {
      t.classList.toggle('playing', !!playing && !label);
      if (label) t.querySelector('.tap-lb').textContent = playing ? label[1] : label[0];
      if (label) t.querySelector('.tap-ic').innerHTML = playing ? '<svg viewBox="0 0 24 24"><path d="M6 4.5h4.5v15H6zm7.5 0H18v15h-4.5z"/></svg>' : PLAY_SVG;
      if (prog != null) t.querySelector('.tap-bar').style.width = (prog * 100).toFixed(1) + '%';
    });
  }
  wrap.appendChild(t);
  return t;
}
// Play/pause control for a <video> or <audio> element. A tap while it plays silently turns the sound on.
function mediaCtl(m) {
  return {
    toggle() {
      if (!m.paused && m.muted) { m.muted = false; return; }
      if (m.paused) { m.muted = false; m.play().catch(() => {}); } else m.pause();
    },
    watch(cb) {
      const up = () => cb(!m.paused, m.duration ? m.currentTime / m.duration : null);
      ['play', 'pause', 'ended', 'timeupdate'].forEach(ev => m.addEventListener(ev, up));
    }
  };
}
// Files from Google Drive and OneDrive play inside their own player, which can't be controlled from
// here and whose buttons are tiny on a poster: a tap opens it full-screen instead.
function openSheet(kind, src, title) {
  let sh = $('#mediaSheet');
  if (!sh) {
    sh = document.createElement('div'); sh.id = 'mediaSheet';
    sh.innerHTML = '<div class="sheet-media"></div><button type="button">Close</button>';
    sh.querySelector('button').onclick = () => { sh.querySelector('.sheet-media').innerHTML = ''; sh.hidden = true; };
    document.body.appendChild(sh);
  }
  const box = sh.querySelector('.sheet-media'); box.innerHTML = '';
  let m;
  if (kind === 'video') { m = document.createElement('video'); m.controls = true; m.autoplay = true; m.playsInline = true; }
  else { m = document.createElement('iframe'); m.allow = 'autoplay; fullscreen'; m.allowFullscreen = true; }
  if (kind === 'video') mediaTrouble(m, (msg, code) => {
    mediaIssues.push({ t: Math.round(performance.now()), code, msg: msg.slice(0, 60), full: true });
    const d = document.createElement('p'); d.className = 'trouble'; d.textContent = msg; box.appendChild(d);
  });
  m.title = title; m.src = src; box.appendChild(m); sh.hidden = false;
  if (kind === 'video') m.play().catch(() => {});
}
// Big-button control that opens the item full-screen.
const sheetCtl = (kind, src, title) => ({ toggle() { openSheet(kind, src, title); }, watch() {} });
// How a video plays when tapped: on the poster, full-screen, or in a new tab.
// The video file itself, through the Drive API (needs DRIVE_API_KEY), or null.
const driveDirect = id => DRIVE_API_KEY ? 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) + '?alt=media&key=' + encodeURIComponent(DRIVE_API_KEY) : null;
const playMode = e => (e.f & OPEN) ? 'tab' : (e.f & FULL) ? 'full' : 'poster';
// When a video file won't play, say why on the item (instead of staying black) and offer the original
// link, which opens in the host's own player (OneDrive converts videos there, so that usually works).
// The reasons tell apart the usual causes: a network or account that blocks the host, a video format
// this phone can't show (e.g. iPhone "HEVC" videos on many Android phones and Windows PCs), or a link
// that doesn't give a video file.
// Why couldn't a file (3D model, sound, video) be loaded? Asks for its first few bytes and reads the
// answer. Google Drive explains refusals (e.g. the API key's website restriction).
async function whyFailed(url, kind) {
  let r;
  try { r = await fetch(url, { headers: { Range: 'bytes=0-15' } }); }
  catch (e) { return "Couldn't reach the " + kind + " file. The network may block the site it's on, or that site doesn't let other sites use its files."; }
  if (!r.ok) {
    let why = '';
    try { const j = await r.json(); why = (j.error && j.error.message) || ''; } catch (e) {}
    if (/googleapis\.com/.test(url)) {
      if (/referer|referrer/i.test(why) || r.status === 403 && /blocked/i.test(why))
        return "Google Drive refused: the API key's website setting doesn't match. In Google Cloud, set the key's website to https://" + location.host + "/* (Safari only tells Google the site, not the page).";
      if (r.status === 404) return "Google Drive can't find that file, or it isn't shared as \"Anyone with the link\".";
      return 'Google Drive refused (' + r.status + ')' + (why ? ': ' + why : '') + '. Check the file is shared as "Anyone with the link".';
    }
    return 'The ' + kind + ' file couldn\'t be loaded (the site answered ' + r.status + ').';
  }
  try {
    const b = new Uint8Array(await r.arrayBuffer());
    if (b[0] === 60) return 'The link gave a web page, not the ' + kind + ' file. Use a direct link to the file.';   // "<"
    if (kind === '3D model' && !(b[0] === 0x67 && b[1] === 0x6c && b[2] === 0x54 && b[3] === 0x46) && b[0] !== 123) return "That file isn't a .glb 3D model.";
  } catch (e) {}
  return kind === '3D model' ? "The file arrived, but this browser couldn't show it as a 3D model." : '';
}
function mediaTrouble(m, report) {
  m.addEventListener('error', async () => {
    // Browsers give the same error for "couldn't download" and "can't play this format", so try
    // reaching the address directly: if that fails too, it's the network (or a block on the site).
    let reached = null;
    try {
      const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 8000);
      await fetch(m.currentSrc || m.src, { mode: 'no-cors', signal: ac.signal, headers: { Range: 'bytes=0-1' } });
      clearTimeout(timer); ac.abort(); reached = true;
    } catch (e) { reached = false; }
    // OneDrive / SharePoint only hand a shared file to another site's page when the browser sends
    // Microsoft's cookie with it; private tabs, iPhones (Safari) and some settings block that.
    if (/sharepoint\.com|onedrive\.com|1drv\.ms/i.test(m.currentSrc || m.src)) {
      report("OneDrive won't send this video to this browser: it needs a Microsoft cookie that private tabs, iPhones and some settings block.", reached ? 'onedrive-cookie' : 'network');
      browserAdvice(true);
      return;
    }
    if (/googleapis\.com/.test(m.currentSrc || m.src)) { const w = await whyFailed(m.currentSrc || m.src, m.tagName === 'AUDIO' ? 'sound' : 'video'); if (w) { report(w, 'drive'); return; } }
    if (!reached) report("Couldn't reach the video: this network may block the site it's stored on (school Wi-Fi often blocks personal OneDrive). Try mobile data.", 'network');
    else report("The video downloads, but this phone can't play it: probably its format (videos from iPhones are often HEVC, which many Android phones and Windows PCs can't show), or the link gave a web page instead of the video.", 'format');
  });
  // Sound but no picture: the picture's format isn't supported on this phone.
  m.addEventListener('loadedmetadata', () => {
    if (m.tagName === 'VIDEO' && !m.videoWidth) report("This phone can play the sound but not the picture: the video's format (often iPhone HEVC) isn't supported here.", 'nopicture');
  });
}
const mediaIssues = [];   // for the test recorder
function showTrouble(wrap, msg, code, link, W, H) {
  mediaIssues.push({ t: Math.round(performance.now()), code, msg: msg.slice(0, 60) });
  wrap.querySelectorAll('.tap,.trouble').forEach(t => t.remove());
  const d = document.createElement(link ? 'a' : 'div');
  d.className = 'trouble';
  if (W && H) d.style.fontSize = Math.max(8, Math.min(H * 0.075, W * 0.045)) + 'px';   // fits the item (layer pixels)
  if (link) { d.href = link; d.target = '_blank'; d.rel = 'noopener'; }
  d.textContent = msg + (link ? ' Tap to open it in its own player.' : '');
  wrap.appendChild(d);
}
// A video or audio file: plays on the poster (big play button), or full-screen, or opens in a new tab.
function mediaFile(e, url, audio, live, W, H, wrap, after) {
  const how = playMode(e);
  const m = document.createElement(audio ? 'audio' : 'video');
  m.src = url; m.playsInline = true; m.preload = 'metadata';
  if (e.f & LOOP) m.loop = true;
  let el = m;
  if (audio) { el = document.createElement('div'); el.className = 'audio-card'; m.style.display = 'none'; el.appendChild(m); }
  if (live) mediaTrouble(m, (msg, code) => showTrouble(wrap, msg, code, e.url, W, H));
  if (how === 'poster') {
    if (live && (e.f & AUTO)) m.dataset.auto = '1';
    after.push(() => addTap(wrap, W, H, live ? mediaCtl(m) : null, audio ? ['Play', 'Pause'] : null));
  } else {
    const ctl = !live ? null : how === 'tab' ? { toggle() { window.open(url, '_blank', 'noopener'); }, watch() {} }
                                             : sheetCtl(audio ? 'video' : 'video', url, audio ? 'Audio' : 'Video');
    after.push(() => addTap(wrap, W, H, ctl, audio ? ['Play', 'Play'] : null));
  }
  return el;
}
// Biggest font size (layer pixels) at which the text, wrapped at word breaks, fits the box.
const fitCanvas = document.createElement('canvas').getContext('2d');
function fitText(text, W, H) {
  const paras = String(text || '').split('\n');
  const fits = fs => {
    fitCanvas.font = `700 ${fs}px "Atkinson Hyperlegible", system-ui, sans-serif`;
    const maxW = W * 0.94; let lines = 0;
    for (const p of paras) {
      const words = p.split(/\s+/).filter(Boolean);
      if (!words.length) { lines++; continue; }
      let line = '';
      for (const w of words) {
        if (fitCanvas.measureText(w).width > maxW) return false;   // a single word too wide
        const t = line ? line + ' ' + w : w;
        if (fitCanvas.measureText(t).width > maxW) { lines++; line = w; } else line = t;
      }
      lines++;
    }
    return lines * fs * 1.18 <= H * 0.94;
  };
  let lo = 4, hi = Math.max(4, H);
  for (let k = 0; k < 14; k++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
  return lo;
}
function makeEl(e, live) {
  const wrap = document.createElement('div');
  wrap.className = 'ar-el';
  Object.assign(wrap.style, { left: e.x * UNIT + 'px', top: e.y * UNIT + 'px', width: e.w * UNIT + 'px', height: e.h * UNIT + 'px' });
  if (e.r) wrap.style.transform = `rotate(${e.r}deg)`;   // turned about its centre
  const H = e.h * UNIT, W = e.w * UNIT;
  const placeholder = text => { const d = document.createElement('div'); d.className = 'ph'; d.textContent = text; d.style.fontSize = Math.min(H * 0.18, W * 0.07, 40) + 'px'; return d; };
  let el;
  const after = [];   // things to add on top once the item itself is in place (big play buttons)
  if (e.t === 't') {
    el = document.createElement('div');
    const look = (e.f || 0) & LOOK;
    el.className = 'el-text' + (look === 256 ? ' panel-light' : look === 512 ? ' panel-dark' : look === 768 ? ' plain-light' : ' plain-dark');
    el.textContent = e.txt || 'Your text';
    const panel = look === 256 || look === 512;   // panels have padding
    el.style.fontSize = fitText(e.txt || 'Your text', W * (panel ? 0.86 : 1), H * (panel ? 0.88 : 1)) + 'px';
  } else if (e.t === 'b') {
    el = document.createElement('button');
    el.className = 'el-btn';
    el.style.fontSize = H * 0.45 + 'px';
    if (e.f & SOUND) {
      // Plays a sound: tap to play, tap again to stop. The sign in front shows which.
      const show = playing => { el.textContent = (playing ? '⏸ ' : '▶ ') + (e.txt || 'Play'); el.classList.toggle('on', playing); };
      show(false);
      if (live && e.url) {
        let snd = null;
        el.onclick = ev => {
          ev.stopPropagation();
          if (!snd) { snd = new Audio(fileSrc(e.url)); snd.addEventListener('ended', () => show(false)); snd.addEventListener('pause', () => show(false)); snd.addEventListener('play', () => show(true)); }
          if (snd.paused) { snd.currentTime = snd.ended ? 0 : snd.currentTime; snd.play().catch(() => {}); } else snd.pause();
        };
      }
    } else {
      el.textContent = e.txt || 'Button';
      if (live && e.url) el.onclick = () => window.open(e.url, '_blank', 'noopener');
    }
  } else if (e.t === 'l') {
    el = document.createElement('a');
    el.className = 'el-link';
    el.textContent = e.txt || e.url || 'Link';
    el.href = e.url || '#';
    el.target = '_blank'; el.rel = 'noopener';
    el.style.fontSize = H * 0.6 + 'px';
  } else if (e.t === 'i') {
    if (!e.url) el = placeholder('Image: add its address');
    else { el = document.createElement('img'); el.src = e.url; el.alt = ''; }
  } else if (e.t === 'm') {
    const stand = !!(e.f & STAND);
    if (!e.url) el = placeholder('3D model: add its address');
    else if (isZipModel(e) && !live) el = placeholder(e.build ? 'Tinkercad model: builds itself' : 'Tinkercad model');   // <model-viewer> can't open zips: see it in the 3D view
    else if (stand && live) {
      // Stands up on the poster: drawn in 3D over the camera picture (see 32-stand3d). Here: just its
      // footprint, which can be tapped to explore the model full-screen.
      el = document.createElement('div'); el.className = 'el-stand';
      wrap.dataset.mid = scene.indexOf(e);
    } else {
      // In a box on the poster (or, in the editor, a stand-up model seen from straight above, as the
      // camera sees it when the poster is face-on). A tap opens it full-screen to turn and zoom.
      el = document.createElement('model-viewer');
      // If the 3D viewer can't run here, or the model can't be loaded, say so on the item.
      const fail = msg => { if (live) showTrouble(wrap, msg, '3d', null, W, H); };
      ensureModelViewer().catch(() => fail("This browser couldn't start the 3D viewer. Updating the phone's software may help."));
      el.className = 'el-model';
      el.setAttribute('src', fileSrc(e.url));
      el.setAttribute('orientation', orientOf(e));
      el.setAttribute('camera-orbit', stand ? '0deg 0deg auto' : orbitOf(e));
      el.setAttribute('interaction-prompt', 'none');
      el.setAttribute('loading', 'eager');
      el.setAttribute('shadow-intensity', '0.8');
      el.setAttribute('environment-image', 'neutral');
      if (e.f & AUTO) { el.dataset.spin = '1'; if (!live) el.setAttribute('auto-rotate', ''); el.setAttribute('auto-rotate-delay', '0'); el.setAttribute('rotation-per-second', '20deg'); }
      el.addEventListener('error', () => { el.dataset.failed = '1'; whyFailed(fileSrc(e.url), '3D model').then(w => fail(w || "This 3D model couldn't be loaded.")); });
    }
    if (e.url) {
      const badge = document.createElement('div');
      badge.className = 'm-badge'; badge.style.fontSize = Math.max(10, Math.min(H * 0.07, W * 0.06)) + 'px';
      badge.innerHTML = '<svg aria-hidden="true"><use href="#i-m"/></svg>' + (live ? (isZipModel(e) ? (e.build ? 'Tap to build it again' : '3D') : 'Tap to explore') : stand ? '3D · stands up' : '3D');
      after.push(() => wrap.appendChild(badge));
      if (live) { wrap.classList.add('tappable'); wrap.onclick = ev => { ev.stopPropagation(); openModelSheet(e); }; }
    }
  } else if (e.t === 'y') {
    const id = ytId(e.url), how = playMode(e);
    const thumb = () => { const d = document.createElement('div'); d.className = 'yt'; d.style.backgroundImage = `url(https://img.youtube.com/vi/${id}/hqdefault.jpg)`; d.style.fontSize = Math.min(H, W) * 0.08 + 'px'; return d; };
    if (!id) el = placeholder('YouTube: paste a link');
    else if (how === 'tab') {
      el = document.createElement('a');
      el.href = 'https://www.youtube.com/watch?v=' + id;
      el.target = '_blank'; el.rel = 'noopener';
      const t = thumb(); t.style.width = t.style.height = '100%'; el.appendChild(t); el.style.display = 'block';
      after.push(() => addTap(wrap, W, H));
    } else if (how === 'full') {
      el = thumb();
      const src = 'https://www.youtube.com/embed/' + id + '?autoplay=1&playsinline=1&rel=0';
      after.push(() => addTap(wrap, W, H, live ? sheetCtl('iframe', src, 'YouTube video') : null));
    } else if (e.f & AUDIO) {
      el = document.createElement('button');
      el.className = 'el-btn';
      el.textContent = '▶ Play audio';
      el.style.fontSize = H * 0.42 + 'px';
      if (live) ytQueue.push({ btn: el, wrap, id, hidden: true, auto: !!(e.f & AUTO) });
    } else {
      el = thumb();
      if (live) {
        const entry = { div: el, wrap, id, w: W, h: H, auto: !!(e.f & AUTO) };
        ytQueue.push(entry);
        after.push(() => addTap(wrap, W, H, {
          toggle() {
            const p = entry.player; if (!entry.ready) return;
            const st = p.getPlayerState();
            if (st === 1 || st === 3) { if (p.isMuted()) p.unMute(); else p.pauseVideo(); }
            else { p.unMute(); p.playVideo(); }
          },
          watch(cb) { entry.onPlaying = cb; }
        }));
      } else after.push(() => addTap(wrap, W, H));
    }
  } else if (e.t === 'v' || e.t === 'a') {
    if (!e.url) el = placeholder(e.t === 'v' ? 'Video: add its address' : 'Audio: add its address');
    else el = mediaFile(e, fileSrc(e.url), e.t === 'a', live, W, H, wrap, after);
  } else if (e.t === 'o') {
    const od = oneDriveSource(e.url), how = playMode(e);
    if (!od) el = placeholder('OneDrive: paste a link');
    else if (how === 'tab' || !live) {
      el = document.createElement('a');
      el.className = 'drive od';
      el.href = e.url; el.target = '_blank'; el.rel = 'noopener';
      el.style.fontSize = Math.min(H * 0.12, W * 0.06) + 'px';
      el.textContent = how === 'tab' ? 'Open in OneDrive' : 'OneDrive video';
      if (how !== 'tab' || !live) after.push(() => addTap(wrap, W, H));
    } else if (od.kind === 'file') el = mediaFile(e, od.src, false, live, W, H, wrap, after);
    else if (how === 'full') {
      el = document.createElement('div');
      el.className = 'drive od';
      el.style.fontSize = Math.min(H * 0.1, W * 0.05) + 'px';
      el.textContent = 'OneDrive video';
      after.push(() => addTap(wrap, W, H, sheetCtl('iframe', od.src, 'OneDrive video')));
    } else {
      // On the poster, in OneDrive's own player (its own play button; heavy on some phones).
      el = document.createElement('iframe');
      el.src = od.src; el.allow = 'autoplay; fullscreen'; el.title = 'OneDrive video';
    }
  } else if (e.t === 'g') {
    const id = driveId(e.url), how = playMode(e);
    const src = 'https://drive.google.com/file/d/' + id + '/preview';
    if (!id) el = placeholder('Google Drive: paste a share link');
    else if (how === 'poster' && live && !driveDirect(id)) {
      // On the poster in Google's own player (its own play button; can't start by itself).
      el = document.createElement('iframe');
      el.src = src; el.allow = 'autoplay; fullscreen'; el.title = 'Google Drive file';
    } else if (how === 'poster' && live) {
      // On the poster: the file itself in a plain video player (light, big play button, can start by
      // itself and loop). If Google won't send it, fall back to Google's own player.
      el = mediaFile(e, driveDirect(id), false, live, W, H, wrap, after);
      const v = el;
      v.addEventListener('error', () => {
        const f = document.createElement('iframe');
        f.src = src; f.allow = 'autoplay; fullscreen'; f.title = 'Google Drive file';
        Object.assign(f.style, { width: '100%', height: '100%' });
        wrap.querySelectorAll('.tap').forEach(t => t.remove());
        v.replaceWith(f);
      }, { once: true });
    } else if (how === 'tab') {
      el = document.createElement('a');
      el.className = 'drive';
      el.href = 'https://drive.google.com/file/d/' + id + '/view';
      el.target = '_blank'; el.rel = 'noopener';
      el.style.backgroundImage = `url(https://drive.google.com/thumbnail?id=${id}&sz=w800)`;
      el.style.backgroundColor = '#202124';
      after.push(() => addTap(wrap, W, H));
    } else {
      // A still picture with a big play button; tapping opens the Drive player full-screen.
      el = document.createElement('div');
      el.className = 'drive';
      el.style.backgroundImage = `url(https://drive.google.com/thumbnail?id=${id}&sz=w800)`;
      el.style.backgroundColor = '#202124';
      after.push(() => addTap(wrap, W, H, live ? sheetCtl('iframe', src, 'Google Drive file') : null));
    }
  }
  wrap.appendChild(el);
  after.forEach(f => f());
  return wrap;
}


// Full-screen 3D: drag to turn, pinch to zoom, two fingers to move.
function openModelSheet(e) {
  // A Tinkercad zip can't be opened full-screen (<model-viewer> reads glTF only): a tap builds it again instead.
  if (isZipModel(e)) { if (typeof viewStage !== 'undefined' && viewStage) viewStage.replay(e); return; }
  let sh = $('#modelSheet');
  if (!sh) {
    sh = document.createElement('div'); sh.id = 'modelSheet'; sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-label', '3D model');
    sh.innerHTML = '<div class="ms-stage"></div><p class="ms-hint">Drag to turn · Pinch to zoom · Two fingers to move</p>' +
      '<div class="ms-bar"><button type="button" data-ms="reset">Reset view</button><button type="button" data-ms="close" class="primary">Close</button></div>';
    sh.querySelector('[data-ms=close]').onclick = () => { sh.querySelector('.ms-stage').innerHTML = ''; sh.hidden = true; };
    document.body.appendChild(sh);
  }
  const stage = sh.querySelector('.ms-stage'); stage.innerHTML = '<p class="ms-wait">Loading the 3D model…</p>';
  sh.hidden = false;
  ensureModelViewer().then(() => {
    if (sh.hidden) return;
    const mv = document.createElement('model-viewer');
    const set = { src: fileSrc(e.url), alt: '3D model', orientation: orientOf(e), 'camera-orbit': orbitOf(e), 'camera-controls': '', 'touch-action': 'none',
      'interaction-prompt': 'auto', 'shadow-intensity': '1', 'environment-image': 'neutral', 'auto-rotate': '', 'auto-rotate-delay': '1500',
      'min-camera-orbit': 'auto auto 5%', 'max-camera-orbit': 'auto auto 300%' };
    for (const k in set) mv.setAttribute(k, set[k]);
    const bar = document.createElement('div'); bar.slot = 'progress-bar'; bar.className = 'ms-progress'; mv.appendChild(bar);
    mv.addEventListener('progress', ev => { bar.style.width = (ev.detail.totalProgress * 100) + '%'; bar.style.opacity = ev.detail.totalProgress >= 1 ? 0 : 1; });
    mv.addEventListener('error', () => {
      stage.innerHTML = '<p class="ms-wait">This 3D model couldn\'t be loaded. Finding out why…</p>';
      whyFailed(fileSrc(e.url), '3D model').then(w => { const pEl = stage.querySelector('.ms-wait'); if (pEl) pEl.textContent = w || "This 3D model couldn't be loaded."; });
    });
    stage.innerHTML = ''; stage.appendChild(mv);
    sh.querySelector('[data-ms=reset]').onclick = () => { mv.cameraOrbit = orbitOf(e); mv.cameraTarget = 'auto auto auto'; mv.fieldOfView = 'auto'; mv.jumpCameraToGoal(); };
  }, () => { stage.innerHTML = '<p class="ms-wait">The 3D viewer couldn\'t be loaded. Check the internet connection.</p>'; });
}
/* ---------- Poster image (kept on this device only) ---------- */
const poster = { img: null, scale: 1, ox: 0, oy: 0 };
function posterRect(g) {
  const iw = poster.img.naturalWidth, ih = poster.img.naturalHeight;
  const base = Math.max(g.A.w / iw, g.A.h / ih);
  const s = base * poster.scale, w = iw * s, h = ih * s;
  return { x: g.A.x + (g.A.w - w) / 2 + poster.ox, y: g.A.y + (g.A.h - h) / 2 + poster.oy, w, h };
}
function savePosterLocal() {
  try {
    if (!poster.img) { localStorage.removeItem('arPoster'); return; }
    const c = document.createElement('canvas'), k = Math.min(1, 1400 / Math.max(poster.img.naturalWidth, poster.img.naturalHeight));
    c.width = Math.round(poster.img.naturalWidth * k); c.height = Math.round(poster.img.naturalHeight * k);
    c.getContext('2d').drawImage(poster.img, 0, 0, c.width, c.height);
    localStorage.setItem('arPoster', JSON.stringify({ src: c.toDataURL('image/jpeg', 0.85), scale: poster.scale, ox: poster.ox, oy: poster.oy }));
  } catch (e) {}
}
function loadPosterLocal() {
  try {
    const d = JSON.parse(localStorage.getItem('arPoster') || 'null');
    if (!d) return;
    const img = new Image();
    img.onload = () => { poster.img = img; Object.assign(poster, { scale: d.scale, ox: d.ox, oy: d.oy }); $('#posterScale').value = d.scale; posterUi(); drawPreviewPoster(); };
    img.src = d.src;
  } catch (e) {}
}

/* ---------- Drawing the printable poster ---------- */
let qrObj = null;
function buildQR(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr;
}
// Draws the poster (white edge, artwork, black frame, QR) at pxW pixels wide.
// opts.seeThrough: leave the artwork area transparent (frame-only download).
function drawPoster(canvas, pxW, opts = {}) {
  const g = geo();
  const k = pxW / (1 + 2 * g.M);
  canvas.width = Math.round(pxW); canvas.height = Math.round((g.Hf + 2 * g.M) * k);
  const ctx = canvas.getContext('2d');
  const X = u => (u + g.M) * k, Y = v => (v + g.M) * k;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (opts.seeThrough) ctx.clearRect(X(g.A.x), Y(g.A.y), g.A.w * k, g.A.h * k);
  else if (poster.img) {
    ctx.save(); ctx.beginPath(); ctx.rect(X(g.A.x), Y(g.A.y), g.A.w * k, g.A.h * k); ctx.clip();
    const p = posterRect(g);
    ctx.drawImage(poster.img, X(p.x), Y(p.y), p.w * k, p.h * k);
    ctx.restore();
  } else if (opts.preview) {
    ctx.fillStyle = '#f3f4f0'; ctx.fillRect(X(g.A.x), Y(g.A.y), g.A.w * k, g.A.h * k);
    ctx.fillStyle = '#9aa09a'; ctx.font = `700 ${Math.round(k * 0.045)}px "Atkinson Hyperlegible", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('Your poster image goes here', X(0.5), Y(g.Hf / 2));
  }
  // Frame: top, right, bottom (starts after the QR corner), left (stops before it).
  ctx.fillStyle = '#000';
  ctx.fillRect(X(0), Y(0), k, g.T * k);
  ctx.fillRect(X(1 - g.T), Y(0), g.T * k, g.Hf * k);
  ctx.fillRect(X(g.C), Y(g.Hf - g.T), (1 - g.C) * k, g.T * k);
  ctx.fillRect(X(0), Y(0), g.T * k, (g.Hf - g.C) * k);
  ctx.fillStyle = '#fff'; ctx.fillRect(X(0), Y(g.Hf - g.C), g.C * k, g.C * k);
  if (g.out) ctx.fillRect(X(g.qr.x - g.qr.gap.l), Y(g.qr.y - g.qr.gap.t), (g.qr.s + g.qr.gap.l + g.qr.gap.r) * k, (g.qr.s + g.qr.gap.t + g.qr.gap.b) * k);
  const qx = X(g.qr.x), qy = Y(g.qr.y), qs = g.qr.s * k;
  if (qrObj) {
    const n = qrObj.getModuleCount(), cell = qs / n;
    ctx.fillStyle = '#000';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      if (!qrObj.isDark(r, c)) continue;
      const x0 = Math.round(qx + c * cell), x1 = Math.round(qx + (c + 1) * cell);
      const y0 = Math.round(qy + r * cell), y1 = Math.round(qy + (r + 1) * cell);
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    }
  } else {
    ctx.fillStyle = '#e4e4e0'; ctx.fillRect(qx, qy, qs, qs);
    ctx.fillStyle = '#777'; ctx.font = `700 ${Math.round(qs / 6)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('QR', qx + qs / 2, qy + qs / 2);
  }
  return k;
}

/* ---------- Files kept in this site's own GitHub repository ----------
   Sound files put in the repository's resources/audio/ folder (and any folders inside it) are listed
   automatically in the editor, so they can be picked instead of typing an address. The repository is
   worked out from the GitHub Pages address (https://OWNER.github.io/REPO/...), and its file list comes
   from GitHub's public API (one request, remembered for 10 minutes; GitHub allows 60 an hour). Picked
   files are stored as a short address relative to the site (resources/audio/...). */
const SITE_REPO = (() => {
  const h = location.hostname;
  if (!/\.github\.io$/i.test(h)) return null;   // e.g. testing on this computer: no list, type addresses instead
  const seg = location.pathname.split('/').filter(Boolean)[0];
  return { owner: h.split('.')[0], repo: seg && !/\.html?$/i.test(seg) ? seg : h };
})();
let siteTree = null;
function siteFiles(folder, extRe, fresh) {
  if (!SITE_REPO) return Promise.resolve(null);
  const key = 'arTree:' + SITE_REPO.owner + '/' + SITE_REPO.repo;
  if (fresh) { siteTree = null; try { sessionStorage.removeItem(key); } catch (e) {} }
  if (!siteTree) siteTree = (async () => {
    try { const c = JSON.parse(sessionStorage.getItem(key) || 'null'); if (c && Date.now() - c.t < 600000) return c.paths; } catch (e) {}
    const r = await fetch(`https://api.github.com/repos/${SITE_REPO.owner}/${SITE_REPO.repo}/git/trees/HEAD?recursive=1`);
    if (!r.ok) throw new Error(r.status === 403 ? 'GitHub is busy (too many requests). Try again in a while.' : "Couldn't read the site's files (" + r.status + ').');
    const paths = (await r.json()).tree.filter(n => n.type === 'blob').map(n => n.path);
    try { sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), paths })); } catch (e) {}
    return paths;
  })();
  const p = siteTree;
  p.catch(() => { if (siteTree === p) siteTree = null; });   // try again next time
  return p.then(paths => paths.filter(x => x.startsWith(folder) && extRe.test(x))
    .map(path => { const rest = path.slice(folder.length), i = rest.lastIndexOf('/'); return { path, name: rest.slice(i + 1), group: i > 0 ? rest.slice(0, i) : '' }; })
    .sort((a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name)));
}
const AUDIO_DIR = 'resources/audio/', AUDIO_EXT = /\.(mp3|m4a|aac|wav|ogg|oga|opus|webm|flac)$/i;
const MODEL_DIR = 'resources/models/', MODEL_EXT = /\.(glb|gltf)$/i;
const prettyName = n => n.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');

/* ---------- Class link library ----------
   A Google Sheet (or a CSV / text file) listing a class's content by number, so a poster's item can say
   "#3" instead of a long address or a long piece of text. Each sheet is one curated set. A teacher makes
   it once; pupils choose from it in the editor, and the viewer looks the numbers up when the poster opens.
   Same idea and the same sheet layout as the AR Panorama tool's class link library, plus a "text" type.

   The sheet: Number | Type | Name | Link (a heading row is read and skipped; without one, that order).
     Type: image, video, sound, 3D, link, document or text (a capital first letter is fine), or empty.
       video -> YouTube, Google Drive, OneDrive or video-file item, worked out from the link.
       link / document -> a Button that opens it.  text -> a Text item; the Link cell holds the words.
       Empty -> worked out from the link (offered on every kind of item but Text).
   Shared as "Anyone with the link can view". Publishing to the web also works.

   In a scene: the library (a Sheet id `<id>[.<gid>]`, a published sheet `e:<id>[.<gid>]`, or a file's
   address) is the 4th value of the packed array, only when an item uses it. An item that uses it has the
   LIBREF flag and "#3" (or "#Name") in place of its address (or its text, for Text items).
   Reading: gviz CSV (no key needed), then the Drive API export; the last copy read is kept in this
   browser (localStorage arLib:<value>) for when the sheet can't be reached. */
const LIBREF = 4096;
const Library = (() => {
  const CACHE = 'arLib:';
  const siteBase = () => location.origin + location.pathname.replace(/[^\/]*$/, '');
  const onThisSite = (owner, repo) => !!SITE_REPO && SITE_REPO.owner.toLowerCase() === owner.toLowerCase() && SITE_REPO.repo.toLowerCase() === repo.toLowerCase();
  // What to keep in the scene for whatever the teacher pasted (a Sheets address, an id, or a file's address)
  function idFrom(input) {
    const s = String(input || '').trim();
    if (!s) return '';
    let m = s.match(/docs\.google\.com\/spreadsheets\/d\/e\/([\w-]{20,})/);
    const gid = (s.match(/[#&?]gid=(\d+)/) || [])[1];
    if (m) return 'e:' + m[1] + (gid && gid !== '0' ? '.' + gid : '');
    m = s.match(/docs\.google\.com\/spreadsheets\/d\/([\w-]{20,})/);
    if (m) return m[1] + (gid && gid !== '0' ? '.' + gid : '');
    if (/^(e:)?[\w-]{25,}(\.\d+)?$/.test(s)) return s;        // already an id
    // A GitHub page for a file is a web page about it, which browsers can't read: use the file itself.
    // A file in this site's own repository becomes its short address (resources/links/class.csv).
    m = s.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)\/(?:blob|raw)\/([^\/]+)\/([^?#]+)/i);
    if (m) return onThisSite(m[1], m[2]) ? m[4] : 'https://raw.githubusercontent.com/' + m[1] + '/' + m[2] + '/' + m[3] + '/' + m[4];
    m = s.match(/^https?:\/\/raw\.githubusercontent\.com\/([\w.-]+)\/([\w.-]+)\/(?:refs\/heads\/)?([^\/]+)\/([^?#]+)/i);
    if (m && onThisSite(m[1], m[2])) return m[4];
    if (location.protocol.startsWith('http') && s.startsWith(siteBase())) return s.slice(siteBase().length);
    return s;
  }
  const isSheet = v => /^(e:)?[\w-]{25,}(\.\d+)?$/.test(v);
  function sources(value) {
    if (!isSheet(value)) return [new URL(value, location.href).href];
    const pub = value.startsWith('e:'), [id, gid] = value.replace(/^e:/, '').split('.');
    if (pub) return ['https://docs.google.com/spreadsheets/d/e/' + id + '/pub?output=csv' + (gid ? '&gid=' + gid : '')];
    const list = ['https://docs.google.com/spreadsheets/d/' + id + '/gviz/tq?tqx=out:csv' + (gid ? '&gid=' + gid : '')];
    if (DRIVE_API_KEY && !gid) list.push('https://www.googleapis.com/drive/v3/files/' + id + '/export?mimeType=text%2Fcsv&key=' + encodeURIComponent(DRIVE_API_KEY));
    return list;
  }
  function sheetUrl(value) {
    if (!isSheet(value)) return new URL(value, location.href).href;
    const pub = value.startsWith('e:'), [id, gid] = value.replace(/^e:/, '').split('.');
    return pub ? 'https://docs.google.com/spreadsheets/d/e/' + id + '/pubhtml' : 'https://docs.google.com/spreadsheets/d/' + id + '/edit' + (gid ? '#gid=' + gid : '');
  }

  // ---- reading the rows (CSV or tab-separated; quoted cells may hold commas and new lines)
  function parseCsv(text) {
    const rows = []; let row = [], cell = '', q = false;
    text = String(text).replace(/^\uFEFF/, '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === ',' || c === '\t') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }
  const looksLikeLink = c => /^(https?:\/\/|www\.)/i.test(c) ||
    /^((drive|docs)\.google\.com|youtu\.be|(m\.)?youtube\.com|(www\.)?dropbox\.com|1drv\.ms|onedrive\.live\.com|[\w-]+\.sharepoint\.com)\//i.test(c) ||
    /^<iframe\s/i.test(c) ||                                                // a OneDrive embed code
    /^[\w.\/-]+\.[a-z0-9]{2,5}([?#].*)?$/i.test(c) && /\//.test(c) ||       // a file in this site (resources/models/x.glb)
    /^[\w.-][\w .\/-]*\/[\w .-]*\.[a-z0-9]{2,5}$/i.test(c);                 // …with spaces in its name
  const TYPES = [['image', 'image'], ['video', 'video'], ['sound', 'sound'], ['3D', 'model'], ['link', 'link'], ['document', 'doc'], ['text', 'text']];
  const TYPE_LIST = TYPES.map(t => t[0]);
  function typeFrom(word) {
    const w = String(word || '').trim();
    if (!w) return '';
    const hit = TYPES.find(([t]) => w === t || w === t.charAt(0).toUpperCase() + t.slice(1) || (t === '3D' && w === '3d'));
    return hit ? hit[1] : null;
  }
  const ORDER = ['num', 'type', 'name', 'link'];
  const HEAD = { num: /^(number|no\.?|#)$/i, type: /^type\b/i, name: /^name$/i, link: /^link\b/i };
  const HEADING = 'Number\tType (' + TYPE_LIST.join(', ') + ')\tName\tLink or text';
  // The kind of poster item a link makes, from the link alone
  function guessItem(link) {
    const u = String(link || '').trim(), path = u.split(/[?#]/)[0];
    if (ytId(u) && /youtu/i.test(u)) return 'y';
    if (/^<iframe/i.test(u) || /1drv\.ms|onedrive\.live\.com|sharepoint\.com|microsoftstream\.com/i.test(u)) return 'o';
    if (/\.(png|jpe?g|gif|webp|avif|svg)$/i.test(path) || /picsum\.photos/i.test(u)) return 'i';
    if (AUDIO_EXT.test(path) && !/\.webm$/i.test(path)) return 'a';
    if (MODEL_EXT.test(path)) return 'm';
    if (/\.(mp4|webm|mov|m4v|ogv)$/i.test(path)) return 'v';
    if (/drive\.google\.com\/file/i.test(u)) return 'g';
    return 'b';
  }
  // The poster item a library row makes: '' when it can't make one
  function itemFor(en) {
    const link = en.link;
    switch (en.type) {
      case 'text': return 't';
      case 'image': return 'i';
      case 'sound': return 'a';
      case 'model': return 'm';
      case 'link': case 'doc': return 'b';
      case 'video': { const g = guessItem(link); return 'ygov'.includes(g) ? g : /drive\.google\.com|docs\.google\.com/i.test(link) ? 'g' : 'v'; }
      default: return guessItem(link);
    }
  }
  /** @returns {{num, name, link, type, typeWord, item, row}[]} type: '' (none given), one of TYPES' values, or 'unknown' */
  function entriesFrom(text) {
    const rows = parseCsv(text), out = [];
    let cols = { num: 0, type: 1, name: 2, link: 3 };
    rows.forEach((r, i) => {
      const raw = r.map(c => String(c || '').trim());
      const m = {};
      raw.forEach((c, k) => ORDER.forEach(key => { if (m[key] == null && HEAD[key].test(c)) m[key] = k; }));
      // a heading row: a Link heading and at least one other, and nothing that looks like a link
      if (m.link != null && Object.keys(m).length >= 2 && !raw.some(looksLikeLink)) { cols = Object.assign({}, cols, m); return; }
      const typeWord = raw[cols.type] || '', t = typeFrom(typeWord);
      let link = raw[cols.link] || '';
      if (t === 'text') { if (!link) return; }                            // the words themselves
      else {
        if (!looksLikeLink(link)) link = raw.find(looksLikeLink) || '';    // (a row laid out differently)
        if (!link) return;                                                  // a note, or an empty row
        if (/^<iframe/i.test(link)) link = cleanOneDrive(link);
        else if (!/^https?:\/\//i.test(link) && /^(www\.|(drive|docs)\.google\.com|youtu|m\.youtube|1drv|onedrive|[\w-]+\.sharepoint)/i.test(link)) link = 'https://' + link;
      }
      const numCell = raw[cols.num] || '';
      const name = raw[cols.name] && raw[cols.name] !== link ? raw[cols.name] : '';
      const en = { num: /^#?\d{1,4}$/.test(numCell) ? numCell.replace(/^#/, '') : '', name, link,
        type: t === null ? 'unknown' : t, typeWord, row: i + 1 };
      en.item = itemFor(en);
      out.push(en);
    });
    return out;
  }

  // ---- loading (a copy is kept in this browser, used when the sheet can't be reached)
  const loads = new Map();
  function load(value, fresh) {
    value = idFrom(value);
    if (!value) return Promise.reject(new Error('No class link library given.'));
    if (fresh) loads.delete(value);
    if (!loads.has(value)) {
      loads.set(value, (async () => {
        let lastErr = null;
        for (const url of sources(value)) {
          try {
            const r = await fetch(url, { cache: 'no-store' });
            if (!r.ok) { lastErr = new Error(r.status === 404 ? 'not found' : 'error ' + r.status); continue; }
            const text = await r.text();
            if (/^\s*</.test(text)) { lastErr = new Error('not shared'); continue; }   // a sign-in page, not the sheet
            const entries = entriesFrom(text);
            try { localStorage.setItem(CACHE + value, JSON.stringify({ t: Date.now(), entries })); } catch (e) {}
            return { value, entries, fromCopy: false };
          } catch (e) { lastErr = e; }
        }
        try {
          const kept = JSON.parse(localStorage.getItem(CACHE + value) || 'null');
          if (kept && kept.entries) return { value, entries: kept.entries, fromCopy: true };
        } catch (e) {}
        loads.delete(value);
        throw new Error(lastErr && /not shared|401|403/.test(lastErr.message)
          ? 'The class link library couldn’t be opened. Share the Google Sheet as “Anyone with the link” (Viewer).'
          : 'The class link library couldn’t be loaded' + (lastErr ? ' (' + lastErr.message + ')' : '') + '. Check the Sheet is shared as “Anyone with the link”.');
      })());
    }
    return loads.get(value);
  }

  // ---- references: "#3" (by number) or "#Candle video" (by name, when the sheet has no numbers)
  const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  function find(entries, ref) {
    const r = String(ref || '').trim().replace(/^#/, '');
    if (!r || !entries) return null;
    return entries.find(e => e.num && e.num === r) || entries.find(e => norm(e.name) === norm(r)) || null;
  }
  const refFor = en => '#' + (en.num || en.name);
  const title = en => (en.num ? en.num + '. ' : '') + (en.name || (en.type === 'text' ? en.link.split('\n')[0].slice(0, 40) : en.link));
  // What pupils see in the editor: just the name (the number only when two rows share a name, or there's no name)
  const label = (en, entries) => {
    if (!en.name) return title(en);
    const twin = entries && entries.some(o => o !== en && norm(o.name) === norm(en.name));
    return twin && en.num ? en.name + ' (#' + en.num + ')' : en.name;
  };
  /** Fill in items' addresses (or text) from their references. Returns the references that weren't found. */
  function resolve(els, entries) {
    const missing = [];
    for (const e of els) {
      if (!e.ref) continue;
      const en = find(entries, e.ref);
      if (!en) { missing.push(e.ref); continue; }
      if (e.t === 't') e.txt = en.link;
      else e.url = en.link;
      e.libName = en.name;
    }
    return missing;
  }
  return { TYPE_LIST, HEADING, idFrom, sheetUrl, entriesFrom, load, find, refFor, title, label, resolve, itemFor, guessItem };
})();
// The editor's library: { value, entries, fromCopy } once loaded, and the value being used.
let lib = null, libValue = '';
// Unpack a scene and fill in anything it takes from a class link library.
// `missing`: references the library didn't have (or all of them, when it couldn't be loaded).
async function openScene(str) {
  const u = await unpack(str);
  u.missing = [];
  if (u.lib && u.els.some(e => e.ref)) {
    try { const L = await Library.load(u.lib); u.libData = L; u.missing = Library.resolve(u.els, L.entries); }
    catch (err) { u.libError = err.message; u.missing = u.els.filter(e => e.ref).map(e => e.ref); }
  }
  return u;
}
// What the viewer says when some of a poster's things couldn't be found in its library.
function libNote(u) {
  const n = u.missing.length;
  if (u.libError) return (n === 1 ? 'One thing' : n + ' things') + ' on this poster come from a class link library that couldn’t be loaded (check the Google Sheet is shared as “Anyone with the link”).';
  return (n === 1 ? 'One thing' : n + ' things') + ' on this poster ' + (n === 1 ? 'isn’t' : 'aren’t') + ' in its class link library any more (' + u.missing.slice(0, 4).join(', ') + ').';
}
// The viewer can only show items it has an address (or text) for.
const viewable = els => els.filter(e => !e.ref || (e.t === 't' ? e.txt : e.url));

/* ---------- 3D models ----------
   Shown with Google's <model-viewer> (free, open source): touch to turn, pinch to zoom, two fingers to
   move.
   It's big (about 1 MB), so it is only downloaded when a poster has a 3D model. */
const MV_URL = "https://cdn.jsdelivr.net/npm/@google/model-viewer@4.1.0/dist/model-viewer-module.min.js";
// (This version of <model-viewer> uses the page's copy of three.js, named in the import map in <head>,
// which the standing 3D models use too: one download for both.)
const THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.172.0/build/three.module.min.js";
let mvLoad = null;
function ensureModelViewer() {
  if (customElements.get('model-viewer')) return Promise.resolve();
  if (!mvLoad) {
    const t = document.body.classList.contains('booting') ? boot.task(4) : null;   // counts on the loading screen
    // Download it once with a progress count (this also puts it in the browser's cache), then load it
    // the normal way (the most widely supported way of loading this kind of code).
    let got = 0;
    const pull = url => fetch(url).then(async r => {
      if (!r.ok || !r.body) return;
      const reader = r.body.getReader();
      for (;;) { const { done, value } = await reader.read(); if (done) break; got += value.length; t.progress(Math.min(0.9, got / 1150000)); }
    }).catch(() => {});
    const warm = !t ? Promise.resolve() : Promise.all([pull(MV_URL), pull(THREE_URL), pull(THREE_URL.replace('three.module.min.js', 'three.core.min.js'))]);
    mvLoad = warm.then(() => import(new URL(MV_URL, location.href).href)).then(() => customElements.whenDefined('model-viewer'))
      .then(() => { if (t) t.done(); }, err => { if (t) t.done(); mvLoad = null; mediaIssues.push({ t: Math.round(performance.now()), code: '3d-viewer', msg: String(err && err.message || err).slice(0, 80) }); throw err; });
  }
  return mvLoad;
}
// A GitHub file page (github.com/…/blob/…) -> the file itself.
const rawGitHub = u => (u || '').replace(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/i, 'https://raw.githubusercontent.com/$1/$2/$3');
// The address to actually load a file from: a Google Drive share link becomes the file itself (through
// the Drive API key, see DRIVE_API_KEY), a GitHub file page becomes the raw file; others stay as they are.
const fileSrc = u => { const id = /drive\.google\.com|docs\.google\.com/i.test(u || '') ? driveId(u) : ''; return (id && driveDirect(id)) || rawGitHub(u); };
// How the model itself is turned: [turn, tip forward, tip sideways] in degrees -> "roll pitch yaw".
const orientOf = e => { const q = e.q || [0, 0, 0]; return `${q[2]}deg ${q[1]}deg ${q[0]}deg`; };
const orbitOf = e => e.o ? `${e.o[0]}deg ${e.o[1]}deg auto` : '0deg 75deg auto';
