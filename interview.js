/* 访谈详情页 */
(function () {
  'use strict';

  var Store = window.InterviewsStore;
  var THEME_KEY = 'journal.theme';

  function $(sel) { return document.querySelector(sel); }

  var state = { list: [], record: null };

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

  function getId() {
    try { return new URLSearchParams(location.search).get('id') || ''; } catch (e) { return ''; }
  }

  function setPageMsg(text, isError) {
    var el = $('#ivPageMsg');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'iv-msg' + (isError ? ' is-error' : '');
  }

  function setEditMsg(text, isError) {
    var el = $('#editMsg');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'iv-msg' + (isError ? ' is-error' : '');
  }

  function render() {
    var rec = state.record;
    if (!rec) {
      $('#ivDetail').hidden = true;
      $('#ivNotFound').hidden = false;
      return;
    }
    $('#ivDetail').hidden = false;
    $('#ivNotFound').hidden = true;

    $('#ivName').textContent = rec.name || '未命名';
    $('#ivSub').textContent = rec.work || rec.company || '';
    $('#ivTime').textContent = Store.formatTime(rec.time) || '—';
    $('#ivWork').textContent = rec.work || '—';
    $('#ivCompany').textContent = rec.company || '—';
    $('#ivTopic').textContent = rec.topic || '—';
    $('#ivContent').textContent = rec.content || '（没有填写内容）';
    document.title = (rec.name || '访谈') + ' · 访谈记录';
  }

  function openEdit() {
    var rec = state.record;
    if (!rec) return;
    $('#editName').value = rec.name || '';
    $('#editTime').value = rec.time || '';
    $('#editWork').value = rec.work || '';
    $('#editCompany').value = rec.company || '';
    $('#editTopic').value = rec.topic || '';
    $('#editContent').value = rec.content || '';
    setEditMsg('');
    $('#editDialog').showModal();
  }

  async function submitEdit(e) {
    e.preventDefault();
    var rec = state.record;
    if (!rec) return;

    var name = $('#editName').value.trim();
    if (!name) {
      setEditMsg('请填写访谈人姓名', true);
      return;
    }

    var updated = {
      id: rec.id,
      name: name,
      time: $('#editTime').value || '',
      work: $('#editWork').value.trim(),
      company: $('#editCompany').value.trim(),
      topic: $('#editTopic').value.trim(),
      content: $('#editContent').value,
      createdAt: rec.createdAt || ''
    };

    var btn = $('#editSaveBtn');
    btn.disabled = true;
    setEditMsg('保存中…');
    try {
      var list = state.list.slice();
      var idx = list.findIndex(function (x) { return x.id === rec.id; });
      if (idx >= 0) list[idx] = updated;
      else list.push(updated);
      await Store.save(list, '更新访谈：' + name);
      state.list = list;
      state.record = updated;
      render();
      $('#editDialog').close();
      setEditMsg('');
    } catch (err) {
      setEditMsg(err.message || '保存失败', true);
    } finally {
      btn.disabled = false;
    }
  }

  async function removeRecord() {
    var rec = state.record;
    if (!rec) return;
    if (!window.confirm('确定删除「' + (rec.name || '未命名') + '」这条访谈记录吗？')) return;

    try {
      var list = state.list.filter(function (x) { return x.id !== rec.id; });
      await Store.save(list, '删除访谈：' + (rec.name || '未命名'));
      location.href = 'interviews.html';
    } catch (err) {
      setPageMsg('删除失败：' + (err.message || err), true);
    }
  }

  async function boot() {
    initTheme();
    $('#ivThemeBtn').addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme') || 'light';
      applyTheme(cur === 'dark' ? 'light' : 'dark');
    });
    $('#ivEditBtn').addEventListener('click', openEdit);
    $('#ivDeleteBtn').addEventListener('click', removeRecord);
    $('#editCancelBtn').addEventListener('click', function () { $('#editDialog').close(); });
    $('#editForm').addEventListener('submit', submitEdit);

    var id = getId();
    try {
      state.list = await Store.load();
      state.record = state.list.find(function (x) { return x.id === id; }) || null;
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
