import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "Canon.js" as Canon
import "Model.js" as Model

Panel {
  id: root
  moduleName: "andrewbacon.canon-bsb"
  manageIpc: false

  property var anchorItem: null
  property var hostWidget: null
  readonly property var barIdentity: hostWidget || root

  readonly property string biblePath: Model.fileUrlToPath(Qt.resolvedUrl("data/bsb.json"))
  property var bible: null
  property bool bibleRequested: false
  property bool bibleLoaded: false
  property bool bibleLoadFailed: false
  property string book: Canon.DEFAULT_BOOK
  property int chapter: Canon.DEFAULT_CHAPTER
  property int verse: Canon.DEFAULT_VERSE
  property int verseEnd: 0
  property string searchErrorKey: ""
  property string copiedRef: ""
  property string browseMode: "read" // read | books | chapters
  property string browseTestament: "ot"
  property string browseBook: ""
  property int browseBookIndex: 0
  property int browseChapterIndex: 0
  property bool stateReady: false

  readonly property string searchError: root.searchErrorKey !== "" ? strings.t(root.searchErrorKey) : ""
  readonly property string statusNotice: root.copiedRef !== "" ? strings.t("status.copied").arg(root.copiedRef) : ""

  Commons.Translations {
    id: strings
    directory: Qt.resolvedUrl("i18n")
  }

  readonly property color contentForeground: bar ? bar.foreground : Commons.Color.foreground
  readonly property color mutedForeground: Commons.Color.muted
  readonly property color accentColor: Commons.Color.accent
  readonly property string contentFontFamily: bar ? bar.fontFamily : Style.font.family

  readonly property var currentVerses: Model.versesFor(root.bible, root.book, root.chapter)
  readonly property string label: Canon.formatRef(root.book, root.chapter, root.verse, true)
  readonly property var verticalLabelLines: [
    currentBookInfo ? currentBookInfo.abbrev : root.book,
    root.chapter + ":" + root.verse
  ]
  readonly property string tooltipLabel: Canon.formatRef(root.book, root.chapter, root.verse, false) + " · BSB"
  readonly property var otBooks: Canon.booksForTestament("ot")
  readonly property var ntBooks: Canon.booksForTestament("nt")
  readonly property var browseBooks: root.browseTestament === "nt" ? root.ntBooks : root.otBooks
  readonly property var currentBookInfo: Canon.bookById(root.book)
  readonly property string activeBrowseBook: root.browseBook || root.book
  readonly property var browseBookInfo: Canon.bookById(root.activeBrowseBook)
  readonly property int chapterTotal: browseBookInfo ? browseBookInfo.chapters : 0
  readonly property string headerTitle: root.browseMode === "chapters" && root.browseBookInfo
    ? root.browseBookInfo.name
    : Canon.formatRef(root.book, root.chapter, 0, false)

  function ensureBibleLoaded() {
    if (root.bible) return
    var cached = Model.getCachedBible(root.biblePath)
    if (cached) {
      root.finishBibleLoad(cached)
      return
    }
    root.bibleLoadFailed = false
    root.bibleLoaded = false
    root.bibleRequested = true
  }

  function finishBibleLoad(data) {
    root.bible = data
    root.bibleLoadFailed = !data
    root.bibleLoaded = true
    if (data) {
      root.verse = Model.clampVerse(data, root.book, root.chapter, root.verse)
      Qt.callLater(root.scrollToVerse)
    }
  }

  function open() {
    root.ensureBibleLoaded()
    root.controller.show()
    Qt.callLater(root.scrollToVerse)
  }

  function close() {
    // Release the full-screen KeyboardPanel input surface before optional
    // cleanup so a host API or persistence error cannot leave it mapped.
    root.controller.hide()
    root.browseMode = "read"
    root.browseBook = ""
    root.searchErrorKey = ""
    root.copiedRef = ""
    statusNoticeTimer.stop()
    root.persist()
  }

  function toggle() {
    if (root.opened) root.close()
    else root.open()
  }

  function switchPanel(direction) {
    if (root.bar && typeof root.bar.switchPanelFrom === "function")
      return root.bar.switchPanelFrom(root.barIdentity, direction)
    return false
  }

  function persist() {
    if (!root.stateReady) return
    stateFile.setText(Model.serializeState(root.book, root.chapter, root.verse))
  }

  function applyPlace(bookId, chapter, verse, persistNow, endVerse) {
    if (!Canon.isValidPlace(bookId, chapter, 1)) return false
    root.book = bookId
    root.chapter = chapter
    root.verse = Model.clampVerse(root.bible, bookId, chapter, verse || 1)
    root.verseEnd = (typeof endVerse === "number" && endVerse > root.verse)
      ? Model.clampVerse(root.bible, bookId, chapter, endVerse)
      : 0
    root.searchErrorKey = ""
    root.browseMode = "read"
    root.browseBook = ""
    if (persistNow !== false) root.persist()
    Qt.callLater(root.scrollToVerse)
    return true
  }

  function stepChapter(delta) {
    var next = delta > 0
      ? Canon.nextChapter(root.book, root.chapter)
      : Canon.prevChapter(root.book, root.chapter)
    root.applyPlace(next.book, next.chapter, 1, true)
  }

  function submitSearch() {
    var content = panel.loadedContent
    if (!content) return
    var parsed = Model.resolveReference(content.searchField.text, root.bible)
    if (!parsed) {
      root.searchErrorKey = "search.invalidReference"
      return
    }
    if (!root.applyPlace(parsed.book, parsed.chapter, parsed.verse, true, parsed.endVerse)) {
      root.searchErrorKey = "search.invalidReference"
      return
    }
    content.searchField.text = ""
    content.forceActiveFocus()
  }

  function scrollToVerse() {
    var content = panel.loadedContent
    if (!content || !content.verseList || !content.verseList.count) return
    var idx = Math.max(0, Math.min(content.verseList.count - 1, root.verse - 1))
    content.verseList.positionViewAtIndex(idx, ListView.Contain)
  }

  function copyVerse(verseNumber) {
    var hasRange = root.verseEnd > root.verse
    var copyRange = hasRange && (verseNumber === undefined || verseNumber === null
      || (verseNumber >= root.verse && verseNumber <= root.verseEnd))
    var startVerse = copyRange ? root.verse : (verseNumber || root.verse)
    var endVerse = copyRange ? root.verseEnd : 0
    var text = Model.formatRangeCopy(root.bible, root.book, root.chapter, startVerse, endVerse, strings.t("verse.omitted"))
    if (!text) return
    Quickshell.execDetached(["wl-copy", "--trim-newline", "--", text])
    root.copiedRef = Canon.formatRange(root.book, root.chapter, startVerse, endVerse, true)
    statusNoticeTimer.restart()
  }

  function bookIndexIn(list, bookId) {
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === bookId) return i
    }
    return 0
  }

  function setBrowseTestament(which) {
    if (which !== "ot" && which !== "nt") return
    root.browseTestament = which
    root.browseBookIndex = root.bookIndexIn(root.browseBooks, root.book)
    Qt.callLater(root.scrollBrowseView)
  }

  function openBooks(testament, focusBookId) {
    root.browseTestament = testament || root.browseTestament
    root.browseBook = ""
    root.browseMode = "books"
    root.browseBookIndex = root.bookIndexIn(root.browseBooks, focusBookId || root.book)
    Qt.callLater(root.scrollBrowseView)
  }

  function toggleBooksBrowse() {
    if (root.browseMode === "read") {
      root.openBooks(root.currentBookInfo && root.currentBookInfo.testament === "nt" ? "nt" : "ot")
    } else {
      root.browseBook = ""
      root.browseMode = "read"
    }
  }

  function stepBrowseBack() {
    if (root.browseMode === "chapters") {
      var prevBook = root.activeBrowseBook
      root.openBooks(root.browseBookInfo ? root.browseBookInfo.testament : root.browseTestament, prevBook)
    } else if (root.browseMode === "books") {
      root.browseBook = ""
      root.browseMode = "read"
    }
  }

  function pickBook(id) {
    var bookInfo = Canon.bookById(id)
    if (!bookInfo) return
    if (bookInfo.chapters === 1) {
      root.applyPlace(bookInfo.id, 1, 1, true)
      return
    }
    root.browseBook = bookInfo.id
    root.browseChapterIndex = bookInfo.id === root.book ? Math.max(0, root.chapter - 1) : 0
    root.browseMode = "chapters"
    Qt.callLater(root.scrollBrowseView)
  }

  function pickChapter(n) {
    root.applyPlace(root.activeBrowseBook, n, 1, true)
  }

  function chapterGridColumns() {
    var content = panel.loadedContent
    if (!content || !content.chaptersGrid || content.chaptersGrid.cellWidth <= 0) return 1
    return Math.max(1, Math.floor(content.chaptersGrid.width / content.chaptersGrid.cellWidth))
  }

  function scrollBrowseView() {
    var content = panel.loadedContent
    if (!content) return
    if (root.browseMode === "books" && content.booksList && content.booksList.count > 0) {
      var bIdx = Math.max(0, Math.min(content.booksList.count - 1, root.browseBookIndex))
      content.booksList.positionViewAtIndex(bIdx, ListView.Contain)
    } else if (root.browseMode === "chapters" && content.chaptersGrid && content.chaptersGrid.count > 0) {
      var cIdx = Math.max(0, Math.min(content.chaptersGrid.count - 1, root.browseChapterIndex))
      content.chaptersGrid.positionViewAtIndex(cIdx, GridView.Contain)
    }
  }

  function moveBrowse(dx, dy) {
    if (root.browseMode === "books") {
      if (dx < 0) root.setBrowseTestament("ot")
      else if (dx > 0) root.setBrowseTestament("nt")
      if (dy !== 0 && root.browseBooks.length > 0) {
        root.browseBookIndex = Math.max(0, Math.min(root.browseBooks.length - 1, root.browseBookIndex + dy))
        root.scrollBrowseView()
      }
      return
    }
    if (root.browseMode === "chapters" && root.chapterTotal > 0) {
      var cols = root.chapterGridColumns()
      var next = root.browseChapterIndex + dx + dy * cols
      root.browseChapterIndex = Math.max(0, Math.min(root.chapterTotal - 1, next))
      root.scrollBrowseView()
    }
  }

  function activateCurrent() {
    if (root.browseMode === "read") {
      root.persist()
    } else if (root.browseMode === "books") {
      var list = root.browseBooks
      if (root.browseBookIndex >= 0 && root.browseBookIndex < list.length)
        root.pickBook(list[root.browseBookIndex].id)
    } else if (root.browseMode === "chapters") {
      if (root.browseChapterIndex >= 0 && root.browseChapterIndex < root.chapterTotal)
        root.pickChapter(root.browseChapterIndex + 1)
    }
  }

  Timer {
    id: statusNoticeTimer
    interval: 1800
    running: false
    onTriggered: root.copiedRef = ""
  }

  Loader {
    id: bibleLoader
    active: root.bibleRequested && !root.bibleLoaded
    sourceComponent: Component {
      FileView {
        path: root.biblePath
        printErrors: false
        onLoaded: {
          var parsed = null
          try { parsed = JSON.parse(text()) } catch (e) { parsed = null }
          var cached = Model.setCachedBible(root.biblePath, parsed)
          root.finishBibleLoad(cached)
        }
        onLoadFailed: root.finishBibleLoad(null)
      }
    }
  }

  FileView {
    id: stateFile
    path: Quickshell.env("HOME") + "/.local/state/omarchy/settings/canon.json"
    watchChanges: true
    atomicWrites: true
    printErrors: false
    onLoaded: {
      var place = Model.parseState(text(), root.bible)
      root.applyPlace(place.book, place.chapter, place.verse, false)
      root.stateReady = true
    }
    onLoadFailed: {
      root.applyPlace(Canon.DEFAULT_BOOK, Canon.DEFAULT_CHAPTER, Canon.DEFAULT_VERSE, false)
      root.stateReady = true
    }
    onFileChanged: reload()
  }

  KeyboardPanel {
    id: panel
    anchorItem: root.anchorItem
    owner: root.barIdentity
    bar: root.bar
    open: root.opened
    focusTarget: panel.loadedContent
    contentWidth: panel.fittedContentWidth(Style.space(380))
    contentHeight: panel.fittedContentHeight(Style.space(520))

    content: PanelKeyCatcher {
      id: keyCatcher
      property alias searchField: searchField
      property alias verseList: verseList
      property alias booksList: booksList
      property alias chaptersGrid: chaptersGrid
      anchors.fill: parent
      blocked: searchField.activeFocus
      onMoveRequested: function(dx, dy) {
        if (root.browseMode !== "read") {
          root.moveBrowse(dx, dy)
          return
        }
        if (dx !== 0) root.stepChapter(dx)
        if (dy < 0) {
          root.verseEnd = 0
          root.verse = Math.max(1, root.verse - 1)
        }
        if (dy > 0) {
          root.verseEnd = 0
          root.verse = Model.clampVerse(root.bible, root.book, root.chapter, root.verse + 1)
        }
        if (dy !== 0) root.scrollToVerse()
      }
      onCloseRequested: root.close()
      onTabRequested: function(direction) { root.switchPanel(direction) }
      onActivateRequested: root.activateCurrent()
      onTextKey: function(t, modifiers) {
        if ((modifiers & (Qt.ControlModifier | Qt.AltModifier | Qt.MetaModifier)) !== 0) return
        if (t === "/") {
          searchField.forceActiveFocus()
          searchField.selectAll()
        } else if (t === "y" && root.browseMode === "read") {
          root.copyVerse()
        } else if (t === "b" || t === "B") {
          root.toggleBooksBrowse()
        }
      }
      Keys.onPressed: function(event) {
        if (keyCatcher.blocked) return
        if (event.key === Qt.Key_Backspace && root.browseMode !== "read") {
          root.stepBrowseBack()
          event.accepted = true
        } else if (event.key === Qt.Key_C && (event.modifiers & Qt.ControlModifier) && root.browseMode === "read") {
          root.copyVerse()
          event.accepted = true
        }
      }

      ColumnLayout {
        id: content
        anchors.fill: parent
        spacing: Style.space(10)

        RowLayout {
          id: headerRow
          Layout.fillWidth: true
          spacing: Style.space(8)

          Button {
            Layout.preferredWidth: Style.space(28)
            Layout.preferredHeight: Style.space(28)
            horizontalPadding: 0
            verticalPadding: 0
            iconText: Commons.I18n.rightToLeft ? "󰒭" : "󰒮"
            tooltipText: strings.t("header.previousChapter")
            foreground: root.contentForeground
            onClicked: root.stepChapter(-1)
          }

          ColumnLayout {
            Layout.fillWidth: true
            spacing: Style.space(2)

            Text {
              Layout.fillWidth: true
              textFormat: Text.PlainText
              text: root.headerTitle
              color: root.contentForeground
              font.family: root.contentFontFamily
              font.pixelSize: Style.font.subtitle
              font.bold: true
              elide: Text.ElideRight
              horizontalAlignment: Text.AlignHCenter
            }

            Text {
              Layout.fillWidth: true
              textFormat: Text.PlainText
              text: root.statusNotice !== "" ? root.statusNotice : "BSB"
              color: root.statusNotice !== "" ? root.accentColor : root.mutedForeground
              font.family: root.contentFontFamily
              font.pixelSize: Style.font.caption
              elide: Text.ElideRight
              horizontalAlignment: Text.AlignHCenter
            }
          }

          Button {
            Layout.preferredWidth: Style.space(28)
            Layout.preferredHeight: Style.space(28)
            horizontalPadding: 0
            verticalPadding: 0
            iconText: Commons.I18n.rightToLeft ? "󰒮" : "󰒭"
            tooltipText: strings.t("header.nextChapter")
            foreground: root.contentForeground
            onClicked: root.stepChapter(1)
          }

          Button {
            visible: root.browseMode === "read"
            enabled: !root.bibleLoadFailed && root.bible !== null
            Layout.preferredWidth: Style.space(28)
            Layout.preferredHeight: Style.space(28)
            horizontalPadding: 0
            verticalPadding: 0
            iconText: root.copiedRef !== "" ? "󰄬" : "󰆏"
            foreground: root.copiedRef !== "" ? root.accentColor : root.mutedForeground
            tooltipText: strings.t("header.copyVerse")
            onClicked: root.copyVerse()
          }

          Button {
            Layout.preferredWidth: Style.space(28)
            Layout.preferredHeight: Style.space(28)
            horizontalPadding: 0
            verticalPadding: 0
            iconText: "󰂻"
            foreground: root.browseMode === "read" ? root.mutedForeground : root.accentColor
            tooltipText: strings.t("header.books")
            onClicked: root.toggleBooksBrowse()
          }
        }

        TextField {
          id: searchField
          Layout.fillWidth: true
          placeholderText: strings.t("search.placeholder")
          foreground: root.contentForeground
          font.family: root.contentFontFamily
          onTextChanged: root.searchErrorKey = ""
          Keys.onReturnPressed: root.submitSearch()
          Keys.onEnterPressed: root.submitSearch()
          Keys.onEscapePressed: {
            root.searchErrorKey = ""
            if (text !== "") {
              text = ""
              keyCatcher.forceActiveFocus()
            } else {
              keyCatcher.forceActiveFocus()
              root.close()
            }
          }
        }

        Text {
          Layout.fillWidth: true
          visible: root.searchError !== ""
          textFormat: Text.PlainText
          text: root.searchError
          color: root.bar ? root.bar.urgent : Commons.Color.urgent
          font.family: root.contentFontFamily
          font.pixelSize: Style.font.caption
        }

        Text {
          Layout.fillWidth: true
          visible: root.bibleLoadFailed && root.browseMode === "read"
          textFormat: Text.PlainText
          text: strings.t("error.loadFailed")
          color: root.bar ? root.bar.urgent : Commons.Color.urgent
          font.family: root.contentFontFamily
          font.pixelSize: Style.font.bodySmall
          wrapMode: Text.WordWrap
        }

        ListView {
          id: verseList
          Layout.fillWidth: true
          Layout.fillHeight: true
          clip: true
          visible: root.browseMode === "read" && !root.bibleLoadFailed
          spacing: Style.space(4)
          boundsBehavior: Flickable.StopAtBounds
          model: root.currentVerses
          Component.onCompleted: Qt.callLater(root.scrollToVerse)

          delegate: Rectangle {
            required property var modelData
            readonly property bool inSelection: root.verseEnd > root.verse
              ? (modelData.n >= root.verse && modelData.n <= root.verseEnd)
              : (modelData.n === root.verse)
            width: verseList.width
            height: verseText.implicitHeight + Style.space(8)
            radius: Style.cornerRadius
            color: inSelection
              ? Style.selectedFillFor(root.contentForeground, root.accentColor)
              : (verseMouse.containsMouse
                ? Style.hoverFillFor(root.contentForeground, root.accentColor)
                : "transparent")

            Text {
              id: verseText
              anchors.left: parent.left
              anchors.right: parent.right
              anchors.verticalCenter: parent.verticalCenter
              anchors.leftMargin: Style.space(6)
              anchors.rightMargin: Style.space(6)
              textFormat: Text.PlainText
              text: Commons.I18n.formatNumber(modelData.n) + "  " + (modelData.omitted ? strings.t("verse.omitted") : modelData.text)
              color: inSelection ? root.accentColor : (modelData.omitted ? root.mutedForeground : root.contentForeground)
              font.italic: modelData.omitted
              font.family: root.contentFontFamily
              font.pixelSize: Style.font.bodySmall
              wrapMode: Text.WordWrap
            }

            MouseArea {
              id: verseMouse
              anchors.fill: parent
              hoverEnabled: true
              acceptedButtons: Qt.LeftButton | Qt.RightButton
              cursorShape: Qt.PointingHandCursor
              onClicked: function(mouse) {
                if (mouse.button === Qt.RightButton) {
                  if (!inSelection) {
                    root.verse = modelData.n
                    root.verseEnd = 0
                    root.persist()
                  }
                  root.copyVerse(modelData.n)
                  return
                }
                root.verse = modelData.n
                root.verseEnd = 0
                root.persist()
              }
            }
          }
        }

        ColumnLayout {
          Layout.fillWidth: true
          Layout.fillHeight: true
          visible: root.browseMode !== "read"
          spacing: Style.space(8)

          RowLayout {
            Layout.fillWidth: true
            spacing: Style.space(6)
            visible: root.browseMode === "books"

            Button {
              Layout.fillWidth: true
              text: strings.t("browse.oldTestament")
              selected: root.browseTestament === "ot"
              bordered: true
              foreground: root.contentForeground
              onClicked: root.setBrowseTestament("ot")
            }

            Button {
              Layout.fillWidth: true
              text: strings.t("browse.newTestament")
              selected: root.browseTestament === "nt"
              bordered: true
              foreground: root.contentForeground
              onClicked: root.setBrowseTestament("nt")
            }
          }

          RowLayout {
            Layout.fillWidth: true
            visible: root.browseMode === "chapters"

            Button {
              iconText: Commons.I18n.rightToLeft ? "󰅂" : "󰅁"
              text: strings.t("browse.backToBooks")
              bordered: true
              foreground: root.contentForeground
              onClicked: root.stepBrowseBack()
            }

            Item { Layout.fillWidth: true }
          }

          ListView {
            id: booksList
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            visible: root.browseMode === "books"
            model: root.browseBooks
            boundsBehavior: Flickable.StopAtBounds
            delegate: Rectangle {
              required property int index
              required property var modelData
              readonly property bool isCurrent: modelData.id === root.book
              readonly property bool isCursor: index === root.browseBookIndex
              width: ListView.view ? ListView.view.width : 0
              height: Style.space(28)
              radius: Style.cornerRadius
              color: isCurrent
                ? Style.selectedFillFor(root.contentForeground, root.accentColor)
                : (isCursor || bookMouse.containsMouse
                  ? Style.hoverFillFor(root.contentForeground, root.accentColor)
                  : "transparent")
              border.width: isCursor ? Style.spacing.hairline : 0
              border.color: Style.hoverBorderFor(root.contentForeground, root.accentColor)

              Text {
                anchors.verticalCenter: parent.verticalCenter
                anchors.left: parent.left
                anchors.leftMargin: Style.space(6)
                anchors.right: parent.right
                anchors.rightMargin: Style.space(6)
                textFormat: Text.PlainText
                text: modelData.name
                elide: Text.ElideRight
                color: isCurrent ? root.accentColor : root.contentForeground
                font.family: root.contentFontFamily
                font.pixelSize: Style.font.bodySmall
              }

              MouseArea {
                id: bookMouse
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onClicked: root.pickBook(modelData.id)
              }
            }
          }

          GridView {
            id: chaptersGrid
            Layout.fillWidth: true
            Layout.fillHeight: true
            visible: root.browseMode === "chapters"
            layoutDirection: LayoutMirroring.enabled ? Qt.RightToLeft : Qt.LeftToRight
            cellWidth: Style.space(40)
            cellHeight: Style.space(32)
            clip: true
            model: root.chapterTotal
            delegate: Rectangle {
              required property int index
              readonly property bool isCurrent: root.activeBrowseBook === root.book && (index + 1) === root.chapter
              readonly property bool isCursor: index === root.browseChapterIndex
              width: Style.space(36)
              height: Style.space(28)
              radius: Style.cornerRadius
              color: isCurrent
                ? Style.selectedFillFor(root.contentForeground, root.accentColor)
                : (isCursor || chapterMouse.containsMouse
                  ? Style.hoverFillFor(root.contentForeground, root.accentColor)
                  : "transparent")
              border.width: isCursor ? Style.spacing.hairline : 0
              border.color: Style.hoverBorderFor(root.contentForeground, root.accentColor)

              Text {
                anchors.centerIn: parent
                textFormat: Text.PlainText
                text: Commons.I18n.formatNumber(index + 1)
                color: isCurrent ? root.accentColor : root.contentForeground
                font.family: root.contentFontFamily
                font.pixelSize: Style.font.bodySmall
              }

              MouseArea {
                id: chapterMouse
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onClicked: root.pickChapter(index + 1)
              }
            }
          }
        }
      }
    }
  }
}
