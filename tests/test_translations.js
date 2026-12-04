#!/usr/bin/env node
"use strict";

// Tests for Translations.js — the additional-translation registry.
// Run: node tests/test_translations.js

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

const T = load("Translations.js");
let pass = 0, fail = 0;
function ok(name, cond) {
  if (cond) { pass++; console.log("PASS " + name); }
  else { fail++; console.log("FAIL " + name); }
}

const INDEX_JSON = JSON.stringify({
  translations: [
    { code: "esv", name: "English Standard Version", file: "esv.json", license: "proprietary" },
    { code: "NASB", name: "New American Standard Bible", license: "proprietary" },
    { code: "BSB", name: "should be filtered out" },
    { code: "esv", name: "duplicate, dropped" },
    null,
    "junk",
  ],
});

ok("builtin code", T.BUILTIN_CODE === "BSB");
ok("normalizeCode", T.normalizeCode(" esv ") === "ESV" && T.normalizeCode(null) === "" && T.normalizeCode(42) === "42");
ok("fileNameFor", T.fileNameFor("NKJV") === "nkjv.json");

const idx = T.parseIndex(INDEX_JSON);
ok("parseIndex count (BSB + dupe filtered)", idx.length === 2);
ok("parseIndex codes normalized", idx[0].code === "ESV" && idx[1].code === "NASB");
ok("parseIndex default file", idx[1].file === "nasb.json");
ok("parseIndex name fallback", idx[1].name === "New American Standard Bible");
ok("parseIndex garbage -> []", T.parseIndex("not json").length === 0 && T.parseIndex("").length === 0 && T.parseIndex("{}").length === 0);
ok("parseIndex bare array", T.parseIndex('[{"code":"amp"}]')[0].code === "AMP");

ok("hasCode builtin", T.hasCode(idx, "bsb") === true);
ok("hasCode present/absent", T.hasCode(idx, "ESV") === true && T.hasCode(idx, "AMP") === false);
ok("fileFor honors index file", T.fileFor(idx, "esv") === "esv.json" && T.fileFor(idx, "amp") === "amp.json");
ok("sanitizeCode keeps installed", T.sanitizeCode(idx, "nasb") === "NASB");
ok("sanitizeCode falls back to BSB", T.sanitizeCode(idx, "AMP") === "BSB" && T.sanitizeCode([], "ESV") === "BSB");
ok("sanitizeCode empty index", T.sanitizeCode([], "") === "BSB");
ok("labelFor", T.labelFor(idx, "esv") === "ESV" && T.labelFor(idx, "") === "BSB");

const opts = T.optionsFor(idx);
ok("optionsFor BSB first", opts[0].value === "BSB" && opts.length === 3 && opts[1].value === "ESV" && opts[2].value === "NASB");
ok("optionsFor empty index = BSB only", T.optionsFor([]).length === 1);

// The real generated index (if present) must parse and stay BSB-free.
const realIndexPath = path.join(__dirname, "..", "data", "translations", "index.json");
if (fs.existsSync(realIndexPath)) {
  const real = T.parseIndex(fs.readFileSync(realIndexPath, "utf8"));
  ok("real index parses, no BSB", real.length > 0 && real.every((e) => e.code !== "BSB"));
  for (const e of real) {
    const p = path.join(__dirname, "..", "data", "translations", e.file);
    ok("real file exists: " + e.file, fs.existsSync(p));
    if (fs.existsSync(p)) {
      const db = JSON.parse(fs.readFileSync(p, "utf8"));
      ok(e.code + ": 66 books, translation field", db.books.length === 66 && db.translation === e.code);
      const john = db.books.find((b) => b.id === "John");
      ok(e.code + ": John 3:16 present", john.chapters[2][15] && john.chapters[2][15].length > 20);
    }
  }
} else {
  console.log("SKIP real index (data/translations not built)");
}

// State persistence round-trip through Model.js (translation field).
const C = load("Canon.js");
const M = load("Model.js", { Canon: C });
ok("serializeState keeps translation",
  JSON.parse(M.serializeState("John", 3, 16, "numbered", "normal", [], "ESV")).translation === "ESV");
ok("serializeState defaults to BSB",
  JSON.parse(M.serializeState("John", 3, 16, "numbered", "normal", [])).translation === "BSB");
ok("parseState round-trips translation",
  M.parseState(M.serializeState("John", 3, 16, "numbered", "normal", [], "NKJV"), null).translation === "NKJV");
ok("parseState legacy state (no translation) defaults BSB",
  M.parseState('{"book":"John","chapter":3,"verse":16}', null).translation === "BSB");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
