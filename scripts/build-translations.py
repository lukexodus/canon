#!/usr/bin/env python3
"""Build canon-format translation data for the Canon plugin extension.

Reads the c5-livestream SQLite verse databases (verses table:
book, book_norm, chapter, verse, text) and emits, per translation:

    data/translations/<code>.json   canon-format Bible JSON (same shape as
                                    data/bsb.json: books -> chapters -> verse
                                    arrays indexed by verse-1, null = omitted)
    data/translations/index.json    manifest consumed by Translations.js

Usage:
    python3 scripts/build-translations.py [--src DIR] [--out DIR] [CODE ...]

    --src   directory containing bible_<code>.db files
            (default: $C5_LIVESTREAM_DATA, else
             /home/lukexodus/projects/c5-livestream/data)
    --out   output directory (default: <plugin>/data/translations)
    CODE    translation codes to convert (default: esv nasb nkjv amp)

Book identity and chapter counts are validated against the plugin's own
Canon.js, so the generated files always line up with what the reader expects.

Copyrighted texts (ESV/NASB/NKJV/AMP) land in data/translations/, which is
gitignored -- never commit verse text. Only the code and this script are
committed.
"""

import argparse
import json
import re
import sqlite3
import sys
from pathlib import Path

PLUGIN_ROOT = Path(__file__).resolve().parent.parent

DEFAULT_SRC = Path(
    __import__("os").environ.get(
        "C5_LIVESTREAM_DATA", "/home/lukexodus/projects/c5-livestream/data"
    )
)

# Display names / license notes recorded in index.json (informational only;
# no verse text is stored there).
META = {
    "esv": ("English Standard Version", "proprietary - local licensed EPUB, do not redistribute"),
    "nasb": ("New American Standard Bible (2020)", "proprietary - local licensed EPUB, do not redistribute"),
    "nkjv": ("New King James Version", "proprietary - local licensed EPUB, do not redistribute"),
    "amp": ("Amplified Bible", "proprietary - local licensed EPUB, do not redistribute"),
    "kjv": ("King James Version", "public domain"),
    "asv": ("American Standard Version", "public domain"),
    "web": ("World English Bible", "public domain"),
    "bnb": ("Banal na Bibliya (Tagalog 2018)", "CC BY-SA 4.0"),
    "adb": ("Ang Dating Biblia (Tagalog 1905)", "public domain"),
    "ilo": ("Ilocano Bible", "public domain"),
}


def load_canon_books():
    """Parse Canon.js BOOKS into [{id, testament, chapters}] - single source of truth."""
    src = (PLUGIN_ROOT / "Canon.js").read_text(encoding="utf-8")
    books = []
    for m in re.finditer(
        r'\{\s*id:\s*"([^"]+)".*?testament:\s*"(ot|nt)".*?chapters:\s*(\d+)\s*\}', src
    ):
        books.append({"id": m.group(1), "testament": m.group(2), "chapters": int(m.group(3))})
    if len(books) != 66:
        raise SystemExit(f"expected 66 books in Canon.js, parsed {len(books)}")
    return books


def norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", s.lower())


def convert(db_path: Path, code: str, canon_books):
    uri = f"file:{db_path}?mode=ro"
    conn = sqlite3.connect(uri, uri=True)
    try:
        rows = conn.execute(
            "SELECT book_norm, chapter, verse, text FROM verses ORDER BY book_norm, chapter, verse"
        ).fetchall()
    finally:
        conn.close()
    if not rows:
        raise SystemExit(f"{db_path}: no verses found")

    by_norm = {}
    for book_norm, chapter, verse, text in rows:
        by_norm.setdefault(book_norm, []).append((chapter, verse, text))

    # Map each canon book id to a book_norm in the DB by normalized name.
    norm_to_raw = {}
    for raw in by_norm:
        norm_to_raw.setdefault(norm(raw), raw)

    books_out = []
    total_verses = 0
    for cb in canon_books:
        raw = norm_to_raw.get(norm(cb["id"]))
        if raw is None:
            raise SystemExit(f"{db_path}: no book matching canon id {cb['id']!r}")
        chapters = {}
        max_chapter = 0
        for chapter, verse, text in by_norm[raw]:
            text = re.sub(r"\s+", " ", text or "").strip()
            chapters.setdefault(chapter, {})[verse] = text if text else None
            max_chapter = max(max_chapter, chapter)
        if max_chapter != cb["chapters"]:
            print(
                f"  warning: {code} {cb['id']}: {max_chapter} chapters in data, "
                f"canon expects {cb['chapters']} (extra chapters kept)",
                file=sys.stderr,
            )
        chapters_arr = []
        for ch in range(1, max_chapter + 1):
            verses = chapters.get(ch, {})
            if not verses:
                chapters_arr.append([])
                continue
            arr = [None] * max(verses)
            for v, t in verses.items():
                arr[v - 1] = t
            chapters_arr.append(arr)
            total_verses += sum(1 for t in arr if t is not None)
        books_out.append(
            {"id": cb["id"], "name": cb["id"], "testament": cb["testament"], "chapters": chapters_arr}
        )

    if len(books_out) != 66:
        raise SystemExit(f"{db_path}: built {len(books_out)} books, expected 66")

    # Spot-check a well-known verse so a silently broken source DB fails loudly.
    john = next(b for b in books_out if b["id"] == "John")
    j316 = john["chapters"][2][15] if len(john["chapters"][2]) > 15 else None
    if not j316:
        raise SystemExit(f"{db_path}: John 3:16 is empty - refusing to emit broken data")

    return {"translation": code.upper(), "books": books_out}, total_verses, j316


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("codes", nargs="*", default=["esv", "nasb", "nkjv", "amp"],
                    help="translation codes to convert (default: esv nasb nkjv amp)")
    ap.add_argument("--src", type=Path, default=DEFAULT_SRC, help="directory with bible_<code>.db files")
    ap.add_argument("--out", type=Path, default=PLUGIN_ROOT / "data" / "translations")
    args = ap.parse_args()

    canon_books = load_canon_books()
    args.out.mkdir(parents=True, exist_ok=True)

    index = []
    for code in args.codes:
        code = code.lower()
        db_path = args.src / f"bible_{code}.db"
        if not db_path.exists():
            print(f"skip {code}: {db_path} not found", file=sys.stderr)
            continue
        print(f"converting {code} from {db_path} ...")
        data, total, j316 = convert(db_path, code, canon_books)
        out_file = args.out / f"{code}.json"
        out_file.write_text(
            json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
        )
        name, license = META.get(code, (code.upper(), "see source"))
        index.append({"code": code.upper(), "name": name, "file": out_file.name, "license": license})
        size_mb = out_file.stat().st_size / 1e6
        print(f"  wrote {out_file.name}: 66 books, {total} verses, {size_mb:.1f} MB")
        print(f"  John 3:16: {j316[:80]}...")

    index_path = args.out / "index.json"
    index_path.write_text(
        json.dumps({"translations": index}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"wrote {index_path} with {len(index)} translation(s): "
          + ", ".join(e["code"] for e in index))


if __name__ == "__main__":
    main()
