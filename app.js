(function () {
  'use strict';

  var state = {
    data: null,
    sheetId: null,
    query: '',
    filters: { rating: '', cat: {} },
    sortCol: 0,
    sortDir: 'asc',
    owner: false,
    ownerPending: null,
    coverCache: {},
    addCover: null,
    edit: null,
    pendingEdit: null,
    recs: { status: 'idle', items: [], notes: [], error: '', sig: '' },
    recsFocus: null
  };

  var collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });

  var el = {
    tabs: document.getElementById('tabs'),
    search: document.getElementById('search'),
    clear: document.getElementById('clear-search'),
    sortSelect: document.getElementById('sort-select'),
    sortDir: document.getElementById('sort-dir'),
    cards: document.getElementById('cards'),
    more: document.getElementById('load-more'),
    filters: document.getElementById('filters'),
    stats: document.getElementById('stats'),
    loading: document.getElementById('loading'),
    empty: document.getElementById('empty'),
    reset: document.getElementById('reset-filters'),
    count: document.getElementById('count'),
    updated: document.getElementById('updated'),
    top: document.getElementById('top'),
    addBtn: document.getElementById('add-btn'),
    settingsBtn: document.getElementById('settings-btn'),
    settingsDialog: document.getElementById('settings-dialog'),
    settingsForm: document.getElementById('settings-form'),
    settingsClear: document.getElementById('settings-clear'),
    settingsSave: document.getElementById('settings-save'),
    settingsMsg: document.getElementById('settings-msg'),
    ownerStatus: document.getElementById('owner-status'),
    setKp: document.getElementById('set-kp'),
    setRawg: document.getElementById('set-rawg'),
    setHardcover: document.getElementById('set-hardcover'),
    setGh: document.getElementById('set-gh'),
    settingsFile: document.getElementById('settings-file'),
    settingsFileBtn: document.getElementById('settings-file-btn'),
    settingsFileName: document.getElementById('settings-file-name'),
    addDialog: document.getElementById('add-dialog'),
    addTitle: document.getElementById('add-title'),
    addForm: document.getElementById('add-form'),
    addSheet: document.getElementById('add-sheet'),
    addFields: document.getElementById('add-fields'),
    addCoverBox: document.getElementById('add-cover-box'),
    addCoverLabel: document.getElementById('add-cover-label'),
    addCoverStatus: document.getElementById('add-cover-status'),
    coverResults: document.getElementById('cover-results'),
    findCover: document.getElementById('find-cover'),
    addMsg: document.getElementById('add-msg'),
    addSubmit: document.getElementById('add-submit'),
    addDelete: document.getElementById('add-delete'),
    themeBtn: document.getElementById('theme-btn'),
    toast: document.getElementById('toast'),
    toastText: document.getElementById('toast-text'),
    toastUndo: document.getElementById('toast-undo'),
    coverPreview: document.getElementById('cover-preview'),
    coverPreviewImg: document.getElementById('cover-preview-img'),
    uploadBar: document.getElementById('upload-bar'),
    recsDialog: document.getElementById('recs-dialog'),
    recsTitle: document.getElementById('recs-title'),
    recsNote: document.getElementById('recs-note'),
    recsFocus: document.getElementById('recs-focus'),
    recsState: document.getElementById('recs-state'),
    recsCards: document.getElementById('recs-cards')
  };
  el.sortBox = el.sortSelect.closest('.toolbar-right');

  function esc(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  // Раскладки клавиатуры: английская и русская (ЙЦУКЕН).
  var KB_EN = 'qwertyuiop[]asdfghjkl;\'zxcvbnm,.`';
  var KB_RU = 'йцукенгшщзхъфывапролджэячсмитьбюё';

  // Переводит текст из одной раскладки в другую: «lfhfnjq» → «дартаньян».
  function convertLayout(value, toRu) {
    var from = toRu ? KB_EN : KB_RU;
    var to = toRu ? KB_RU : KB_EN;
    var out = '';
    for (var i = 0; i < value.length; i++) {
      var ch = value.charAt(i).toLowerCase();
      var idx = from.indexOf(ch);
      out += idx === -1 ? value.charAt(i) : to.charAt(idx);
    }
    return out;
  }

  // Запрос в исходном виде и в обеих раскладках, без повторов.
  function queryVariants(query) {
    var q = String(query || '').trim().toLowerCase();
    if (!q) return [];
    var out = [q];
    var ru = convertLayout(q, true);
    var en = convertLayout(q, false);
    if (out.indexOf(ru) === -1) out.push(ru);
    if (out.indexOf(en) === -1) out.push(en);
    return out;
  }

  function matchesQuery(text, variants) {
    var s = String(text).toLowerCase();
    for (var i = 0; i < variants.length; i++) {
      if (s.indexOf(variants[i]) !== -1) return true;
    }
    return false;
  }

  // Экранирует текст и подсвечивает найденные части запроса (с учётом раскладки).
  function highlight(value, query) {
    var text = String(value);
    var variants = queryVariants(query);
    if (!variants.length) return esc(text);
    variants.sort(function (a, b) { return b.length - a.length; });
    var re = new RegExp('(' + variants.map(escapeRegExp).join('|') + ')', 'gi');
    var parts = text.split(re);
    return parts.map(function (part, i) {
      return i % 2 === 1 ? '<mark>' + esc(part) + '</mark>' : esc(part);
    }).join('');
  }

  function getSheet(id) {
    return state.data.sheets.find(function (s) { return s.id === id; }) || state.data.sheets[0];
  }

  // Вкладка «Всё» показывает записи всех листов вместе.
  var ALL_ID = 'all';

  function sheetById(id) {
    return state.data.sheets.find(function (s) { return s.id === id; }) || null;
  }

  function allEntries() {
    var list = [];
    state.data.sheets.forEach(function (sheet) {
      sheet.rows.forEach(function (row, idx) { list.push({ sheet: sheet, row: row, idx: idx }); });
    });
    return list;
  }

  // Оценка есть на каждом листе; колонку ищем по названию.
  var RATING_NAME = 'Оценка';

  function isRatingColumn(sheet, col) {
    return col >= 0 && sheet.columns[col] === RATING_NAME;
  }

  function ratingCol(sheet) {
    return sheet.columns.indexOf(RATING_NAME);
  }

  // Сериалы: сезон, серия и отметка «просмотрен полностью».
  var SEASON_NAME = 'Сезон';
  var EPISODE_NAME = 'Серия';
  var WATCHED_NAME = 'Просмотрено';
  var WATCHED_YES = 'Да';

  function isNumericColumn(sheet, col) {
    var name = sheet.columns[col];
    return isRatingColumn(sheet, col) || name === SEASON_NAME || name === EPISODE_NAME;
  }

  // Значок оценки: цвет зависит от числа (1–10).
  function ratingChipHtml(value) {
    var num = Number(String(value).replace(',', '.'));
    var cls = isFinite(num) ? Math.max(1, Math.min(10, Math.round(num))) : 5;
    return '<span class="chip rating rating-' + cls + '">★ ' + esc(String(value).replace('.', ',')) + '</span>';
  }

  function formatCell(value) {
    if (value === '' || value === null || value === undefined) return '';
    return String(value);
  }

  // Обложки-заглушки: градиент выбирается по названию, поэтому не меняется.
  var coverPalettes = [
    ['#1b5a66', '#0c2433'],
    ['#2a4d8f', '#111b3a'],
    ['#5b3d86', '#1d1738'],
    ['#8a4a2a', '#2b1a16'],
    ['#1f6b4a', '#0c2820'],
    ['#7a3155', '#2a1224'],
    ['#3d5c7a', '#101b29'],
    ['#6b5a1f', '#262112']
  ];

  function hashText(value) {
    var h = 0;
    for (var i = 0; i < value.length; i++) h = (h * 31 + value.charCodeAt(i)) >>> 0;
    return h;
  }

  function monogram(title) {
    var words = String(title).replace(/["'«»„“()\[\]]/g, ' ').split(/\s+/).filter(Boolean);
    if (!words.length) return '?';
    var first = words[0];
    if (first.length <= 3) return first.toUpperCase();
    var second = words[1] ? words[1].charAt(0) : '';
    return (first.charAt(0) + second).toUpperCase();
  }

  function isEmptyCell(value) {
    return value === '' || value === null || value === undefined || value === '-';
  }

  function cardChips(sheet, row, query) {
    var chips = [];
    var rc = ratingCol(sheet);
    if (rc >= 0) {
      var rating = formatCell(row[rc]);
      if (rating !== '') chips.push(ratingChipHtml(rating));
    }
    if (sheet.id === 'console') {
      var consoleName = formatCell(row[2]);
      if (consoleName) chips.push('<span class="chip">' + highlight(consoleName, query) + '</span>');
    } else if (sheet.id === 'pc' || sheet.id === 'mobile') {
      var difficulty = formatCell(row[1]);
      if (!isEmptyCell(difficulty)) chips.push('<span class="chip">' + highlight(difficulty, query) + '</span>');
    } else if (sheet.id === 'series') {
      var wc = sheet.columns.indexOf(WATCHED_NAME);
      var sc = sheet.columns.indexOf(SEASON_NAME);
      var ec = sheet.columns.indexOf(EPISODE_NAME);
      if (wc >= 0 && !isEmptyCell(formatCell(row[wc]))) {
        chips.push('<span class="chip watched">Просмотрен</span>');
      } else {
        var parts = [];
        if (sc >= 0 && formatCell(row[sc]).trim()) parts.push('С' + formatCell(row[sc]).trim());
        if (ec >= 0 && formatCell(row[ec]).trim()) parts.push('Э' + formatCell(row[ec]).trim());
        if (parts.length) chips.push('<span class="chip">' + esc(parts.join(' · ')) + '</span>');
      }
    }
    return chips.join('');
  }

  function cardSub(sheet, row, query) {
    if (sheet.id === 'books') return formatCell(row[1]) ? highlight(row[1], query) : '';
    if (sheet.id === 'console') {
      var difficulty = formatCell(row[1]);
      return isEmptyCell(difficulty) ? '' : highlight(difficulty, query);
    }
    return '';
  }

  var GLOBE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>';
  var RECS_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z"/><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8Z"/></svg>';

  // Ссылка на поиск в Google по записи: название + тип листа.
  function googleUrl(sheet, row) {
    var title = formatCell(row[0]);
    var suffix = sheet.id === 'films' ? ' фильм' : sheet.id === 'series' ? ' сериал' : sheet.id === 'anime' ? ' аниме' : sheet.id === 'books' ? ' книга' : ' игра';
    return 'https://www.google.com/search?q=' + encodeURIComponent(title + suffix);
  }

  function cardHtml(sheet, row, query, rowIndex, showSheet) {
    var title = formatCell(row[0]);
    var href = googleUrl(sheet, row);
    // Кнопка редактирования показывается только при введённом GitHub token.
    var editBtn = storeGet(STORE.gh)
      ? '<button class="card-edit" type="button" data-edit="' + rowIndex + '" data-sheet="' + sheet.id + '" aria-label="Редактировать запись" title="Редактировать">' +
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4l10-10-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg></button>'
      : '';
    // Обложка лежит последним элементом строки; под ней всегда есть заглушка с монограммой.
    var cover = formatCell(row[sheet.columns.length]);
    var coverSrc = coverSrcFor(cover);
    var palette = coverPalettes[hashText(title) % coverPalettes.length];
    var art = '<span class="mono" aria-hidden="true">' + esc(monogram(title)) + '</span>' +
      (cover ? '<img class="cover" src="' + esc(coverSrc) + '" alt="" loading="lazy" decoding="async">' : '');
    var artStyle = ' style="background:linear-gradient(145deg,' + palette.join(',') + ')"';
    var chips = cardChips(sheet, row, query);
    if (showSheet) chips = '<span class="chip sheet-chip">' + esc(sheet.name) + '</span>' + chips;
    var sub = cardSub(sheet, row, query);
    // Кнопка с искрами: похожие записи. Только у фильмов, сериалов и аниме; у остальных листов значка нет.
    var googleBtn = RECS_SOURCES[sheet.id]
      ? '<button class="card-google card-recs" type="button" aria-label="Показать похожие: ' + esc(title) + '">' + RECS_ICON + '</button>'
      : '';
    return '<article class="card" data-recs-sheet="' + esc(sheet.id) + '" data-recs-title="' + esc(title) + '" data-google="' + esc(href) + '">' +
      '<div class="card-art' + (cover ? ' is-loading' : '') + '"' + artStyle + '>' +
        art +
        (chips ? '<div class="chips">' + chips + '</div>' : '') +
        googleBtn +
        editBtn +
      '</div>' +
      '<h2 class="card-title"><button class="card-open" type="button" title="Найти в Google">' + highlight(title, query) + '</button></h2>' +
      (sub ? '<p class="card-sub">' + sub + '</p>' : '') +
    '</article>';
  }

  function filteredRows(sheet) {
    var rows = sheet.rows;
    var variants = queryVariants(state.query);
    if (variants.length) {
      var cols = sheet.columns.length;
      rows = rows.filter(function (row) {
        for (var c = 0; c < cols; c++) {
          if (matchesQuery(row[c], variants)) return true;
        }
        return false;
      });
    }
    if (state.sortCol !== null) {
      var col = state.sortCol;
      var dir = state.sortDir === 'desc' ? -1 : 1;
      var numeric = isNumericColumn(sheet, col);
      var indexed = rows.map(function (row, i) { return { row: row, i: i }; });
      indexed.sort(function (a, b) {
        var av = a.row[col], bv = b.row[col];
        var aEmpty = av === '' || av === null || av === undefined;
        var bEmpty = bv === '' || bv === null || bv === undefined;
        // Пустые значения всегда внизу.
        if (aEmpty && bEmpty) return a.i - b.i;
        if (aEmpty) return 1;
        if (bEmpty) return -1;
        var cmp;
        if (numeric) {
          cmp = Number(av) - Number(bv);
        } else {
          cmp = collator.compare(String(av), String(bv));
        }
        return cmp === 0 ? a.i - b.i : cmp * dir;
      });
      rows = indexed.map(function (x) { return x.row; });
    }
    return rows;
  }

  function renderTabs() {
    var tabs = ['<button class="tab" type="button" role="tab" id="tab-' + ALL_ID + '" aria-selected="' + (state.sheetId === ALL_ID) + '" aria-controls="cards" data-sheet="' + ALL_ID + '">Всё<span class="n">' + state.data.totalRows + '</span></button>'];
    state.data.sheets.forEach(function (sheet) {
      tabs.push('<button class="tab" type="button" role="tab" id="tab-' + sheet.id + '" aria-selected="' + (sheet.id === state.sheetId) + '" aria-controls="cards" data-sheet="' + sheet.id + '">' +
        esc(sheet.name) + '<span class="n">' + sheet.rows.length + '</span></button>');
    });
    el.tabs.innerHTML = tabs.join('');
  }

  function renderSortSelect(sheet) {
    var options = ['<option value="">Без сортировки</option>'];
    el.sortBox.hidden = false;
    if (sheet.id === ALL_ID) {
      options.push('<option value="0">Название</option>');
    } else {
      sheet.columns.forEach(function (name, i) {
        options.push('<option value="' + i + '">' + esc(name) + '</option>');
      });
    }
    el.sortSelect.innerHTML = options.join('');
    el.sortSelect.value = state.sortCol === null ? '' : String(state.sortCol);
    renderSortDir();
  }

  // Кнопка порядка сортировки: по возрастанию / по убыванию.
  function renderSortDir() {
    var asc = state.sortDir !== 'desc';
    el.sortDir.textContent = asc ? '↑' : '↓';
    el.sortDir.title = asc ? 'По возрастанию' : 'По убыванию';
    el.sortDir.setAttribute('aria-label', 'Порядок сортировки: ' + (asc ? 'по возрастанию' : 'по убыванию'));
    el.sortDir.disabled = state.sortCol === null;
  }

  // Записи всех листов: поиск и сортировка по названию.
  function filteredEntries() {
    var list = allEntries();
    var variants = queryVariants(state.query);
    if (variants.length) {
      list = list.filter(function (e) {
        for (var c = 0; c < e.sheet.columns.length; c++) {
          if (matchesQuery(e.row[c], variants)) return true;
        }
        return false;
      });
    }
    if (state.filters.rating) {
      list = list.filter(function (e) { return ratingMatches(ratingNumber(e.sheet, e.row), state.filters.rating); });
    }
    if (state.sortCol !== null) {
      var dir = state.sortDir === 'desc' ? -1 : 1;
      var indexed = list.map(function (e, i) { return { e: e, i: i }; });
      indexed.sort(function (a, b) {
        var av = a.e.row[0], bv = b.e.row[0];
        var aEmpty = av === '' || av === null || av === undefined;
        var bEmpty = bv === '' || bv === null || bv === undefined;
        if (aEmpty && bEmpty) return a.i - b.i;
        if (aEmpty) return 1;
        if (bEmpty) return -1;
        var cmp = collator.compare(String(av), String(bv));
        return cmp === 0 ? a.i - b.i : cmp * dir;
      });
      list = indexed.map(function (x) { return x.e; });
    }
    return list;
  }

  // ---------- Фильтры по оценке и категориям ----------

  var RATING_FILTERS = [
    ['', 'Любая оценка'],
    ['10', 'Оценка 10'],
    ['9', 'Оценка 9–10'],
    ['8', 'Оценка 8–10'],
    ['7', 'Оценка 7–10'],
    ['none', 'Без оценки']
  ];

  function ratingNumber(sheet, row) {
    var rc = ratingCol(sheet);
    if (rc < 0) return null;
    var raw = formatCell(row[rc]).replace(',', '.');
    if (raw === '') return null;
    var n = Number(raw);
    return isFinite(n) ? n : null;
  }

  function ratingMatches(n, key) {
    if (!key) return true;
    if (key === 'none') return n === null;
    if (n === null) return false;
    return n >= Number(key);
  }

  // Колонки для фильтра: все, кроме названия, оценки, сезона, серии и отметки «Просмотрено».
  function filterColumns(sheet) {
    if (!sheet || sheet.id === ALL_ID) return [];
    var out = [];
    sheet.columns.forEach(function (name, col) {
      if (col === 0 || isRatingColumn(sheet, col) || name === SEASON_NAME || name === EPISODE_NAME || name === WATCHED_NAME) return;
      var vals = [];
      sheet.rows.forEach(function (row) {
        var v = formatCell(row[col]).trim();
        if (isEmptyCell(v)) return;
        if (vals.indexOf(v) === -1) vals.push(v);
      });
      if (!vals.length || vals.length > 20) return;
      vals.sort(function (a, b) { return collator.compare(a, b); });
      out.push({ col: col, name: name, values: vals });
    });
    return out;
  }

  function filtersActive() {
    if (state.filters.rating) return true;
    for (var k in state.filters.cat) { if (state.filters.cat[k]) return true; }
    return false;
  }

  function filterRowsBySheet(sheet, rows) {
    var rating = state.filters.rating;
    var cats = state.filters.cat;
    var active = filterColumns(sheet).filter(function (fc) { return !!cats[fc.col]; });
    if (!rating && !active.length) return rows;
    return rows.filter(function (row) {
      if (rating && !ratingMatches(ratingNumber(sheet, row), rating)) return false;
      for (var i = 0; i < active.length; i++) {
        if (formatCell(row[active[i].col]).trim() !== cats[active[i].col]) return false;
      }
      return true;
    });
  }

  function renderFilters(sheet) {
    if (!sheet) {
      el.filters.hidden = true;
      el.filters.innerHTML = '';
      return;
    }
    var parts = ['<label class="filter"><span>Оценка</span><select data-filter="rating">' +
      RATING_FILTERS.map(function (o) {
        return '<option value="' + o[0] + '"' + (state.filters.rating === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
      }).join('') + '</select></label>'];
    if (sheet.id !== ALL_ID) {
      filterColumns(sheet).forEach(function (fc) {
        var cur = state.filters.cat[fc.col] || '';
        var opts = ['<option value="">Все</option>'].concat(fc.values.map(function (v) {
          return '<option value="' + esc(v) + '"' + (cur === v ? ' selected' : '') + '>' + esc(v) + '</option>';
        })).join('');
        parts.push('<label class="filter"><span>' + esc(fc.name) + '</span><select data-filter="cat" data-col="' + fc.col + '">' + opts + '</select></label>');
      });
    }
    el.filters.innerHTML = parts.join('');
    el.filters.hidden = false;
  }

  // ---------- Статистика по текущему списку ----------

  function statBox(label, value, sub) {
    return '<div class="stat"><span class="stat-label">' + esc(label) + '</span>' +
      '<strong class="stat-value">' + esc(value) + '</strong>' +
      (sub ? '<span class="stat-sub">' + esc(sub) + '</span>' : '') + '</div>';
  }

  function avgText(sum, rated) {
    return rated ? (sum / rated).toFixed(1).replace('.', ',') : '—';
  }

  function renderStats(sheet, rows, isAll) {
    var rated = 0, sum = 0, high = 0;
    if (isAll) {
      var bySheet = [];
      rows.forEach(function (e) {
        var n = ratingNumber(e.sheet, e.row);
        if (n !== null) { rated++; sum += n; if (n >= 9) high++; }
        var found = null;
        for (var i = 0; i < bySheet.length; i++) { if (bySheet[i].name === e.sheet.name) { found = bySheet[i]; break; } }
        if (found) found.count++; else bySheet.push({ name: e.sheet.name, count: 1 });
      });
      bySheet.sort(function (a, b) { return b.count - a.count; });
      var topSheet = bySheet[0];
      el.stats.innerHTML =
        statBox('Средняя оценка', avgText(sum, rated), rated ? 'оценок: ' + rated : 'оценок пока нет') +
        statBox('Оценки 9–10', rated ? String(high) : '—', rated ? 'из ' + rated + ' оценок' : 'оценок пока нет') +
        (topSheet ? statBox('Больше всего записей', topSheet.name, 'записей: ' + topSheet.count) : '');
      el.stats.hidden = rows.length === 0;
      return;
    }
    var unrated = 0;
    rows.forEach(function (row) {
      var n = ratingNumber(sheet, row);
      if (n === null) { unrated++; return; }
      rated++; sum += n; if (n >= 9) high++; 
    });
    var cat = filterColumns(sheet)[0];
    var third;
    if (cat) {
      var counts = {};
      rows.forEach(function (row) {
        var v = formatCell(row[cat.col]).trim();
        if (isEmptyCell(v)) return;
        counts[v] = (counts[v] || 0) + 1;
      });
      var topVal = '', topCount = 0;
      Object.keys(counts).forEach(function (k) { if (counts[k] > topCount) { topCount = counts[k]; topVal = k; } });
      third = topCount ? statBox(cat.name, topVal, 'записей: ' + topCount) : statBox(cat.name, '—', 'нет данных');
    } else {
      third = statBox('Без оценки', String(unrated), '');
    }
    el.stats.innerHTML =
      statBox('Средняя оценка', avgText(sum, rated), rated ? 'оценок: ' + rated : 'оценок пока нет') +
      statBox('Оценки 9–10', rated ? String(high) : '—', rated ? 'из ' + rated + ' оценок' : 'оценок пока нет') +
      third;
    el.stats.hidden = rows.length === 0;
  }

  // ---------- Отрисовка карточек порциями ----------

  var CARDS_BATCH = 36;
  var cardsList = [];
  var cardsShown = 0;

  function updateMoreBtn() {
    var left = cardsList.length - cardsShown;
    el.more.hidden = left <= 0;
    if (left > 0) el.more.textContent = 'Показать ещё (осталось ' + left + ')';
  }

  // Картинки из кеша браузера могли загрузиться сразу, без события load.
  function settleCovers(root) {
    var host = root || el.cards;
    if (!host.querySelectorAll) return;
    var imgs = host.querySelectorAll('img.cover');
    for (var i = 0; i < imgs.length; i++) {
      var img = imgs[i];
      if (img.complete && img.naturalWidth > 0) {
        img.classList.add('loaded');
        var art = img.closest('.card-art');
        if (art) art.classList.remove('is-loading');
      }
    }
  }

  // Подгрузка следующих порций без нажатия: когда кнопка «Показать ещё» близко к экрану.
  var MORE_MARGIN = 700;
  var moreObserver = null;

  function autoLoadMore() {
    if (cardsShown >= cardsList.length) return;
    var r = el.more.getBoundingClientRect();
    if (r.top <= window.innerHeight + MORE_MARGIN) appendCards();
  }

  function renderCards(htmls) {
    cardsList = htmls;
    cardsShown = Math.min(CARDS_BATCH, htmls.length);
    el.cards.innerHTML = htmls.slice(0, cardsShown).join('');
    el.cards.hidden = htmls.length === 0;
    updateMoreBtn();
    settleCovers();
    requestAnimationFrame(autoLoadMore);
  }

  function appendCards() {
    if (cardsShown >= cardsList.length) return;
    var next = cardsList.slice(cardsShown, cardsShown + CARDS_BATCH);
    cardsShown += next.length;
    el.cards.insertAdjacentHTML('beforeend', next.join(''));
    updateMoreBtn();
    settleCovers();
    requestAnimationFrame(autoLoadMore);
  }

  function resetCards() {
    cardsList = [];
    cardsShown = 0;
    el.cards.innerHTML = '';
    el.more.hidden = true;
  }

  // Подсказка у кнопок на карточке (глобус и т. п.).
  var tipEl = null;

  function ensureTip() {
    if (tipEl) return tipEl;
    tipEl = document.createElement('div');
    tipEl.className = 'tip';
    tipEl.hidden = true;
    document.body.appendChild(tipEl);
    return tipEl;
  }

  function showTip(anchor, text) {
    var tip = ensureTip();
    tip.textContent = text;
    tip.hidden = false;
    var r = anchor.getBoundingClientRect();
    var tw = tip.offsetWidth || 120;
    var th = tip.offsetHeight || 26;
    var left = Math.round(r.left + r.width / 2);
    left = Math.max(tw / 2 + 8, Math.min(left, window.innerWidth - tw / 2 - 8));
    var top = Math.round(r.bottom + 8);
    if (top + th > window.innerHeight - 8) top = Math.round(r.top - th - 8);
    tip.style.left = left + 'px';
    tip.style.top = Math.max(8, top) + 'px';
  }

  function hideTip() {
    if (tipEl) tipEl.hidden = true;
  }

  function renderView() {
    var q = state.query.trim();
    hideTip();
    el.loading.hidden = true;
    var all = state.sheetId === ALL_ID;
    var count, total, title, htmls;

    if (all) {
      var entries = filteredEntries();
      count = entries.length;
      total = state.data.totalRows;
      title = 'Всё';
      htmls = entries.map(function (e) { return cardHtml(e.sheet, e.row, q, e.idx, true); });
      renderStats(null, entries, true);
    } else {
      var sheet = getSheet(state.sheetId);
      var rows = filterRowsBySheet(sheet, filteredRows(sheet));
      count = rows.length;
      total = sheet.rows.length;
      title = sheet.name;
      htmls = rows.map(function (row) { return cardHtml(sheet, row, q, sheet.rows.indexOf(row)); });
      renderStats(sheet, rows, false);
    }

    renderCards(htmls);
    el.empty.hidden = count !== 0;

    // Счётчики.
    el.count.textContent = q || filtersActive() || state.sortCol !== 0 || state.sortDir !== 'asc'
      ? 'Найдено ' + count + ' из ' + total
      : 'Записей: ' + total;

    document.title = title + ' — Моя Коллекция';
  }

  function selectSheet(id) {
    var sheet = id === ALL_ID ? { id: id } : getSheet(id);
    state.sheetId = sheet.id;
    state.filters = { rating: '', cat: {} };
    state.sortCol = 0;
    state.sortDir = 'asc';
    el.search.placeholder = 'Поиск по таблице…';
    try { history.replaceState(null, '', '#' + sheet.id); } catch (e) { /* file:// может запрещать */ }
    renderTabs();
    renderSortSelect(sheet);
    renderFilters(sheet);
    renderView();
  }

  function renderUpdated() {
    if (state.data.updated) {
      var d = new Date(state.data.updated + 'T00:00:00');
      el.updated.textContent = 'Данные от ' + d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
    }
  }

  // ---------- Ключи API, доступ владельца и добавление записей ----------

  var STORE = { kp: 'collection.kpKey', rawg: 'collection.rawgKey', hardcover: 'collection.hardcoverToken', gh: 'collection.ghToken', theme: 'collection.theme', data: 'collection.dataCache' };
  var REPO = { owner: 'Romdorm', repo: 'Checklist', branch: 'main', ownerLogin: 'romdorm' };
  var KP_API = 'https://kinopoiskapiunofficial.tech/api';
  var SHIKI_API = 'https://shikimori.io/api/graphql';
  var RAWG_API = 'https://api.rawg.io/api';
  // Прокси картинок: отдаёт файл с CORS и обходит защиту от горячих ссылок.
  var IMG_PROXY = 'https://wsrv.nl/?url=';

  function storeGet(key) {
    try { return localStorage.getItem(key) || ''; } catch (e) { return ''; }
  }

  function storeSet(key, value) {
    try { if (value) localStorage.setItem(key, value); else localStorage.removeItem(key); } catch (e) { /* приватный режим */ }
  }

  // Копия data.json в браузере: сайт показывает её сразу, а свежие данные грузит в фоне.
  function readDataCache() {
    try {
      var raw = localStorage.getItem(STORE.data);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      if (!obj || !obj.data || !Array.isArray(obj.data.sheets) || !obj.data.sheets.length) return null;
      return obj.data;
    } catch (e) { return null; }
  }

  function writeDataCache(data) {
    try { localStorage.setItem(STORE.data, JSON.stringify({ t: Date.now(), data: data })); } catch (e) { /* нет места */ }
  }

  var toastTimer = null;
  var pendingUndo = null;
  // toast(text, undo): если передать undo, в уведомлении появится кнопка «Отменить».
  function toast(text, undo) {
    el.toastText.textContent = text;
    pendingUndo = undo || null;
    el.toastUndo.hidden = !pendingUndo;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.hidden = true; pendingUndo = null; }, pendingUndo ? 12000 : 5000);
  }

  // Тема: тёмная (по умолчанию) или светлая. Выбор хранится в браузере.
  function currentTheme() {
    return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  }

  function applyTheme(theme) {
    var light = theme === 'light';
    if (light) document.documentElement.setAttribute('data-theme', 'light');
    else document.documentElement.removeAttribute('data-theme');
    el.themeBtn.title = light ? 'Тёмная тема' : 'Светлая тема';
    el.themeBtn.setAttribute('aria-label', light ? 'Включить тёмную тему' : 'Включить светлую тему');
    storeSet(STORE.theme, light ? 'light' : '');
  }

  // Отмена последнего изменения: возвращаем старую строку в свежий data.json.
  async function runUndo() {
    if (!pendingUndo) return;
    var action = pendingUndo;
    pendingUndo = null;
    el.toastUndo.hidden = true;
    el.toast.hidden = true;
    if (!state.owner) { toast('Отмена доступна только владельцу.'); return; }
    el.toastUndo.disabled = true;
    showUploadBar();
    try {
      var applyRestore = function (baseData) {
        var nd = JSON.parse(JSON.stringify(baseData));
        var ns = nd.sheets.find(function (s) { return s.id === action.sheetId; });
        if (!ns) throw new Error('Лист не найден в data.json.');
        var key = String(action.title).trim().toLowerCase();
        var idx = -1;
        for (var ri = 0; ri < ns.rows.length; ri++) {
          if (String(ns.rows[ri][0]).trim().toLowerCase() === key) { idx = ri; break; }
        }
        if (action.type === 'delete') {
          if (idx >= 0) throw new Error('Запись «' + action.title + '» уже есть на листе.');
          ns.rows.splice(Math.min(action.index, ns.rows.length), 0, action.row);
        } else {
          if (idx < 0) throw new Error('Запись «' + action.title + '» не найдена в data.json.');
          ns.rows[idx] = action.row;
        }
        nd.totalRows = nd.sheets.reduce(function (a, s) { return a + s.rows.length; }, 0);
        nd.updated = todayIso();
        return nd;
      };
      // При отмене удаления возвращаем и файл обложки.
      if (action.type === 'delete' && action.coverPath && action.coverBase64) {
        await putCoverFile(action.coverPath, action.coverBase64, 'Возвращена обложка: ' + action.title);
      } else if (action.type === 'delete' && action.coverPath) {
        action.row = action.row.slice();
        action.row[action.row.length - 1] = '';
      }
      // При отмене правки возвращаем прежнюю картинку обложки.
      if (action.type === 'edit' && action.coverPath && action.coverBase64) {
        await putCoverFile(action.coverPath, action.coverBase64, 'Возвращена обложка: ' + action.title);
        cacheCover(action.coverPath, 'data:image/jpeg;base64,' + action.coverBase64);
      }
      // Если при правке обложку добавили с нуля, убираем новый файл.
      if (action.type === 'edit' && action.removeCoverPath) {
        try {
          await deleteCoverFile(action.removeCoverPath, 'Удалена обложка: ' + action.title);
        } catch (errCover) { /* файл могли уже удалить */ }
        if (state.coverCache[action.removeCoverPath]) { delete state.coverCache[action.removeCoverPath]; writeCoverCache(); }
      }
      var newData = null;
      for (var attempt = 1; ; attempt++) {
        var base = (await fetchRemoteData()).data;
        newData = applyRestore(base);
        try {
          await commitDataJson(newData, action.message);
          break;
        } catch (err2) {
          if (err2 && err2.status === 409 && attempt < 3) continue;
          throw err2;
        }
      }
      state.data = newData;
      writeDataCache(newData);
      renderUpdated();
      renderTabs();
      renderView();
      toast(action.done + ' Сайт обновится в течение 1–2 минут.');
    } catch (err) {
      toast('Отменить не удалось: ' + ((err && err.message) || 'ошибка') + '.');
    } finally {
      el.toastUndo.disabled = false;
      hideUploadBar();
    }
  }

  function setMsg(node, text) {
    node.textContent = text || '';
    node.hidden = !text;
  }

  // Понятные сообщения для сетевых ошибок и ответов сервера.
  function friendlyError(err, fallback) {
    var m = err && err.message ? String(err.message) : '';
    if (!m) return fallback || 'Не удалось выполнить запрос.';
    if (/Failed to fetch|NetworkError|Load failed|fetch failed/i.test(m)) {
      return 'Нет связи с сервером. Проверьте интернет и попробуйте снова.';
    }
    if (/HTTP 5\d\d/.test(m)) return 'Сервис временно недоступен. Попробуйте позже.';
    return m;
  }

  function todayIso() {
    var d = new Date();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }

  // Транслитерация названия в имя файла обложки.
  var translit = {
    'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ё': 'e', 'ж': 'zh', 'з': 'z', 'и': 'i', 'й': 'y',
    'к': 'k', 'л': 'l', 'м': 'm', 'н': 'n', 'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u', 'ф': 'f',
    'х': 'h', 'ц': 'ts', 'ч': 'ch', 'ш': 'sh', 'щ': 'sch', 'ъ': '', 'ы': 'y', 'ь': '', 'э': 'e', 'ю': 'yu', 'я': 'ya'
  };

  function slugify(title) {
    var s = String(title).toLowerCase().split('').map(function (ch) {
      return translit[ch] !== undefined ? translit[ch] : ch;
    }).join('');
    return s.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'cover';
  }

  // Адрес обложки. Новая обложка из этого браузера показывается из локального кэша, пока копия не устареет.
  function coverSrcFor(cover) {
    if (!cover) return '';
    var cached = state.coverCache[cover];
    if (cached && cached.data) return cached.data;
    return cover;
  }

  var COVER_CACHE_KEY = 'collection.coverCache';

  function readCoverCache() {
    try {
      var raw = localStorage.getItem(COVER_CACHE_KEY);
      var obj = raw ? JSON.parse(raw) : {};
      return obj && typeof obj === 'object' ? obj : {};
    } catch (e) { return {}; }
  }

  function writeCoverCache() {
    try { localStorage.setItem(COVER_CACHE_KEY, JSON.stringify(state.coverCache)); } catch (e) { /* место кончилось — не страшно */ }
  }

  // Убираем из кэша старые записи.
  function pruneCoverCache() {
    var cache = readCoverCache();
    var now = Date.now();
    var kept = {};
    Object.keys(cache).forEach(function (path) {
      var item = cache[path];
      if (!item || !item.data) return;
      if (now - (item.t || 0) > 24 * 60 * 60 * 1000) return;
      kept[path] = item;
    });
    state.coverCache = kept;
    writeCoverCache();
  }

  function cacheCover(path, dataUrl) {
    var cache = readCoverCache();
    cache[path] = { data: dataUrl, t: Date.now() };
    var keys = Object.keys(cache);
    while (keys.length > 8) { delete cache[keys.shift()]; }
    state.coverCache = cache;
    writeCoverCache();
  }

  // Свободный путь для обложки: не перезаписывает чужие файлы.
  function coverPathFor(sheetId, title, data) {
    var used = {};
    data.sheets.forEach(function (s) {
      s.rows.forEach(function (r) { if (r[s.columns.length]) used[r[s.columns.length]] = true; });
    });
    var base = slugify(title);
    var name = base;
    var i = 2;
    while (used['covers/' + sheetId + '/' + name + '.jpg']) { name = base + '-' + i; i++; }
    return 'covers/' + sheetId + '/' + name + '.jpg';
  }

  function utf8ToBase64(text) {
    var bytes = new TextEncoder().encode(text);
    var bin = '';
    for (var i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }

  function blobToBase64(blob) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result).split(',')[1] || ''); };
      fr.onerror = function () { reject(new Error('Не удалось прочитать изображение')); };
      fr.readAsDataURL(blob);
    });
  }

  // Читабельная запись data.json: каждая строка таблицы на своей строке.
  function serializeData(d) {
    function serRow(arr) { return '[' + arr.map(function (v) { return JSON.stringify(v); }).join(', ') + ']'; }
    var L = [];
    L.push('{');
    L.push('  "updated": ' + JSON.stringify(d.updated) + ',');
    L.push('  "totalRows": ' + d.totalRows + ',');
    L.push('  "sheets": [');
    d.sheets.forEach(function (s, si) {
      L.push('    {');
      L.push('      "id": ' + JSON.stringify(s.id) + ',');
      L.push('      "name": ' + JSON.stringify(s.name) + ',');
      L.push('      "columns": ' + serRow(s.columns) + ',');
      L.push('      "rows": [');
      s.rows.forEach(function (r, ri) {
        L.push('        ' + serRow(r) + (ri < s.rows.length - 1 ? ',' : ''));
      });
      L.push('      ]');
      L.push('    }' + (si < d.sheets.length - 1 ? ',' : ''));
    });
    L.push('  ]');
    L.push('}');
    return L.join('\n') + '\n';
  }

  // --- GitHub API ---
  function ghHeaders() {
    return {
      Authorization: 'Bearer ' + storeGet(STORE.gh),
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
  }

  async function ghRequest(url, opts) {
    opts = opts || {};
    var headers = ghHeaders();
    if (opts.body) headers['Content-Type'] = 'application/json';
    var res = await fetch(url, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      cache: 'no-store'
    });
    if (!res.ok) {
      var message = '';
      try { message = (await res.json()).message || ''; } catch (e) { /* не JSON */ }
      var err = new Error(message || ('GitHub: HTTP ' + res.status));
      err.status = res.status;
      throw err;
    }
    return res.status === 204 ? null : res.json();
  }

  // Владелец — только Romdorm с токеном, у которого есть право записи в репозиторий.
  async function verifyOwner() {
    state.owner = false;
    if (!storeGet(STORE.gh)) return false;
    try {
      var user = await ghRequest('https://api.github.com/user');
      if (String(user.login || '').toLowerCase() !== REPO.ownerLogin) return false;
      var repo = await ghRequest('https://api.github.com/repos/' + REPO.owner + '/' + REPO.repo);
      state.owner = !!(repo.permissions && repo.permissions.push);
    } catch (e) {
      state.owner = false;
    }
    return state.owner;
  }

  function updateOwnerUi() {
    el.addBtn.hidden = !state.owner;
    // Кнопки редактирования есть только у владельца — перерисовываем записи.
    if (state.data && state.sheetId) renderView();
  }

  function updateOwnerStatus() {
    if (!storeGet(STORE.gh)) {
      el.ownerStatus.textContent = 'Доступ владельца: не настроен (нужен GitHub token).';
    } else {
      el.ownerStatus.textContent = state.owner ? 'Доступ владельца: подтверждён.' : 'Доступ владельца: не подтверждён.';
    }
  }

  function ghContentsUrl(path) {
    return 'https://api.github.com/repos/' + REPO.owner + '/' + REPO.repo + '/contents/' + path;
  }

  async function putCoverFile(path, base64, message) {
    var url = ghContentsUrl(path);
    var body = { message: message, content: base64, branch: REPO.branch };
    var existing = await fetch(url + '?ref=' + encodeURIComponent(REPO.branch) + '&t=' + Date.now(), { headers: ghHeaders(), cache: 'no-store' });
    if (existing.ok) { body.sha = (await existing.json()).sha; }
    else if (existing.status !== 404) throw new Error('GitHub: HTTP ' + existing.status);
    await ghRequest(url, { method: 'PUT', body: body });
  }

  async function deleteCoverFile(path, message) {
    var url = ghContentsUrl(path);
    var res = await fetch(url + '?ref=' + encodeURIComponent(REPO.branch) + '&t=' + Date.now(), { headers: ghHeaders(), cache: 'no-store' });
    if (res.status === 404) return false;
    if (!res.ok) throw new Error('GitHub: HTTP ' + res.status);
    var info = await res.json();
    await ghRequest(url, { method: 'DELETE', body: { message: message, sha: info.sha, branch: REPO.branch } });
    return true;
  }

  async function fetchCoverBase64(path) {
    try {
      var res = await fetch(ghContentsUrl(path) + '?ref=' + encodeURIComponent(REPO.branch) + '&t=' + Date.now(), { headers: ghHeaders(), cache: 'no-store' });
      if (!res.ok) return '';
      var info = await res.json();
      return String(info.content || '').replace(/\s+/g, '');
    } catch (e) { return ''; }
  }

  async function commitDataJson(data, message) {
    var url = ghContentsUrl('data.json');
    var res = await fetch(url + '?ref=' + encodeURIComponent(REPO.branch) + '&t=' + Date.now(), { headers: ghHeaders(), cache: 'no-store' });
    if (!res.ok) throw new Error('GitHub: HTTP ' + res.status);
    var info = await res.json();
    await ghRequest(url, {
      method: 'PUT',
      body: { message: message, content: utf8ToBase64(serializeData(data)), sha: info.sha, branch: REPO.branch }
    });
  }

  // Свежий data.json с GitHub без кэша браузера — нужен для повтора при конфликте.
  async function fetchRemoteData() {
    var res = await fetch(ghContentsUrl('data.json') + '?ref=' + encodeURIComponent(REPO.branch) + '&t=' + Date.now(), { headers: ghHeaders(), cache: 'no-store' });
    if (!res.ok) throw new Error('GitHub: HTTP ' + res.status);
    var info = await res.json();
    var bin = atob(String(info.content || '').replace(/\s+/g, ''));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { sha: info.sha, data: JSON.parse(new TextDecoder().decode(bytes)) };
  }

  // --- Обложки для новых записей ---
  function coverSource(sheet) {
    if (sheet.id === 'films' || sheet.id === 'series') return 'kp';
    if (sheet.id === 'anime') return 'shikimori';
    if (sheet.id === 'books') return 'hardcover';
    if (sheet.id === 'pc' || sheet.id === 'console' || sheet.id === 'mobile') return 'rawg';
    return '';
  }

  function proxied(url, width) {
    return IMG_PROXY + encodeURIComponent(url) + '&w=' + width + '&output=jpg';
  }

  function rawgResize(url) {
    var prefix = 'https://media.rawg.io/media/';
    if (url.indexOf(prefix) === 0) return 'https://media.rawg.io/media/resize/1280/-/' + url.slice(prefix.length);
    return url;
  }

  // Все постеры фильма из API (страница 1).
  async function kpPosters(key, filmId) {
    try {
      var res = await fetch(KP_API + '/v2.2/films/' + filmId + '/images?type=POSTER&page=1', {
        headers: { 'X-API-KEY': key, accept: 'application/json' }
      });
      if (!res.ok) return [];
      var j = await res.json();
      return (j.items || []).filter(function (it) { return it.imageUrl || it.previewUrl; });
    } catch (e) { return []; }
  }

  var HARDCOVER_API = 'https://api.hardcover.app/v1/graphql';

  // Запрос к GraphQL API Hardcover: https://docs.hardcover.app/api/getting-started/
  async function hardcoverQuery(token, query, variables) {
    var auth = String(token).replace(/^Bearer\s+/i, '');
    var res = await fetch(HARDCOVER_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', authorization: 'Bearer ' + auth },
      body: JSON.stringify({ query: query, variables: variables || {} })
    });
    if (res.status === 401) throw new Error('Токен Hardcover API не подошёл.');
    if (res.status === 403) throw new Error('У токена Hardcover API нет доступа к каталогу книг (нужно право read:catalog).');
    if (res.status === 429) throw new Error('Hardcover API: слишком много запросов. Попробуйте позже.');
    if (!res.ok) throw new Error('Hardcover API: HTTP ' + res.status);
    var j = await res.json();
    if (j && j.errors && j.errors.length) throw new Error('Hardcover API: ' + (j.errors[0].message || 'ошибка запроса'));
    return (j && j.data) || {};
  }

  // Обложки книг через Hardcover API.
  async function searchCandidates(sheet, title, author) {
    var src = coverSource(sheet);
    if (src === 'kp') {
      var kpKey = storeGet(STORE.kp);
      if (!kpKey) throw new Error('Укажите ключ Kinopoisk API в настройках.');
      var res = await fetch(KP_API + '/v2.1/films/search-by-keyword?keyword=' + encodeURIComponent(title) + '&page=1', {
        headers: { 'X-API-KEY': kpKey, accept: 'application/json' }
      });
      if (res.status === 401) throw new Error('Ключ Kinopoisk API не подошёл.');
      if (res.status === 429) throw new Error('Лимит запросов Kinopoisk API. Попробуйте позже.');
      if (!res.ok) throw new Error('Kinopoisk API: HTTP ' + res.status);
      var j = await res.json();
      var films = (j.films || []).filter(function (f) { return f.posterUrlPreview || f.posterUrl; }).slice(0, 8);
      var posterLists = await Promise.all(films.map(function (f, i) {
        return i < 3 ? kpPosters(kpKey, f.filmId) : [];
      }));
      var out = [];
      films.forEach(function (f, i) {
        var raw = f.posterUrlPreview || f.posterUrl;
        var name = f.nameRu || f.nameEn || '—';
        var sub = [f.year || '', f.type === 'TV_SERIES' ? 'сериал' : f.type === 'TV_SHOW' ? 'шоу' : ''].filter(Boolean).join(' · ');
        // Основной постер из поиска (как правило, русский) всегда первый.
        var picks = [{ small: f.posterUrlPreview || raw, full: f.posterUrl || raw }];
        (posterLists[i] || []).forEach(function (p) {
          var full = p.imageUrl || p.previewUrl;
          var small = p.previewUrl || p.imageUrl;
          if (!full) return;
          if (picks.some(function (x) { return x.full === full; })) return;
          picks.push({ small: small, full: full });
        });
        picks.forEach(function (p, n) {
          out.push({ title: name, sub: (sub ? sub + ' · ' : '') + 'постер ' + (n + 1), img: proxied(p.small, 320), full: proxied(p.full, 1200) });
        });
      });
      return out;
    }
    if (src === 'shikimori') {
      var gql = 'query($s: String) { animes(search: $s, limit: 8) { id name russian kind score poster { mainUrl originalUrl } screenshots { originalUrl x332Url x166Url } } }';
      var res3 = await fetch(SHIKI_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: gql, variables: { s: title } })
      });
      if (res3.status === 429) throw new Error('Shikimori API: слишком много запросов. Попробуйте позже.');
      if (!res3.ok) throw new Error('Shikimori API: HTTP ' + res3.status);
      var j3 = await res3.json();
      if (j3.errors && j3.errors.length) throw new Error('Shikimori API: ' + (j3.errors[0].message || 'ошибка запроса'));
      var kinds = { tv: 'сериал', movie: 'фильм', ova: 'OVA', ona: 'ONA', special: 'спешл', tv_special: 'спешл', music: 'клип', cm: 'реклама', pv: 'трейлер' };
      var out3 = [];
      ((j3.data && j3.data.animes) || []).filter(function (a) { return a.poster && (a.poster.originalUrl || a.poster.mainUrl); }).forEach(function (a) {
        var raw = a.poster.originalUrl || a.poster.mainUrl;
        var name = a.russian || a.name || '—';
        var sub = [a.score ? '★ ' + a.score : '', kinds[a.kind] || a.kind || ''].filter(Boolean).join(' · ');
        var images = [{ url: raw, label: 'постер' }];
        (a.screenshots || []).forEach(function (s) {
          var u = s.originalUrl || s.x332Url || s.x166Url;
          if (u) images.push({ url: u, label: 'кадр' });
        });
        images.forEach(function (im, n) {
          out3.push({ title: name, sub: (sub ? sub + ' · ' : '') + im.label + ' ' + (n + 1), img: proxied(im.url, 320), full: proxied(im.url, 1200) });
        });
      });
      return out3;
    }
    if (src === 'hardcover') {
      var hcKey = storeGet(STORE.hardcover);
      if (!hcKey) throw new Error('Укажите токен Hardcover API в настройках.');
      var authorName = author || '';
      var d1 = await hardcoverQuery(hcKey, 'query($q: String!) { search(query: $q, query_type: "Book", per_page: 8, page: 1) { ids } }', { q: title });
      var ids = ((d1.search && d1.search.ids) || []).map(function (x) { return parseInt(x, 10); }).filter(function (x) { return isFinite(x); }).slice(0, 8);
      if (!ids.length) return [];
      var d2 = await hardcoverQuery(hcKey, 'query($ids: [Int!]!) { books(where: { id: { _in: $ids } }, limit: 8) { id title image { url } contributions { author { name } } } }', { ids: ids });
      var byId = {};
      (d2.books || []).forEach(function (b) { byId[b.id] = b; });
      var outB = [];
      ids.forEach(function (id) {
        var b = byId[id];
        if (!b || !b.image || !b.image.url) return;
        var url = String(b.image.url);
        if (url.indexOf('//') === 0) url = 'https:' + url;
        var authors = (b.contributions || []).map(function (c) { return c && c.author && c.author.name; }).filter(Boolean).join(', ');
        outB.push({ title: b.title || title, sub: authors || authorName, img: proxied(url, 320), full: url });
      });
      return outB;
    }
    if (src === 'rawg') {
      var rawgKey = storeGet(STORE.rawg);
      if (!rawgKey) throw new Error('Укажите ключ RAWG API в настройках.');
      var res2 = await fetch(RAWG_API + '/games?key=' + encodeURIComponent(rawgKey) + '&search=' + encodeURIComponent(title) + '&page_size=8');
      if (res2.status === 401 || res2.status === 403) throw new Error('Ключ RAWG API не подошёл.');
      if (!res2.ok) throw new Error('RAWG API: HTTP ' + res2.status);
      var j2 = await res2.json();
      var out2 = [];
      (j2.results || []).filter(function (g) { return g.background_image; }).forEach(function (g) {
        var sub = g.released ? String(g.released).slice(0, 4) : '';
        var urls = [g.background_image];
        (g.short_screenshots || []).forEach(function (s) { if (s.image) urls.push(s.image); });
        var seen = {};
        urls = urls.filter(function (u) { if (seen[u]) return false; seen[u] = true; return true; });
        urls.forEach(function (u, n) {
          out2.push({
            title: g.name,
            sub: (sub ? sub + ' · ' : '') + (n === 0 ? 'обложка' : 'изображение ' + n),
            img: proxied(u, 320),
            full: rawgResize(u)
          });
        });
      });
      return out2;
    }
    return [];
  }

  async function fetchImageBlob(url) {
    var res = await fetch(url);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.blob();
  }

  // Сжатие обложки: уменьшаем до 1200 px по большей стороне и сохраняем в JPEG.
  async function compressCover(blob) {
    var url = URL.createObjectURL(blob);
    try {
      var img = await new Promise(function (resolve, reject) {
        var image = new Image();
        image.onload = function () { resolve(image); };
        image.onerror = function () { reject(new Error('Не удалось прочитать изображение')); };
        image.src = url;
      });
      var w = img.naturalWidth || img.width;
      var h = img.naturalHeight || img.height;
      if (!w || !h) throw new Error('Пустое изображение');
      var scale = Math.min(1, 1200 / Math.max(w, h));
      var tw = Math.max(1, Math.round(w * scale));
      var th = Math.max(1, Math.round(h * scale));
      var canvas = document.createElement('canvas');
      canvas.width = tw;
      canvas.height = th;
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#0b1220';
      ctx.fillRect(0, 0, tw, th);
      ctx.drawImage(img, 0, 0, tw, th);
      var out = await new Promise(function (resolve) { canvas.toBlob(resolve, 'image/jpeg', 0.85); });
      if (!out) throw new Error('Не удалось сжать изображение');
      return blobToBase64(out);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function downloadCover(candidate) {
    var blob;
    try {
      blob = await fetchImageBlob(candidate.full);
    } catch (e) {
      blob = await fetchImageBlob(proxied(candidate.full, 1200));
    }
    return compressCover(blob);
  }

  function resetCoverPick() {
    hideCoverPreview();
    state.addCover = null;
    el.coverResults.hidden = true;
    el.coverResults.innerHTML = '';
    el.coverResults._list = null;
    el.addCoverStatus.textContent = '';
  }

  function fieldDefs(sheet) {
    return sheet.columns.map(function (name, i) {
      var type = 'text';
      var placeholder = '';
      if (i === 0) placeholder = 'Название';
      else if (name === RATING_NAME) { type = 'rating'; placeholder = 'Например, 8 или 8,5'; }
      else if (name === SEASON_NAME) { type = 'number'; placeholder = 'Например, 1'; }
      else if (name === EPISODE_NAME) { type = 'number'; placeholder = 'Например, 5'; }
      else if (name === WATCHED_NAME) { type = 'checkbox'; placeholder = ''; }
      else if (name === 'Автор') placeholder = 'Автор книги';
      else if (name === 'Консоль') placeholder = 'Например, PlayStation 5';
      else placeholder = 'Например, Normal';
      return { name: name, type: type, placeholder: placeholder };
    });
  }

  function renderAddFields() {
    setMsg(el.addMsg, '');
    var sheet = getSheet(el.addSheet.value);
    function fieldHtml(f, i) {
      if (f.type === 'rating') {
        var segs = '';
        for (var v = 1; v <= 10; v++) segs += '<button type="button" class="rating-seg" data-v="' + v + '" title="Оценка ' + v + '" aria-label="Оценка ' + v + '">' + v + '</button>';
        return '<div class="field rating-field"><span>' + esc(f.name) + '</span>' +
          '<div class="rating-bar" role="group" aria-label="Оценка от 1 до 10">' + segs + '</div>' +
          '<input id="add-f' + i + '" data-col="' + i + '" type="hidden" value=""></div>';
      }
      if (f.type === 'checkbox') {
        return '<label class="field check-field"><input id="add-f' + i + '" data-col="' + i + '" type="checkbox" value="' + WATCHED_YES + '"><span>Просмотрен полностью</span></label>';
      }
      if (f.type === 'number') {
        var up = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>';
        var down = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
        return '<label class="field num-field"><span>' + esc(f.name) + '</span><span class="num-wrap">' +
          '<input id="add-f' + i + '" data-col="' + i + '" type="number" min="1" step="1" inputmode="numeric" placeholder="' + esc(f.placeholder) + '" autocomplete="off">' +
          '<span class="num-steps">' +
          '<button type="button" class="num-step" data-dir="1" tabindex="-1" aria-label="Увеличить" title="Больше">' + up + '</button>' +
          '<button type="button" class="num-step" data-dir="-1" tabindex="-1" aria-label="Уменьшить" title="Меньше">' + down + '</button>' +
          '</span></span></label>';
      }
      return '<label class="field"><span>' + esc(f.name) + '</span><input id="add-f' + i + '" data-col="' + i + '" type="text" placeholder="' + esc(f.placeholder) + '" autocomplete="off"></label>';
    }
    // «Сезон», «Серия» и «Просмотрен полностью» стоят в одной строке.
    var defs = fieldDefs(sheet);
    var parts = [];
    for (var i = 0; i < defs.length; i++) {
      if (defs[i].type === 'number') {
        var group = '';
        var j = i;
        while (j < defs.length && (defs[j].type === 'number' || defs[j].type === 'checkbox')) { group += fieldHtml(defs[j], j); j++; }
        parts.push('<div class="field-row' + (j - i > 2 ? ' field-row-3' : '') + '">' + group + '</div>');
        i = j - 1;
      } else {
        parts.push(fieldHtml(defs[i], i));
      }
    }
    el.addFields.innerHTML = parts.join('');
    var src = coverSource(sheet);
    el.addCoverBox.hidden = !src;
    el.addCoverLabel.textContent = src === 'kp' ? 'Обложка (Kinopoisk)' : src === 'shikimori' ? 'Обложка (Shikimori)' : src === 'hardcover' ? 'Обложка (Hardcover)' : 'Обложка (RAWG)';
    resetCoverPick();
  }

  // Полоса оценки: заполняем сегменты до введённого числа (1–10).
  function syncRatingBar(input) {
    var field = input.closest('.rating-field');
    if (!field) return;
    var num = parseFloat(String(input.value).replace(',', '.'));
    var val = isFinite(num) ? Math.max(0, Math.min(10, num)) : 0;
    // Цвет шкалы: 1–4 красный, 5–7 серый, 8–10 зелёный.
    var rounded = Math.round(val);
    var band = rounded <= 4 ? 'red' : rounded <= 7 ? 'grey' : 'green';
    var segs = field.querySelectorAll('.rating-seg');
    for (var i = 0; i < segs.length; i++) {
      var v = i + 1;
      var on = val > 0 && v <= val;
      segs[i].className = 'rating-seg' + (on ? ' on band-' + band : '');
      segs[i].setAttribute('aria-pressed', String(val > 0 && rounded === v));
    }
  }

  function syncRatingBars() {
    var inputs = el.addFields.querySelectorAll('.rating-field input[data-col]');
    for (var i = 0; i < inputs.length; i++) syncRatingBar(inputs[i]);
  }

  // Отметка «просмотрен полностью» очищает и блокирует поля «Сезон» и «Серия».
  function syncWatchedField() {
    var cb = el.addFields.querySelector('.check-field input[type="checkbox"]');
    if (!cb) return;
    var sheet = getSheet(el.addSheet.value);
    var inputs = el.addFields.querySelectorAll('input[data-col]');
    for (var i = 0; i < inputs.length; i++) {
      var name = sheet.columns[Number(inputs[i].getAttribute('data-col'))];
      if (name === SEASON_NAME || name === EPISODE_NAME) {
        inputs[i].disabled = cb.checked;
        if (cb.checked) inputs[i].value = '';
      }
    }
  }

  async function onFindCover() {
    var sheet = getSheet(el.addSheet.value);
    var titleInput = el.addFields.querySelector('[data-col="0"]');
    var title = titleInput ? titleInput.value.trim() : '';
    var authorInput = el.addFields.querySelector('[data-col="1"]');
    var author = authorInput ? authorInput.value.trim() : '';
    if (!title) { setMsg(el.addCoverStatus, 'Сначала введите название.'); if (titleInput) titleInput.focus(); return; }
    el.findCover.disabled = true;
    el.addCoverStatus.textContent = 'Ищем обложку…';
          el.coverResults.hidden = true;
      el.coverResults.innerHTML = '';
      state.addCover = null;
      hideCoverPreview();
      try {
      var list = await searchCandidates(sheet, title, author);
      if (!list.length) { el.addCoverStatus.textContent = 'Ничего не найдено. Запись можно добавить без обложки.'; return; }
      el.addCoverStatus.textContent = 'Выберите обложку:';
      el.coverResults.innerHTML = list.map(function (c, i) {
        return '<button type="button" class="cover-opt' + (i === 0 ? ' selected' : '') + '" data-i="' + i + '" title="' + esc(c.title) + '">' +
          '<img src="' + esc(c.img) + '" alt="" loading="lazy">' +
          '<span class="cover-opt-t">' + esc(c.title) + '</span>' +
          '<span class="cover-opt-s">' + esc(c.sub || '') + '</span></button>';
      }).join('');
      el.coverResults.hidden = false;
      el.coverResults._list = list;
      state.addCover = list[0];
    } catch (err) {
      setMsg(el.addCoverStatus, friendlyError(err, 'Не удалось найти обложку.'));
    } finally {
      el.findCover.disabled = false;
    }
  }

  function openAdd() {
    if (!state.owner || !state.data) return;
    state.edit = null;
    el.addTitle.textContent = 'Новая запись';
    el.addSubmit.textContent = 'Добавить';
    el.addDelete.hidden = true;
    el.addSheet.disabled = false;
    el.addSheet.innerHTML = state.data.sheets.map(function (s) {
      return '<option value="' + s.id + '">' + esc(s.name) + '</option>';
    }).join('');
    el.addSheet.value = sheetById(state.sheetId) ? state.sheetId : state.data.sheets[0].id;
    setMsg(el.addMsg, '');
    renderAddFields();
    el.addDialog.showModal();
    var first = el.addFields.querySelector('input');
    if (first) first.focus();
  }

  // Редактирование существующей записи в том же окне.
  function openEdit(sheetId, rowIndex) {
    if (!state.owner || !state.data) return;
    var sheet = getSheet(sheetId);
    var row = sheet.rows[rowIndex];
    if (!row) return;
    state.edit = { sheetId: sheet.id, rowIndex: rowIndex };
    el.addTitle.textContent = 'Редактирование записи';
    el.addSubmit.textContent = 'Сохранить';
    el.addDelete.hidden = false;
    el.addDelete.disabled = false;
    el.addSheet.innerHTML = '<option value="' + sheet.id + '">' + esc(sheet.name) + '</option>';
    el.addSheet.value = sheet.id;
    el.addSheet.disabled = true;
    setMsg(el.addMsg, '');
    renderAddFields();
    var inputs = el.addFields.querySelectorAll('input[data-col]');
    for (var i = 0; i < inputs.length; i++) {
      if (inputs[i].type === 'checkbox') inputs[i].checked = String(row[i] == null ? '' : row[i]).trim() !== '';
      else inputs[i].value = row[i] == null ? '' : String(row[i]);
    }
    syncRatingBars();
    syncWatchedField();
    if (!el.addCoverBox.hidden) {
      el.addCoverStatus.textContent = row[sheet.columns.length]
        ? 'Текущая обложка сохранена. Нажмите «Найти обложку», чтобы заменить её.'
        : 'Обложки пока нет. Нажмите «Найти обложку», чтобы добавить её.';
    }
    el.addDialog.showModal();
    var first = el.addFields.querySelector('input');
    if (first) first.focus();
  }

  async function submitAdd(e) {
    e.preventDefault();
    if (!state.owner) return;
    setMsg(el.addMsg, '');
    var sheet = getSheet(el.addSheet.value);
    var inputs = el.addFields.querySelectorAll('input[data-col]');
    var values = [];
    for (var i = 0; i < inputs.length; i++) {
      values[i] = inputs[i].type === 'checkbox' ? (inputs[i].checked ? WATCHED_YES : '') : inputs[i].value.trim();
    }
    if (!values[0]) { setMsg(el.addMsg, 'Введите название.'); inputs[0].focus(); return; }
    var edit = state.edit;
    var oldRow = edit ? sheet.rows[edit.rowIndex] : null;
    var dup = sheet.rows.some(function (r, ri) {
      if (edit && ri === edit.rowIndex) return false;
      return String(r[0]).trim().toLowerCase() === values[0].toLowerCase();
    });
    if (dup) { setMsg(el.addMsg, 'Запись с таким названием уже есть на листе «' + sheet.name + '».'); return; }
    var row = sheet.columns.map(function (_, c) { return values[c] == null ? '' : values[c]; });
    var rc = ratingCol(sheet);
    if (rc >= 0 && row[rc] !== '') {
      var num = Number(String(row[rc]).replace(',', '.'));
      if (!isFinite(num) || num < 1 || num > 10) { setMsg(el.addMsg, 'Оценка должна быть числом от 1 до 10.'); return; }
      row[rc] = Math.round(num * 10) / 10;
    }
    // Сезон и серия: целые числа больше 0, если указаны.
    var numCols = [SEASON_NAME, EPISODE_NAME];
    for (var nc = 0; nc < numCols.length; nc++) {
      var nIdx = sheet.columns.indexOf(numCols[nc]);
      if (nIdx < 0 || row[nIdx] === '') continue;
      if (!/^\d+$/.test(String(row[nIdx])) || Number(row[nIdx]) < 1) {
        setMsg(el.addMsg, 'Сезон и серия должны быть целыми числами больше 0.');
        return;
      }
      row[nIdx] = String(Number(row[nIdx]));
    }

    el.addSubmit.disabled = true;
    el.addSubmit.textContent = 'Сохранение…';
    showUploadBar();
    try {
      var coverIdx = sheet.columns.length;
      var oldCover = oldRow ? formatCell(oldRow[coverIdx]) : '';
      // Прежняя обложка нужна, чтобы вернуть её кнопкой «Отменить».
      var oldCoverB64 = (edit && oldCover && state.addCover) ? await fetchCoverBase64(oldCover) : '';
      var coverRel = '';
      var coverB64 = '';
      var coverNote = '';
      if (state.addCover) {
        try {
          coverB64 = await downloadCover(state.addCover);
          // При замене обложки перезаписываем старый файл, а не создаём новый.
          coverRel = (edit && oldCover) ? oldCover : coverPathFor(sheet.id, row[0], state.data);
          await putCoverFile(coverRel, coverB64, 'Обложка: ' + row[0]);
          row[coverIdx] = coverRel;
        } catch (err) {
          coverRel = '';
          coverB64 = '';
          coverNote = ' Обложку загрузить не удалось: ' + (err.message || 'ошибка') + '.';
          if (oldCover) row[coverIdx] = oldCover;
        }
      } else if (oldCover) {
        row[coverIdx] = oldCover;
      }
      // При замене обложки data.json не меняется: обновляется только файл обложки.
      var rowChanged = !edit || sheet.columns.some(function (_, c) {
        return String(oldRow[c] == null ? '' : oldRow[c]).trim() !== String(row[c] == null ? '' : row[c]).trim();
      });
      var dataChanged = !edit || rowChanged || String(oldRow[coverIdx] == null ? '' : oldRow[coverIdx]) !== String(row[coverIdx] == null ? '' : row[coverIdx]);
      // Редактируемую запись ищем в свежих данных по прежнему названию.
      var editTitle = (edit && oldRow) ? formatCell(oldRow[0]) : '';
      var applyRow = function (baseData) {
        var nd = JSON.parse(JSON.stringify(baseData));
        var ns = nd.sheets.find(function (s) { return s.id === sheet.id; });
        if (!ns) throw new Error('Лист «' + sheet.name + '» не найден в data.json.');
        if (edit) {
          var key = editTitle.trim().toLowerCase();
          var idx = -1;
          for (var ri = 0; ri < ns.rows.length; ri++) {
            if (String(ns.rows[ri][0]).trim().toLowerCase() === key) { idx = ri; break; }
          }
          if (idx < 0) throw new Error('Запись «' + editTitle + '» не найдена в data.json. Возможно, её удалили.');
          ns.rows[idx] = row;
        } else {
          var dupFresh = ns.rows.some(function (r) {
            return String(r[0]).trim().toLowerCase() === String(row[0]).trim().toLowerCase();
          });
          if (dupFresh) throw new Error('Запись с таким названием уже есть на листе «' + sheet.name + '».');
          ns.rows.push(row);
        }
        nd.totalRows = nd.sheets.reduce(function (a, s) { return a + s.rows.length; }, 0);
        nd.updated = todayIso();
        return nd;
      };
      var commitMsg = (edit ? 'Изменена запись: ' : 'Добавлена запись: ') + row[0] + ' (' + sheet.name + ')';
      var newData = state.data;
      if (dataChanged) {
        // Всегда берём свежий data.json с GitHub, чтобы не потерять чужие изменения.
        // При конфликте (409) берём его ещё раз и повторяем.
        for (var attempt = 1; ; attempt++) {
          var base = (await fetchRemoteData()).data;
          newData = applyRow(base);
          try {
            await commitDataJson(newData, commitMsg);
            break;
          } catch (err2) {
            if (err2 && err2.status === 409 && attempt < 3) continue;
            throw err2;
          }
        }
      }

      state.data = newData;
      state.edit = null;
      writeDataCache(newData);
      if (coverB64 && coverRel) {
        cacheCover(coverRel, 'data:image/jpeg;base64,' + coverB64);
      }
      renderUpdated();
      if (state.sheetId === ALL_ID) { renderTabs(); renderView(); }
      else selectSheet(sheet.id);
      el.addDialog.close();
      var saveText;
      if (dataChanged) saveText = (edit ? 'Запись сохранена.' : 'Запись добавлена.') + coverNote + ' Сайт обновится в течение 1–2 минут.';
      else if (coverB64 && coverRel) saveText = (oldCover ? 'Обложка заменена.' : 'Обложка добавлена.') + ' Сайт обновится в течение 1–2 минут.';
      else saveText = coverNote.trim() || 'Изменений нет.';
      // Для правки можно вернуть прежнее содержимое записи и прежнюю обложку.
      var coverReplaced = !!(edit && coverB64 && coverRel && oldCover);
      var coverAdded = !!(edit && coverB64 && coverRel && !oldCover);
      var undoAction = (edit && (dataChanged || coverReplaced || coverAdded)) ? {
        type: 'edit',
        sheetId: sheet.id,
        title: formatCell(row[0]),
        row: oldRow,
        coverPath: coverReplaced ? oldCover : '',
        coverBase64: coverReplaced ? oldCoverB64 : '',
        removeCoverPath: coverAdded ? coverRel : '',
        message: 'Отменено изменение записи: ' + formatCell(row[0]) + ' (' + sheet.name + ')',
        done: dataChanged ? 'Изменение отменено.' : 'Обложка возвращена.'
      } : null;
      toast(saveText, undoAction);
    } catch (err) {
      var msg = err && err.status === 409
        ? 'Файл data.json только что изменился. Обновите страницу и повторите.'
        : friendlyError(err, 'Не удалось сохранить запись.');
      setMsg(el.addMsg, msg);
    } finally {
      hideUploadBar();
      el.addSubmit.disabled = false;
      el.addSubmit.textContent = edit ? 'Сохранить' : 'Добавить';
    }
  }

  // Удаление записи из окна редактирования. Обложку не трогаем: её вернёт кнопка «Отменить».
  async function deleteRecord() {
    if (!state.owner || !state.edit) return;
    var sheet = getSheet(state.edit.sheetId);
    var row = sheet.rows[state.edit.rowIndex];
    if (!row) return;
    var title = formatCell(row[0]);
    if (!window.confirm('Удалить запись «' + title + '» с листа «' + sheet.name + '»?\n\nОбложка тоже будет удалена. Вернуть запись и обложку можно кнопкой «Отменить» внизу.')) return;
    el.addDelete.disabled = true;
    showUploadBar();
    var removedIndex = state.edit.rowIndex;
    var coverIdx = sheet.columns.length;
    var coverPath = row[coverIdx] ? String(row[coverIdx]) : '';
    var coverBase64 = '';
    if (coverPath.indexOf('covers/') === 0) coverBase64 = await fetchCoverBase64(coverPath);
    try {
      var applyDel = function (baseData) {
        var nd = JSON.parse(JSON.stringify(baseData));
        var ns = nd.sheets.find(function (s) { return s.id === sheet.id; });
        if (!ns) throw new Error('Лист «' + sheet.name + '» не найден в data.json.');
        var key = title.trim().toLowerCase();
        var idx = -1;
        for (var ri = 0; ri < ns.rows.length; ri++) {
          if (String(ns.rows[ri][0]).trim().toLowerCase() === key) { idx = ri; break; }
        }
        if (idx < 0) throw new Error('Запись «' + title + '» не найдена в data.json. Возможно, её уже удалили.');
        ns.rows.splice(idx, 1);
        removedIndex = idx;
        nd.totalRows = nd.sheets.reduce(function (a, s) { return a + s.rows.length; }, 0);
        nd.updated = todayIso();
        return nd;
      };
      var newData = null;
      for (var attempt = 1; ; attempt++) {
        var base = (await fetchRemoteData()).data;
        newData = applyDel(base);
        try {
          await commitDataJson(newData, 'Удалена запись: ' + title + ' (' + sheet.name + ')');
          break;
        } catch (err2) {
          if (err2 && err2.status === 409 && attempt < 3) continue;
          throw err2;
        }
      }
      state.data = newData;
      state.edit = null;
      writeDataCache(newData);
      // Удаляем файл обложки с GitHub и из локального кэша.
      var coverNote = '';
      if (coverPath.indexOf('covers/') === 0) {
        try {
          await deleteCoverFile(coverPath, 'Удалена обложка: ' + title + ' (' + sheet.name + ')');
        } catch (errCover) {
          coverNote = ' Обложку удалить не удалось: ' + (errCover.message || 'ошибка') + '.';
        }
        if (state.coverCache[coverPath]) { delete state.coverCache[coverPath]; writeCoverCache(); }
      }
      el.addDialog.close();
      renderUpdated();
      renderTabs();
      renderView();
      toast('Запись удалена.' + coverNote + ' Сайт обновится в течение 1–2 минут.', {
        type: 'delete',
        sheetId: sheet.id,
        title: title,
        row: row,
        index: removedIndex,
        coverPath: coverPath,
        coverBase64: coverBase64,
        message: 'Возвращена запись: ' + title + ' (' + sheet.name + ')',
        done: 'Запись восстановлена.'
      });
    } catch (err) {
      setMsg(el.addMsg, friendlyError(err, 'Не удалось удалить запись.'));
    } finally {
      el.addDelete.disabled = false;
      hideUploadBar();
    }
  }

  // Полоска загрузки: пока открыто окно (dialog), она должна лежать внутри него — иначе её перекрывает подложка окна.
  function showUploadBar() {
    var host = document.querySelector('dialog[open]') || document.body;
    if (el.uploadBar.parentNode !== host) host.appendChild(el.uploadBar);
    el.uploadBar.hidden = false;
  }

  function hideUploadBar() {
    el.uploadBar.hidden = true;
    if (el.uploadBar.parentNode !== document.body) document.body.insertBefore(el.uploadBar, document.body.firstChild);
  }

  // Клик по карандашу: владельцу — окно редактирования, остальным — настройки доступа.
  async function onEditClick(sheetId, rowIndex) {
    // Сразу после перезагрузки проверка владельца может ещё идти — ждём её результат.
    if (!state.owner && state.ownerPending) {
      try { await state.ownerPending; } catch (err) { /* проверка сама ставит state.owner = false */ }
    }
    if (!state.owner) {
      openSettings();
      state.pendingEdit = { sheetId: sheetId, rowIndex: rowIndex };
      setMsg(el.settingsMsg, 'Чтобы редактировать записи, введите GitHub token владельца и нажмите «Сохранить».');
      return;
    }
    openEdit(sheetId, rowIndex);
  }

  function openSettings() {
    state.pendingEdit = null;
    el.setKp.value = storeGet(STORE.kp);
    el.setRawg.value = storeGet(STORE.rawg);
    el.setHardcover.value = storeGet(STORE.hardcover);
    el.setGh.value = storeGet(STORE.gh);
    resetSettingsFile();
    setMsg(el.settingsMsg, '');
    updateOwnerStatus();
    el.settingsDialog.showModal();
  }

  var SETTINGS_FILE_HINT = 'JSON или строки KP=…, RAWG=…, HC=…, GH=…';

  function resetSettingsFile() {
    el.settingsFile.value = '';
    el.settingsFileName.textContent = SETTINGS_FILE_HINT;
  }

  // Ключи из одного файла: JSON {"kp":"…","rawg":"…","hc":"…","gh":"…"} или строки KP=…, RAWG=…, HC=…, GH=…
  function parseKeysFromText(text) {
    var out = { kp: '', rawg: '', hc: '', gh: '' };
    var t = String(text || '').replace(/^\uFEFF/, '').trim();
    if (!t) return out;
    function put(label, value) {
      var l = String(label || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      var v = String(value == null ? '' : value).trim().replace(/^["']|[ "']+$/g, '');
      if (!l || !v) return;
      if (l === 'kp' || l.indexOf('kinopoisk') !== -1) out.kp = v;
      else if (l.indexOf('rawg') !== -1) out.rawg = v;
      else if (l === 'hc' || l.indexOf('hardcover') !== -1) out.hc = v;
      else if (l === 'gh' || l.indexOf('github') !== -1 || l.indexOf('token') !== -1) out.gh = v;
    }
    if (t.charAt(0) === '{' || t.charAt(0) === '[') {
      try {
        var obj = JSON.parse(t);
        if (Array.isArray(obj)) obj = obj[0] || {};
        Object.keys(obj || {}).forEach(function (k) { put(k, obj[k]); });
        return out;
      } catch (e) { /* не JSON — читаем как строки */ }
    }
    t.split(/\r?\n/).forEach(function (line) {
      var s = line.trim();
      if (!s || s.charAt(0) === '#' || s.indexOf('//') === 0) return;
      var m = s.match(/^([^=:]+?)\s*[=:]\s*(.+)$/);
      if (m) put(m[1], m[2]);
    });
    return out;
  }

  function onSettingsFile(e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    if (file.size > 100000) {
      resetSettingsFile();
      setMsg(el.settingsMsg, 'Файл слишком большой. Нужен файл с ключами до 100 КБ.');
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      var keys = parseKeysFromText(String(reader.result || ''));
      var count = 0;
      if (keys.kp) { el.setKp.value = keys.kp; count++; }
      if (keys.rawg) { el.setRawg.value = keys.rawg; count++; }
      if (keys.hc) { el.setHardcover.value = keys.hc; count++; }
      if (keys.gh) { el.setGh.value = keys.gh; count++; }
      resetSettingsFile();
      if (!count) {
        setMsg(el.settingsMsg, 'В файле не найдены ключи. Нужны строки KP=…, RAWG=…, HC=…, GH=… или JSON с полями kp, rawg, hc, gh.');
        return;
      }
      el.settingsFileName.textContent = 'Ключей из файла: ' + count;
      setMsg(el.settingsMsg, '');
      el.settingsForm.requestSubmit();
    };
    reader.onerror = function () {
      resetSettingsFile();
      setMsg(el.settingsMsg, 'Не удалось прочитать файл.');
    };
    reader.readAsText(file);
  }

  async function saveSettings(e) {
    e.preventDefault();
    storeSet(STORE.kp, el.setKp.value.trim());
    storeSet(STORE.rawg, el.setRawg.value.trim());
    storeSet(STORE.hardcover, el.setHardcover.value.trim());
    storeSet(STORE.gh, el.setGh.value.trim());
    setMsg(el.settingsMsg, '');
    if (storeGet(STORE.gh)) {
      el.settingsSave.disabled = true;
      el.settingsSave.textContent = 'Проверка…';
      await verifyOwner();
      el.settingsSave.disabled = false;
      el.settingsSave.textContent = 'Сохранить';
    } else {
      state.owner = false;
    }
    updateOwnerUi();
    updateOwnerStatus();
    if (storeGet(STORE.gh) && !state.owner) {
      setMsg(el.settingsMsg, 'Токен не подошёл: нужен доступ на запись к репозиторию Romdorm/Checklist.');
      return;
    }
    var pending = state.pendingEdit;
    state.pendingEdit = null;
    el.settingsDialog.close();
    toast(storeGet(STORE.gh) ? 'Ключи сохранены. Доступ владельца подтверждён.' : 'Ключи сохранены.');
    if (pending && state.owner) openEdit(pending.sheetId, pending.rowIndex);
  }

  function clearSettings() {
    storeSet(STORE.kp, '');
    storeSet(STORE.rawg, '');
    storeSet(STORE.hardcover, '');
    storeSet(STORE.gh, '');
    el.setKp.value = '';
    el.setRawg.value = '';
    el.setHardcover.value = '';
    el.setGh.value = '';
    state.owner = false;
    updateOwnerUi();
    updateOwnerStatus();
    setMsg(el.settingsMsg, '');
    toast('Ключи удалены из браузера.');
  }

  // ---------- Рекомендации: похожие фильмы, сериалы, аниме и игры ----------

  // Листы, для которых подбираются рекомендации, и источник похожего.
  var RECS_SOURCES = { films: 'kp', series: 'kp', anime: 'shiki' };
  var RECS_CACHE_KEY = 'collection.recs';
  // Ровно 7 в ширину и 3 в высоту — 21 карточка без прокрутки.
  var RECS_LIMIT = 21;
  var RECS_FOCUS_LIMIT = 21;
  var RECS_CACHE_TTL = 3 * 24 * 60 * 60 * 1000;
  var RECS_CACHE_KEEP = 12;

  function recsNorm(value) {
    return String(value == null ? '' : value).toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/g, ' ').trim();
  }

  // Франшиза: первое слово названия (все части «Атаки титанов» дают одну основу).
  function recsFranchise(title) {
    var words = recsNorm(title).split(' ');
    return words[0] || '';
  }

  // Выбор записи из результатов поиска: точное совпадение, затем начало названия, затем первая.
  function recsPick(list, title, fields) {
    var t = recsNorm(title);
    var i, k, name;
    for (i = 0; i < list.length; i++) {
      for (k = 0; k < fields.length; k++) {
        if (recsNorm(list[i][fields[k]]) === t) return list[i];
      }
    }
    for (i = 0; i < list.length; i++) {
      for (k = 0; k < fields.length; k++) {
        name = recsNorm(list[i][fields[k]]);
        if (name && (name.indexOf(t) === 0 || t.indexOf(name) === 0)) return list[i];
      }
    }
    return list[0] || null;
  }

  // Подпись набора данных: при изменении коллекции рекомендации пересчитываются.
  function recsSignature() {
    var parts = [];
    state.data.sheets.forEach(function (sheet) {
      if (!RECS_SOURCES[sheet.id]) return;
      var rc = ratingCol(sheet);
      sheet.rows.forEach(function (row) {
        parts.push(sheet.id + '|' + formatCell(row[0]) + '|' + (rc >= 0 ? formatCell(row[rc]) : ''));
      });
    });
    var base = String(hashText(parts.join('\n')));
    var f = state.recsFocus;
    return f && RECS_SOURCES[f.sheetId] ? base + '|f|' + f.sheetId + '|' + recsNorm(f.title) : base;
  }

  // Активная основа: одна запись, по которой открыли рекомендации, или null.
  function recsActiveFocus() {
    var f = state.recsFocus;
    return f && RECS_SOURCES[f.sheetId] && recsNorm(f.title) ? f : null;
  }

  // Названия, которые уже есть в коллекции.
  function recsExisting() {
    var map = {};
    state.data.sheets.forEach(function (sheet) {
      sheet.rows.forEach(function (row) { map[recsNorm(row[0])] = true; });
    });
    return map;
  }

  // Что берём за основу: фильмы, сериалы и аниме с высокой оценкой, игры — с оценкой и последние добавленные.
  function recsBuildSeeds() {
    var seeds = [];
    var seenPerSheet = {};
    var focus = recsActiveFocus();
    if (focus) return [{ sheetId: focus.sheetId, title: focus.title, src: RECS_SOURCES[focus.sheetId] }];
    function push(sheetId, title) {
      var key = recsFranchise(title);
      if (!key) return;
      seenPerSheet[sheetId] = seenPerSheet[sheetId] || {};
      if (seenPerSheet[sheetId][key]) return;
      seenPerSheet[sheetId][key] = true;
      seeds.push({ sheetId: sheetId, title: title, src: RECS_SOURCES[sheetId] });
    }
    // Лучшие по оценке: одна франшиза даёт одну основу.
    function rated(sheetId, min, limit) {
      var sheet = sheetById(sheetId);
      if (!sheet) return;
      var rc = ratingCol(sheet);
      if (rc < 0) return;
      var list = [];
      sheet.rows.forEach(function (row, idx) {
        var v = Number(String(row[rc]).replace(',', '.'));
        if (row[rc] !== '' && row[rc] != null && isFinite(v) && v >= min) list.push({ title: formatCell(row[0]), v: v, idx: idx });
      });
      list.sort(function (a, b) { return b.v - a.v || a.idx - b.idx; });
      for (var i = 0, n = 0; i < list.length && n < limit; i++) {
        var before = seeds.length;
        push(sheetId, list[i].title);
        if (seeds.length > before) n++;
      }
    }
    rated('films', 8, 4);
    rated('series', 7, 4);
    rated('anime', 9, 4);
    // Игры: сначала с оценкой, затем последние добавленные.
    function games(sheetId, limit) {
      var sheet = sheetById(sheetId);
      if (!sheet) return;
      var rc = ratingCol(sheet);
      var picked = [];
      var rows = sheet.rows;
      if (rc >= 0) {
        var top = [];
        rows.forEach(function (row, idx) {
          var v = Number(String(row[rc]).replace(',', '.'));
          if (row[rc] !== '' && row[rc] != null && isFinite(v) && v >= 7) top.push({ title: formatCell(row[0]), v: v, idx: idx });
        });
        top.sort(function (a, b) { return b.v - a.v || a.idx - b.idx; });
        picked = top.slice(0, limit).map(function (x) { return x.title; });
      }
      for (var i = rows.length - 1; i >= 0 && picked.length < limit; i--) {
        var title = formatCell(rows[i][0]);
        if (picked.indexOf(title) === -1) picked.push(title);
      }
      picked.forEach(function (title) { push(sheetId, title); });
    }
    games('pc', 3);
    games('console', 1);
    games('mobile', 1);
    return seeds;
  }

  function recsUserError(message) {
    var err = new Error(message);
    err.userMessage = true;
    return err;
  }

  function recsKpError(status) {
    if (status === 401) return 'Ключ Kinopoisk API не подошёл.';
    if (status === 429) return 'Лимит запросов Kinopoisk API. Попробуйте позже.';
    return 'Kinopoisk API: ошибка ' + status + '.';
  }

  // Похожие фильмы и сериалы из Kinopoisk.
  async function recsKpFor(kpKey, seed) {
    var headers = { 'X-API-KEY': kpKey, accept: 'application/json' };
    var res = await fetch(KP_API + '/v2.1/films/search-by-keyword?keyword=' + encodeURIComponent(seed.title) + '&page=1', { headers: headers });
    if (!res.ok) throw recsUserError(recsKpError(res.status));
    var j = await res.json();
    var pick = recsPick(j.films || [], seed.title, ['nameRu', 'nameEn', 'nameOriginal']);
    if (!pick) return [];
    var res2 = await fetch(KP_API + '/v2.2/films/' + pick.filmId + '/similars', { headers: headers });
    if (!res2.ok) throw recsUserError(recsKpError(res2.status));
    var j2 = await res2.json();
    return (j2.items || []).map(function (f) {
      var raw = f.posterUrlPreview || f.posterUrl || '';
      return {
        title: f.nameRu || f.nameEn || f.nameOriginal || '',
        kind: seed.sheetId === 'series' ? 'series' : 'films',
        kindLabel: seed.sheetId === 'series' ? 'Сериал' : 'Фильм',
        score: '',
        source: 'Kinopoisk',
        img: raw ? proxied(raw, 320) : '',
        seed: seed.title
      };
    });
  }

  // Запрос с повтором, если сервис просит подождать (HTTP 429).
  async function recsFetch(url) {
    for (var attempt = 1; ; attempt++) {
      var res = await fetch(url);
      if (res.status === 429 && attempt < 4) {
        await new Promise(function (resolve) { setTimeout(resolve, 1000 * attempt); });
        continue;
      }
      return res;
    }
  }

  // Похожие аниме из Shikimori.
  async function recsShikiFor(seed) {
    var res = await recsFetch('https://shikimori.io/api/animes?search=' + encodeURIComponent(seed.title) + '&limit=10');
    if (res.status === 429) throw recsUserError('Shikimori: слишком много запросов. Попробуйте позже.');
    if (!res.ok) throw recsUserError('Shikimori API: ошибка ' + res.status + '.');
    var list = await res.json();
    var pick = recsPick(Array.isArray(list) ? list : [], seed.title, ['russian', 'name']);
    if (!pick) return [];
    var res2 = await recsFetch('https://shikimori.io/api/animes/' + pick.id + '/similar');
    if (!res2.ok) throw recsUserError('Shikimori API: ошибка ' + res2.status + '.');
    var similar = await res2.json();
    // Слабые по оценке похожие не показываем.
    return (Array.isArray(similar) ? similar : []).filter(function (a) {
      return !a.score || Number(a.score) >= 6.5;
    }).map(function (a) {
      var path = a.image && (a.image.preview || a.image.original) ? (a.image.preview || a.image.original) : '';
      return {
        title: a.russian || a.name || '',
        kind: 'anime',
        kindLabel: 'Аниме',
        score: a.score || '',
        source: 'Shikimori',
        img: path ? proxied('https://shikimori.io' + path, 240) : '',
        seed: seed.title
      };
    });
  }

  // Похожие игры из RAWG: тот же жанр, лучшие по оценке.
  async function recsRawgFor(rawgKey, seed) {
    var keyQ = 'key=' + encodeURIComponent(rawgKey);
    var res = await fetch(RAWG_API + '/games?' + keyQ + '&search=' + encodeURIComponent(seed.title) + '&page_size=5');
    if (res.status === 401 || res.status === 403) throw recsUserError('Ключ RAWG API не подошёл.');
    if (res.status === 429) throw recsUserError('Лимит запросов RAWG API. Попробуйте позже.');
    if (!res.ok) throw recsUserError('RAWG API: ошибка ' + res.status + '.');
    var j = await res.json();
    var pick = recsPick(j.results || [], seed.title, ['name', 'name_original']);
    if (!pick) return [];
    var genres = (pick.genres || []).map(function (g) { return g.id; }).slice(0, 2);
    if (!genres.length) return [];
    var res2 = await fetch(RAWG_API + '/games?' + keyQ + '&genres=' + genres.join(',') + '&ordering=-rating&page_size=20');
    if (!res2.ok) return [];
    var j2 = await res2.json();
    return (j2.results || []).filter(function (g) {
      return g.id !== pick.id && g.background_image && g.name;
    }).map(function (g) {
      return {
        title: g.name,
        kind: 'game',
        kindLabel: 'Игра',
        // Оценка RAWG от 0 до 5 — переводим в привычную шкалу от 1 до 10.
        score: g.rating ? String(Math.round(g.rating * 20) / 10) : '',
        source: 'RAWG',
        img: rawgResize(g.background_image),
        seed: seed.title
      };
    });
  }

  // Не больше limit одновременных задач.
  async function recsMapLimited(list, limit, fn) {
    var results = new Array(list.length);
    var next = 0;
    async function worker() {
      while (next < list.length) {
        var idx = next++;
        results[idx] = await fn(list[idx], idx);
      }
    }
    var workers = [];
    for (var w = 0; w < Math.min(limit, list.length); w++) workers.push(worker());
    await Promise.all(workers);
    return results;
  }

  async function recsSource(seeds, fn, notes, label, limit) {
    var errMsg = '';
    var results = await recsMapLimited(seeds, limit || 2, async function (seed) {
      try {
        return (await fn(seed)) || [];
      } catch (e) {
        if (!errMsg) errMsg = (e && e.userMessage) ? e.message : label + ': ' + ((e && e.message) || 'ошибка') + '.';
        return [];
      }
    });
    if (errMsg) notes.push(errMsg);
    return seeds.map(function (seed, i) { return { items: results[i] || [] }; });
  }

  async function recsBuild() {
    var seeds = recsBuildSeeds();
    var existing = recsExisting();
    var notes = [];
    var jobs = [];
    var kpSeeds = seeds.filter(function (s) { return s.src === 'kp'; });
    var shikiSeeds = seeds.filter(function (s) { return s.src === 'shiki'; });
    var rawgSeeds = seeds.filter(function (s) { return s.src === 'rawg'; });
    if (kpSeeds.length) {
      var kpKey = storeGet(STORE.kp);
      if (!kpKey) notes.push('Фильмы и сериалы: укажите ключ Kinopoisk API в настройках.');
      else jobs.push(recsSource(kpSeeds, function (seed) { return recsKpFor(kpKey, seed); }, notes, 'Kinopoisk API'));
    }
    if (shikiSeeds.length) jobs.push(recsSource(shikiSeeds, recsShikiFor, notes, 'Shikimori API', 1));
    if (rawgSeeds.length) {
      var rawgKey = storeGet(STORE.rawg);
      if (!rawgKey) notes.push('Игры: укажите ключ RAWG API в настройках.');
      else jobs.push(recsSource(rawgSeeds, function (seed) { return recsRawgFor(rawgKey, seed); }, notes, 'RAWG API'));
    }
    var groupsList = await Promise.all(jobs);
    var items = [];
    var seen = {};
    var maxIdx = 0;
    var focus = recsActiveFocus();
    var limit = focus ? RECS_FOCUS_LIMIT : RECS_LIMIT;
    var perSeed = focus ? limit : 3;
    groupsList.forEach(function (g) { if (g.length > maxIdx) maxIdx = g.length; });
    // По кругу: по 3 записи от каждой основы, источники чередуются.
    for (var gi = 0; gi < maxIdx && items.length < limit; gi++) {
      for (var bi = 0; bi < groupsList.length && items.length < limit; bi++) {
        var grp = groupsList[bi][gi];
        if (!grp) continue;
        var taken = 0;
        for (var ii = 0; ii < grp.items.length && taken < perSeed && items.length < limit; ii++) {
          var it = grp.items[ii];
          var key = recsNorm(it.title);
          if (!key || seen[key] || existing[key]) continue;
          seen[key] = true;
          taken++;
          items.push(it);
        }
      }
    }
    return { items: items, notes: notes };
  }

  // Кеш: по подписи хранится свой набор рекомендаций (общий и по каждой карточке).
  function recsReadCache(sig) {
    try {
      var raw = localStorage.getItem(RECS_CACHE_KEY);
      var obj = raw ? JSON.parse(raw) : null;
      var entry = obj && obj.entries && Object.prototype.hasOwnProperty.call(obj.entries, sig) ? obj.entries[sig] : null;
      if (!entry || !Array.isArray(entry.items)) return null;
      if (Date.now() - (entry.t || 0) > RECS_CACHE_TTL) return null;
      return entry;
    } catch (e) { return null; }
  }

  function recsWriteCache(sig, res) {
    try {
      var raw = localStorage.getItem(RECS_CACHE_KEY);
      var obj = raw ? JSON.parse(raw) : null;
      var entries = obj && obj.entries && typeof obj.entries === 'object' ? obj.entries : {};
      var now = Date.now();
      var keep = Object.keys(entries).filter(function (k) {
        return entries[k] && now - (entries[k].t || 0) <= RECS_CACHE_TTL;
      });
      keep.sort(function (a, b) { return (entries[b].t || 0) - (entries[a].t || 0); });
      var out = {};
      keep.slice(0, RECS_CACHE_KEEP).forEach(function (k) { out[k] = entries[k]; });
      out[sig] = { t: now, items: res.items, notes: res.notes || [] };
      localStorage.setItem(RECS_CACHE_KEY, JSON.stringify({ entries: out }));
    } catch (e) { /* место кончилось — не страшно */ }
  }

  async function loadRecs(sig) {
    state.recs = { status: 'loading', items: [], notes: [], error: '', sig: sig };
    var cached = recsReadCache(sig);
    if (cached) {
      state.recs = { status: 'ready', items: cached.items, notes: cached.notes || [], error: '', sig: sig };
      if (el.recsDialog.open) renderRecsDialog();
      return;
    }
    try {
      var res = await recsBuild();
      recsWriteCache(sig, res);
      state.recs = { status: 'ready', items: res.items, notes: res.notes || [], error: '', sig: sig };
    } catch (e) {
      state.recs = { status: 'error', items: [], notes: [], error: friendlyError(e, 'ошибка'), sig: sig };
    }
    if (el.recsDialog.open) renderRecsDialog();
  }

  // Лист, по которому ищем похожее для готовой рекомендации.
  function recsKindSheet(kind) {
    if (kind === 'films') return 'films';
    if (kind === 'series') return 'series';
    if (kind === 'anime') return 'anime';
    return 'pc';
  }

  function recsCardHtml(it, query) {
    var suffix = it.kind === 'films' ? ' фильм' : it.kind === 'series' ? ' сериал' : it.kind === 'anime' ? ' аниме' : ' игра';
    var href = 'https://www.google.com/search?q=' + encodeURIComponent(it.title + suffix);
    var palette = coverPalettes[hashText(it.title) % coverPalettes.length];
    var art = '<span class="mono" aria-hidden="true">' + esc(monogram(it.title)) + '</span>' +
      (it.img ? '<img class="cover" src="' + esc(it.img) + '" alt="" loading="lazy" decoding="async">' : '');
    var artStyle = ' style="background:linear-gradient(145deg,' + palette.join(',') + ')"';
    var chips = [];
    if (it.score !== '' && it.score != null) chips.push(ratingChipHtml(it.score));
    chips.push('<span class="chip rec-src">' + esc(it.source) + '</span>');
    chips.push('<span class="chip">' + esc(it.kindLabel) + '</span>');
    var recsBtn = RECS_SOURCES[recsKindSheet(it.kind)]
      ? '<button class="card-google card-recs" type="button" aria-label="Показать похожие: ' + esc(it.title) + '">' + RECS_ICON + '</button>'
      : '';
    return '<article class="card rec-card" data-recs-sheet="' + esc(recsKindSheet(it.kind)) + '" data-recs-title="' + esc(it.title) + '" data-google="' + esc(href) + '">' +
      '<div class="card-art' + (it.img ? ' is-loading' : '') + '"' + artStyle + '>' + art +
        '<div class="chips">' + chips.join('') + '</div>' +
        recsBtn +
      '</div>' +
      '<h2 class="card-title"><button class="card-open" type="button" title="Найти в Google">' + highlight(it.title, query) + '</button></h2>' +
      '<p class="card-sub">Похоже на: «' + highlight(it.seed, query) + '»</p>' +
    '</article>';
  }

  // Кнопка с искрами на карточке: показать похожее в окне рекомендаций. Для книг — поиск в Google.
  function openRecsFor(sheetId, title, googleHref) {
    if (!sheetId || !title) return;
    if (!RECS_SOURCES[sheetId]) {
      if (googleHref) window.open(googleHref, '_blank', 'noopener');
      return;
    }
    state.recsFocus = { sheetId: sheetId, title: title };
    if (!el.recsDialog.open) el.recsDialog.showModal();
    renderRecsDialog();
  }

  function renderRecsDialog() {
    var sig = recsSignature();
    var st = state.recs;
    if (st.status === 'idle' || (st.status === 'ready' && st.sig !== sig)) {
      loadRecs(sig);
      st = state.recs;
    }
    var focus = recsActiveFocus();
    el.recsTitle.textContent = focus ? 'Похоже на «' + focus.title + '»' : 'Рекомендации';
    if (focus) {
      el.recsFocus.innerHTML = '<button type="button" class="btn ghost small" id="recs-back">← Все рекомендации</button>';
      el.recsFocus.hidden = false;
    } else {
      el.recsFocus.hidden = true;
      el.recsFocus.innerHTML = '';
    }
    if (st.status !== 'ready') {
      hideTip();
      el.recsCards.hidden = true;
      el.recsCards.innerHTML = '';
      el.recsNote.hidden = true;
      el.recsState.hidden = false;
      if (st.status === 'error') {
        el.recsState.innerHTML = esc('Не удалось подобрать рекомендации: ' + st.error + '.') + ' <button type="button" class="btn small" id="recs-retry">Повторить</button>';
      } else {
        el.recsState.textContent = 'Подбираем похожее…';
      }
      return;
    }
    el.recsState.hidden = true;
    el.recsState.innerHTML = '';
    if (st.items.length) {
      el.recsCards.innerHTML = st.items.map(function (it) { return recsCardHtml(it, ''); }).join('');
      el.recsCards.hidden = false;
      settleCovers(el.recsCards);
    } else {
      el.recsCards.hidden = true;
      el.recsCards.innerHTML = '';
      el.recsState.hidden = false;
      el.recsState.textContent = 'Подходящих рекомендаций не нашлось.';
    }
    if (st.notes && st.notes.length) {
      el.recsNote.textContent = st.notes.join(' ');
      el.recsNote.hidden = false;
    } else {
      el.recsNote.hidden = true;
    }
  }

  // ---------- Просмотр обложки целиком при наведении ----------

  var previewTimer = null;
  var previewTarget = null;

  function hideCoverPreview() {
    clearTimeout(previewTimer);
    previewTimer = null;
    previewTarget = null;
    el.coverPreview.hidden = true;
  }

  function showCoverPreview(img) {
    var src = img.currentSrc || img.src;
    if (!src) return;
    var maxW = Math.min(340, window.innerWidth * 0.8);
    var maxH = Math.min(window.innerHeight * 0.78, 640);
    var nw = img.naturalWidth || 500;
    var nh = img.naturalHeight || 750;
    var scale = Math.min(maxW / nw, maxH / nh);
    var w = Math.round(nw * scale);
    var h = Math.round(nh * scale);
    el.coverPreviewImg.src = src;
    el.coverPreviewImg.style.width = w + 'px';
    el.coverPreviewImg.style.height = h + 'px';
    // Внутри открытого окна (top layer) превью должно лежать в самом окне.
    var host = document.querySelector('dialog[open]') || document.body;
    if (el.coverPreview.parentNode !== host) host.appendChild(el.coverPreview);
    el.coverPreview.hidden = false;
    var art = img.closest('.card-art') || img.closest('.cover-opt') || img;
    var r = art.getBoundingClientRect();
    var pw = w + 12;
    var ph = h + 12;
    var gap = 14;
    var left = r.right + gap;
    if (left + pw > window.innerWidth - 8) left = r.left - gap - pw;
    if (left < 8) left = Math.max(8, (window.innerWidth - pw) / 2);
    var top = r.top + (r.height - ph) / 2;
    top = Math.max(8, Math.min(top, window.innerHeight - ph - 8));
    el.coverPreview.style.left = Math.round(left) + 'px';
    el.coverPreview.style.top = Math.round(top) + 'px';
  }

  function onCoverLoad(e) {
    var img = e.target;
    if (!img || img.tagName !== 'IMG' || !img.classList.contains('cover')) return;
    img.classList.add('loaded');
    var art = img.closest('.card-art');
    if (art) art.classList.remove('is-loading');
  }

  function onCoverError(e) {
    var img = e.target;
    if (!img || img.tagName !== 'IMG' || !img.classList.contains('cover')) return;
    var art = img.closest('.card-art');
    if (art) { art.classList.remove('is-loading'); art.classList.add('cover-error'); }
  }

  function onCardsOver(e) {
    var g = e.target.closest ? e.target.closest('.card-google') : null;
    if (g) showTip(g, g.classList.contains('card-recs') ? 'Показать похожие' : 'Найти в Google');
  }

  function onCardsOut(e) {
    var g = e.target.closest ? e.target.closest('.card-google') : null;
    if (g && !(e.relatedTarget && g.contains(e.relatedTarget))) hideTip();
  }

  function bindDialogClose(dialog) {
    dialog.addEventListener('click', function (e) {
      var closer = e.target.closest('[data-close]');
      if (closer) { dialog.close(); return; }
      // Клик по подложке закрывает окно.
      if (e.target === dialog) dialog.close();
    });
  }

  function bindEvents() {
    applyTheme(currentTheme());
    el.themeBtn.addEventListener('click', function () {
      applyTheme(currentTheme() === 'light' ? 'dark' : 'light');
    });
    el.toastUndo.addEventListener('click', runUndo);
    el.addDelete.addEventListener('click', deleteRecord);

    el.tabs.addEventListener('click', function (e) {
      var btn = e.target.closest('.tab');
      if (!btn) return;
      selectSheet(btn.getAttribute('data-sheet'));
    });

    el.recsFocus.addEventListener('click', function (e) {
      if (!e.target.closest('#recs-back')) return;
      state.recsFocus = null;
      renderRecsDialog();
    });

    el.recsState.addEventListener('click', function (e) {
      if (!e.target.closest('#recs-retry')) return;
      state.recs = { status: 'idle', items: [], notes: [], error: '', sig: '' };
      renderRecsDialog();
    });

    // Клик по карточке рекомендации: поиск в Google. Кнопка с искрами — похожее для неё.
    el.recsCards.addEventListener('click', function (e) {
      var card = e.target.closest('.card');
      if (!card) return;
      if (e.target.closest('.card-recs')) {
        openRecsFor(card.getAttribute('data-recs-sheet'), card.getAttribute('data-recs-title') || '', card.getAttribute('data-google') || '');
        return;
      }
      if (e.target.closest('.card-google')) return;
      e.preventDefault();
      var href = card.getAttribute('data-google') || '';
      if (href) window.open(href, '_blank', 'noopener');
    });
    el.recsCards.addEventListener('load', onCoverLoad, true);
    el.recsCards.addEventListener('error', onCoverError, true);
    el.recsCards.addEventListener('mouseover', onCardsOver);
    el.recsCards.addEventListener('mouseout', onCardsOut);
    el.recsDialog.addEventListener('close', function () {
      state.recsFocus = null;
      hideTip();
      el.recsCards.innerHTML = '';
      el.recsState.hidden = true;
      el.recsFocus.hidden = true;
      el.recsNote.hidden = true;
    });
    bindDialogClose(el.recsDialog);

    el.sortSelect.addEventListener('change', function () {
      if (!el.sortSelect.value) {
        state.sortCol = null;
      } else {
        state.sortCol = Number(el.sortSelect.value);
      }
      renderSortDir();
      renderView();
    });

    el.sortDir.addEventListener('click', function () {
      if (state.sortCol === null) return;
      state.sortDir = state.sortDir === 'desc' ? 'asc' : 'desc';
      renderSortDir();
      renderView();
    });

    var searchTimer = null;
    el.search.addEventListener('input', function () {
      state.query = el.search.value;
      el.clear.hidden = state.query === '';
      // Перерисовываем список после короткой паузы, а не на каждый символ.
      clearTimeout(searchTimer);
      searchTimer = setTimeout(renderView, 120);
    });

    el.clear.addEventListener('click', function () {
      clearTimeout(searchTimer);
      el.search.value = '';
      state.query = '';
      el.clear.hidden = true;
      renderView();
      el.search.focus();
    });

    el.reset.addEventListener('click', function () {
      clearTimeout(searchTimer);
      el.search.value = '';
      state.query = '';
      state.filters = { rating: '', cat: {} };
      state.sortCol = 0;
      state.sortDir = 'asc';
      el.clear.hidden = true;
      var sheet = state.sheetId === ALL_ID ? { id: state.sheetId } : getSheet(state.sheetId);
      renderSortSelect(sheet);
      renderFilters(sheet);
      renderView();
    });

    // Фильтры по оценке и категориям.
    el.filters.addEventListener('change', function (e) {
      var sel = e.target.closest ? e.target.closest('select[data-filter]') : null;
      if (!sel) return;
      if (sel.getAttribute('data-filter') === 'rating') state.filters.rating = sel.value;
      else state.filters.cat[sel.getAttribute('data-col')] = sel.value;
      renderView();
    });

    // Следующая порция карточек: кнопкой и сама при прокрутке вниз.
    el.more.addEventListener('click', appendCards);
    if ('IntersectionObserver' in window) {
      moreObserver = new IntersectionObserver(function (entries) {
        if (entries.some(function (en) { return en.isIntersecting; })) autoLoadMore();
      }, { rootMargin: MORE_MARGIN + 'px 0px' });
      moreObserver.observe(el.more);
    } else {
      window.addEventListener('scroll', autoLoadMore, { passive: true });
    }

    // Плавное появление обложек: картинка получает класс loaded после загрузки.
    el.cards.addEventListener('load', onCoverLoad, true);
    el.cards.addEventListener('error', onCoverError, true);

    // Подсказка у кнопки на карточке.
    el.cards.addEventListener('mouseover', onCardsOver);
    el.cards.addEventListener('mouseout', onCardsOut);

    window.addEventListener('scroll', function () {
      el.top.classList.toggle('scrolled', window.scrollY > 8);
      hideCoverPreview();
      hideTip();
    }, { passive: true });
    window.addEventListener('resize', function () { hideCoverPreview(); hideTip(); });

    // Наведение на обложку: через 0,5 секунды показываем картинку целиком.
    document.addEventListener('mouseover', function (e) {
      var art = e.target.closest ? e.target.closest('.card-art, .cover-opt') : null;
      var img = art ? art.querySelector('.cover, img') : null;
      if (!img || !img.getAttribute('src') || art === previewTarget) return;
      clearTimeout(previewTimer);
      previewTarget = art;
      previewTimer = setTimeout(function () {
        if (previewTarget === art && art.isConnected) showCoverPreview(img);
      }, 500);
    });
    document.addEventListener('mouseout', function (e) {
      var art = e.target.closest ? e.target.closest('.card-art, .cover-opt') : null;
      if (!art || art !== previewTarget) return;
      if (e.relatedTarget && art.contains(e.relatedTarget)) return;
      hideCoverPreview();
    });

    window.addEventListener('hashchange', function () {
      var id = location.hash.replace('#', '');
      if (state.data && id !== state.sheetId && (id === ALL_ID || sheetById(id))) selectSheet(id);
    });

    el.addBtn.addEventListener('click', openAdd);
    el.cards.addEventListener('click', function (e) {
      var btn = e.target.closest('.card-edit');
      if (btn) {
        e.preventDefault();
        e.stopPropagation();
        onEditClick(btn.getAttribute('data-sheet') || state.sheetId, Number(btn.getAttribute('data-edit')));
        return;
      }
      var card = e.target.closest('.card');
      if (!card) return;
      // Кнопка с искрами — рекомендации; у книг это ссылка на Google.
      if (e.target.closest('.card-recs')) {
        openRecsFor(card.getAttribute('data-recs-sheet'), card.getAttribute('data-recs-title') || '', card.getAttribute('data-google') || '');
        return;
      }
      if (e.target.closest('.card-google')) return;
      // Клик по самой карточке — поиск в Google.
      e.preventDefault();
      var href = card.getAttribute('data-google') || '';
      if (href) window.open(href, '_blank', 'noopener');
    });
    el.addDialog.addEventListener('close', function () { state.edit = null; hideCoverPreview(); });
    el.recsDialog.addEventListener('close', function () { hideCoverPreview(); });
    el.settingsDialog.addEventListener('close', function () { state.pendingEdit = null; });
    el.settingsBtn.addEventListener('click', openSettings);
    bindDialogClose(el.settingsDialog);
    bindDialogClose(el.addDialog);
    el.settingsForm.addEventListener('submit', saveSettings);
    el.settingsClear.addEventListener('click', clearSettings);
    el.settingsFileBtn.addEventListener('click', function () { el.settingsFile.click(); });
    el.settingsFile.addEventListener('change', onSettingsFile);
    el.addSheet.addEventListener('change', renderAddFields);
    el.addFields.addEventListener('change', function (e) {
      var t = e.target;
      if (t && t.matches && t.matches('.check-field input[type="checkbox"]')) syncWatchedField();
    });
    // Клик по делению полосы ставит оценку; повторный клик по той же оценке убирает её.
    el.addFields.addEventListener('click', function (e) {
      // Кнопки «вверх» и «вниз» меняют число на 1, минимум 1.
      var step = e.target.closest('.num-step');
      if (step) {
        var wrap = step.closest('.num-wrap');
        var numInput = wrap ? wrap.querySelector('input') : null;
        if (!numInput || numInput.disabled) return;
        var cur = parseInt(numInput.value, 10);
        var dir = Number(step.getAttribute('data-dir'));
        if (!isFinite(cur) || cur < 1) cur = dir > 0 ? 0 : 2;
        numInput.value = String(Math.max(1, cur + dir));
        numInput.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
      var seg = e.target.closest('.rating-seg');
      if (!seg) return;
      var field = seg.closest('.rating-field');
      var input = field ? field.querySelector('input[data-col]') : null;
      if (!input) return;
      var v = Number(seg.getAttribute('data-v'));
      var cur = parseFloat(String(input.value).replace(',', '.'));
      input.value = (isFinite(cur) && cur === v) ? '' : String(v);
      syncRatingBar(input);
    });
    el.findCover.addEventListener('click', onFindCover);
    el.addForm.addEventListener('submit', submitAdd);
    el.coverResults.addEventListener('click', function (e) {
      var btn = e.target.closest('.cover-opt');
      if (!btn || !el.coverResults._list) return;
      var list = el.coverResults._list;
      var idx = Number(btn.getAttribute('data-i'));
      var prev = el.coverResults.querySelector('.cover-opt.selected');
      if (prev) prev.classList.remove('selected');
      btn.classList.add('selected');
      state.addCover = list[idx] || null;
    });
    // Вертикальное колесо мыши прокручивает полосу обложек по горизонтали.
    el.coverResults.addEventListener('wheel', function (e) {
      if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      if (el.coverResults.scrollWidth <= el.coverResults.clientWidth) return;
      e.preventDefault();
      el.coverResults.scrollLeft += e.deltaY;
    }, { passive: false });
  }

  function fetchData() {
    return fetch('data.json', { cache: 'no-cache' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        if (!data || !Array.isArray(data.sheets) || !data.sheets.length) throw new Error('Пустой файл data.json');
        return data;
      });
  }

  // Первый показ данных: выбираем лист по адресу и включаем доступ владельца.
  function startWithData(data) {
    state.data = data;
    pruneCoverCache();
    state.totalRows = data.totalRows || data.sheets.reduce(function (a, s) { return a + s.rows.length; }, 0);
    var fromHash = location.hash.replace('#', '');
    var initial = (fromHash === ALL_ID || data.sheets.some(function (s) { return s.id === fromHash; })) ? fromHash : data.sheets[0].id;
    renderUpdated();
    el.loading.hidden = true;
    selectSheet(initial);
    // Тихий вход владельца, если токен уже сохранён в браузере.
    if (storeGet(STORE.gh)) {
      state.ownerPending = verifyOwner().then(function () { updateOwnerUi(); updateOwnerStatus(); });
    }
  }

  // Тихая замена данных свежей версией с сайта.
  function refreshData(data) {
    state.data = data;
    state.totalRows = data.totalRows || data.sheets.reduce(function (a, s) { return a + s.rows.length; }, 0);
    writeDataCache(data);
    renderUpdated();
    renderTabs();
    if (state.sheetId) renderView();
  }

  function init() {
    bindEvents();
    el.loading.textContent = 'Загрузка данных…';
    var cached = readDataCache();
    if (cached) {
      // Сначала показываем сохранённую копию, свежие данные загружаем в фоне.
      startWithData(cached);
      fetchData().then(function (data) {
        if (JSON.stringify(data) === JSON.stringify(state.data)) return;
        if (el.addDialog.open) return;
        refreshData(data);
      }).catch(function () { /* оставляем копию из кеша */ });
      return;
    }
    fetchData().then(function (data) {
      writeDataCache(data);
      startWithData(data);
    }).catch(function (err) {
      el.loading.textContent = 'Не удалось загрузить data.json: ' + err.message;
      el.loading.setAttribute('role', 'alert');
    });
  }

  init();
})();
