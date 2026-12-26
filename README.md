# Canon

Berean Standard Bible (BSB) reader for the Omarchy bar. Offline, keyboard-driven, no audio.

![Canon preview](preview.png)

Plugin ID: `andrewbacon.canon-bsb`

## Install

```sh
omarchy plugin add https://github.com/RamenPacket84/canon.git --enable
```

By default, Canon lands in the `right` bar section. To move it elsewhere:

```sh
omarchy bar move andrewbacon.canon-bsb --section right
```

## Usage

- Left-click the bar chip to open or close the reader.
- Scroll the chip to move to the previous or next chapter.
- Type a reference or verse range (`jn 3:16`, `matt 6:9-13`, `psalm 23`, `1 john 1:1-4`) and press Enter to navigate and pre-select the range for reading or copying (`Ctrl+C`). Focus search anytime with `Ctrl+F` (or `/`).
- Navigate history using the **Back** (`󰌍`) and **Forward** (`󰌎`) header buttons, or shortcuts `Alt+Left` / `Alt+Right` to jump between previous searches and visited passages.
- Use the book button to browse Old/New Testament, then a chapter.
- Click a verse to select it, **Shift-click** to select a contiguous range, or **Ctrl-click** to toggle non-contiguous verses.
- Copy verses to clipboard with attribution (`"..."` / `— Reference`) using:
  - Keyboard shortcut `Ctrl+C` (or `c` / `y` when search is unfocused)
  - Hover copy button on each verse row
  - Right-click on any verse or active selection
- Bookmark passages using the hover bookmark button on each verse row or shortcut `b` / `Ctrl+B`. Saved verses appear in the **Bookmarks** drawer (`󰚌`).
- Use the settings button (`󰒓`) to choose your multi-verse copy format (**Numbered** `⁹ ... ¹⁰ ...`, **Paragraph**, or **Lines**).
- Escape clears active selection or closes the panel. The reading position and copy settings are saved to
  `~/.local/state/omarchy/settings/canon.json`.

## Requirements & Notes

- **Omarchy:** 4.5+ (Qt 6.12).
- **Offline:** The full BSB text is bundled locally in `data/bsb.json` (CC0 public domain; see [NOTICE.md](NOTICE.md)). No network requests are made at runtime.
- **Clipboard:** Verse copy uses `wl-copy` (included with Omarchy / Wayland).
- **Language:** the panel's own strings are English literals. `i18n/en.json` is
  upstream's string catalogue, kept for future wiring; nothing reads it yet.

## Remove

```sh
omarchy plugin remove andrewbacon.canon-bsb
```

Reading position in `canon.json` is left in place. This plugin is not a clock
clone; removing it does not touch `omarchy.clock`.

---

## Translations extension (this fork)

Stock Canon reads the BSB from `data/bsb.json`. This fork adds a **modular
translation extension**: additional translations live in `data/translations/`
and are picked up at runtime without changing how the built-in BSB works.

### Layout

```
Translations.js                  pure-JS registry (node-testable), imported by Panel.qml as `Trans`
scripts/build-translations.py    converts c5-livestream SQLite verse DBs -> canon JSON
data/translations/index.json     generated manifest: [{ code, name, file, license }]
data/translations/<code>.json    generated canon-format Bible (same shape as data/bsb.json)
tests/test_translations.js       node tests: node tests/test_translations.js
```

Only `Panel.qml` and `Model.js` carry small integration edits (a `bibles` map,
a `translation` property persisted in the state file, a header dropdown, and
two extra `FileView`s). All extension logic lives in the new files above, so
merging upstream only has to reconcile those few lines.

### Adding / refreshing translations

Verse databases come from the c5-livestream project
(`data/bible_<code>.db`, table `verses(book, book_norm, chapter, verse, text)`):

```sh
python3 scripts/build-translations.py                 # default: esv nasb nkjv amp
python3 scripts/build-translations.py kjv web bnb     # any other bible_*.db
python3 scripts/build-translations.py --src /path/to/data --out data/translations esv
```

The converter validates output against `Canon.js` (66 books, chapter counts,
John 3:16) before writing. The panel reads only the selected translation's
file, so extra translations don't slow startup. In read mode the header
subtitle is a dropdown to switch translations.

### Licensing

`data/translations/` is **gitignored**: never commit verse text. Copyrighted
translations (ESV/NASB/NKJV/AMP) are generated locally from licensed EPUBs and
stay on this machine; public-domain ones (KJV/ASV/WEB/...) may be committed if
desired. With no `data/translations/index.json` present, the panel behaves
exactly like stock upstream (BSB only).

### Behavior notes

- BSB is always the first option and the fallback: if the saved/selected
  translation is not installed, the reader falls back to BSB.
- Omitted verses are stored as `null` in the verse arrays and render as
  "Not included in this translation." (same as BSB handling in `Model.js`).
- The selected translation is persisted in
  `~/.local/state/omarchy/settings/canon.json` under `translation`.

## License

Plugin code is MIT licensed ([LICENSE](LICENSE)). The Berean Standard Bible text is CC0 1.0 ([NOTICE.md](NOTICE.md)).

## Development

```sh
npm test                 # all three suites (no dependencies)
npm run check            # reload in the running shell and report QML errors
```

`scripts/check-qml.sh` is the only reliable QML check here: the system
`qmllint`/`qmlformat` cannot parse the typed function declarations
(`function open(): void`) that Omarchy plugins use and fail on untouched files
too. The script touches the entry points, waits for the hot reload, and asks the
running shell whether the plugin reports an error.

## Fork divergences to keep on merge

This fork deliberately differs from upstream in two parsing behaviours. Both are
pinned by tests in `tests/test_canon.js`; upstream's opposite assertions are
adapted rather than adopted:

| Behaviour | This fork | Upstream |
| --- | --- | --- |
| Range past the last verse (`John 3:16-999`) | clamps to `John 3:16-36` | rejects the reference |
| Reversed range (`John 3:18-16`) | normalises to `16-18` | rejects the reference |

`Model.formatCopiedVerses` (copy formats, superscripts, multi-select) is this
fork's copy pipeline; upstream's `formatVerseCopy`/`formatRangeCopy` were removed
because nothing here used them.
