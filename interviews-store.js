/* 访谈记录数据层：读写 data/interviews.json */
(function () {
  'use strict';

  var CFG = window.JOURNAL_CONFIG || {};
  var OWNER = CFG.owner || 'turkeyca';
  var REPO = CFG.repo || 'journal';
  var BRANCH = CFG.branch || 'main';
  var DATA_PATH = CFG.dataPath || 'data';

  var API_BASE = 'https://api.github.com';
  var TOKEN_KEY = 'journal.github.token';
  var LOCAL_KEY = 'journal.local.interviews';
  var FILE = 'interviews.json';

  function getToken() { return localStorage.getItem(TOKEN_KEY) || ''; }

  function encodeB64(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function decodeB64(b64) {
    var clean = String(b64 || '').replace(/\s/g, '');
    var bin = atob(clean);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function apiFetch(url, options) {
    options = options || {};
    var headers = Object.assign({
      Authorization: 'Bearer ' + getToken(),
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    }, options.headers || {});
    return fetch(url, Object.assign({ cache: 'no-store' }, options, { headers: headers }));
  }

  async function getFileApi() {
    var res = await apiFetch(
      API_BASE + '/repos/' + OWNER + '/' + REPO + '/contents/' +
      encodeURI(DATA_PATH + '/' + FILE) + '?ref=' + encodeURIComponent(BRANCH) + '&_=' + Date.now()
    );
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('读取失败 (' + res.status + ')');
    var data = await res.json();
    return { text: decodeB64(data.content || ''), sha: data.sha };
  }

  async function putFileApi(text, message, sha) {
    var body = { message: message, content: encodeB64(text), branch: BRANCH };
    if (sha) body.sha = sha;
    var res = await apiFetch(
      API_BASE + '/repos/' + OWNER + '/' + REPO + '/contents/' + encodeURI(DATA_PATH + '/' + FILE),
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }
    );
    if (!res.ok) {
      var detail = '';
      try { detail = (await res.json()).message || ''; } catch (e) {}
      throw new Error('写入失败 (' + res.status + ')' + (detail ? '：' + detail : ''));
    }
    return res.json();
  }

  function normalize(obj) {
    var arr = obj && Array.isArray(obj.interviews) ? obj.interviews : [];
    return arr.map(function (it) {
      return {
        id: String((it && it.id) || ''),
        name: String((it && it.name) || ''),
        time: String((it && it.time) || ''),
        work: String((it && it.work) || ''),
        company: String((it && it.company) || ''),
        topic: String((it && it.topic) || ''),
        content: String((it && it.content) || ''),
        createdAt: String((it && it.createdAt) || '')
      };
    });
  }

  function sortList(list) {
    return list.slice().sort(function (a, b) {
      var ta = a.time || a.createdAt || '';
      var tb = b.time || b.createdAt || '';
      return String(tb).localeCompare(String(ta));
    });
  }

  async function load() {
    if (!getToken()) {
      try {
        var local = localStorage.getItem(LOCAL_KEY);
        if (local) return normalize(JSON.parse(local));
      } catch (e) {}
    }
    var text = '';
    if (getToken()) {
      try {
        var f = await getFileApi();
        if (f) text = f.text;
      } catch (e) { /* 回退静态文件 */ }
    }
    if (!text) {
      try {
        var res = await fetch('data/' + FILE + '?t=' + Date.now(), { cache: 'no-store' });
        if (res.ok) text = await res.text();
      } catch (e) {}
    }
    try { return normalize(JSON.parse(text)); } catch (e) { return []; }
  }

  async function save(list, message) {
    var payload = JSON.stringify({ interviews: sortList(list) }, null, 2) + '\n';
    if (!getToken()) {
      try { localStorage.setItem(LOCAL_KEY, payload); } catch (e) {}
      return;
    }
    var existing = await getFileApi();
    try {
      await putFileApi(payload, message || '更新访谈记录', existing ? existing.sha : undefined);
    } catch (err) {
      if (/409|does not match/i.test(err.message || '')) {
        var fresh = await getFileApi();
        await putFileApi(payload, message || '更新访谈记录', fresh ? fresh.sha : undefined);
      } else {
        throw err;
      }
    }
  }

  function pad(n) { return String(n).padStart(2, '0'); }

  function nowLocal() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function formatTime(t) {
    if (!t) return '';
    var m = String(t).match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
    if (!m) return String(t);
    var s = m[1] + '年' + Number(m[2]) + '月' + Number(m[3]) + '日';
    if (m[4]) s += ' ' + m[4] + ':' + m[5];
    return s;
  }

  function formatShort(t) {
    if (!t) return '';
    var m = String(t).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return String(t);
    return Number(m[2]) + '月' + Number(m[3]) + '日';
  }

  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  window.InterviewsStore = {
    load: load,
    save: save,
    normalize: normalize,
    sortList: sortList,
    nowLocal: nowLocal,
    formatTime: formatTime,
    formatShort: formatShort,
    newId: newId,
    LOCAL_KEY: LOCAL_KEY
  };
})();
