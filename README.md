# ar_poster
https://evandevon.github.io/ar_poster/

## Class link library

A teacher can list everything a class might put on their posters in one **Google Sheet**, so pupils
choose from a list instead of pasting long links. Each sheet is one curated set (make another sheet,
or another tab shared with its own link, for another topic or class).

1. Make a Google Sheet with four columns, in this order: **Number | Type | Name | Link or text**.
   In the editor, **Class link library → Copy the heading row** copies the headings, ready to paste into cell A1.
2. One thing per row. **Type** is one of `image`, `video`, `sound`, `3D`, `link`, `document` or `text`
   (a capital first letter is fine).
   - `video` works for YouTube, Google Drive, OneDrive and video-file links (the editor works out which).
   - `link` and `document` become a button that opens them.
   - `text`: put the words themselves in the last column, as long as you like.
   - Leave Type empty and the editor guesses from the link.
3. Share the sheet as **Anyone with the link → Viewer**.
4. In the editor, open **Class link library** (top of the right-hand panel) and paste the sheet's address.
   A CSV file works too, such as `resources/links/example.csv` (or its GitHub page's address).
5. Press **Copy a link for pupils** and give them that link. They get a **From the class library** tile
   under *Add to your poster*, and a **Choose from the class link library** list on each item.

Good to know:
- The poster's link (and QR code) holds only a short number like `#3` for each chosen thing, so QR codes stay simple.
- Fixing a link or text in the sheet fixes every poster that uses it, even printed ones.
- If the sheet is deleted or unshared, those things go missing from posters. Each phone keeps a copy of the
  last version it read, for when the sheet can't be reached.
- Typing your own address (or text) into an item stops it using the library.
