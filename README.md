# Full Page Screen Shot

Captures an entire scrolling page and saves it as a PNG or PDF. Works in Chrome and Brave.

## Install
1. Unzip the folder.
2. Open chrome://extensions (Brave: brave://extensions).
3. Turn on Developer mode, click Load unpacked, choose this folder.
4. Pin it from the puzzle-piece menu.

## Use
Click the icon, pick a format, click Capture and save. A Save As dialog opens. Alt+Shift+P repeats the last settings.

Formats:
- PNG image: one tall image of the full page.
- PDF (screenshot of page): looks exactly like the screen. Very tall pages split into several PDF pages.
- PDF (selectable text, print layout): uses the site's print styles.

## Privacy
No network access (the extension's content security policy blocks all connections), no remote code, no analytics, no content scripts. Everything happens on your computer. Permissions: activeTab (current tab only, on click), debugger (to take the screenshot), downloads, storage (your settings), offscreen (to build the file).

## Limits
- Chrome shows a "started debugging this browser" bar for a few seconds during capture.
- Cannot capture chrome:// or brave:// pages, the Web Store, or a tab with DevTools open.
- Fixed headers appear once, at the top.
- Keep the tab visible and open until the Save dialog appears.

## License

MIT. See the LICENSE file.
