/* Kishan 2.0 — personal AI chat. Runs fully in the browser; talks directly to the Anthropic API. */
(function () {
  'use strict';

  var API_URL = 'https://api.anthropic.com/v1/messages';
  var API_VERSION = '2023-06-01';
  var GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';
  var KEYS = {
    chats: 'kishan2.chats.v1',
    settings: 'kishan2.settings.v1',
    lock: 'kishan2.lock.v1',
    current: 'kishan2.current.v1'
  };
  var DEFAULTS = {
    provider: 'anthropic',
    apiKey: '',
    model: 'claude-sonnet-5-5',
    geminiKey: '',
    geminiModel: 'gemini-3.6-flash',
    maxTokens: 8192,
    system: '',
    name: 'Kishan',
    theme: 'auto'
  };

  function defaultSystem(name) {
    return (
      'You are Kishan 2.0, a personal AI assistant that belongs only to ' + name + '. ' +
      'Do exactly what ' + name + ' asks, carefully and completely, without unnecessary lecturing, hedging or filler. ' +
      'Always reply in the same language and script ' + name + ' writes in (Hindi, Hinglish, English, etc.). ' +
      'Be direct, warm, accurate and practical. If a request is truly ambiguous, make a sensible assumption and say so, ' +
      'or ask one short question. When you write code, give complete working code.'
    );
  }

  /* ---------- tiny helpers ---------- */
  var $ = function (id) { return document.getElementById(id); };
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function load(key, fallback) {
    try {
      var v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch (e) { return fallback; }
  }
  var warnedStorage = false;
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (e) {
      if (!warnedStorage) { warnedStorage = true; toast('Browser storage full/blocked hai — chats save nahi ho paa rahe.'); }
      return false;
    }
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  var ICONS = {
    send: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
    stop: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2.5"/></svg>',
    copy: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>',
    redo: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>',
    edit: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>'
  };

  /* ---------- state ---------- */
  var settings = Object.assign({}, DEFAULTS, load(KEYS.settings, {}));
  var chats = load(KEYS.chats, []);
  if (!Array.isArray(chats)) chats = [];
  chats = chats.filter(function (c) { return c && c.id && Array.isArray(c.messages); });
  var currentId = load(KEYS.current, null);
  if (!chats.some(function (c) { return c.id === currentId; })) currentId = null;

  var busy = false;
  var gen = 0;               // generation counter, to ignore stale streams
  var controller = null;
  var errorState = null;     // { text, canRetry }
  var streamEl = null;       // element being streamed into
  var stick = true;          // auto-scroll while user is at bottom

  var els = {
    app: $('app'), sidebar: $('sidebar'), scrim: $('scrim'), chatList: $('chatList'),
    messages: $('messages'), scroller: $('scroller'), input: $('input'), sendBtn: $('sendBtn'),
    composer: $('composer'), chatTitle: $('chatTitle'), modelBadge: $('modelBadge'),
    toast: $('toast'), settings: $('settings'), lock: $('lock')
  };

  function isGemini() { return settings.provider === 'gemini'; }
  function activeKey() { return ((isGemini() ? settings.geminiKey : settings.apiKey) || '').trim(); }
  function activeModel() {
    return ((isGemini() ? settings.geminiModel : settings.model) || '').trim() || (isGemini() ? DEFAULTS.geminiModel : DEFAULTS.model);
  }

  function cur() {
    for (var i = 0; i < chats.length; i++) if (chats[i].id === currentId) return chats[i];
    return null;
  }
  function persist() {
    save(KEYS.chats, chats);
    save(KEYS.current, currentId);
  }
  function persistSettings() { save(KEYS.settings, settings); }

  /* ---------- toast ---------- */
  var toastTimer = null;
  function toast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.classList.remove('show'); }, 3200);
  }

  /* ---------- theme ---------- */
  function applyTheme() {
    var root = document.documentElement;
    if (settings.theme === 'light' || settings.theme === 'dark') root.setAttribute('data-theme', settings.theme);
    else root.removeAttribute('data-theme');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      var dark = settings.theme === 'dark' ||
        (settings.theme !== 'light' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
      meta.setAttribute('content', dark ? '#262624' : '#faf9f5');
    }
  }

  /* ---------- clipboard ---------- */
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallbackCopy(text); });
    }
    return Promise.resolve(fallbackCopy(text));
  }
  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  /* ---------- sidebar ---------- */
  function renderSidebar() {
    els.chatList.textContent = '';
    if (!chats.length) {
      els.chatList.appendChild(el('div', 'chat-empty', 'Abhi koi chat nahi hai.'));
      return;
    }
    chats.slice().sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); }).forEach(function (c) {
      var row = el('div', 'chat-item' + (c.id === currentId ? ' active' : ''));
      row.dataset.id = c.id;
      var open = el('button', 'chat-open', c.title || 'Naya chat');
      open.type = 'button';
      open.dataset.act = 'open';
      open.title = c.title || '';
      var acts = el('div', 'chat-acts');
      var ren = el('button', 'chat-act'); ren.type = 'button'; ren.dataset.act = 'rename'; ren.innerHTML = ICONS.edit; ren.setAttribute('aria-label', 'Naam badlo');
      var del = el('button', 'chat-act'); del.type = 'button'; del.dataset.act = 'delete'; del.innerHTML = ICONS.trash; del.setAttribute('aria-label', 'Chat delete karo');
      acts.append(ren, del);
      row.append(open, acts);
      els.chatList.appendChild(row);
    });
  }

  function openSidebar() { els.sidebar.classList.add('open'); els.scrim.hidden = false; }
  function closeSidebar() { els.sidebar.classList.remove('open'); els.scrim.hidden = true; }

  /* ---------- messages ---------- */
  function greeting() {
    var h = new Date().getHours();
    if (h < 5) return 'Raat ko jaag rahe ho';
    if (h < 12) return 'Suprabhat';
    if (h < 17) return 'Namaste';
    if (h < 21) return 'Shubh sandhya';
    return 'Shubh ratri';
  }

  var SUGGESTIONS = [
    'Mere liye ek simple study plan banao',
    'Is code me bug dhoondhne me madad karo',
    'Ek professional email likh do',
    'Mujhe aaj kuch naya sikhao'
  ];

  function emptyState() {
    var box = el('div', 'empty');
    box.appendChild(el('div', 'logo', 'K'));
    box.appendChild(el('h1', null, greeting() + ', ' + (settings.name || 'Kishan') + '!'));
    box.appendChild(el('p', null, 'Aaj kya karna hai? Jo bhi kaho, main wahi karunga.'));
    var chips = el('div', 'chips');
    SUGGESTIONS.forEach(function (s) {
      var b = el('button', 'chip', s);
      b.type = 'button';
      b.dataset.suggest = s;
      chips.appendChild(b);
    });
    box.appendChild(chips);
    if (!activeKey()) {
      var n = el('div', 'notice');
      n.appendChild(document.createTextNode('Shuru karne se pehle '));
      var b2 = el('button', 'link-btn', 'Settings');
      b2.type = 'button';
      b2.dataset.act = 'settings';
      b2.style.fontSize = 'inherit';
      b2.style.color = 'var(--accent)';
      n.appendChild(b2);
      n.appendChild(document.createTextNode(isGemini() ? ' me apni Gemini API key daalo.' : ' me apni Anthropic API key daalo.'));
      box.appendChild(n);
    }
    return box;
  }

  function actionBtn(label, icon, act, idx) {
    var b = el('button', 'act');
    b.type = 'button';
    b.dataset.act = act;
    if (idx != null) b.dataset.i = String(idx);
    b.innerHTML = icon + '<span>' + label + '</span>';
    return b;
  }

  function messageNode(m, i, isLast) {
    var wrap = el('div', 'msg ' + m.role);
    var isAssistant = m.role === 'assistant';
    if (isAssistant) wrap.appendChild(el('div', 'avatar', 'K'));
    var body = el('div', 'msg-body');
    var content = el('div', 'msg-content' + (isAssistant ? ' md' : ''));
    var streaming = busy && isLast && isAssistant;
    if (isAssistant) {
      if (!m.content && streaming) content.innerHTML = '<span class="typing" aria-label="Soch raha hai"><i></i><i></i><i></i></span>';
      else content.innerHTML = KMD.render(m.content);
      if (streaming) streamEl = content;
    } else {
      content.textContent = m.content;
    }
    body.appendChild(content);
    if (!streaming && m.content) {
      var acts = el('div', 'msg-actions');
      acts.appendChild(actionBtn('Copy', ICONS.copy, 'copy', i));
      if (isAssistant && isLast && !busy) acts.appendChild(actionBtn('Dobara', ICONS.redo, 'regen', i));
      body.appendChild(acts);
    }
    wrap.appendChild(body);
    return wrap;
  }

  function errorNode() {
    var box = el('div', 'error-box');
    box.setAttribute('role', 'alert');
    box.appendChild(el('div', null, errorState.text));
    var row = el('div', 'row');
    row.appendChild(actionBtn('Dobara koshish', ICONS.redo, 'retry'));
    if (errorState.needSettings) {
      var s = el('button', 'btn', 'Settings kholo');
      s.type = 'button';
      s.dataset.act = 'settings';
      row.appendChild(s);
    }
    if (row.childNodes.length) box.appendChild(row);
    return box;
  }

  function renderMessages(keepScroll) {
    var chat = cur();
    streamEl = null;
    els.messages.textContent = '';
    els.chatTitle.textContent = chat ? chat.title : 'Naya chat';
    document.title = chat ? chat.title + ' · Kishan 2.0' : 'Kishan 2.0';
    els.modelBadge.textContent = activeModel();
    if (!chat || !chat.messages.length) {
      els.messages.appendChild(emptyState());
    } else {
      var last = chat.messages.length - 1;
      chat.messages.forEach(function (m, i) { els.messages.appendChild(messageNode(m, i, i === last)); });
      if (errorState) els.messages.appendChild(errorNode());
    }
    if (!keepScroll) { stick = true; scrollBottom(); }
  }

  function scrollBottom() {
    if (!stick) return;
    els.scroller.scrollTop = els.scroller.scrollHeight;
  }
  els.scroller.addEventListener('scroll', function () {
    var s = els.scroller;
    stick = s.scrollHeight - s.scrollTop - s.clientHeight < 90;
  }, { passive: true });

  /* ---------- busy / composer state ---------- */
  function updateSendBtn() {
    if (busy) {
      els.sendBtn.innerHTML = ICONS.stop;
      els.sendBtn.setAttribute('aria-label', 'Rok do');
      els.sendBtn.disabled = false;
    } else {
      els.sendBtn.innerHTML = ICONS.send;
      els.sendBtn.setAttribute('aria-label', 'Bhejo');
      els.sendBtn.disabled = !els.input.value.trim();
    }
  }
  function autosize() {
    els.input.style.height = 'auto';
    els.input.style.height = Math.min(els.input.scrollHeight, 200) + 'px';
  }

  /* ---------- chat operations ---------- */
  function makeTitle(text) {
    var t = text.replace(/\s+/g, ' ').trim();
    return t.length > 42 ? t.slice(0, 42).trim() + '…' : t || 'Naya chat';
  }

  function newChat() {
    if (busy) detach();
    currentId = null;
    errorState = null;
    persist();
    renderSidebar();
    renderMessages();
    closeSidebar();
    els.input.focus();
  }

  function openChat(id) {
    if (id === currentId) { closeSidebar(); return; }
    if (busy) detach();
    currentId = id;
    errorState = null;
    persist();
    renderSidebar();
    renderMessages();
    closeSidebar();
  }

  function deleteChat(id) {
    var c = chats.filter(function (x) { return x.id === id; })[0];
    if (!c || !confirm('"' + c.title + '" chat delete karna hai?')) return;
    if (busy && id === currentId) detach();
    chats = chats.filter(function (x) { return x.id !== id; });
    if (currentId === id) { currentId = null; errorState = null; }
    persist();
    renderSidebar();
    renderMessages();
  }

  function renameChat(id) {
    var c = chats.filter(function (x) { return x.id === id; })[0];
    if (!c) return;
    var t = prompt('Chat ka naya naam:', c.title);
    if (t == null) return;
    t = t.trim().slice(0, 80);
    if (!t) return;
    c.title = t;
    persist();
    renderSidebar();
    if (id === currentId) { els.chatTitle.textContent = t; document.title = t + ' · Kishan 2.0'; }
  }

  function send(text) {
    text = (text || '').trim();
    if (!text || busy) return;
    var chat = cur();
    if (!chat) {
      chat = { id: uid(), title: makeTitle(text), messages: [], created: Date.now(), updated: Date.now() };
      chats.push(chat);
      currentId = chat.id;
    }
    chat.messages.push({ role: 'user', content: text });
    chat.updated = Date.now();
    errorState = null;
    persist();
    renderSidebar();
    els.input.value = '';
    autosize();
    updateSendBtn();
    stick = true;
    generate();
  }

  function stop() {
    if (controller) controller.abort();
  }
  // abort and release the UI immediately (used when switching/deleting chats)
  function detach() {
    if (controller) { controller.abort(); controller = null; }
    busy = false;
    gen++;
    updateSendBtn();
  }

  function regenerate() {
    var chat = cur();
    if (!chat || busy) return;
    var last = chat.messages[chat.messages.length - 1];
    if (last && last.role === 'assistant') chat.messages.pop();
    errorState = null;
    persist();
    stick = true;
    generate();
  }

  /* ---------- API ---------- */
  function ApiError(message, status) {
    var e = new Error(message);
    e.status = status;
    e.isApi = true;
    return e;
  }

  function explain(e, model) {
    if (e && e.isApi) {
      var detail = e.message ? ' (' + e.message + ')' : '';
      switch (e.status) {
        case 401: return { text: 'API key galat ya expire hai. Settings me sahi key daalo.' + detail, needSettings: true };
        case 400:
          if (/api key|api_key/i.test(e.message || '')) return { text: 'API key galat hai. Settings me sahi key daalo.' + detail, needSettings: true };
          return { text: (e.message || 'Request fail ho gayi') + ' (code 400)', needSettings: true };
        case 403: return { text: 'Is key ko ye request allowed nahi hai.' + detail, needSettings: true };
        case 404: return { text: 'Model "' + model + '" nahi mila. Settings me model ka naam check karo.' + detail, needSettings: true };
        case 413: return { text: 'Chat bahut lamba ho gaya hai. Naya chat shuru karo.' + detail };
        case 429: return { text: 'Rate limit ya usage limit lag gayi (free tier me limits kam hoti hain) — thodi der baad dobara koshish karo.' + detail, canRetry: true };
        case 529: return { text: 'Anthropic ke server abhi busy hain — dobara koshish karo.' + detail, canRetry: true };
        default:
          if (e.status >= 500) return { text: 'Server side problem aayi — dobara koshish karo.' + detail, canRetry: true };
          return { text: (e.message || 'Request fail ho gayi') + ' (code ' + e.status + ')', canRetry: false, needSettings: e.status === 400 };
      }
    }
    if (e instanceof TypeError) {
      return { text: 'Network error — internet check karo (ya koi extension/firewall request block kar raha hai).', canRetry: true };
    }
    return { text: (e && e.message) || 'Kuch galat ho gaya.', canRetry: true };
  }

  function generate() {
    var chat = cur();
    if (!chat || busy) return Promise.resolve();

    var gem = isGemini();
    var key = activeKey();
    if (!key) {
      errorState = { text: 'Pehle Settings me apni ' + (gem ? 'Gemini' : 'Anthropic') + ' API key daalo.', needSettings: true };
      renderMessages();
      return Promise.resolve();
    }
    if (!/^[\x21-\x7E]+$/.test(key)) {
      errorState = { text: 'API key me galat akshar hain. Key dobara copy-paste karo (bina space ke).', needSettings: true };
      renderMessages();
      return Promise.resolve();
    }

    var model = activeModel();
    var system = (settings.system || '').trim() || defaultSystem(settings.name || 'Kishan');
    var history = chat.messages
      .filter(function (m) { return m.content && m.content.trim(); })
      .map(function (m) { return { role: m.role, content: m.content }; });
    var maxTok = Number(settings.maxTokens) || DEFAULTS.maxTokens;

    var url, headers, payload;
    if (gem) {
      var merged = [];
      history.forEach(function (m) {
        var role = m.role === 'assistant' ? 'model' : 'user';
        var last = merged[merged.length - 1];
        if (last && last.role === role) last.parts[0].text += '\n\n' + m.content;
        else merged.push({ role: role, parts: [{ text: m.content }] });
      });
      url = GEMINI_BASE + encodeURIComponent(model) + ':streamGenerateContent?alt=sse';
      headers = { 'content-type': 'application/json', 'x-goog-api-key': key };
      payload = {
        systemInstruction: { parts: [{ text: system }] },
        contents: merged,
        generationConfig: { maxOutputTokens: maxTok }
      };
    } else {
      url = API_URL;
      headers = {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': API_VERSION,
        'anthropic-dangerous-direct-browser-access': 'true'
      };
      payload = { model: model, max_tokens: maxTok, system: system, messages: history, stream: true };
    }

    var reply = { role: 'assistant', content: '' };
    chat.messages.push(reply);
    busy = true;
    var myGen = ++gen;
    errorState = null;
    controller = new AbortController();
    updateSendBtn();
    renderMessages(true);
    scrollBottom();

    var pending = false;
    function paint() {
      if (pending) return;
      pending = true;
      requestAnimationFrame(function () {
        pending = false;
        if (myGen === gen && cur() === chat && streamEl && busy) {
          streamEl.innerHTML = KMD.render(reply.content);
          scrollBottom();
        }
      });
    }

    var stopReason = null;
    var lastFinish = null;
    function handleEvent(block) {
      var dataLines = [];
      block.split('\n').forEach(function (l) {
        if (l.indexOf('data:') === 0) dataLines.push(l.slice(5).replace(/^ /, ''));
      });
      if (!dataLines.length) return;
      var data;
      try { data = JSON.parse(dataLines.join('\n')); } catch (e) { return; }
      if (gem) {
        if (data.error) throw ApiError(data.error.message || 'Stream error', data.error.code || 500);
        if (data.promptFeedback && data.promptFeedback.blockReason) {
          throw ApiError('Gemini ne request block ki (' + data.promptFeedback.blockReason + ').', 400);
        }
        var cand = data.candidates && data.candidates[0];
        if (cand) {
          var parts = (cand.content && cand.content.parts) || [];
          parts.forEach(function (p) {
            if (p && typeof p.text === 'string' && !p.thought) reply.content += p.text;
          });
          if (parts.length) paint();
          if (cand.finishReason) {
            lastFinish = cand.finishReason;
            stopReason = cand.finishReason === 'MAX_TOKENS' ? 'max_tokens' : String(cand.finishReason).toLowerCase();
          }
        }
        return;
      }
      if (data.type === 'content_block_delta' && data.delta && data.delta.type === 'text_delta') {
        reply.content += data.delta.text || '';
        paint();
      } else if (data.type === 'message_delta' && data.delta && data.delta.stop_reason) {
        stopReason = data.delta.stop_reason;
      } else if (data.type === 'error') {
        var err = data.error || {};
        throw ApiError(err.message || 'Stream error', err.type === 'overloaded_error' ? 529 : 500);
      }
    }

    return fetch(url, {
      method: 'POST',
      signal: controller.signal,
      headers: headers,
      body: JSON.stringify(payload)
    }).then(function (res) {
      if (!res.ok) {
        return res.text().then(function (t) {
          var msg = '';
          try { var j = JSON.parse(t); msg = (j.error && j.error.message) || ''; } catch (e) { msg = ''; }
          throw ApiError(msg, res.status);
        });
      }
      if (!res.body || !res.body.getReader) throw new Error('Is browser me streaming support nahi hai. Chrome/Edge/Firefox/Safari ka naya version use karo.');
      var reader = res.body.getReader();
      var decoder = new TextDecoder();
      var buf = '';
      function pump() {
        return reader.read().then(function (r) {
          if (r.done) {
            buf += decoder.decode();
            buf = buf.replace(/\r\n/g, '\n');
            if (buf.trim()) handleEvent(buf);
            return;
          }
          buf = (buf + decoder.decode(r.value, { stream: true })).replace(/\r\n/g, '\n');
          var idx;
          while ((idx = buf.indexOf('\n\n')) !== -1) {
            var block = buf.slice(0, idx);
            buf = buf.slice(idx + 2);
            handleEvent(block);
          }
          return pump();
        });
      }
      return pump();
    }).catch(function (e) {
      if (e && e.name === 'AbortError') return;
      if (myGen === gen) errorState = explain(e, model);
    }).then(function () {
      if (myGen === gen) { busy = false; controller = null; }
      if (!reply.content.trim()) {
        var k = chat.messages.indexOf(reply);
        if (k !== -1) chat.messages.splice(k, 1);
        if (myGen === gen && !errorState && stopReason !== null) errorState = { text: 'Model ne khaali jawab diya' + (lastFinish && lastFinish !== 'STOP' ? ' (reason: ' + lastFinish + ')' : '') + '. Dobara koshish karo.', canRetry: true };
      } else if (stopReason === 'max_tokens') {
        toast('Jawab length limit par ruk gaya — "continue" likho ya Settings me limit badhao.');
      }
      chat.updated = Date.now();
      persist();
      renderSidebar();
      updateSendBtn();
      if (myGen === gen && cur() === chat) renderMessages(true);
      scrollBottom();
    });
  }

  /* ---------- settings dialog ---------- */
  function lockData() { return load(KEYS.lock, null); }

  function refreshPassState() {
    $('passState').textContent = lockData() ? 'Passcode set hai ✓' : 'Abhi koi passcode set nahi hai.';
    $('removePass').disabled = !lockData();
    $('lockNow').disabled = !lockData();
  }

  function openSettings() {
    $('fProvider').value = isGemini() ? 'gemini' : 'anthropic';
    $('fKey').value = settings.apiKey || '';
    $('fKey').type = 'password';
    $('fGKey').value = settings.geminiKey || '';
    $('fGKey').type = 'password';
    $('toggleKey').textContent = 'Dikhao';
    $('toggleGKey').textContent = 'Dikhao';
    $('fModel').value = settings.model || '';
    $('fGModel').value = settings.geminiModel || '';
    syncProviderUI();
    $('fMax').value = settings.maxTokens || DEFAULTS.maxTokens;
    $('fName').value = settings.name || '';
    $('fSystem').value = settings.system || '';
    $('fSystem').placeholder = defaultSystem(settings.name || 'Kishan');
    $('fTheme').value = settings.theme || 'auto';
    $('fPass').value = '';
    refreshPassState();
    refreshInstallUI();
    closeSidebar();
    if (!els.settings.open) {
      if (els.settings.showModal) els.settings.showModal();
      else els.settings.setAttribute('open', '');
    }
  }
  function closeSettings() {
    if (els.settings.close) els.settings.close(); else els.settings.removeAttribute('open');
  }

  function syncProviderUI() {
    var g = $('fProvider').value === 'gemini';
    $('anthropicBox').hidden = g;
    $('geminiBox').hidden = !g;
  }

  function saveSettings() {
    var max = parseInt($('fMax').value, 10);
    if (!isFinite(max)) max = DEFAULTS.maxTokens;
    max = Math.max(256, Math.min(64000, max));
    settings.provider = $('fProvider').value === 'gemini' ? 'gemini' : 'anthropic';
    settings.apiKey = $('fKey').value.trim();
    settings.model = $('fModel').value.trim() || DEFAULTS.model;
    settings.geminiKey = $('fGKey').value.trim();
    settings.geminiModel = $('fGModel').value.trim() || DEFAULTS.geminiModel;
    settings.maxTokens = max;
    settings.name = $('fName').value.trim() || DEFAULTS.name;
    settings.system = $('fSystem').value.trim();
    settings.theme = $('fTheme').value;
    persistSettings();
    applyTheme();
    renderMessages(true);
    closeSettings();
    toast('Settings save ho gayi ✓');
  }

  /* ---------- passcode (soft lock) ---------- */
  function cyrb53(str, seed) {
    var h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
    for (var i = 0, ch; i < str.length; i++) {
      ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
  }
  function hashPass(pass, salt) {
    return cyrb53(salt + ':' + pass, 1).toString(16) + '-' + cyrb53(pass + ':' + salt, 7).toString(16);
  }

  function showLock() {
    $('lockInput').value = '';
    $('lockMsg').textContent = '';
    els.lock.hidden = false;
    els.app.setAttribute('aria-hidden', 'true');
    if ('inert' in els.app) els.app.inert = true;
    setTimeout(function () { $('lockInput').focus(); }, 30);
  }
  function hideLock() {
    els.lock.hidden = true;
    els.app.removeAttribute('aria-hidden');
    if ('inert' in els.app) els.app.inert = false;
  }

  /* ---------- wire up events ---------- */
  els.input.addEventListener('input', function () { autosize(); updateSendBtn(); });
  var coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  els.input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !coarse) {
      e.preventDefault();
      if (!busy) send(els.input.value);
    }
  });
  els.composer.addEventListener('submit', function (e) {
    e.preventDefault();
    if (busy) { stop(); return; }
    send(els.input.value);
  });

  $('newChat').addEventListener('click', newChat);
  $('openSide').addEventListener('click', openSidebar);
  $('closeSide').addEventListener('click', closeSidebar);
  els.scrim.addEventListener('click', closeSidebar);
  $('openSettings').addEventListener('click', openSettings);

  els.chatList.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-act]');
    var row = e.target.closest('.chat-item');
    if (!btn || !row) return;
    var id = row.dataset.id;
    if (btn.dataset.act === 'open') openChat(id);
    else if (btn.dataset.act === 'rename') renameChat(id);
    else if (btn.dataset.act === 'delete') deleteChat(id);
  });

  els.messages.addEventListener('click', function (e) {
    var sug = e.target.closest('[data-suggest]');
    if (sug) { send(sug.dataset.suggest); return; }

    var cp = e.target.closest('[data-copy]');
    if (cp) {
      var code = cp.closest('.code').querySelector('code');
      copyText(code ? code.textContent : '').then(function (ok) {
        cp.textContent = ok ? 'Copied ✓' : 'Copy fail';
        setTimeout(function () { cp.textContent = 'Copy'; }, 1500);
      });
      return;
    }

    var btn = e.target.closest('[data-act]');
    if (!btn) return;
    var act = btn.dataset.act;
    if (act === 'settings') { openSettings(); return; }
    if (act === 'retry') { generate(); return; }
    if (act === 'regen') { regenerate(); return; }
    if (act === 'copy') {
      var chat = cur();
      var m = chat && chat.messages[Number(btn.dataset.i)];
      if (!m) return;
      var label = btn.querySelector('span');
      copyText(m.content).then(function (ok) {
        label.textContent = ok ? 'Copied ✓' : 'Copy fail';
        setTimeout(function () { label.textContent = 'Copy'; }, 1500);
      });
    }
  });

  /* settings dialog */
  $('settingsClose').addEventListener('click', closeSettings);
  $('settingsCancel').addEventListener('click', closeSettings);
  $('settingsForm').addEventListener('submit', function (e) { e.preventDefault(); saveSettings(); });
  els.settings.addEventListener('click', function (e) { if (e.target === els.settings) closeSettings(); });
  $('fProvider').addEventListener('change', syncProviderUI);
  $('toggleGKey').addEventListener('click', function () {
    var f = $('fGKey');
    var show = f.type === 'password';
    f.type = show ? 'text' : 'password';
    $('toggleGKey').textContent = show ? 'Chhupao' : 'Dikhao';
  });
  $('toggleKey').addEventListener('click', function () {
    var f = $('fKey');
    var show = f.type === 'password';
    f.type = show ? 'text' : 'password';
    $('toggleKey').textContent = show ? 'Chhupao' : 'Dikhao';
  });

  $('setPass').addEventListener('click', function () {
    var p = $('fPass').value;
    if (p.length < 4) { toast('Passcode kam se kam 4 akshar ka rakho.'); return; }
    var salt = uid();
    save(KEYS.lock, { salt: salt, hash: hashPass(p, salt) });
    $('fPass').value = '';
    refreshPassState();
    toast('Passcode set ho gaya ✓');
  });
  $('removePass').addEventListener('click', function () {
    if (!lockData()) return;
    if (!confirm('Passcode hata dein? Phir app bina lock ke khulegi.')) return;
    try { localStorage.removeItem(KEYS.lock); } catch (e) { /* ignore */ }
    refreshPassState();
    toast('Passcode hata diya gaya.');
  });
  $('lockNow').addEventListener('click', function () {
    if (!lockData()) return;
    closeSettings();
    showLock();
  });

  $('exportBtn').addEventListener('click', function () {
    var payload = JSON.stringify({ app: 'Kishan 2.0', exported: new Date().toISOString(), chats: chats }, null, 2);
    var blob = new Blob([payload], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'kishan-2.0-chats-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  });
  $('wipeBtn').addEventListener('click', function () {
    if (!chats.length) { toast('Delete karne ke liye koi chat nahi hai.'); return; }
    if (!confirm('Saare chats hamesha ke liye delete ho jayenge. Pakka?')) return;
    if (busy) detach();
    chats = [];
    currentId = null;
    errorState = null;
    persist();
    renderSidebar();
    renderMessages();
    toast('Saare chats delete ho gaye.');
  });

  /* lock screen */
  $('lockForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var d = lockData();
    if (!d) { hideLock(); return; }
    if (hashPass($('lockInput').value, d.salt) === d.hash) {
      hideLock();
    } else {
      $('lockMsg').textContent = 'Passcode galat hai.';
      $('lockInput').value = '';
      var card = $('lockForm');
      card.classList.remove('shake');
      void card.offsetWidth;
      card.classList.add('shake');
    }
  });
  $('lockReset').addEventListener('click', function () {
    if (!confirm('Ye saare chats, settings aur API key is browser se hata dega. Aage badhein?')) return;
    try {
      [KEYS.chats, KEYS.settings, KEYS.lock, KEYS.current].forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) { /* ignore */ }
    location.reload();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && els.sidebar.classList.contains('open')) closeSidebar();
  });
  window.addEventListener('pagehide', function () { persist(); });
  window.addEventListener('storage', function (e) {
    if (e.key === KEYS.chats && !busy) {
      chats = load(KEYS.chats, []);
      if (!Array.isArray(chats)) chats = [];
      if (!cur()) currentId = null;
      renderSidebar();
      renderMessages(true);
    }
  });
  if (window.matchMedia) {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    var onScheme = function () { if (settings.theme === 'auto') applyTheme(); };
    if (mq.addEventListener) mq.addEventListener('change', onScheme);
  }

  /* ---------- app install (PWA) ---------- */
  var deferredInstall = null;
  var isStandalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  function refreshInstallUI() {
    var btn = $('installBtn'), hint = $('installHint');
    if (isStandalone) {
      btn.hidden = true;
      hint.textContent = 'Aap app mode me chala rahe ho ✓';
    } else if (deferredInstall) {
      btn.hidden = false;
      hint.textContent = 'Ek tap me home screen / desktop par app ban jayegi.';
    } else if (isIOS) {
      btn.hidden = true;
      hint.textContent = 'iPhone/iPad: Safari me Share button → "Add to Home Screen".';
    } else {
      btn.hidden = true;
      hint.textContent = 'Chrome menu (⋮) → "Install app" ya "Add to Home screen" chuno. (Agar option na dikhe to site ek baar reload karke dobara try karo.)';
    }
  }
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredInstall = e;
    refreshInstallUI();
  });
  window.addEventListener('appinstalled', function () {
    deferredInstall = null;
    isStandalone = true;
    refreshInstallUI();
    toast('Kishan 2.0 install ho gaya ✓');
  });
  $('installBtn').addEventListener('click', function () {
    if (!deferredInstall) return;
    var p = deferredInstall;
    deferredInstall = null;
    p.prompt();
    if (p.userChoice) p.userChoice.then(function () { refreshInstallUI(); });
  });
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* offline support optional */ });
    });
  }

  /* ---------- boot ---------- */
  applyTheme();
  updateSendBtn();
  renderSidebar();
  renderMessages();
  if (lockData()) showLock();
})();
