/* 每日记 — 纯静态站点 + GitHub Contents API 存储 */
(function () {
  'use strict';

  // ---------- 配置 ----------
  var CFG = window.JOURNAL_CONFIG || {};
  var OWNER = CFG.owner || 'turkeyca';
  var REPO = CFG.repo || 'journal';
  var BRANCH = CFG.branch || 'main';
  var DATA_PATH = CFG.dataPath || 'data';
  var PRESET_TAGS = (Array.isArray(CFG.tags) && CFG.tags.length) ? CFG.tags : ['心得', '铭言', '摘抄', '灵感'];
  var QUOTE_TAG = CFG.quoteTag || '铭言';

  var API_BASE = 'https://api.github.com';
  var TOKEN_KEY = 'journal.github.token';
  var THEME_KEY = 'journal.theme';
  var LOCAL_PREFIX = 'journal.local.';

  function $(sel, root) { return (root || document).querySelector(sel); }

  // 填充标签下拉框：预设标签 + 当前值（兼容历史上自定义的标签）
  function fillTagSelect(sel, current, includeEmpty) {
    if (!sel) return;
    var value = current == null ? '' : String(current);
    var tags = PRESET_TAGS.slice();
    if (value && tags.indexOf(value) === -1) tags.push(value);
    sel.innerHTML = '';
    if (includeEmpty) {
      var empty = document.createElement('option');
      empty.value = '';
      empty.textContent = '无标签';
      sel.appendChild(empty);
    }
    tags.forEach(function (tag) {
      var opt = document.createElement('option');
      opt.value = tag;
      opt.textContent = tag;
      sel.appendChild(opt);
    });
    sel.value = value || (includeEmpty ? '' : (PRESET_TAGS[0] || ''));
  }

  // ---------- 日期 ----------
  function pad(n) { return String(n).padStart(2, '0'); }
  function dateToStr(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function todayStr() { return dateToStr(new Date()); }
  function parseDate(s) {
    var p = String(s).split('-').map(Number);
    return new Date(p[0], (p[1] || 1) - 1, p[2] || 1);
  }
  function addDays(s, delta) {
    var d = parseDate(s);
    d.setDate(d.getDate() + delta);
    return dateToStr(d);
  }
  var WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  function normDate(d) { return typeof d === 'string' ? d : (d && d.date ? d.date : ''); }
  function isDateStr(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function monthOf(dateStr) { return dateStr.slice(0, 7); }
  function monthFirst(ym) {
    var p = ym.split('-').map(Number);
    return new Date(p[0], p[1] - 1, 1);
  }
  function shiftMonth(ym, delta) {
    var d = monthFirst(ym);
    d.setMonth(d.getMonth() + delta);
    return dateToStr(d).slice(0, 7);
  }
  function parseYearMonth(input) {
    var s = String(input || '').trim();
    if (!s) return null;
    s = s.replace(/年/g, '-').replace(/月/g, '').replace(/[\/.．]/g, '-').replace(/\s+/g, '');
    var m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})$/))) {
      var y = Number(m[1]), mo = Number(m[2]);
      if (y >= 2000 && y <= 2100 && mo >= 1 && mo <= 12) return { year: y, month: mo };
      return null;
    }
    if ((m = s.match(/^(\d{4})(\d{2})$/))) {
      var y2 = Number(m[1]), mo2 = Number(m[2]);
      if (y2 >= 2000 && y2 <= 2100 && mo2 >= 1 && mo2 <= 12) return { year: y2, month: mo2 };
      return null;
    }
    if ((m = s.match(/^(\d{4})-?$/))) {
      var y3 = Number(m[1]);
      if (y3 >= 2000 && y3 <= 2100) return { year: y3, month: null };
      return null;
    }
    return null;
  }
  function setCalendarMonth(year, month) {
    state.calendarMonth = year + '-' + pad(month);
    renderCalendar();
  }

  // ---------- base64 ----------
  function encodeB64(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  function decodeB64(b64) {
    var clean = b64.replace(/\s/g, '');
    var bin = atob(clean);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  // ---------- 状态 ----------
  var state = {
    index: { days: [] },
    date: todayStr(),
    calendarMonth: todayStr().slice(0, 7),
    record: null,
    noteDirty: false,
    currentQuote: null,
    chain: Promise.resolve()
  };

  // ---------- token ----------
  function getToken() { return localStorage.getItem(TOKEN_KEY) || ''; }
  function setToken(t) {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  }

  // ---------- GitHub API ----------
  function apiFetch(url, options) {
    options = options || {};
    var headers = Object.assign({
      Authorization: 'Bearer ' + getToken(),
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    }, options.headers || {});
    // GitHub API 的 GET 响应会被浏览器缓存（约 60 秒），
    // 缓存了旧的 sha 会导致后续 PUT 报 409，所以强制禁用缓存。
    return fetch(url, Object.assign({ cache: 'no-store' }, options, { headers: headers }));
  }

  async function getFileApi(name) {
    var path = DATA_PATH + '/' + name;
    var res = await apiFetch(
      API_BASE + '/repos/' + OWNER + '/' + REPO + '/contents/' + encodeURI(path) + '?ref=' + encodeURIComponent(BRANCH) + '&_=' + Date.now()
    );
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('读取失败 (' + res.status + ')');
    var data = await res.json();
    return { text: decodeB64(data.content || ''), sha: data.sha };
  }

  async function putFileApi(name, text, message, sha) {
    var path = DATA_PATH + '/' + name;
    var body = { message: message, content: encodeB64(text), branch: BRANCH };
    if (sha) body.sha = sha;
    var res = await apiFetch(API_BASE + '/repos/' + OWNER + '/' + REPO + '/contents/' + encodeURI(path), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      var detail = '';
      try { detail = (await res.json()).message || ''; } catch (e) {}
      throw new Error('写入失败 (' + res.status + ')' + (detail ? '：' + detail : ''));
    }
    return res.json();
  }

  async function writeFile(name, text, message) {
    var existing = await getFileApi(name);
    try {
      return await putFileApi(name, text, message, existing ? existing.sha : undefined);
    } catch (err) {
      // 409：拿到的 sha 已过期（例如另一个标签页刚写入），重新取一次再试。
      if (/409|does not match/i.test(err.message || '')) {
        var fresh = await getFileApi(name);
        return putFileApi(name, text, message, fresh ? fresh.sha : undefined);
      }
      throw err;
    }
  }

  async function readFile(name) {
    if (getToken()) {
      try {
        return await getFileApi(name);
      } catch (err) {
        console.warn('API 读取失败，回退到静态文件：', err);
      }
    }
    var res = await fetch('data/' + name + '?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) return null;
    return { text: await res.text(), sha: null };
  }

  // ---------- 本地存储（无 token 时） ----------
  function localKey(date) { return LOCAL_PREFIX + date; }
  function readLocal(date) {
    try { return JSON.parse(localStorage.getItem(localKey(date)) || 'null'); } catch (e) { return null; }
  }
  function writeLocal(date, rec) {
    try { localStorage.setItem(localKey(date), JSON.stringify(rec)); } catch (e) {}
  }
  function readLocalIndex() {
    try { return JSON.parse(localStorage.getItem(LOCAL_PREFIX + 'index') || 'null'); } catch (e) { return null; }
  }
  function writeLocalIndex(idx) {
    try { localStorage.setItem(LOCAL_PREFIX + 'index', JSON.stringify(idx)); } catch (e) {}
  }

  // ---------- 数据 ----------
  function normalizeRecord(rec, date) {
    var r = rec && typeof rec === 'object' ? rec : {};
    var todos = Array.isArray(r.todos) ? r.todos.map(function (t) {
      if (typeof t === 'string') return { text: t, done: false };
      return { text: String((t && t.text) || ''), done: !!(t && t.done) };
    }) : [];
    var done = Array.isArray(r.done) ? r.done.map(function (t) {
      return String(typeof t === 'string' ? t : ((t && t.text) || ''));
    }) : [];
    var notes = [];
    if (Array.isArray(r.notes)) {
      notes = r.notes.map(function (n) {
        if (typeof n === 'string') return { text: n, tag: '' };
        return { text: String((n && n.text) || ''), tag: String((n && n.tag) || '') };
      });
    } else if (typeof r.note === 'string' && r.note.trim()) {
      // 兼容旧数据：单条 note 字符串
      notes = [{ text: r.note, tag: '' }];
    }
    notes = notes.filter(function (n) { return n.text.trim().length > 0; });
    return {
      date: date,
      todos: todos,
      done: done,
      notes: notes
    };
  }

  async function loadIndex() {
    var idx = { days: [] };
    var f = await readFile('index.json');
    if (f) {
      try {
        var parsed = JSON.parse(f.text);
        if (parsed && Array.isArray(parsed.days)) idx = parsed;
      } catch (e) {}
    }
    if (!getToken()) {
      var localIdx = readLocalIndex();
      if (localIdx) {
        if (Array.isArray(localIdx.days)) {
          var map = {};
          idx.days.forEach(function (d) { map[normDate(d)] = d; });
          localIdx.days.forEach(function (d) { map[normDate(d)] = d; });
          idx.days = Object.keys(map).map(function (k) { return map[k]; });
        }
        if (Array.isArray(localIdx.notes)) {
          var localDates = {};
          localIdx.notes.forEach(function (n) { localDates[n.date] = true; });
          idx.notes = (Array.isArray(idx.notes) ? idx.notes : []).filter(function (n) {
            return !localDates[n.date];
          });
          localIdx.notes.forEach(function (n) { idx.notes.push(n); });
        }
      }
    }
    idx.days.sort(function (a, b) { return normDate(b).localeCompare(normDate(a)); });
    return idx;
  }

  async function loadDay(date) {
    var rec = null;
    if (!getToken()) rec = readLocal(date);
    if (!rec) {
      var f = await readFile(date + '.json');
      if (f) {
        try { rec = JSON.parse(f.text); } catch (e) {}
      }
    }
    return normalizeRecord(rec, date);
  }

  // 旧版索引没有 notes 字段时，从各天文件里补全历史句子（一次性）
  async function hydrateNotesFromDays() {
    var days = state.index.days.map(function (d) { return normDate(d); }).filter(isDateStr);
    var notes = [];
    for (var i = 0; i < days.length; i++) {
      try {
        var rec = await loadDay(days[i]);
        rec.notes.forEach(function (n) {
          if (n.text.trim()) notes.push({ date: days[i], text: n.text, tag: n.tag || '' });
        });
      } catch (e) {}
    }
    state.index.notes = notes;
  }

  function summarize(rec) {
    return {
      date: rec.date,
      todoTotal: rec.todos.length,
      todoDone: rec.todos.filter(function (t) { return t.done; }).length,
      doneCount: rec.done.length,
      hasNote: rec.notes.some(function (n) { return n.text.trim().length > 0; })
    };
  }

  function mergeIndex(idx, summary) {
    var date = summary.date;
    idx.days = idx.days.filter(function (d) { return normDate(d) !== date; });
    idx.days.push(summary);
    idx.days.sort(function (a, b) { return normDate(b).localeCompare(normDate(a)); });
  }

  function syncNotesForDate(rec) {
    if (!Array.isArray(state.index.notes)) state.index.notes = [];
    var notes = state.index.notes.filter(function (n) { return n.date !== rec.date; });
    rec.notes.forEach(function (n) {
      if (n.text && n.text.trim()) notes.push({ date: rec.date, text: n.text, tag: n.tag || '' });
    });
    state.index.notes = notes;
  }

  // 先按当前记录更新内存索引并刷新时间线/日历，让界面立即响应；
  // 真正的网络保存随后在后台进行。
  function syncIndexFromCurrent(opts) {
    if (!state.record) return;
    mergeIndex(state.index, summarize(state.record));
    syncNotesForDate(state.record);
    renderTimeline();
    if (!opts || opts.calendar !== false) renderCalendar();
    refreshQuoteIfNeeded();
  }

  async function persistDay(rec) {
    if (!rec) return;
    if (!getToken()) {
      writeLocal(rec.date, rec);
      writeLocalIndex(state.index);
      setStatus('local');
      renderTimeline();
      renderCalendar();
      return;
    }
    setStatus('saving');
    await writeFile(rec.date + '.json', JSON.stringify(rec, null, 2) + '\n', '更新 ' + rec.date);
    await writeFile('index.json', JSON.stringify(state.index, null, 2) + '\n', '更新索引 ' + rec.date);
    setStatus('saved');
    renderTimeline();
    renderCalendar();
  }

  function persist(rec) {
    var snapshot = rec || state.record;
    var run = async function () {
      try {
        await persistDay(snapshot);
        return true;
      } catch (err) {
        setStatus('error');
        showToast(err.message || '保存失败', true);
        return false;
      }
    };
    state.chain = state.chain.then(run, run);
    return state.chain;
  }

  // ---------- 渲染 ----------
  function renderDate() {
    var d = parseDate(state.date);
    $('#dateMain').textContent = (d.getMonth() + 1) + '月' + d.getDate() + '日';
    $('#dateSub').textContent = d.getFullYear() + '年 · ' + WEEKDAYS[d.getDay()];
    $('#todayBtn').hidden = state.date === todayStr();
  }

  function renderTodos() {
    var ul = $('#todoList');
    var todos = state.record.todos;
    ul.innerHTML = '';
    if (!todos.length) {
      var empty = document.createElement('li');
      empty.className = 'empty';
      empty.textContent = '还没有待办，添加一条开始今天。';
      ul.appendChild(empty);
    } else {
      todos.forEach(function (todo, index) {
        var li = document.createElement('li');
        li.className = 'item' + (todo.done ? ' is-done' : '');

        var label = document.createElement('label');
        label.className = 'check';
        var input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = !!todo.done;
        input.addEventListener('change', function () {
          todo.done = input.checked;
          renderTodos();
          syncIndexFromCurrent();
          persist();
        });
        var box = document.createElement('span');
        box.className = 'box';
        label.appendChild(input);
        label.appendChild(box);

        var text = document.createElement('span');
        text.className = 'item-text';
        text.textContent = todo.text;

        var del = document.createElement('button');
        del.type = 'button';
        del.className = 'del';
        del.title = '删除';
        del.textContent = '×';
        del.addEventListener('click', function () {
          todos.splice(index, 1);
          renderTodos();
          syncIndexFromCurrent();
          persist();
        });

        li.appendChild(label);
        li.appendChild(text);
        li.appendChild(del);
        ul.appendChild(li);
      });
    }
    var doneCount = todos.filter(function (t) { return t.done; }).length;
    $('#todoCount').textContent = doneCount + ' / ' + todos.length;
  }

  function renderDone() {
    var ul = $('#doneList');
    var list = state.record.done;
    ul.innerHTML = '';
    if (!list.length) {
      var empty = document.createElement('li');
      empty.className = 'empty';
      empty.textContent = '还没有记录完成事项。';
      ul.appendChild(empty);
    } else {
      list.forEach(function (text, index) {
        var li = document.createElement('li');
        li.className = 'item';

        var tick = document.createElement('span');
        tick.className = 'tick';
        tick.textContent = '✓';

        var span = document.createElement('span');
        span.className = 'item-text';
        span.textContent = text;

        var del = document.createElement('button');
        del.type = 'button';
        del.className = 'del';
        del.title = '删除';
        del.textContent = '×';
        del.addEventListener('click', function () {
          list.splice(index, 1);
          renderDone();
          syncIndexFromCurrent();
          persist();
        });

        li.appendChild(tick);
        li.appendChild(span);
        li.appendChild(del);
        ul.appendChild(li);
      });
    }
    $('#doneCount').textContent = String(list.length);
  }

  function markNotesDirty() {
    state.noteDirty = true;
    setStatus('dirty');
    syncIndexFromCurrent({ calendar: false });
  }

  // 删除心得时的粒子消散效果：每 2px 取样卡片颜色，从右至左散开，向右上飘动并淡出
  function parseRgbColor(str) {
    var m = String(str || '').match(/rgba?\(([^)]+)\)/);
    if (!m) return [200, 200, 200];
    var p = m[1].split(',').map(function (s) { return parseFloat(s.trim()); });
    return [p[0] || 0, p[1] || 0, p[2] || 0];
  }

  function dissolveCard(el, onDone) {
    var rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) { onDone(); return; }

    var cs = window.getComputedStyle(el);
    var bgRgb = parseRgbColor(cs.backgroundColor);
    var edgeRgb = parseRgbColor(cs.borderTopColor || cs.borderColor || cs.backgroundColor);
    var bgStyle = 'rgb(' + bgRgb[0] + ',' + bgRgb[1] + ',' + bgRgb[2] + ')';
    var edgeStyle = 'rgb(' + edgeRgb[0] + ',' + edgeRgb[1] + ',' + edgeRgb[2] + ')';

    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:9999;';
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    document.body.appendChild(canvas);

    var ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    // 每隔 2px 取样一次卡片颜色
    var STEP = 2;
    var particles = [];
    for (var y = 0; y < rect.height; y += STEP) {
      for (var x = 0; x < rect.width; x += STEP) {
        var isEdge = x < 1.5 || y < 1.5 || x > rect.width - 1.5 || y > rect.height - 1.5;
        particles.push({
          x0: rect.left + x + Math.random() * 0.6,
          y0: rect.top + y + Math.random() * 0.6,
          style: isEdge ? edgeStyle : bgStyle,
          // 从右至左依次散开
          delay: ((rect.width - x) / rect.width) * 260 + Math.random() * 40,
          vx: 0.05 + Math.random() * 0.07,    // 向右
          vy: -(0.07 + Math.random() * 0.10), // 向上
          life: 650 + Math.random() * 450
        });
      }
    }
    particles.sort(function (a, b) {
      return a.style < b.style ? -1 : (a.style > b.style ? 1 : 0);
    });

    var start = performance.now();
    function frame(now) {
      var elapsed = now - start;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      var alive = 0;
      var lastStyle = '';
      for (var i = 0; i < particles.length; i++) {
        var p = particles[i];
        var t = elapsed - p.delay;
        if (t < 0) { alive++; continue; }
        if (t > p.life) continue;
        alive++;
        var k = t / p.life;
        var px = p.x0 + p.vx * t + 0.00004 * t * t;
        var py = p.y0 + p.vy * t - 0.00006 * t * t;
        if (p.style !== lastStyle) { ctx.fillStyle = p.style; lastStyle = p.style; }
        ctx.globalAlpha = 1 - k;
        ctx.fillRect(px, py, 2, 2);
      }
      if (alive > 0) {
        requestAnimationFrame(frame);
      } else {
        canvas.remove();
        onDone();
      }
    }
    requestAnimationFrame(frame);
  }

  function renderNotes() {
    var list = $('#noteList');
    if (!list) return;
    var notes = state.record.notes;
    list.innerHTML = '';

    if (!notes.length) {
      var empty = document.createElement('li');
      empty.className = 'empty';
      empty.textContent = '还没有心得，写下第一条。';
      list.appendChild(empty);
    } else {
      notes.forEach(function (note, index) {
        var li = document.createElement('li');
        li.className = 'note-item';

        var head = document.createElement('div');
        head.className = 'note-item-head';

        var tagInput = document.createElement('select');
        tagInput.className = 'note-tag';
        tagInput.setAttribute('aria-label', '选择标签');
        fillTagSelect(tagInput, note.tag || '', true);
        tagInput.addEventListener('change', function () {
          note.tag = tagInput.value;
          markNotesDirty();
          saveNote();
        });
        tagInput.addEventListener('blur', function () {
          if (state.noteDirty) saveNote();
        });

        var del = document.createElement('button');
        del.type = 'button';
        del.className = 'del note-del';
        del.title = '删除';
        del.textContent = '×';
        del.addEventListener('click', function () {
          if (li.dataset.dissolving) return;
          li.dataset.dissolving = '1';

          var dateAtDelete = state.record.date;
          var finish = function () {
            if (!state.record || state.record.date !== dateAtDelete) return;
            var idx = notes.indexOf(note);
            if (idx >= 0) notes.splice(idx, 1);
            renderNotes();
            syncIndexFromCurrent();
            persist();
          };

          var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          if (reduce) { finish(); return; }

          li.style.opacity = '0';
          li.style.pointerEvents = 'none';
          dissolveCard(li, finish);
        });

        head.appendChild(tagInput);
        head.appendChild(del);

        var ta = document.createElement('textarea');
        ta.className = 'note-text';
        ta.rows = 2;
        ta.placeholder = '写下一句心得或收藏的句子…';
        ta.value = note.text;
        ta.addEventListener('input', function () {
          note.text = ta.value;
          markNotesDirty();
        });
        ta.addEventListener('blur', function () {
          if (state.noteDirty) saveNote();
        });

        li.appendChild(head);
        li.appendChild(ta);
        list.appendChild(li);
      });
    }

    var count = notes.filter(function (n) { return n.text.trim().length > 0; }).length;
    var countEl = $('#noteCount');
    if (countEl) countEl.textContent = String(count);
  }

  function renderTimeline() {
    var ul = $('#timeline');
    ul.innerHTML = '';
    var days = state.index.days.slice().sort(function (a, b) {
      return normDate(b).localeCompare(normDate(a));
    });
    if (!days.length) {
      var empty = document.createElement('li');
      empty.className = 'empty';
      empty.textContent = '还没有记录，写下第一天吧。';
      ul.appendChild(empty);
      return;
    }
    days.forEach(function (d) {
      var date = normDate(d);
      if (!isDateStr(date)) return;
      var dd = parseDate(date);
      var li = document.createElement('li');
      li.className = 'tl-item' + (date === state.date ? ' is-active' : '');

      var dateEl = document.createElement('span');
      dateEl.className = 'tl-date';
      dateEl.textContent = (dd.getMonth() + 1) + '月' + dd.getDate() + '日';

      var metaEl = document.createElement('span');
      metaEl.className = 'tl-meta';
      var parts = [];
      if (d && d.todoTotal) parts.push((d.todoDone || 0) + '/' + d.todoTotal + ' 待办');
      if (d && d.doneCount) parts.push('完成 ' + d.doneCount);
      if (d && d.hasNote) parts.push('有心得');
      metaEl.textContent = parts.join(' · ') || '记录';

      li.appendChild(dateEl);
      li.appendChild(metaEl);
      li.addEventListener('click', function () { navigate(date); });
      ul.appendChild(li);
    });
  }

  function renderCalendar() {
    var root = $('#calendar');
    if (!root) return;

    var first = monthFirst(state.calendarMonth);
    root.innerHTML = '';

    var head = document.createElement('div');
    head.className = 'cal-head';

    var prev = document.createElement('button');
    prev.type = 'button';
    prev.className = 'cal-nav';
    prev.setAttribute('aria-label', '上个月');
    prev.textContent = '‹';
    prev.addEventListener('click', function () {
      state.calendarMonth = shiftMonth(state.calendarMonth, -1);
      renderCalendar();
    });

    var title = document.createElement('div');
    title.className = 'cal-title';

    var yearSel = document.createElement('select');
    yearSel.className = 'cal-select';
    yearSel.setAttribute('aria-label', '选择年份');
    for (var y = 2000; y <= 2100; y++) {
      var yo = document.createElement('option');
      yo.value = String(y);
      yo.textContent = y + '年';
      yearSel.appendChild(yo);
    }
    yearSel.value = String(first.getFullYear());
    yearSel.addEventListener('change', function () {
      setCalendarMonth(Number(yearSel.value), first.getMonth() + 1);
    });

    var monthSel = document.createElement('select');
    monthSel.className = 'cal-select';
    monthSel.setAttribute('aria-label', '选择月份');
    for (var mo = 1; mo <= 12; mo++) {
      var moe = document.createElement('option');
      moe.value = String(mo);
      moe.textContent = mo + '月';
      monthSel.appendChild(moe);
    }
    monthSel.value = String(first.getMonth() + 1);
    monthSel.addEventListener('change', function () {
      setCalendarMonth(Number(yearSel.value), Number(monthSel.value));
    });

    title.appendChild(yearSel);
    title.appendChild(monthSel);

    var next = document.createElement('button');
    next.type = 'button';
    next.className = 'cal-nav';
    next.setAttribute('aria-label', '下个月');
    next.textContent = '›';
    next.addEventListener('click', function () {
      state.calendarMonth = shiftMonth(state.calendarMonth, 1);
      renderCalendar();
    });

    head.appendChild(prev);
    head.appendChild(title);
    head.appendChild(next);
    root.appendChild(head);

    // 输入年月跳转
    var jump = document.createElement('div');
    jump.className = 'cal-jump';

    var jumpInput = document.createElement('input');
    jumpInput.type = 'text';
    jumpInput.className = 'cal-jump-input';
    jumpInput.placeholder = '输入年月，如 2026-12';
    jumpInput.setAttribute('aria-label', '输入年月');

    var jumpBtn = document.createElement('button');
    jumpBtn.type = 'button';
    jumpBtn.className = 'cal-jump-btn';
    jumpBtn.textContent = '跳转';

    function doJump() {
      var parsed = parseYearMonth(jumpInput.value);
      if (!parsed) {
        showToast('请输入如 2026-12 或 2026年12月', true);
        return;
      }
      var month = parsed.month || (first.getMonth() + 1);
      setCalendarMonth(parsed.year, month);
    }

    jumpBtn.addEventListener('click', doJump);
    jumpInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        doJump();
      }
    });

    jump.appendChild(jumpInput);
    jump.appendChild(jumpBtn);
    root.appendChild(jump);

    var week = document.createElement('div');
    week.className = 'cal-week';
    ['一', '二', '三', '四', '五', '六', '日'].forEach(function (w) {
      var s = document.createElement('span');
      s.textContent = w;
      week.appendChild(s);
    });
    root.appendChild(week);

    var records = {};
    state.index.days.forEach(function (d) {
      var ds = normDate(d);
      if (ds) records[ds] = true;
    });

    var grid = document.createElement('div');
    grid.className = 'cal-grid';
    var offset = (first.getDay() + 6) % 7; // 一周从周一开始
    var start = new Date(first);
    start.setDate(first.getDate() - offset);
    var today = todayStr();

    for (var i = 0; i < 42; i++) {
      var d = new Date(start);
      d.setDate(start.getDate() + i);
      var ds = dateToStr(d);
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cal-day';
      if (d.getMonth() !== first.getMonth()) btn.classList.add('is-outside');
      if (ds === today) btn.classList.add('is-today');
      if (ds === state.date) btn.classList.add('is-selected');
      if (records[ds]) btn.classList.add('has-record');
      btn.textContent = String(d.getDate());
      btn.title = ds;
      btn.setAttribute('aria-label', ds);
      (function (dateStr) {
        btn.addEventListener('click', function () { navigate(dateStr); });
      })(ds);
      grid.appendChild(btn);
    }
    root.appendChild(grid);
  }

  // ---------- 历史句子展示 ----------
  var quoteTimer = null;
  var quoteSeq = 0;

  function getQuotePool() {
    return (state.index.notes || []).filter(function (n) {
      return n.text && n.text.trim() && n.tag && n.tag.trim() === QUOTE_TAG;
    });
  }

  function renderQuote(animate) {
    var box = $('#quoteBox');
    var textEl = $('#quoteText');
    var metaEl = $('#quoteMeta');
    if (!box || !textEl || !metaEl) return;

    var pool = getQuotePool();
    var seq = ++quoteSeq;

    function apply() {
      if (seq !== quoteSeq) return;
      if (!pool.length) {
        state.currentQuote = null;
        textEl.textContent = '还没有「' + QUOTE_TAG + '」';
        metaEl.textContent = '';
        box.classList.remove('is-fading');
        return;
      }
      var pick = pool[Math.floor(Math.random() * pool.length)];
      if (pool.length > 1 && state.currentQuote &&
          pick.text === state.currentQuote.text && pick.date === state.currentQuote.date) {
        pick = pool[(pool.indexOf(pick) + 1) % pool.length];
      }
      state.currentQuote = pick;
      textEl.textContent = pick.text;
      metaEl.textContent = (pick.tag ? '#' + pick.tag + ' · ' : '') + pick.date;
      box.classList.remove('is-fading');
    }

    if (animate === false) {
      apply();
      return;
    }
    box.classList.add('is-fading');
    setTimeout(apply, 260);
  }

  function quoteStillInPool() {
    if (!state.currentQuote) return false;
    return getQuotePool().some(function (n) {
      return n.date === state.currentQuote.date &&
        n.text === state.currentQuote.text &&
        (n.tag || '') === (state.currentQuote.tag || '');
    });
  }

  function refreshQuoteIfNeeded() {
    var pool = getQuotePool();
    if (!state.currentQuote) {
      if (pool.length) renderQuote(false);
    } else if (!quoteStillInPool()) {
      renderQuote(false);
    }
  }

  function startQuoteRotation() {
    if (quoteTimer) clearInterval(quoteTimer);
    quoteTimer = setInterval(function () { renderQuote(true); }, 9000);
  }

  // ---------- 首页访谈记录 ----------
  async function loadInterviewsForHome() {
    var text = '';
    if (!getToken()) {
      try { text = localStorage.getItem('journal.local.interviews') || ''; } catch (e) {}
    }
    if (!text) {
      var f = await readFile('interviews.json');
      if (f) text = f.text;
    }
    if (!text) return [];
    try {
      var parsed = JSON.parse(text);
      return parsed && Array.isArray(parsed.interviews) ? parsed.interviews : [];
    } catch (e) {
      return [];
    }
  }

  function renderHomeInterviews(list) {
    var ul = $('#ivHomeList');
    if (!ul) return;
    ul.innerHTML = '';
    var sorted = list.slice().sort(function (a, b) {
      var ta = (a && (a.time || a.createdAt)) || '';
      var tb = (b && (b.time || b.createdAt)) || '';
      return String(tb).localeCompare(String(ta));
    });
    if (!sorted.length) {
      var empty = document.createElement('li');
      empty.className = 'iv-home-empty';
      empty.textContent = '还没有访谈记录';
      ul.appendChild(empty);
      return;
    }
    sorted.slice(0, 3).forEach(function (it) {
      var li = document.createElement('li');
      li.className = 'iv-home-item';

      var name = document.createElement('div');
      name.className = 'iv-home-name';
      name.textContent = (it && it.name) || '未命名';

      var meta = document.createElement('div');
      meta.className = 'iv-home-meta';
      var bits = [];
      if (it && it.work) bits.push(it.work);
      if (it && it.time) bits.push(String(it.time).slice(0, 10));
      meta.textContent = bits.join(' · ');

      li.appendChild(name);
      li.appendChild(meta);
      li.addEventListener('click', function () {
        location.href = 'interview.html?id=' + encodeURIComponent((it && it.id) || '');
      });
      ul.appendChild(li);
    });
  }

  async function refreshHomeInterviews() {
    try {
      renderHomeInterviews(await loadInterviewsForHome());
    } catch (e) {}
  }

  function renderConnection() {
    var el = $('#connStatus');
    if (getToken()) {
      el.textContent = '已连接';
      el.className = 'conn is-on';
    } else {
      el.textContent = '本地模式';
      el.className = 'conn';
    }
    $('#syncBanner').hidden = !!getToken();
  }

  function renderAll() {
    renderDate();
    renderTodos();
    renderDone();
    renderNotes();
    renderTimeline();
    renderCalendar();
    refreshQuoteIfNeeded();
    renderConnection();
  }

  // ---------- 状态提示 ----------
  function setStatus(s) {
    var el = $('#noteStatus');
    if (!el) return;
    var map = {
      saving: '保存中…',
      saved: '已保存',
      local: '已保存到本机',
      error: '保存失败',
      dirty: '有未保存的修改'
    };
    el.textContent = map[s] || '';
    el.className = 'status' + (s ? ' is-' + s : '');
  }

  var toastTimer = null;
  function showToast(msg, isError) {
    var el = $('#toast');
    el.textContent = msg;
    el.className = 'toast show' + (isError ? ' error' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = 'toast'; }, 2600);
  }

  // ---------- 导航 ----------
  async function flushNote() {
    if (!state.noteDirty) return true;
    state.noteDirty = false;
    var ok = await persist();
    if (!ok) state.noteDirty = true;
    return ok;
  }

  async function navigate(date, opts) {
    opts = opts || {};
    if (!date) return;
    if (date === state.date && !opts.force) return;
    var ok = await flushNote();
    if (!ok) {
      showToast('心得保存失败，已取消切换', true);
      return;
    }
    await state.chain;
    state.date = date;
    state.calendarMonth = monthOf(date);
    state.record = await loadDay(date);
    state.noteDirty = false;
    if (!opts.noHash) {
      try { history.replaceState(null, '', '#' + date); } catch (e) {}
    }
    renderAll();
  }

  function goToday() {
    var t = todayStr();
    state.calendarMonth = monthOf(t);
    if (state.date === t) {
      // 选中日期已经是今天，只需把日历翻回本月
      renderCalendar();
    } else {
      navigate(t);
    }
  }

  async function saveNote() {
    if (!state.noteDirty) {
      showToast('没有需要保存的修改');
      return;
    }
    var dateAtSave = state.record.date;
    state.noteDirty = false;
    var ok = await persist();
    if (!ok && state.record && state.record.date === dateAtSave) {
      state.noteDirty = true;
      setStatus('dirty');
    }
  }

  // ---------- 主题 ----------
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) {}
    var btn = $('#themeToggle');
    if (btn) btn.textContent = theme === 'dark' ? '☀' : '☾';
  }
  function toggleTheme() {
    var cur = document.documentElement.getAttribute('data-theme') || 'light';
    applyTheme(cur === 'dark' ? 'light' : 'dark');
  }
  function applyInitialTheme() {
    var stored = null;
    try { stored = localStorage.getItem(THEME_KEY); } catch (e) {}
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(stored || (prefersDark ? 'dark' : 'light'));
  }

  // ---------- 设置 ----------
  async function testConnection() {
    var res = await apiFetch(API_BASE + '/repos/' + OWNER + '/' + REPO);
    if (res.ok) return;
    if (res.status === 401) throw new Error('Token 无效或已过期');
    if (res.status === 404) throw new Error('找不到仓库 ' + OWNER + '/' + REPO + '，请检查 config.js');
    if (res.status === 403) throw new Error('权限不足，请确认 token 有 Contents 读写权限');
    throw new Error('请求失败 (' + res.status + ')');
  }

  function openSettings() {
    var dialog = $('#settingsDialog');
    $('#tokenInput').value = getToken();
    var msg = $('#settingsMsg');
    msg.textContent = '';
    msg.className = 'dialog-msg';
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }
  function closeSettings() {
    var dialog = $('#settingsDialog');
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
  }

  // ---------- 事件 ----------
  function bindEvents() {
    $('#prevDay').addEventListener('click', function () { navigate(addDays(state.date, -1)); });
    $('#nextDay').addEventListener('click', function () { navigate(addDays(state.date, 1)); });
    $('#todayBtn').addEventListener('click', goToday);
    $('#calTodayBtn').addEventListener('click', goToday);
    $('#themeToggle').addEventListener('click', toggleTheme);
    $('#settingsBtn').addEventListener('click', openSettings);
    $('#bannerSettingsBtn').addEventListener('click', openSettings);

    $('#todoForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var input = $('#todoInput');
      var text = input.value.trim();
      if (!text) return;
      state.record.todos.push({ text: text, done: false });
      input.value = '';
      renderTodos();
      syncIndexFromCurrent();
      persist();
    });

    $('#doneForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var input = $('#doneInput');
      var text = input.value.trim();
      if (!text) return;
      state.record.done.push(text);
      input.value = '';
      renderDone();
      syncIndexFromCurrent();
      persist();
    });

    $('#noteForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var ta = $('#noteInput');
      var tagInput = $('#noteTagInput');
      var text = ta.value.trim();
      if (!text) return;
      state.record.notes.push({ text: text, tag: tagInput.value || '' });
      ta.value = '';
      state.noteDirty = false;
      renderNotes();
      syncIndexFromCurrent();
      persist();
      ta.focus();
    });

    $('#noteInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        $('#noteForm').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      }
    });

    $('#quoteBox').addEventListener('click', function () {
      if (state.currentQuote && state.currentQuote.date) navigate(state.currentQuote.date);
    });
    $('#quoteNextBtn').addEventListener('click', function (e) {
      e.stopPropagation();
      renderQuote(true);
    });

    document.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && String(e.key).toLowerCase() === 's') {
        e.preventDefault();
        saveNote();
      }
    });

    $('#tokenForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      var t = $('#tokenInput').value.trim();
      var msg = $('#settingsMsg');
      if (!t) {
        msg.textContent = '请输入 token';
        msg.className = 'dialog-msg err';
        return;
      }
      var prev = getToken();
      setToken(t);
      msg.textContent = '正在验证…';
      msg.className = 'dialog-msg';
      try {
        await testConnection();
        msg.textContent = '连接成功 ✓';
        msg.className = 'dialog-msg ok';
        showToast('已连接 GitHub');
        renderConnection();
        state.index = await loadIndex();
        state.record = await loadDay(state.date);
        state.noteDirty = false;
        renderAll();
      } catch (err) {
        setToken(prev);
        msg.textContent = '连接失败：' + err.message;
        msg.className = 'dialog-msg err';
      }
    });

    $('#tokenClearBtn').addEventListener('click', function () {
      setToken('');
      $('#tokenInput').value = '';
      var msg = $('#settingsMsg');
      msg.textContent = '已清除 token，当前为本地模式。';
      msg.className = 'dialog-msg';
      renderConnection();
    });

    $('#settingsCloseBtn').addEventListener('click', closeSettings);
  }

  // ---------- 启动 ----------
  async function boot() {
    applyInitialTheme();
    var label = $('#repoLabel');
    if (label) label.textContent = OWNER + '/' + REPO + ' · ' + BRANCH + ' · ' + DATA_PATH;
    var link = $('#repoLink');
    if (link) link.href = 'https://github.com/' + OWNER + '/' + REPO;
    bindEvents();
    fillTagSelect($('#noteTagInput'), PRESET_TAGS[0] || '', true);
    try {
      state.index = await loadIndex();
      if (!Array.isArray(state.index.notes)) {
        state.index.notes = [];
        await hydrateNotesFromDays();
      }
      var initial = todayStr();
      var hash = '';
      try { hash = decodeURIComponent(location.hash.replace(/^#/, '')); } catch (e) {}
      if (isDateStr(hash)) initial = hash;
      state.date = initial;
      state.calendarMonth = monthOf(initial);
      state.record = await loadDay(initial);
      renderAll();
    } catch (err) {
      state.record = normalizeRecord(null, state.date);
      renderAll();
      showToast('加载失败：' + (err.message || err), true);
    }
    await refreshHomeInterviews();
    startQuoteRotation();
  }

  window.addEventListener('pageshow', function (e) {
    if (e.persisted) refreshHomeInterviews();
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
