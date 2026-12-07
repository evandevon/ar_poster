/* ---------- Class link library: the editor side ----------
   (7 Dec, brought over from the AR Panorama tour maker)
   - Pupils: a "Class library" tab beside "Make your own", with the sheet's things as buttons (names only,
     filtered by kind); each thing's settings has "Choose from the class link library" (names only too).
   - Teachers (Settings): the sheet's address, What's in it (grouped by kind, each with Open), Make a poster
     with it, Check every link, and the link for pupils.
   - Live: an open editor reads the sheet again every 30 s while the tab is showing (and when it's shown
     again); new or changed rows appear, and things already on the poster from the library take their new
     link or words. A sheet that can't be reached changes nothing.
   - Once the editor has a library, every link it makes carries it (see pack), so a pupil who comes back
     to their poster (the viewer's Edit button) still has it. The viewer only reads the sheet when the
     poster uses it. */
// Which library rows an item can use: rows of its own kind (any kind of video for a video; sounds for a
// button that plays a sound), plus rows without a Type (or with one that isn't understood) for anything
// but Text.
function libChoices(e) {
  if (!lib) return [];
  const kind = e.t === 'b' && (e.f & SOUND) ? 'a' : e.t === 'l' ? 'b' : e.t;
  return lib.entries.map((en, i) => ({ en, i })).filter(({ en }) =>
    'ygov'.includes(kind) ? 'ygov'.includes(en.item) : en.item === kind || (kind !== 't' && en.item !== 't' && (en.type === '' || en.type === 'unknown')));
}
function libField(e) {
  if (!lib) return e.ref ? `<p class="note-box">From the class link library: <b>${esc(e.ref)}</b>. ${libValue ? 'Loading the library…' : ''}</p>` : '';
  const list = libChoices(e);
  if (!list.length && !e.ref) return '';
  const cur = e.ref ? lib.entries.indexOf(Library.find(lib.entries, e.ref)) : -1;
  return `<label class="field lib-field"><span>${ICON('lib')}Choose from the class link library</span>
    <select data-libpick><option value="">${list.length ? 'Choose…' : 'Nothing of this kind in the library'}</option>${list.map(({ en, i }) => `<option value="${i}" ${i === cur ? 'selected' : ''}>${esc(Library.label(en, lib.entries))}</option>`).join('')}</select>
    <small data-libmsg>${e.ref ? (cur >= 0 ? 'From the library: changing the sheet changes this poster, even printed copies.' : '<b>' + esc(e.ref) + '</b> isn’t in the library any more. Choose again.') : 'Or fill it in yourself below.'}</small></label>`;
}
// Use a library row for an item.
function applyEntry(e, en) {
  e.ref = Library.refFor(en); e.libName = en.name;
  if (e.t === 't') e.txt = en.link;
  else {
    e.url = en.link;
    if (e.t === 'i') e._fit = true;
    if (e.t === 'm') delete e.o;
    if (e.t === 'b' && (!e.txt || e.txt === 'Tap me') && en.name) e.txt = en.name;
  }
}
// Typing an address (or a Text item's words) yourself stops using the library row.
function dropRef(e, box) {
  if (!e.ref) return;
  delete e.ref; delete e.libName;
  const lp = box.querySelector('[data-libpick]'), m = box.querySelector('[data-libmsg]');
  if (lp) lp.value = ''; if (m) m.textContent = 'Or fill it in yourself below.';
}
// The Class library tab: pressing a row adds the right kind of item, already filled in.
function addFromLibrary(en) {
  const t = en.item || 'b';
  addType(t);
  const e = scene[scene.length - 1];
  if (t === 't' && en.link.length > 90) { e.h = Math.min(0.5, 0.14 + Math.ceil((en.link.length - 90) / 90) * 0.06); e.y = snap(Math.max(0.03, e.y - (e.h - 0.14) / 2)); }
  applyEntry(e, en);
  select(scene.length - 1, true); renderPreview(); changed(false);
  toast('Added ' + (en.name || TYPES[t].name));
}

// ---- what kind a row is, for colours, icons and the filters
const LIB_KIND_NAME = { text: 'Words', image: 'Picture', video: 'Video', audio: 'Sound', model: '3D model', link: 'Link', doc: 'Document' };
const LIB_KIND_ICON = { text: 't', image: 'i', video: 'v', audio: 'a', model: 'm', link: 'l', doc: 'doc' };
const LIB_FILTERS = [['', 'All'], ['text', 'Words'], ['image', 'Pictures'], ['video', 'Videos'], ['audio', 'Sounds'], ['model', '3D'], ['link', 'Links'], ['doc', 'Documents']];
const entryKind = en => en.type === 'doc' ? 'doc' : en.type === 'text' ? 'text' : KIND[en.item] || 'link';
let libTabFilter = '';
function drawLibTab() {
  const entries = lib ? lib.entries : [];
  $('#aTabs').hidden = !entries.length;
  if (!entries.length) selectAddTab('own');
  const have = new Set(entries.map(entryKind));
  if (libTabFilter && !have.has(libTabFilter)) libTabFilter = '';
  const box = $('#libFilters');
  box.innerHTML = '';
  if (have.size > 1) LIB_FILTERS.filter(([k]) => !k || have.has(k)).forEach(([k, name]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'a-chip'; b.dataset.kind = k; b.textContent = name;
    b.setAttribute('aria-pressed', String(k === libTabFilter));
    b.onclick = () => { libTabFilter = k; drawLibTab(); };
    box.appendChild(b);
  });
  const find = $('#libFilter');
  find.hidden = entries.length < 12;
  const q = find.hidden ? '' : find.value.trim().toLowerCase();
  const list = $('#libList');
  list.innerHTML = '';
  const rows = entries.filter(en => (!libTabFilter || entryKind(en) === libTabFilter) &&
    (!q || (en.num + ' ' + en.name + ' ' + (en.type === 'text' ? en.link : '')).toLowerCase().includes(q)));
  for (const en of rows) {
    const k = entryKind(en), b = document.createElement('button');
    b.type = 'button'; b.className = 'a-lib-item'; b.dataset.kind = k;
    b.innerHTML = `<span class="a-lib-ico" aria-hidden="true">${ICON(LIB_KIND_ICON[k])}</span><span class="a-lib-name">${esc(Library.label(en, entries))}</span><span class="a-lib-kind">${LIB_KIND_NAME[k]}</span>`;
    b.title = Library.label(en, entries);
    b.onclick = () => addFromLibrary(en);
    list.appendChild(b);
  }
  if (!rows.length && entries.length) list.innerHTML = '<p class="a-lib-none">Nothing matches.</p>';
}
// Tabs: Make your own | Class library (arrow keys move between them)
function selectAddTab(which) {
  const own = which === 'own';
  $('#aTabOwn').setAttribute('aria-selected', String(own)); $('#aTabOwn').tabIndex = own ? 0 : -1;
  $('#aTabLib').setAttribute('aria-selected', String(!own)); $('#aTabLib').tabIndex = own ? -1 : 0;
  $('#aPaneOwn').hidden = !own; $('#aPaneLib').hidden = own;
}

// Settings → What's in it: the sheet's rows by kind, as soon as it loads
const LIB_GROUPS = [['text', 'Words'], ['image', 'Pictures'], ['video', 'Videos'], ['sound', 'Sounds'], ['model', '3D models'],
  ['link', 'Links'], ['doc', 'Documents'], ['', 'For any kind of thing']];
const KIND_OF_TYPE = { text: 'text', image: 'image', video: 'video', sound: 'audio', model: 'model', link: 'link', doc: 'doc' };
function drawContents() {
  const entries = lib ? lib.entries : [];
  $('#libContents').hidden = !entries.length;
  const box = $('#libGroups');
  box.innerHTML = '';
  for (const [type, title] of LIB_GROUPS) {
    const rows = entries.filter(en => type ? en.type === type : (!en.type || en.type === 'unknown'));
    if (!rows.length) continue;
    const g = document.createElement('section');
    g.className = 'a-lib-group'; g.dataset.kind = KIND_OF_TYPE[type] || '';
    g.innerHTML = `<h5>${title} (${rows.length})</h5><ul>${rows.map(en => {
      let open = '';
      if (en.type !== 'text') { try { open = `<a href="${esc(new URL(/^resources\//.test(en.link) ? en.link : en.link, location.href).href)}" target="_blank" rel="noopener" aria-label="Open ${esc(en.name || 'this link')} in a new tab">Open</a>`; } catch (x) {} }
      return `<li><span class="a-lib-num">${en.num ? '#' + esc(en.num) : '—'}</span><span class="a-lib-row-name">${esc(en.name || (en.type === 'text' ? en.link.split('\n')[0].slice(0, 60) : '(no name)'))}</span>${open}</li>`;
    }).join('')}</ul>`;
    box.appendChild(g);
  }
}

// The teacher's panel: what was loaded, and anything odd in the sheet.
function renderLibUi(state, msg) {
  const st = $('#libStatus'), n = lib ? lib.entries.length : 0;
  $('#libActs').hidden = !libValue;
  $('#libCount').textContent = lib ? '(' + n + ')' : '';
  $('#libPupilBox').hidden = !libValue || !lib;
  if (libValue) $('#libOpen').href = Library.sheetUrl(libValue);
  st.hidden = !libValue; st.style.borderLeftColor = state === 'error' ? 'var(--warn)' : '';
  if (state === 'loading') st.textContent = 'Loading the sheet…';
  else if (state === 'error') st.textContent = msg;
  else if (lib) {
    const counts = {};
    lib.entries.forEach(en => { const nm = LIB_KIND_NAME[entryKind(en)]; counts[nm] = (counts[nm] || 0) + 1; });
    const odd = lib.entries.filter(en => en.type === 'unknown');
    st.innerHTML = (n ? `<b>${n} thing${n === 1 ? '' : 's'}</b> ready to choose: ` + Object.entries(counts).map(([k, c]) => c + ' × ' + esc(k)).join(', ') + '.'
      : 'The sheet has nothing in it yet (each row needs a link, or a Type of <b>text</b>).') +
      (msg ? ' ' + msg : '') +
      (lib.fromCopy ? ' <br>Couldn’t reach the sheet, so this is the copy saved on this device.' : '') +
      (odd.length ? '<br>' + odd.slice(0, 3).map(en => `Row ${en.row}: “${esc(en.typeWord)}” isn’t one of the types (${Library.TYPE_LIST.join(', ')}), so it’s offered on every kind of item.`).join('<br>') : '');
  }
  if (document.activeElement !== $('#inLib')) $('#inLib').value = libValue ? (/^(e:)?[\w-]{25,}(\.\d+)?$/.test(libValue) ? Library.sheetUrl(libValue) : libValue) : '';
  drawLibTab();
  drawContents();
}
let libSeq = 0;
async function setLibrary(input, fresh) {
  const v = Library.idFrom(input), my = ++libSeq;
  libValue = v; lib = null;
  $('#libReport').innerHTML = '';
  if (!v) { renderLibUi(); return; }
  renderLibUi('loading');
  try {
    const L = await Library.load(v, fresh);
    if (my !== libSeq) return;
    lib = L;
    Library.resolve(scene, L.entries);
    renderLibUi();
  } catch (err) {
    if (my !== libSeq) return;
    renderLibUi('error', err.message);
  }
  renderList(); renderInspector(); renderPreview(); changed(false);
}

// ---- the library stays live: the teacher's changes reach an open editor without a reload
const LIB_LIVE_MS = 30000;
let libLiveBusy = false, libLiveAt = 0, libChecking = false;
const libSig = entries => JSON.stringify(entries.map(e => [e.num, e.type, e.name, e.link]));
async function refreshLibLive() {
  if (!libValue || !lib || libLiveBusy || libChecking || document.hidden || $('#editor').hidden) return;
  if (Date.now() - libLiveAt < 10000) return;
  libLiveBusy = true; libLiveAt = Date.now();
  try {
    const value = libValue, got = await Library.load(value, true);
    if (value !== libValue || got.fromCopy || !lib || libSig(got.entries) === libSig(lib.entries)) return;
    lib = got;
    Library.resolve(scene, lib.entries);
    renderLibUi(null, 'Updated from the sheet just now.');
    renderList(); renderPreview(); changed(false);
    // the open settings are drawn again only when nobody is typing in them
    if (!$('#inspector').contains(document.activeElement)) renderInspector();
    toast('The class link library has just been updated');
  } catch (e) { /* try again next time */ } finally { libLiveBusy = false; }
}
setInterval(refreshLibLive, LIB_LIVE_MS);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshLibLive(); });
addEventListener('focus', () => refreshLibLive());

// ---- Check every link: what each one is, and whether a phone will be able to use it, before any pupil does
const LIB_STATE_WORD = { ok: '✓ OK', warn: '⚠ Check', bad: '✗ Problem', unknown: '? Open to check' };
const libTimeout = (p, ms) => Promise.race([p, new Promise(res => setTimeout(() => res({ state: 'unknown', msg: 'It took too long to answer. Try opening it.' }), ms))]);
function libLoads(kind, url) {
  return new Promise(res => {
    if (kind === 'i') {
      const im = new Image(); im.referrerPolicy = 'no-referrer';
      im.onload = () => res({ state: 'ok', msg: 'Opens (' + im.naturalWidth + ' × ' + im.naturalHeight + ').' });
      im.onerror = () => res({ state: 'bad', msg: 'The picture didn’t open. Check the link, and that it’s shared publicly.' });
      im.src = url;
    } else {
      const m = document.createElement(kind === 'a' ? 'audio' : 'video');
      m.preload = 'metadata'; m.muted = true;
      m.onloadedmetadata = () => { res({ state: 'ok', msg: 'Plays' + (isFinite(m.duration) ? ' (' + Math.round(m.duration) + ' s).' : '.') }); m.removeAttribute('src'); m.load(); };
      m.onerror = () => res({ state: 'bad', msg: 'It didn’t play. Check the link goes straight to the file, and that it’s shared publicly.' });
      m.src = url;
    }
  });
}
// Ask Google what anyone with the link may do with a Drive file (one small request; needs the site's key).
async function driveAccess(link) {
  const id = driveId(link);
  if (!id || !DRIVE_API_KEY || !/^https?:$/.test(location.protocol)) return null;
  try {
    const r = await fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) + '?fields=name,capabilities(canEdit)&supportsAllDrives=true&key=' + encodeURIComponent(DRIVE_API_KEY), { cache: 'no-store' });
    if (!r.ok) return null;
    const j = await r.json();
    return { name: j.name || '', canEdit: !!(j.capabilities && j.capabilities.canEdit) };
  } catch (e) { return null; }
}
async function libCheckEntry(en) {
  const link = en.link, it = en.item;
  if (en.type === 'text') return { state: 'ok', kind: 'Words', msg: link.length + ' characters.' };
  if (ytId(link) && /youtu/i.test(link)) {
    try {
      const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + ytId(link)));
      if (r.ok) { const j = await r.json(); return { state: 'ok', kind: 'YouTube', det: 'y', msg: '“' + esc(j.title || 'video') + '”.' }; }
      return { state: 'bad', kind: 'YouTube', msg: 'YouTube says it’s private, removed or can’t be shown on other websites.' };
    } catch (e) { return { state: 'unknown', kind: 'YouTube', msg: 'Couldn’t ask YouTube. Try opening it.' }; }
  }
  if (/drive\.google\.com|docs\.google\.com/i.test(link) && driveId(link)) {
    const info = await driveAccess(link);
    if (!info) return { state: location.protocol.startsWith('http') && DRIVE_API_KEY ? 'bad' : 'unknown', kind: 'Google Drive',
      msg: location.protocol.startsWith('http') && DRIVE_API_KEY ? 'Google Drive won’t open it for viewers. Share it as “Anyone with the link” (Viewer).' : 'Can’t be checked here (only on the published site).' };
    return { state: info.canEdit ? 'warn' : 'ok', kind: 'Google Drive', msg: '“' + esc(info.name) + '”.' + (info.canEdit ? ' Shared so <b>anyone can edit it</b>: change it to Viewer.' : '') };
  }
  if (it === 'o') return { state: 'unknown', kind: 'OneDrive', msg: 'OneDrive can’t be checked from here: try it in the viewer.' };
  if (it === 'b') return { state: 'unknown', kind: en.type === 'doc' ? 'Document' : 'Web page', msg: 'A web page: open it to check it’s the right one.' };
  if (it === 'm') {
    try {
      const ctl = new AbortController(), r = await fetch(fileSrc(link), { signal: ctl.signal });
      ctl.abort();
      return r.ok ? { state: 'ok', kind: '3D model', det: 'm', msg: 'Opens.' } : { state: 'bad', kind: '3D model', msg: 'Not found (error ' + r.status + ').' };
    } catch (e) { return { state: 'bad', kind: '3D model', msg: 'Its website doesn’t let posters load it. Put it in the site’s resources/models folder or Google Drive.' }; }
  }
  if ('iva'.includes(it)) return Object.assign({ kind: { i: 'Picture', v: 'Video file', a: 'Sound' }[it], det: it }, await libLoads(it, fileSrc(link)));
  return { state: 'unknown', kind: 'Unknown', msg: 'Not sure what this is. Check it’s a link to a picture, video, sound, 3D model or web page.' };
}
async function checkEveryLink() {
  if (!lib || libChecking) return;
  libChecking = true; $('#libCheck').disabled = true;
  const rows = lib.entries.map(en => ({ en, res: null }));
  // the same number or name twice means pupils could get the wrong one
  const seen = new Map();
  rows.forEach(r => [r.en.num && 'n' + r.en.num, r.en.name && 'm' + r.en.name.toLowerCase()].filter(Boolean).forEach(k => seen.set(k, (seen.get(k) || 0) + 1)));
  const isDup = en => (en.num && seen.get('n' + en.num) > 1) || (en.name && seen.get('m' + en.name.toLowerCase()) > 1);
  const stateOf = r => isDup(r.en) && r.res.state === 'ok' ? 'warn' : r.res.state;
  const shows = en => en.type === 'text' ? 'Words' : en.type && en.type !== 'unknown' ? LIB_KIND_NAME[entryKind(en)] + (en.type === 'link' || en.type === 'doc' ? ' (a button)' : '') : 'Every kind but Words';
  const draw = () => {
    const done = rows.filter(r => r.res), tally = s => done.filter(r => stateOf(r) === s).length;
    $('#libReport').innerHTML = '<p class="status ' + (done.length < rows.length ? 'wait' : tally('bad') ? 'err' : tally('warn') ? 'note' : 'ok') + '">' +
      (done.length < rows.length ? 'Checking ' + (done.length + 1) + ' of ' + rows.length + '…' :
        'Checked ' + rows.length + ': ' + tally('ok') + ' OK' + (tally('warn') ? ', ' + tally('warn') + ' to check' : '') + (tally('bad') ? ', <b>' + tally('bad') + ' with a problem</b>' : '') + (tally('unknown') ? ', ' + tally('unknown') + ' to open and look at' : '') + '.') + '</p>' +
      '<div class="lib-table-wrap"><table class="lib-table"><caption class="sr-only">Every link in the class link library</caption><thead><tr><th scope="col">#</th><th scope="col">Name</th><th scope="col">Pupils find it on</th><th scope="col">What it is</th><th scope="col">Result</th></tr></thead><tbody>' +
      rows.map(r => {
        const res = r.res || { kind: '…', msg: '' }, st = r.res ? stateOf(r) : 'wait', dup = isDup(r.en);
        let name = esc(r.en.name || 'Row ' + r.en.row);
        if (r.en.type !== 'text') { try { name = `<a href="${esc(new URL(r.en.link, location.href).href)}" target="_blank" rel="noopener">${name}</a>`; } catch (x) {} }
        return `<tr class="lr-${st}"><td>${esc(r.en.num || '–')}</td><td>${name}</td><td>${esc(shows(r.en))}</td><td>${esc(res.kind || '')}</td><td><b>${LIB_STATE_WORD[st] || 'Checking…'}</b> ${res.msg || ''}` +
          (dup ? ' <b>The same ' + (r.en.num && seen.get('n' + r.en.num) > 1 ? 'number' : 'name') + ' is used twice</b>, so pupils could get the wrong one.' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  };
  // does the Type column agree with what the link turned out to be?
  const typeNote = (en, res) => {
    if (en.type === 'unknown') return 'Type “' + esc(en.typeWord) + '” isn’t one of the types, so it’s offered on every kind of thing. Use one of: ' + Library.TYPE_LIST.join(', ') + '.';
    const said = { image: 'i', sound: 'a', model: 'm', video: 'v' }[en.type], det = res && res.det;
    const files = 'iamv';
    if (said && det && files.includes(said) && files.includes(det === 'y' ? 'v' : det) && said !== (det === 'y' ? 'v' : det))
      return 'Its Type says ' + en.type + ', but it looks like ' + ({ i: 'a picture', a: 'a sound', m: 'a 3D model', v: 'a video', y: 'a video' }[det]) + '.';
    return '';
  };
  draw();
  let next = 0;
  const worker = async () => {
    while (next < rows.length) {
      const r = rows[next++];
      r.res = await libTimeout(libCheckEntry(r.en).catch(() => ({ state: 'unknown', msg: 'Couldn’t be checked.' })), 15000);
      const tn = typeNote(r.en, r.res);
      if (tn) { r.res.msg = (r.res.msg || '') + ' ' + tn; if (r.res.state === 'ok' || r.res.state === 'unknown') r.res.state = 'warn'; }
      draw();
    }
  };
  try { await Promise.all([worker(), worker(), worker()]); }   // three at a time
  finally { libChecking = false; $('#libCheck').disabled = false; }
}

function initLibrary() {
  let t = 0;
  $('#inLib').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { if (Library.idFrom($('#inLib').value) !== libValue) setLibrary($('#inLib').value, false); }, 500); });
  $('#inLib').addEventListener('change', () => { clearTimeout(t); if (Library.idFrom($('#inLib').value) !== libValue) setLibrary($('#inLib').value, false); });
  $('#libReload').onclick = () => setLibrary(libValue, true);
  $('#libCheck').onclick = checkEveryLink;
  $('#libRemove').onclick = () => {
    if (scene.some(e => e.ref) && !confirm('Things chosen from the library keep their links, but changing the sheet won’t change them any more. Stop using the library?')) return;
    scene.forEach(e => { delete e.ref; delete e.libName; });
    setLibrary('', false); renderList(); renderInspector(); changed(false);
  };
  $('#libPupil').onclick = async () => {
    const link = location.href.split('#')[0] + '#lib=' + encodeURIComponent(libValue);
    try { await navigator.clipboard.writeText(link); toast('Link for pupils copied'); }
    catch (e) { prompt('Copy this link for pupils:', link); }
  };
  $('#libHeading').onclick = async () => {
    const out = $('#libHeadingOut');
    try { await navigator.clipboard.writeText(Library.HEADING); out.textContent = 'Copied: click cell A1 of a new Google Sheet and paste.'; }
    catch (e) { out.textContent = 'Type these in row 1: Number, Type, Name, Link or text.'; }
  };
  $('#libFilter').oninput = drawLibTab;
  $('#aTabOwn').onclick = () => selectAddTab('own');
  $('#aTabLib').onclick = () => selectAddTab('lib');
  $('#aTabs').addEventListener('keydown', ev => {
    if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
    const toLib = $('#aTabOwn').getAttribute('aria-selected') === 'true';
    selectAddTab(toLib ? 'lib' : 'own');
    $(toLib ? '#aTabLib' : '#aTabOwn').focus();
    ev.preventDefault();
  });
  $('#libMake').onclick = () => {
    $('#aSettings').close();
    if (sel >= 0) select(-1);
    if (!$('#aTabs').hidden) { selectAddTab('lib'); $('#aTabLib').focus(); }
  };
}
