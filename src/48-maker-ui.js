/* ---------- Style A: the editor's layout (7 Dec, the same as the AR Panorama tour maker) ----------
   Top bar: Poster (shape and picture), Settings (Simple / Advanced and the class link library), Scan,
   then Try it and Share. The poster sits in the middle like a workplane; the side panel has the Add tiles
   (and a Class library tab when there's a library), then the list of things on the poster. Choosing a
   thing turns the side panel into its settings, with Done at the top (Esc does the same).
   Only what's useful now: <body> carries has-picture and has-things; the CSS hides or greys what doesn't
   help yet, and Try it waits until there's something to try. */
function syncStage() {
  const things = scene && scene.length > 0;
  document.body.classList.toggle('has-things', !!things);
  const hint = $('#aHint');
  if (hint) hint.textContent = posterMode ? 'Drag your picture to move it. Press Done when it looks right.'
    : sel >= 0 ? 'Drag it to move it, and pull its corners to resize it. Press Done when you’ve finished.'
    : !things ? (poster.img ? 'Press a tile to add something to your poster.' : 'Add your poster picture, or press a tile to add something.')
    : 'Click a thing to change it. Drag things to move them, and pull their corners to resize them.';
  const tryBtn = $('#aTryBtn');
  if (tryBtn) { tryBtn.disabled = !things; tryBtn.title = things ? '' : 'Add something to your poster first'; }
}
// The poster as it will print (with its real QR code), for Try it and Share.
function drawShareViews() {
  for (const [dlg, cv] of [['#aTry', '#aTryCanvas'], ['#aShare', '#aShareCanvas']]) {
    if ($(dlg) && $(dlg).open) drawPoster($(cv), 1000);
  }
}
function openDialog(sel) { const d = $(sel); if (!d.open) d.showModal(); }

function initMakerUi() {
  document.querySelectorAll('.a-dialog').forEach(d => {
    d.addEventListener('click', ev => {
      if (ev.target.closest('[data-close]')) { d.close(); return; }
      if (ev.target === d) d.close();                       // a click on the dimmed backdrop
    });
  });
  $('#aPosterBtn').onclick = () => openDialog('#aPoster');
  $('#aPickPoster').onclick = () => openDialog('#aPoster');
  $('#aSettingsBtn').onclick = () => openDialog('#aSettings');
  // A new picture or "Move and resize it": back to the poster, so you can see it
  $('#posterFile').addEventListener('change', () => { if ($('#posterFile').files[0]) $('#aPoster').close(); });
  $('#dropZone').addEventListener('drop', () => setTimeout(() => $('#aPoster').close(), 0));
  $('#movePoster').addEventListener('click', () => { $('#aPoster').close(); setPosterMode(true); syncStage(); });
  $('#posterDone').addEventListener('click', () => syncStage());
  $('#sampleBtn').addEventListener('click', () => { if (scene.length) $('#aPoster').close(); });

  $('#aTryBtn').onclick = async () => {
    if (!scene.length) return;
    await updateExport();
    openDialog('#aTry'); drawShareViews();
  };
  $('#aTryShare').onclick = () => { $('#aTry').close(); openDialog('#aShare'); drawShareViews(); };
  $('#aShareBtn').onclick = async () => { await updateExport(); openDialog('#aShare'); drawShareViews(); };

  $('#aBack').onclick = () => select(-1);
  // Esc in the side panel: Done (dialogs close themselves with Esc)
  document.addEventListener('keydown', ev => {
    if (ev.key !== 'Escape' || $('#editor').hidden || document.querySelector('dialog[open]')) return;
    if (posterMode) { setPosterMode(false); syncStage(); return; }
    if (sel >= 0 && ev.target.closest('#aSide')) select(-1);
  });
  syncStage();
}
// First visit: a fresh editor with no picture and nothing on it starts with "Your poster" open.
function firstVisit() {
  if ($('#editor').hidden || scene.length) return;
  let saved = false; try { saved = !!localStorage.getItem('arPoster'); } catch (e) {}
  if (!saved && !poster.img) openDialog('#aPoster');
}
