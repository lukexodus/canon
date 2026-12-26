#!/usr/bin/env node
// Exercises Panel.qml's book/chapter browser against stubs. The functions are
// extracted from the file itself, so this covers the real source rather than a
// re-implementation; only Qt, the two views and the host callbacks are faked.
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
const panel = fs.readFileSync(path.join(ROOT, "Panel.qml"), "utf8");

const NAMES = [
  "bookIndexIn", "openBooks", "setBrowseTestament", "pickBook", "pickChapter",
  "chapterGridColumns", "scrollBrowseView", "moveBrowse", "activateCurrent",
  "stepBrowseBack", "applyPlace"
];

function extract(name) {
  const start = panel.indexOf("  function " + name + "(");
  if (start === -1) throw new Error("function not found in Panel.qml: " + name);
  let depth = 0;
  for (let i = panel.indexOf("{", start); i < panel.length; i++) {
    if (panel[i] === "{") depth++;
    else if (panel[i] === "}" && --depth === 0) return panel.slice(start, i + 1);
  }
  throw new Error("unbalanced braces in " + name);
}

function loadFile(name, extra) {
  const src = fs.readFileSync(path.join(ROOT, name), "utf8")
    .split("\n")
    .filter((l) => !l.trim().startsWith(".pragma") && !l.trim().startsWith(".import"))
    .join("\n");
  const sandbox = Object.assign({ console }, extra || {});
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: name });
  return sandbox;
}

const Canon = loadFile("Canon.js");

let pass = 0, fail = 0;
function ok(label, cond) {
  if (cond) { pass++; console.log("PASS " + label); }
  else { fail++; console.log("FAIL " + label); }
}

const calls = { positioned: [], applied: [] };

const sandbox = {
  console,
  __Canon: Canon,
  __positioned: function (which, i) { calls.positioned.push([which, i]); },
  root: null
};
vm.createContext(sandbox);
vm.runInContext(
  "var root; var Canon = __Canon;" +
  "var Qt = { callLater: function(f) { f(); } };" +
  "var ListView = { Contain: 0 }; var GridView = { Contain: 0 };" +
  "var Style = { space: function(n) { return n; } };" +
  "var booksList = { count: 0, positionViewAtIndex: function(i) { __positioned('books', i); } };" +
  "var chaptersGrid = { count: 0, cellWidth: 40, width: 200, positionViewAtIndex: function(i) { __positioned('grid', i); } };" +
  NAMES.map(extract).join("\n") +
  "\nvar fns = {" + NAMES.map((n) => n + ": " + n).join(", ") + "};",
  sandbox);
const fns = vm.runInContext("fns", sandbox);

function makeRoot(overrides) {
  const root = Object.assign({
    book: "Luke",
    chapter: 12,
    verse: 1,
    browseMode: "read",
    browseTestament: "ot",
    browseBook: "",
    browseBookIndex: 0,
    browseChapterIndex: 0,
    otBooks: Canon.booksForTestament("ot"),
    ntBooks: Canon.booksForTestament("nt"),
    currentBookInfo: Canon.bookById("Luke"),
    searchError: "",
    selectionAnchor: 1,
    selectedVerses: [1],
    persist: function () {},
    pushHistory: function () {},
    scrollToVerse: function () {}
  }, overrides || {});

  Object.defineProperty(root, "browseBooks", {
    get: function () { return root.browseTestament === "nt" ? root.ntBooks : root.otBooks; }
  });
  Object.defineProperty(root, "activeBrowseBook", {
    get: function () { return root.browseBook || root.book; }
  });
  Object.defineProperty(root, "browseBookInfo", {
    get: function () { return Canon.bookById(root.activeBrowseBook); }
  });
  Object.defineProperty(root, "browseChapterTotal", {
    get: function () { var b = root.browseBookInfo; return b ? b.chapters : 0; }
  });
  Object.defineProperty(root, "browsingCurrentBook", {
    get: function () { return root.activeBrowseBook === root.book; }
  });

  // applyPlace is replaced so a commit is observable and so the test does not
  // need a loaded bible; the real one is exercised by tests/test_canon.js.
  root.applyPlace = function (b, c, v, p) {
    calls.applied.push([b, c, v, p]);
    root.book = b; root.chapter = c; root.verse = v;
    root.browseMode = "read"; root.browseBook = "";
    return true;
  };
  for (const n of NAMES) if (n !== "applyPlace") root[n] = fns[n];
  sandbox.root = root;
  return root;
}

// --- opening the browser -------------------------------------------------
{
  const root = makeRoot();
  root.openBooks("nt");
  ok("openBooks switches testament", root.browseTestament === "nt");
  ok("openBooks opens the book list", root.browseMode === "books");
  ok("openBooks puts the cursor on the current book",
    root.browseBookIndex === root.ntBooks.findIndex((b) => b.id === "Luke"));
  ok("openBooks stages no pending book", root.browseBook === "");
}

// --- moving around -------------------------------------------------------
{
  const root = makeRoot({ browseMode: "books", browseTestament: "nt" });
  root.moveBrowse(0, 1);
  ok("moveBrowse advances the cursor", root.browseBookIndex === 1);
  root.browseBookIndex = 0;
  root.moveBrowse(0, -1);
  ok("moveBrowse clamps at the first book", root.browseBookIndex === 0);
  root.moveBrowse(1, 0);
  ok("moveBrowse right switches to the New Testament", root.browseTestament === "nt");
  root.moveBrowse(-1, 0);
  ok("moveBrowse left switches back", root.browseTestament === "ot");
}

// --- the bug this test exists for ---------------------------------------
{
  const root = makeRoot();
  const before = [root.book, root.chapter, root.verse];
  root.openBooks("nt");
  root.pickBook("John");
  ok("picking a book leaves the reading position alone",
    root.book === before[0] && root.chapter === before[1] && root.verse === before[2]);
  ok("picking a book stages it as the browsed book", root.browseBook === "John");
  ok("picking a book opens the chapter grid", root.browseMode === "chapters");
  ok("the chapter grid follows the browsed book",
    root.browseChapterTotal === Canon.bookById("John").chapters);
  ok("a different book starts its grid at chapter 1", root.browseChapterIndex === 0);

  root.stepBrowseBack();          // chapters -> books
  ok("Escape returns to the book list", root.browseMode === "books");
  ok("Escape keeps the cursor on the browsed book",
    root.ntBooks[root.browseBookIndex].id === "John");
  root.stepBrowseBack();          // books -> read
  ok("Escape then returns to reading", root.browseMode === "read");
  ok("leaving the browser still has not moved the reader",
    root.book === before[0] && root.chapter === before[1] && root.verse === before[2]);
  ok("leaving the browser clears the pending book", root.browseBook === "");
}

// --- picking the current book starts at the current chapter --------------
{
  const root = makeRoot();
  root.pickBook("Luke");
  ok("re-opening the current book starts at the current chapter",
    root.browseChapterIndex === root.chapter - 1);
  ok("the current chapter is highlighted only for the current book",
    root.browsingCurrentBook === true);
  root.pickBook("John");
  ok("another book is not treated as current", root.browsingCurrentBook === false);
}

// --- committing a chapter ------------------------------------------------
{
  const root = makeRoot();
  calls.applied.length = 0;
  root.pickBook("John");
  root.browseChapterIndex = 2;
  root.activateCurrent();
  ok("activating a chapter commits the browsed book and chapter",
    calls.applied.length === 1 && calls.applied[0][0] === "John" && calls.applied[0][1] === 3);
  ok("committing a chapter clears the pending book", root.browseBook === "");
}

// --- single-chapter books still short-circuit ----------------------------
{
  const root = makeRoot();
  calls.applied.length = 0;
  root.pickBook("Jude");
  ok("single-chapter book goes straight to reading",
    calls.applied.length === 1 && calls.applied[0][0] === "Jude" && calls.applied[0][1] === 1);
  ok("single-chapter book never opens the grid", root.browseMode !== "chapters");
}

// --- chapter cursor uses the browsed book's length ----------------------
{
  const root = makeRoot();
  root.pickBook("Haggai");                 // 2 chapters
  root.browseChapterIndex = 1;
  root.moveBrowse(1, 0);
  ok("chapter cursor clamps to the browsed book's last chapter", root.browseChapterIndex === 1);
  root.moveBrowse(0, 1);
  ok("moving down past the end stays on the last chapter", root.browseChapterIndex === 1);
}

// --- grid columns --------------------------------------------------------
{
  const root = makeRoot();
  root.pickBook("Psalms");
  root.browseChapterIndex = 0;
  root.moveBrowse(0, 1);                   // 5 columns at 200px / 40px cells
  ok("moving down advances a whole grid row", root.browseChapterIndex === 5);
  root.moveBrowse(1, 0);
  ok("moving right advances one cell", root.browseChapterIndex === 6);
}

// --- scrolling ------------------------------------------------------------
{
  const root = makeRoot({ browseMode: "books", browseTestament: "nt", browseBookIndex: 999 });
  sandbox.booksList.count = root.ntBooks.length;
  calls.positioned.length = 0;
  root.scrollBrowseView();
  ok("scrollBrowseView clamps the book cursor",
    calls.positioned.length === 1 && calls.positioned[0][1] === root.ntBooks.length - 1);

  root.browseMode = "chapters";
  root.browseBook = "Psalms";
  root.browseChapterIndex = 118;
  sandbox.chaptersGrid.count = 150;
  calls.positioned.length = 0;
  root.scrollBrowseView();
  ok("scrollBrowseView scrolls the chapter grid",
    calls.positioned.length === 1 && calls.positioned[0][0] === "grid" && calls.positioned[0][1] === 118);
}

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail === 0 ? 0 : 1);
