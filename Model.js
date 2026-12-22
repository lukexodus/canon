.pragma library

.import "Canon.js" as Canon

var STATE_VERSION = 1
var OMITTED_VERSE_TEXT = "Not included in this translation."

var _cachedBible = null
var _cachedBiblePath = ""
var _cachedBookIndex = null

function getCachedBible(path) {
  var key = String(path || "")
  return key && _cachedBiblePath === key ? _cachedBible : null
}

function setCachedBible(path, data) {
  var key = String(path || "")
  if (!key || !data || !Array.isArray(data.books)) return null
  if (_cachedBible && _cachedBiblePath === key) return _cachedBible
  var index = {}
  for (var i = 0; i < data.books.length; i++) {
    var b = data.books[i]
    if (b && typeof b.id === "string") index[b.id] = b
  }
  _cachedBiblePath = key
  _cachedBible = data
  _cachedBookIndex = index
  return _cachedBible
}

function clearCachedBible() {
  _cachedBiblePath = ""
  _cachedBible = null
  _cachedBookIndex = null
}

function fileUrlToPath(url) {
  var s = String(url || "")
  if (s.indexOf("file://") === 0) {
    s = s.substring(7)
    if (s.charAt(0) !== "/") s = "/" + s
    try { s = decodeURIComponent(s) } catch (e) {}
  }
  return s
}

function _chapterArray(bible, bookId, chapter) {
  if (!bible || !bible.books || !chapter || chapter < 1) return null
  if (bible === _cachedBible && _cachedBookIndex) {
    var cachedBook = _cachedBookIndex[bookId]
    return cachedBook && cachedBook.chapters ? (cachedBook.chapters[chapter - 1] || null) : null
  }
  for (var i = 0; i < bible.books.length; i++) {
    var b = bible.books[i]
    if (b.id !== bookId) continue
    return b.chapters[chapter - 1] || null
  }
  return null
}

function versesFor(bible, bookId, chapter) {
  var ch = _chapterArray(bible, bookId, chapter)
  if (!ch) return []
  var out = []
  for (var v = 0; v < ch.length; v++) {
    var text = typeof ch[v] === "string" ? ch[v].trim() : ""
    var omitted = text === ""
    out.push({
      n: v + 1,
      text: omitted ? OMITTED_VERSE_TEXT : text,
      omitted: omitted
    })
  }
  return out
}

function verseCount(bible, bookId, chapter) {
  var ch = _chapterArray(bible, bookId, chapter)
  return ch ? ch.length : 0
}

function formatVerseCopy(bible, bookId, chapter, verse, omittedText) {
  var ch = _chapterArray(bible, bookId, chapter)
  if (!ch || typeof verse !== "number" || verse < 1 || verse > ch.length || Math.floor(verse) !== verse)
    return null
  var raw = typeof ch[verse - 1] === "string" ? ch[verse - 1].trim() : ""
  var fallback = typeof omittedText === "string" && omittedText.length > 0 ? omittedText : OMITTED_VERSE_TEXT
  var text = raw === "" ? fallback : raw
  return Canon.formatRef(bookId, chapter, verse, false) + " — " + text
}

function formatRangeCopy(bible, bookId, chapter, startVerse, endVerse, omittedText) {
  if (!endVerse || endVerse <= startVerse)
    return formatVerseCopy(bible, bookId, chapter, startVerse, omittedText)
  var ch = _chapterArray(bible, bookId, chapter)
  if (!ch || typeof startVerse !== "number" || typeof endVerse !== "number"
      || Math.floor(startVerse) !== startVerse || Math.floor(endVerse) !== endVerse
      || startVerse < 1 || endVerse > ch.length || endVerse < startVerse)
    return null
  var fallback = typeof omittedText === "string" && omittedText.length > 0 ? omittedText : OMITTED_VERSE_TEXT
  var parts = []
  for (var v = startVerse; v <= endVerse; v++) {
    var raw = typeof ch[v - 1] === "string" ? ch[v - 1].trim() : ""
    parts.push(v + " " + (raw === "" ? fallback : raw))
  }
  return Canon.formatRange(bookId, chapter, startVerse, endVerse, false) + " — " + parts.join(" ")
}

function clampVerse(bible, bookId, chapter, verse) {
  var n = typeof verse === "number" && Math.floor(verse) === verse && verse >= 1 ? verse : 1
  if (!bible) return n
  var count = verseCount(bible, bookId, chapter)
  if (count <= 0) return 1
  if (n > count) return count
  return n
}

function resolveReference(input, bible) {
  var place = Canon.parseReference(input)
  if (!place) return null
  var count = verseCount(bible, place.book, place.chapter)
  if (count <= 0 || place.verse > count || place.endVerse > count) return null
  return place
}

function parseState(json, bible) {
  var data = null
  try { data = json ? JSON.parse(json) : null } catch (e) { data = null }
  var book = Canon.DEFAULT_BOOK
  var chapter = Canon.DEFAULT_CHAPTER
  var verse = Canon.DEFAULT_VERSE
  if (data && typeof data === "object") {
    if (typeof data.book === "string" && Canon.bookById(data.book)) book = data.book
    if (typeof data.chapter === "number" && Canon.isValidPlace(book, data.chapter, 1))
      chapter = data.chapter
    if (typeof data.verse === "number" && data.verse >= 1 && Math.floor(data.verse) === data.verse)
      verse = data.verse
  }
  verse = clampVerse(bible, book, chapter, verse)
  return { book: book, chapter: chapter, verse: verse }
}

function serializeState(book, chapter, verse) {
  return JSON.stringify({
    version: STATE_VERSION,
    translation: "BSB",
    book: book,
    chapter: chapter,
    verse: verse
  })
}
