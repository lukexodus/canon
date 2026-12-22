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

- **Open / close:** Left-click the bar chip (or press `Escape` while open).
- **Step chapters:** Scroll the bar chip, click the header arrows, or press `h`/`l` (Left/Right).
- **Jump to reference:** Press `/` (or click the search field), type a reference (`jn 3:16`, `john 3:16-18`, `psalm 23`, `1 john 1`), and press Enter.
- **Navigate & copy verses:** Move with `j`/`k` (Up/Down) or click a verse; click the copy button in the header, press `Ctrl+C` or `y`, or right-click a verse (or highlighted range) to copy it with its reference.
- **Browse books & chapters:** Press `b` or click the book button (`h`/`l` switches Old/New Testament, `j`/`k`/arrows move, `Enter` selects, `Backspace` goes back).
- **State:** Your reading position is saved to `~/.local/state/omarchy/settings/canon.json`.

## Requirements & Notes

- **Omarchy:** 4.5+ (Qt 6.12).
- **Offline:** The full BSB text is bundled locally in `data/bsb.json` (CC0 public domain; see [NOTICE.md](NOTICE.md)). No network requests are made at runtime.
- **Clipboard:** Verse copy uses `wl-copy` (included with Omarchy / Wayland).

## Remove

```sh
omarchy plugin remove andrewbacon.canon-bsb
```

Your saved reading position in `~/.local/state/omarchy/settings/canon.json` is left in place.

## License

Plugin code is MIT licensed ([LICENSE](LICENSE)). The Berean Standard Bible text is CC0 1.0 ([NOTICE.md](NOTICE.md)).
