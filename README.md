# Canon

Berean Standard Bible reader for the Omarchy bar. Offline, no audio.

Plugin id: `andrewbacon.canon-bsb`.

## Install (this machine)

The live copy is:

```sh
omarchy plugin validate ~/.config/omarchy/plugins/andrewbacon.canon-bsb
omarchy plugin enable andrewbacon.canon-bsb --section right
```

From git later:

```sh
omarchy plugin add https://github.com/RamenPacket84/canon.git --enable
omarchy bar move andrewbacon.canon-bsb --section right
```

## Usage

- Left-click the bar chip to open or close the reader.
- Scroll the chip to move to the previous or next chapter.
- Press `/` (or click the search bar), type a reference (`jn 3:16`,
  `john 3:16-18`, `psalm 23`, `1 john 1`), and press Enter.
- Navigate verses and chapters with `j`/`k`/`h`/`l` or arrow keys; click the
  copy button in the header, press `Ctrl+C` or `y`, or right-click a verse (or
  highlighted range) to copy it with its reference.
- Press `b` or click the book button to browse Old/New Testament and chapters
  with keyboard (`h`/`l` switches testaments, `j`/`k`/arrows move, Enter selects,
  Backspace goes back) or mouse.
- Escape closes the panel. The last verse is saved to
  `~/.local/state/omarchy/settings/canon.json`.

## Remove

```sh
omarchy plugin remove andrewbacon.canon-bsb
```

Reading position in `canon.json` is left in place. This plugin is not a clock
clone; removing it does not touch `omarchy.clock`.
