#!/usr/bin/env python3
"""Builds index.html from the parts in src/ (edit the parts, then run: python3 build.py).

The site is one file (index.html) so it can be uploaded to GitHub as it is. The parts are only
there to make it easier to work on one area at a time; they are joined in the order of PARTS.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PARTS = [
    'src/00-head.html',          # <head> up to <style>
    'src/10-base.css',           # page styles: fields, stage, overlay items, viewer
    'src/15-maker.css',          # the editor's layout: top bar, side panel, tiles, dialogs (style A)
    'src/20-body.html',          # </style></head>, icons, editor and viewer markup, up to <script>
    'src/30-core.js',            # shapes, item types, link format, overlay elements, poster drawing, library
    'src/35-builds.js',          # Builds itself: Tinkercad OBJ zips (zip reader, parts, animation, link letters)
    'src/40-editor.js',          # the editor: stage, items, settings for the chosen item
    'src/45-library-editor.js',  # class link library in the editor (tab, settings, checks, live updates)
    'src/48-maker-ui.js',        # style A: dialogs, tabs, editing mode, try it, share
    'src/50-viewer.js',          # the camera viewer and tracking
    'src/90-tail.html',          # routing, </script></body></html>
]


def build():
    out = ''.join((ROOT / p).read_text(encoding='utf-8') for p in PARTS)
    (ROOT / 'index.html').write_text(out, encoding='utf-8')
    print('index.html:', len(out.encode('utf-8')), 'bytes from', len(PARTS), 'parts')


if __name__ == '__main__':
    build()
