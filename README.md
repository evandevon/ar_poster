# ar_poster
https://evandevon.github.io/ar_poster/

Make an augmented-reality poster in your browser: choose your poster picture, add videos, sounds, pictures,
words, 3D models and buttons on top of it, and print it. People point their phone at the printed poster and
see everything you added sitting on it. It's free, there's nothing to sign in to, and the poster picture never
leaves your computer: everything you add lives inside the QR code's link.

## Make your first poster

1. Open **https://evandevon.github.io/ar_poster/**. It asks for **Your poster**: pick its shape and choose your
   poster picture (or press **Load an example**). Keep the bottom-left corner clear: the QR code goes there.
2. Press a tile on the right: **Words**, **Picture**, **Video**, **Sound**, **3D model** or **Button**. It appears in
   the middle of your poster. Paste its link (or type the words), then drag it into place and pull its corners to resize it.
3. Press **Done** (or Esc) to go back to the tiles. Everything you've added is listed under **On your poster**:
   press one to change it, or drag ⠿ to change which is in front.
4. Press **Try it**: your poster appears on the screen with its real QR code. Scan it with a phone, then point the
   phone at the screen, just like a printed poster.
5. Press **Share** to download the poster (or just its frame) and print it at actual size.

The editor works like the AR Panorama tour maker: the poster is in the middle like a workplane, the tiles are on the
right, and choosing a thing shows its settings in the same place, in coloured boxes:
**When it plays** (blue), **How it looks** (purple) and **Size and place** (gold). Its other settings appear once it
has a link. **Video** works out the kind of video from its link (YouTube, Google Drive, OneDrive or a video file).

The top bar has **Poster** (shape and picture), **Settings** (Simple or Advanced options, and the class link library),
**Scan** (open the camera viewer), **Try it** and **Share**. **3D view** (under the poster) shows it from an angle.

## 3D models that build themselves

A model made in Tinkercad can build itself on the poster when it's found: each shape flies into place, like the
[OBJ Exploder](https://evandevon.github.io/obj-exploder/). No video needed.

1. In Tinkercad choose **Export → .OBJ**. You get a zip file. Shapes you grouped stay together as one part, so
   ungroup anything that should move on its own first.
2. Put the zip in the site's `resources/models/` folder (or Google Drive, shared as **Anyone with the link**), add a
   **3D model** and paste the zip's link (or pick it from the list). A Tinkercad model always stands up on the poster.
3. Tick **Build it in front of the viewer** in its **Builds itself** box, then choose what it does (builds itself,
   comes apart, or comes apart then back together), how the parts move (from the sky, stacked layers, layers and
   outwards, from the middle, along its length, from the sides, spiral or tumble), which parts go first, how far
   they travel, how long it takes, whether the parts fade, and **Keep doing it** to repeat.
4. Press **▶ Try it in the 3D view**.

On a phone it starts when the poster is found, and plays again when the poster is found again or the model is
tapped. Phones set to reduce motion show it finished. The sample is `resources/models/sample-bridge.zip`
(row 6 of the example library).

## Class link library

A teacher can list everything a class might put on their posters in one **Google Sheet**, so pupils
choose from a list instead of pasting long links. Each sheet is one curated set (make another sheet,
or another tab shared with its own link, for another topic or class).

1. Make a Google Sheet with four columns, in this order: **Number | Type | Name | Link or text**.
   In **Settings → class link library**, **Copy the heading row** copies the headings, ready to paste into cell A1.
2. One thing per row. **Type** is one of `image`, `video`, `sound`, `3D`, `link`, `document` or `text`
   (a capital first letter is fine).
   - `video` works for YouTube, Google Drive, OneDrive and video-file links (the editor works out which).
   - `link` and `document` become a button that opens them.
   - `text`: put the words themselves in the last column, as long as you like.
   - Leave Type empty and the editor guesses from the link.
3. Share the sheet as **Anyone with the link → Viewer**.
4. Press **Settings** and paste the sheet's address under **Google Sheet link**.
   A CSV file works too, such as `resources/links/example.csv` (or its GitHub page's address).
5. Press **Check every link**. Each one is opened and marked ✓ OK, ⚠ Check, ✗ Problem, or ? (web pages and
   OneDrive: open them to look). Numbers or names used twice, and Types that don't match the link, are flagged too.
6. **What's in it** lists every row, grouped by kind, with a link to open each one. **Make a poster with it**
   takes you straight to the **Class library** tab, so you can make an example poster yourself.
7. Press **Copy the link for pupils** and give them that link. They get a **Class library** tab beside the tiles,
   with your things as buttons (by name, with filters by kind), and a **Choose from the class link library** list on each thing.

Good to know:
- The poster's link (and QR code) holds only a short number like `#3` for each chosen thing, so QR codes stay simple.
- Fixing a link or text in the sheet fixes every poster that uses it, even printed ones.
- **Changes reach pupils straight away.** An editor that's already open reads the sheet again every 30 seconds
  (and when the pupil comes back to the tab). New or changed rows appear without reloading, and things pupils have
  already added from the library take their new link or words. (Google can take up to a minute to pass on a change.)
- Once a pupil opens your link, every poster link they make carries your sheet, so when they come back to their
  poster (open its link and press **Edit**), the Class library is still there.
- Never change or reuse a row's number once posters use it.
- If the sheet is deleted or unshared, those things go missing from posters. Each phone keeps a copy of the
  last version it read, for when the sheet can't be reached.
- Typing your own address (or text) into a thing stops it using the library.

## Working on the code

The site is one file, `index.html`, so it can be uploaded to GitHub as it is. It's built from the parts in `src/`:
edit a part, then run `python3 build.py` to rebuild `index.html`. `build.py` lists the parts and what each holds
(the editor's layout is `src/15-maker.css`, `src/20-body.html` and `src/48-maker-ui.js`; the class link library
in the editor is `src/45-library-editor.js`).
