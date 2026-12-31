/* 句子墙 — 读取 data/index.json 的 notes，分页陈列 */
(function () {
  'use strict';

  var CFG = window.JOURNAL_CONFIG || {};
  var OWNER = CFG.owner || 'turkeyca';
  var REPO = CFG.repo || 'journal';
  var BRANCH = CFG.branch || 'main';
  var DATA_PATH = CFG.dataPath || 'data';
  var QUOTE_TAG = CFG.quoteTag || '铭言';

  var PER_PAGE = 9;
  var TOKEN_KEY = 'journal.github.token';
  var THEME_KEY = 'journal.theme';

  function $(sel) { return document.querySelector(sel); }
  function getToken() { return localStorage.getItem(TOKEN_KEY) || ''; }

  function decodeB64(b64) {
    var clean = String(b64 || '').replace(/\s/g, '');
    var bin = atob(clean);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  async function readIndexText() {
    if (getToken()) {
      try {
        var res = await fetch(
          'https://api.github.com/repos/' + OWNER + '/' + REPO + '/contents/' +
          encodeURI(DATA_PATH + '/index.json') + '?ref=' + encodeURIComponent(BRANCH) + '&_=' + Date.now(),
          {
            cache: 'no-store',
            headers: {
              Authorization: 'Bearer ' + getToken(),
              Accept: 'application/vnd.github+json',
              'X-GitHub-Api-Version': '2022-11-28'
            }
          }
        );
        if (res.ok) {
          var data = await res.json();
          return decodeB64(data.content || '');
        }
      } catch (e) { /* 回退到静态文件 */ }
    }
    var r = await fetch('data/index.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return '';
    return r.text();
  }

  async function loadNotes() {
    var text = await readIndexText();
    if (!text) return [];
    var idx;
    try { idx = JSON.parse(text); } catch (e) { return []; }
    return (idx.notes || []).filter(function (n) {
      return n && n.text && String(n.text).trim();
    }).map(function (n) {
      return {
        text: String(n.text).trim(),
        tag: String(n.tag || '').trim(),
        date: n.date || ''
      };
    });
  }

  // ---------- 主题 ----------
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) {}
    var btn = $('#wallThemeBtn');
    if (btn) btn.textContent = theme === 'dark' ? '☀' : '☾';
  }

  function initTheme() {
    var stored = null;
    try { stored = localStorage.getItem(THEME_KEY); } catch (e) {}
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(stored || (prefersDark ? 'dark' : 'light'));
  }

  // ---------- 状态 ----------
  var state = {
    all: [],
    items: [],
    filter: 'all',
    page: 0,
    pageCount: 1,
    flipping: false
  };

  function applyFilter() {
    state.items = state.filter === 'quote'
      ? state.all.filter(function (n) { return n.tag === QUOTE_TAG; })
      : state.all;
    state.page = 0;
    state.pageCount = Math.max(1, Math.ceil(state.items.length / PER_PAGE));
  }

  function renderPage() {
    var wall = $('#wall');
    wall.innerHTML = '';

    var start = state.page * PER_PAGE;
    var items = state.items.slice(start, start + PER_PAGE);

    if (!items.length) {
      var empty = document.createElement('p');
      empty.className = 'wall-empty';
      if (state.filter === 'quote' && state.all.length) {
        empty.textContent = '还没有「' + QUOTE_TAG + '」标签的句子。';
      } else {
        empty.textContent = '还没有句子。去每日记里写下第一条吧。';
      }
      wall.appendChild(empty);
      return;
    }

    items.forEach(function (note, i) {
      var card = document.createElement('article');
      card.className = 'wall-card';
      card.style.setProperty('--i', i);

      if (note.date) {
        card.title = '点击回到当天';
        card.addEventListener('click', function () {
          location.href = 'index.html#' + note.date;
        });
      }

      var text = document.createElement('p');
      text.className = 'wall-card-text';
      text.textContent = note.text;
      card.appendChild(text);
      wall.appendChild(card);
    });
  }

  function updatePager() {
    var sub = $('#wallSub');
    if (sub) sub.textContent = '共 ' + state.items.length + ' 句';

    var pager = $('#wallPager');
    if (state.pageCount <= 1) {
      pager.hidden = true;
      return;
    }
    pager.hidden = false;
    $('#wallPageInfo').textContent = (state.page + 1) + ' / ' + state.pageCount;
    $('#wallPrev').disabled = state.page === 0;
    $('#wallNext').disabled = state.page === state.pageCount - 1;
  }

  function flipTo(newPage, dir) {
    if (state.flipping) return;
    if (newPage < 0 || newPage >= state.pageCount || newPage === state.page) return;

    state.flipping = true;
    var wall = $('#wall');
    var cls = dir > 0 ? 'is-flip-next' : 'is-flip-prev';
    wall.classList.add(cls);

    setTimeout(function () {
      state.page = newPage;
      renderPage();
      updatePager();
      setTimeout(function () {
        wall.classList.remove(cls);
        state.flipping = false;
      }, 300);
    }, 270);
  }

  function bind() {
    $('#wallThemeBtn').addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme') || 'light';
      applyTheme(cur === 'dark' ? 'light' : 'dark');
    });

    $('#wallPrev').addEventListener('click', function () { flipTo(state.page - 1, -1); });
    $('#wallNext').addEventListener('click', function () { flipTo(state.page + 1, 1); });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') flipTo(state.page - 1, -1);
      else if (e.key === 'ArrowRight') flipTo(state.page + 1, 1);
    });

    var filters = document.querySelectorAll('.wall-filter');
    Array.prototype.forEach.call(filters, function (btn) {
      btn.addEventListener('click', function () {
        if (state.flipping) return;
        var f = btn.getAttribute('data-filter');
        if (f === state.filter) return;
        Array.prototype.forEach.call(filters, function (b) {
          b.classList.toggle('is-active', b === btn);
        });
        state.filter = f;
        applyFilter();
        renderPage();
        updatePager();
      });
    });

    var touchX = null;
    var wallEl = $('#wall');
    wallEl.addEventListener('touchstart', function (e) {
      touchX = e.touches[0].clientX;
    }, { passive: true });
    wallEl.addEventListener('touchend', function (e) {
      if (touchX == null) return;
      var dx = e.changedTouches[0].clientX - touchX;
      touchX = null;
      if (Math.abs(dx) > 60) {
        if (dx < 0) flipTo(state.page + 1, 1);
        else flipTo(state.page - 1, -1);
      }
    }, { passive: true });
  }

  async function boot() {
    initTheme();
    bind();
    var wall = $('#wall');
    wall.innerHTML = '<p class="wall-empty">正在翻找句子…</p>';
    state.all = await loadNotes();
    applyFilter();
    renderPage();
    updatePager();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
