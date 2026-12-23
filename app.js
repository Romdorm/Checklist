(function () {
  'use strict';

  var state = {
    data: null,
    sheetId: null,
    query: '',
    sortCol: 0,
    sortDir: 'asc'
  };

  var collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });

  var el = {
    tabs: document.getElementById('tabs'),
    search: document.getElementById('search'),
    clear: document.getElementById('clear-search'),
    sortSelect: document.getElementById('sort-select'),
    cards: document.getElementById('cards'),
    loading: document.getElementById('loading'),
    empty: document.getElementById('empty'),
    reset: document.getElementById('reset-filters'),
    count: document.getElementById('count'),
    updated: document.getElementById('updated'),
    stats: document.getElementById('stats'),
    top: document.getElementById('top')
  };

  function esc(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  // Экранирует текст и подсвечивает найденные части запроса.
  function highlight(value, query) {
    var text = String(value);
    if (!query) return esc(text);
    var re = new RegExp('(' + escapeRegExp(query) + ')', 'gi');
    var parts = text.split(re);
    return parts.map(function (part, i) {
      return i % 2 === 1 ? '<mark>' + esc(part) + '</mark>' : esc(part);
    }).join('');
  }

  function getSheet(id) {
    return state.data.sheets.find(function (s) { return s.id === id; }) || state.data.sheets[0];
  }

  function isNumericColumn(sheet, col) {
    return sheet.id === 'films' && col === 1;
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
    if (sheet.id === 'films') {
      var rating = formatCell(row[1]);
      if (rating !== '') {
        var cls = Math.round(Number(rating));
        chips.push('<span class="chip rating rating-' + cls + '">★ ' + esc(rating.replace('.', ',')) + '</span>');
      }
    } else if (sheet.id === 'console') {
      var consoleName = formatCell(row[2]);
      if (consoleName) chips.push('<span class="chip">' + highlight(consoleName, query) + '</span>');
    } else if (sheet.id === 'pc' || sheet.id === 'mobile') {
      var difficulty = formatCell(row[1]);
      if (!isEmptyCell(difficulty)) chips.push('<span class="chip">' + highlight(difficulty, query) + '</span>');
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

  function cardHtml(sheet, row, query) {
    var title = formatCell(row[0]);
    // Обложка лежит последним элементом строки; если её нет — рисуем заглушку.
    var cover = formatCell(row[sheet.columns.length]);
    var art = cover
      ? '<img class="cover" src="' + esc(cover) + '" alt="" loading="lazy" decoding="async">'
      : (function () {
          var p = coverPalettes[hashText(title) % coverPalettes.length];
          return '<span class="mono" aria-hidden="true">' + esc(monogram(title)) + '</span>';
        })();
    var artStyle = cover ? '' : ' style="background:linear-gradient(145deg,' + coverPalettes[hashText(title) % coverPalettes.length].join(',') + ')"';
    var chips = cardChips(sheet, row, query);
    var sub = cardSub(sheet, row, query);
    return '<article class="card">' +
      '<div class="card-art"' + artStyle + '>' +
        art +
        (chips ? '<div class="chips">' + chips + '</div>' : '') +
      '</div>' +
      '<h2 class="card-title">' + highlight(title, query) + '</h2>' +
      (sub ? '<p class="card-sub">' + sub + '</p>' : '') +
    '</article>';
  }

  function filteredRows(sheet) {
    var rows = sheet.rows;
    var q = state.query.trim().toLowerCase();
    if (q) {
      var cols = sheet.columns.length;
      rows = rows.filter(function (row) {
        for (var c = 0; c < cols; c++) {
          if (String(row[c]).toLowerCase().indexOf(q) !== -1) return true;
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
    el.tabs.innerHTML = state.data.sheets.map(function (sheet) {
      var active = sheet.id === state.data.sheets.find(function (s) { return s.id === state.sheetId; }).id;
      return '<button class="tab" type="button" role="tab" id="tab-' + sheet.id + '" aria-selected="' + active + '" aria-controls="cards" data-sheet="' + sheet.id + '">' +
        esc(sheet.name) + '<span class="n">' + sheet.rows.length + '</span></button>';
    }).join('');
  }

  function renderSortSelect(sheet) {
    var options = ['<option value="">Без сортировки</option>'];
    sheet.columns.forEach(function (name, i) {
      options.push('<option value="' + i + ':asc">' + esc(name) + ' ↑</option>');
      options.push('<option value="' + i + ':desc">' + esc(name) + ' ↓</option>');
    });
    el.sortSelect.innerHTML = options.join('');
    el.sortSelect.value = state.sortCol === null ? '' : state.sortCol + ':' + state.sortDir;
  }

  function renderCards() {
    var sheet = getSheet(state.sheetId);
    var rows = filteredRows(sheet);
    var q = state.query.trim();

    el.cards.innerHTML = rows.map(function (row) { return cardHtml(sheet, row, q); }).join('');

    el.cards.hidden = rows.length === 0;
    el.empty.hidden = rows.length !== 0;

    // Счётчики.
    var total = sheet.rows.length;
    el.count.textContent = q || state.sortCol !== 0 || state.sortDir !== 'asc'
      ? 'Показано ' + rows.length + ' из ' + total
      : 'Записей: ' + total;

    document.title = sheet.name + ' — Моя Коллекция';
  }

  function selectSheet(id) {
    var sheet = getSheet(id);
    state.sheetId = sheet.id;
    state.sortCol = 0;
    state.sortDir = 'asc';
    try { history.replaceState(null, '', '#' + sheet.id); } catch (e) { /* file:// может запрещать */ }
    renderTabs();
    renderSortSelect(sheet);
    renderCards();
  }

  function renderStats() {
    var parts = state.data.sheets.map(function (sheet) {
      return '<span class="stat"><b>' + sheet.rows.length + '</b>' + esc(sheet.name) + '</span>';
    });
    parts.unshift('<span class="stat"><b>' + state.data.totalRows + '</b>всего записей</span>');
    el.stats.innerHTML = parts.join('');
    if (state.data.updated) {
      var d = new Date(state.data.updated + 'T00:00:00');
      el.updated.textContent = 'Данные от ' + d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
    }
  }

  function bindEvents() {
    el.tabs.addEventListener('click', function (e) {
      var btn = e.target.closest('.tab');
      if (btn) selectSheet(btn.getAttribute('data-sheet'));
    });

    el.sortSelect.addEventListener('change', function () {
      if (!el.sortSelect.value) {
        state.sortCol = null;
        state.sortDir = 'asc';
      } else {
        var p = el.sortSelect.value.split(':');
        state.sortCol = Number(p[0]);
        state.sortDir = p[1] === 'desc' ? 'desc' : 'asc';
      }
      renderCards();
    });

    el.search.addEventListener('input', function () {
      state.query = el.search.value;
      el.clear.hidden = state.query === '';
      renderCards();
    });

    el.clear.addEventListener('click', function () {
      el.search.value = '';
      state.query = '';
      el.clear.hidden = true;
      renderCards();
      el.search.focus();
    });

    el.reset.addEventListener('click', function () {
      el.search.value = '';
      state.query = '';
      state.sortCol = 0;
      state.sortDir = 'asc';
      el.clear.hidden = true;
      renderSortSelect(getSheet(state.sheetId));
      renderCards();
    });

    window.addEventListener('scroll', function () {
      el.top.classList.toggle('scrolled', window.scrollY > 8);
    }, { passive: true });

    window.addEventListener('hashchange', function () {
      var id = location.hash.replace('#', '');
      if (state.data && id !== state.sheetId && getSheet(id).id === id) selectSheet(id);
    });
  }

  function init() {
    bindEvents();
    fetch('data.json', { cache: 'no-cache' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        if (!data || !Array.isArray(data.sheets) || !data.sheets.length) throw new Error('Пустой файл data.json');
        state.data = data;
        state.totalRows = data.totalRows || data.sheets.reduce(function (a, s) { return a + s.rows.length; }, 0);
        var fromHash = location.hash.replace('#', '');
        var initial = data.sheets.some(function (s) { return s.id === fromHash; }) ? fromHash : data.sheets[0].id;
        renderStats();
        el.loading.hidden = true;
        selectSheet(initial);
      })
      .catch(function (err) {
        el.loading.textContent = 'Не удалось загрузить data.json: ' + err.message;
        el.loading.setAttribute('role', 'alert');
      });
  }

  init();
})();
