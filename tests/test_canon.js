#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

function load(name, globals = {}) {
  const src = fs.readFileSync(path.join(__dirname, "..", name), "utf8")
    .split("\n")
    .filter((l) => !l.trim().startsWith(".pragma") && !l.trim().startsWith(".import"))
    .join("\n");
  const sandbox = { console, ...globals };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: name });
  return sandbox;
}

const C = load("Canon.js");
const M = load("Model.js", { Canon: C });
let pass = 0, fail = 0;
function ok(name, cond) {
  if (cond) { pass++; console.log("PASS " + name); }
  else { fail++; console.log("FAIL " + name); }
}

ok("66 books", C.BOOKS.length === 66);
ok("john exists", !!C.bookById("John"));
ok("psalms 150", C.chapterCount("Psalms") === 150);
ok("jn 3:16", (() => {
  const p = C.parseReference("jn 3:16");
  return p && p.book === "John" && p.chapter === 3 && p.verse === 16;
})());
ok("john 3", (() => {
  const p = C.parseReference("john 3");
  return p && p.book === "John" && p.chapter === 3 && p.verse === 1;
})());
ok("1 john 1:1", (() => {
  const p = C.parseReference("1 john 1:1");
  return p && p.book === "1 John" && p.chapter === 1 && p.verse === 1;
})());
ok("psalm 23", C.parseReference("psalm 23").book === "Psalms");
ok("song of solomon", C.parseReference("song 1").book === "Song of Solomon");
ok("song of songs alias", C.parseReference("song of songs 2:1").book === "Song of Solomon");
ok("dot verse separator", (() => {
  const p = C.parseReference("john 3.16");
  return p && p.book === "John" && p.chapter === 3 && p.verse === 16;
})());
ok("abbreviated dot book", (() => {
  const p = C.parseReference("gen. 1:1");
  return p && p.book === "Genesis" && p.chapter === 1 && p.verse === 1;
})());
ok("glued chapter and verse", (() => {
  const p = C.parseReference("jn3:16");
  return p && p.book === "John" && p.chapter === 3 && p.verse === 16 && p.endVerse === 16;
})());
ok("verse range", (() => {
  const p = C.parseReference("john 3:16-18");
  return p && p.book === "John" && p.chapter === 3 && p.verse === 16 && p.endVerse === 18;
})());
ok("reversed verse range rejected", C.parseReference("john 3:18-16") === null);
ok("formatRange single and multi", C.formatRange("John", 3, 16, 16, true) === "John 3:16" && C.formatRange("John", 3, 16, 18, false) === "John 3:16-18");
ok("rev 22", C.parseReference("rev 22").book === "Revelation");
ok("genesis 1 glued", C.parseReference("genesis1").chapter === 1);
ok("invalid book", C.parseReference("zzz 99") === null);
ok("invalid chapter", C.parseReference("jude 2") === null);
ok("invalid zero verse", C.parseReference("john 3:0") === null);
ok("book selection resets location", (() => {
  const p = C.bookSelectionPlace("Jude");
  return p && p.book === "Jude" && p.chapter === 1 && p.verse === 1;
})());
ok("invalid book selection", C.bookSelectionPlace("Not a book") === null);
ok("next wraps to next book", (() => {
  const n = C.nextChapter("Malachi", 4);
  return n.book === "Matthew" && n.chapter === 1;
})());
ok("prev wraps to prev book", (() => {
  const n = C.prevChapter("Matthew", 1);
  return n.book === "Malachi" && n.chapter === 4;
})());
ok("compact ref", C.formatRef("John", 3, 16, true) === "John 3:16");

const bible = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data/bsb.json"), "utf8"));
ok("bsb 66", bible.books.length === 66);
ok("bsb chapter counts match canon", C.BOOKS.every((book) => {
  const dataBook = bible.books.find((candidate) => candidate.id === book.id);
  return dataBook && dataBook.chapters.length === book.chapters;
}));
ok("bsb chapters are populated", bible.books.every((book) =>
  book.chapters.every((chapter) => Array.isArray(chapter) && chapter.length > 0)
));
const john = bible.books.find((b) => b.id === "John");
ok("bsb john 3:16", john.chapters[2][15].indexOf("God so loved the world") !== -1);
ok("psalm 119 length", bible.books.find((b) => b.id === "Psalms").chapters[118].length === 176);
ok("valid final verse", M.resolveReference("john 3:36", bible).verse === 36);
ok("reject verse beyond chapter", M.resolveReference("john 3:37", bible) === null);
ok("reject far-out verse", M.resolveReference("john 3:999", bible) === null);

const johnFive = M.versesFor(bible, "John", 5);
ok("omitted verse keeps its number", johnFive[3].n === 4);
ok("omitted verse is labeled", johnFive[3].omitted && johnFive[3].text === M.OMITTED_VERSE_TEXT);
ok("reader model has no blank rows", bible.books.every((book) =>
  book.chapters.every((chapter, index) =>
    M.versesFor(bible, book.id, index + 1).every((v) => typeof v.text === "string" && v.text.trim() !== "")
  )
));

ok("valid state is restored", (() => {
  const p = M.parseState('{"book":"John","chapter":3,"verse":16}', bible);
  return p.book === "John" && p.chapter === 3 && p.verse === 16;
})());
ok("stale state verse is clamped", M.parseState('{"book":"John","chapter":3,"verse":999}', bible).verse === 36);
ok("fractional state verse is rejected", M.parseState('{"book":"John","chapter":3,"verse":1.5}', bible).verse === 1);
ok("malformed state uses defaults", (() => {
  const p = M.parseState('{broken', bible);
  return p.book === C.DEFAULT_BOOK && p.chapter === C.DEFAULT_CHAPTER && p.verse === C.DEFAULT_VERSE;
})());
ok("invalid state location uses defaults", (() => {
  const p = M.parseState('{"book":"Jude","chapter":119,"verse":4}', bible);
  return p.book === "Jude" && p.chapter === C.DEFAULT_CHAPTER && p.verse === 4;
})());
ok("state preserves verse before bible loads", (() => {
  const p = M.parseState('{"book":"John","chapter":3,"verse":16}', null);
  return p.book === "John" && p.chapter === 3 && p.verse === 16;
})());
ok("shared bible cache stores and indexes once", (() => {
  M.clearCachedBible();
  const miss = M.getCachedBible("/tmp/bsb.json");
  const stored = M.setCachedBible("/tmp/bsb.json", bible);
  const dup = M.setCachedBible("/tmp/bsb.json", { translation: "BSB", books: [] });
  const hit = M.getCachedBible("/tmp/bsb.json");
  const count = M.verseCount(hit, "Psalms", 119);
  const bad = M.setCachedBible("/tmp/bad.json", { books: "nope" });
  M.clearCachedBible();
  return miss === null && stored === bible && dup === bible && hit === bible && count === 176 && bad === null;
})());
ok("formatVerseCopy formats reference and text", (() => {
  const s = M.formatVerseCopy(bible, "John", 3, 16);
  return typeof s === "string" && s.startsWith("John 3:16 — ") && s.indexOf("God so loved the world") !== -1;
})());
ok("formatVerseCopy labels omitted verses", M.formatVerseCopy(bible, "John", 5, 4) === "John 5:4 — " + M.OMITTED_VERSE_TEXT);
ok("formatVerseCopy uses custom omitted text", M.formatVerseCopy(bible, "John", 5, 4, "Omitted") === "John 5:4 — Omitted");
ok("formatVerseCopy rejects invalid verse", M.formatVerseCopy(bible, "John", 3, 999) === null && M.formatVerseCopy(null, "John", 3, 16) === null);
ok("resolveReference accepts valid range and rejects out-of-bounds end", (() => {
  const okRange = M.resolveReference("john 3:16-18", bible);
  const badRange = M.resolveReference("john 3:16-99", bible);
  return okRange && okRange.verse === 16 && okRange.endVerse === 18 && badRange === null;
})());
ok("formatRangeCopy formats passage", (() => {
  const s = M.formatRangeCopy(bible, "John", 3, 16, 17);
  return typeof s === "string" && s.startsWith("John 3:16-17 — 16 ") && s.indexOf(" 17 ") !== -1;
})());

const enStrings = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "i18n/en.json"), "utf8"));
const requiredKeys = [
  "header.previousChapter",
  "header.nextChapter",
  "header.copyVerse",
  "header.books",
  "search.placeholder",
  "search.invalidReference",
  "error.loadFailed",
  "status.copied",
  "browse.oldTestament",
  "browse.newTestament",
  "browse.backToBooks",
  "verse.omitted"
];
ok("i18n en catalog has all keys", requiredKeys.every((k) => typeof enStrings[k] === "string" && enStrings[k].length > 0));

console.log(fail === 0 ? `\n${pass} passed` : `\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
