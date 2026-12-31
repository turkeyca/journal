/* 访谈记录列表页 */
(function () {
  'use strict';

  var Store = window.InterviewsStore;
  var THEME_KEY = 'journal.theme';

  function $(sel) { return document.querySelector(sel); }

  var state = { list: [] };

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) {}
    var btn = $('#ivThemeBtn');
    if (btn) btn.textContent = theme === 'dark' ? '☀' : '☾';
  }

  function initTheme() {
    var stored = null;
    try { stored = localStorage.getItem(THEME_KEY); } catch (e) {}
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(stored || (prefersDark ? 'dark' : 'light'));
  }

  function setDialogMsg(text, isError) {
    var el = $('#ivMsg');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'iv-msg' + (isError ? ' is-error' : '');
  }

  function setPageMsg(text, isError) {
    var el = $('#ivPageMsg');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'iv-msg' + (isError ? ' is-error' : '');
  }

  function render() {
    var list = Store.sortList(state.list);
    var wrap = $('#ivList');
    wrap.innerHTML = '';
    $('#ivCount').textContent = list.length ? '共 ' + list.length + ' 条' : '';

    if (!list.length) {
      var empty = document.createElement('div');
      empty.className = 'iv-empty';
      empty.textContent = '还没有访谈记录，点右上角「＋ 新增访谈」开始记录。';
      wrap.appendChild(empty);
      return;
    }

    list.forEach(function (it) {
      var card = document.createElement('a');
      card.className = 'iv-card';
      card.href = 'interview.html?id=' + encodeURIComponent(it.id);

      var name = document.createElement('div');
      name.className = 'iv-card-name';
      name.textContent = it.name || '未命名';

      var row = document.createElement('div');
      row.className = 'iv-card-row';
      var bits = [];
      if (it.time) bits.push(Store.formatTime(it.time));
      if (it.work) bits.push(it.work);
      if (it.company) bits.push(it.company);
      bits.forEach(function (b) {
        var span = document.createElement('span');
        span.textContent = b;
        row.appendChild(span);
      });

      card.appendChild(name);
      if (bits.length) card.appendChild(row);

      if (it.topic) {
        var topic = document.createElement('div');
        topic.className = 'iv-card-topic';
        topic.textContent = it.topic;
        card.appendChild(topic);
      }

      wrap.appendChild(card);
    });
  }

  function openDialog() {
    $('#ivName').value = '';
    $('#ivTime').value = Store.nowLocal();
    $('#ivWork').value = '';
    $('#ivCompany').value = '';
    $('#ivTopic').value = '';
    $('#ivContent').value = '';
    setDialogMsg('');
    $('#ivDialog').showModal();
    $('#ivName').focus();
  }

  async function submitForm(e) {
    e.preventDefault();
    var name = $('#ivName').value.trim();
    if (!name) {
      setDialogMsg('请填写访谈人姓名', true);
      return;
    }

    var record = {
      id: Store.newId(),
      name: name,
      time: $('#ivTime').value || '',
      work: $('#ivWork').value.trim(),
      company: $('#ivCompany').value.trim(),
      topic: $('#ivTopic').value.trim(),
      content: $('#ivContent').value,
      createdAt: new Date().toISOString()
    };

    var btn = $('#ivSaveBtn');
    btn.disabled = true;
    setDialogMsg('保存中…');
    try {
      var list = state.list.slice();
      list.push(record);
      await Store.save(list, '新增访谈：' + name);
      state.list = list;
      render();
      $('#ivDialog').close();
      setDialogMsg('');
    } catch (err) {
      setDialogMsg(err.message || '保存失败', true);
    } finally {
      btn.disabled = false;
    }
  }

  async function boot() {
    initTheme();
    $('#ivThemeBtn').addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme') || 'light';
      applyTheme(cur === 'dark' ? 'light' : 'dark');
    });
    $('#ivAddBtn').addEventListener('click', openDialog);
    $('#ivCancelBtn').addEventListener('click', function () { $('#ivDialog').close(); });
    $('#ivForm').addEventListener('submit', submitForm);

    try {
      state.list = await Store.load();
      render();
    } catch (err) {
      setPageMsg('加载失败：' + (err.message || err), true);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
