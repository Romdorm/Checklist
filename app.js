(function () {
  'use strict';

  var state = {
    data: null,
    sheetId: null,
    query: '',
    sortCol: null,
    sortDir: 'asc'
  };

  var collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });

  var el = {
    tabs: document.getElementById('tabs'),
    search: document.getElementById('search'),
    clear: document.getElementById('clear-search'),
    sortSelect: document.getElementById('sort-select'),
    table: document.getElementById('data-table'),
    thead: document.getElementById('thead'),
    tbody: document.getElementById('tbody'),
    wrap: document.getElementById('table-wrap'),
    loading: document.getElementById('loading'),
    empty: document.getElementById('empty'),
    reset: document.getElementById('reset-filters'),
    count: document.getElementById('count'),
    updated: document.getElementById('updated'),
    stats: document.getElementById('stats'),
    top: document.getElementById('top'),
    source: document.getElementById('source-link')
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

  function cellHtml(sheet, row, col, query) {
    var raw = formatCell(row[col]);
    if (sheet.id === 'films' && col === 1) {
      if (raw === '') return '<span class="dash">—</span>';
      var n = Number(raw);
      var cls = Math.round(n);
      return '<span class="badge rating rating-' + cls + '">' + esc(raw.replace('.', ',')) + '</span>';
    }
    if (sheet.id === 'console' && col === 2) {
      return raw ? '<span class="badge">' + highlight(raw, query) + '</span>' : '<span class="dash">—</span>';
    }
    if (col === 1 && (sheet.id === 'pc' || sheet.id === 'console' || sheet.id === 'mobile')) {
      if (raw === '' || raw === '-') return '<span class="dash">—</span>';
      return highlight(raw, query);
    }
    return raw === '' ? '<span class="dash">—</span>' : highlight(raw, query);
  }

  function cellClass(sheet, col) {
    if (col === 0) return 'col-main';
    if (col === 1 && sheet.id !== 'books') return sheet.id === 'films' ? 'col-extra col-num' : 'col-difficulty';
    return 'col-extra';
  }

  function filteredRows(sheet) {
    var rows = sheet.rows;
    var q = state.query.trim().toLowerCase();
    if (q) {
      rows = rows.filter(function (row) {
        return row.some(function (cell) {
          return String(cell).toLowerCase().indexOf(q) !== -1;
        });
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
      return '<button class="tab" type="button" role="tab" id="tab-' + sheet.id + '" aria-selected="' + active + '" aria-controls="data-table" data-sheet="' + sheet.id + '">' +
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

  function renderTable() {
    var sheet = getSheet(state.sheetId);
    var rows = filteredRows(sheet);
    var q = state.query.trim();

    // Заголовок таблицы.
    el.thead.innerHTML = '<tr>' + sheet.columns.map(function (name, i) {
      var sort = state.sortCol === i ? (state.sortDir === 'asc' ? 'ascending' : 'descending') : 'none';
      var numeric = sheet.id === 'films' && i === 1;
      return '<th scope="col" aria-sort="' + sort + '" class="' + (numeric ? 'col-num' : '') + '">' +
        '<button type="button" data-col="' + i + '">' + esc(name) +
        '<span class="arrow" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg></span>' +
        '</button></th>';
    }).join('') + '</tr>';

    // Строки таблицы.
    el.tbody.innerHTML = rows.map(function (row) {
      return '<tr>' + sheet.columns.map(function (_, c) {
        return '<td class="' + cellClass(sheet, c) + '">' + cellHtml(sheet, row, c, q) + '</td>';
      }).join('') + '</tr>';
    }).join('');

    el.table.hidden = rows.length === 0;
    el.empty.hidden = rows.length !== 0;
    el.tbody.hidden = rows.length === 0;

    // Счётчики.
    var total = sheet.rows.length;
    el.count.textContent = q || state.sortCol !== null
      ? 'Показано ' + rows.length + ' из ' + total
      : 'Записей: ' + total;

    document.title = sheet.name + ' — Моя Коллекция';
  }

  function selectSheet(id) {
    var sheet = getSheet(id);
    state.sheetId = sheet.id;
    state.sortCol = null;
    state.sortDir = 'asc';
    try { history.replaceState(null, '', '#' + sheet.id); } catch (e) { /* file:// может запрещать */ }
    renderTabs();
    renderSortSelect(sheet);
    renderTable();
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

    el.thead.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-col]');
      if (!btn) return;
      var col = Number(btn.getAttribute('data-col'));
      if (state.sortCol === col) {
        state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
      } else {
        state.sortCol = col;
        state.sortDir = 'asc';
      }
      renderSortSelect(getSheet(state.sheetId));
      renderTable();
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
      renderTable();
    });

    el.search.addEventListener('input', function () {
      state.query = el.search.value;
      el.clear.hidden = state.query === '';
      renderTable();
    });

    el.clear.addEventListener('click', function () {
      el.search.value = '';
      state.query = '';
      el.clear.hidden = true;
      renderTable();
      el.search.focus();
    });

    el.reset.addEventListener('click', function () {
      el.search.value = '';
      state.query = '';
      state.sortCol = null;
      state.sortDir = 'asc';
      el.clear.hidden = true;
      renderSortSelect(getSheet(state.sheetId));
      renderTable();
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
        if (data.source) el.source.href = data.source;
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
