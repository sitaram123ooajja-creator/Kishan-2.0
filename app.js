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
    current: 'kishan2.current.v1',
    data: 'kishan2.data.v1'
  };
  var DEFAULTS = {
    provider: 'anthropic',
    apiKey: '',
    model: 'claude-sonnet-5-5',
    geminiKey: '',
    geminiModel: 'gemini-3.6-flash',
    mode: 'accurate',
    fastModel: 'claude-haiku-5-5',
    geminiFastModel: 'gemini-3.6-flash',
    ttsEngine: 'browser',
    ttsVoice: '',
    ttsRate: 1,
    ttsPitch: 1,
    autoSpeak: false,
    voiceLang: 'hi-IN',
    micAutoSend: false,
    elKey: '',
    elVoiceId: '',
    elModel: 'eleven_multilingual_v2',
    geminiTtsModel: 'gemini-3.1-flash-tts-preview',
    geminiVoice: 'Kore',
    bargeIn: false,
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
      'Be direct, warm and practical. Accuracy comes first: never invent facts, numbers, quotes, citations or links; ' +
      'if you are unsure, or the information may be outdated, say so plainly instead of guessing. ' +
      'If a request is truly ambiguous, make a sensible assumption and say so, or ask one short question. ' +
      'When you write code, give complete working code. ' +
      'For poems, songs and other creative writing, write original, polished work with natural rhythm and imagery in the language asked. ' +
      'Because answers may be read aloud, avoid decorative symbols and keep sentences easy to speak.'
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
    speak: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
    mute: '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2.5"/></svg>',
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
  var animFrom = null;       // index from which new messages animate in

  var els = {
    app: $('app'), sidebar: $('sidebar'), scrim: $('scrim'), chatList: $('chatList'),
    messages: $('messages'), scroller: $('scroller'), input: $('input'), sendBtn: $('sendBtn'),
    composer: $('composer'), chatTitle: $('chatTitle'), modelBadge: $('modelBadge'),
    toast: $('toast'), settings: $('settings'), lock: $('lock')
  };

  function isGemini() { return settings.provider === 'gemini'; }
  function activeKey() { return ((isGemini() ? settings.geminiKey : settings.apiKey) || '').trim(); }
  function isFast() { return settings.mode === 'fast'; }
  function activeModel() {
    var m;
    if (isGemini()) m = isFast() ? settings.geminiFastModel : settings.geminiModel;
    else m = isFast() ? settings.fastModel : settings.model;
    m = (m || '').trim();
    if (m) return m;
    if (isGemini()) return isFast() ? DEFAULTS.geminiFastModel : DEFAULTS.geminiModel;
    return isFast() ? DEFAULTS.fastModel : DEFAULTS.model;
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
    var wrap = el('div', 'msg ' + m.role + (animFrom != null && i >= animFrom ? ' enter' : ''));
    var isAssistant = m.role === 'assistant';
    if (isAssistant) wrap.appendChild(el('div', 'avatar', 'K'));
    var body = el('div', 'msg-body');
    var content = el('div', 'msg-content' + (isAssistant ? ' md' : ''));
    var streaming = busy && isLast && isAssistant;
    if (isAssistant) {
      if (!m.content && streaming) content.innerHTML = '<span class="typing" aria-label="Soch raha hai"><i></i><i></i><i></i></span>';
      else content.innerHTML = KMD.render(visible(m.content));
      if (streaming) { streamEl = content; content.classList.add('streaming'); }
    } else {
      content.textContent = m.content;
    }
    body.appendChild(content);
    if (isAssistant && m.actions && m.actions.length) {
      var ar = el('div', 'action-row');
      m.actions.forEach(function (x) {
        var node;
        if (x.href) {
          node = el('a', 'action-chip link', x.label);
          node.href = x.href;
          node.target = '_blank';
          node.rel = 'noopener noreferrer';
        } else {
          node = el('span', 'action-chip', x.label);
        }
        ar.appendChild(node);
      });
      body.appendChild(ar);
    }
    if (!streaming && m.content) {
      var acts = el('div', 'msg-actions');
      acts.appendChild(actionBtn('Copy', ICONS.copy, 'copy', i));
      if (isAssistant && speechAvailable()) {
        var sp = speakingNow(i);
        acts.appendChild(actionBtn(sp ? 'Roko' : 'Suno', sp ? ICONS.mute : ICONS.speak, 'speak', i));
      }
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
      animFrom = null;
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
    stopSpeak();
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
    stopSpeak();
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
    stopSpeak();
    chat.messages.push({ role: 'user', content: text });
    animFrom = chat.messages.length - 1;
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
    var voice = asst.on;
    var system = (settings.system || '').trim() || defaultSystem(settings.name || 'Kishan');
    system += '\n\n' + nowContext() + '\n\n' + ACTION_HELP;
    if (voice) system += '\n\n' + VOICE_STYLE;
    var history = chat.messages
      .filter(function (m) { return m.content && m.content.trim(); })
      .map(function (m) { return { role: m.role, content: m.content }; });
    var maxTok = Number(settings.maxTokens) || DEFAULTS.maxTokens;
    if (isFast()) maxTok = Math.min(maxTok, 4096);
    if (voice) maxTok = Math.min(maxTok, 3000);
    system += isFast()
      ? '\n\nMode: FAST. Answer quickly and concisely. Lead with the answer, skip long preambles.'
      : '\n\nMode: ACCURATE. Think carefully before answering, double-check facts and calculations, and clearly flag anything you are not sure about.';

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
    if (animFrom == null) animFrom = chat.messages.length - 1;
    busy = true;
    var myGen = ++gen;
    errorState = null;
    controller = new AbortController();
    updateSendBtn();
    renderMessages(true);
    scrollBottom();
    if (voice) beginVoiceReply();

    var pending = false;
    function paint() {
      if (pending) return;
      pending = true;
      requestAnimationFrame(function () {
        pending = false;
        if (myGen === gen && cur() === chat && streamEl && busy) {
          streamEl.innerHTML = KMD.render(visible(reply.content));
          scrollBottom();
        }
        if (voice && asst.on && myGen === gen) $('asReply').textContent = visible(reply.content).trim();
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
          if (parts.length) { paint(); if (voice) feedVoice(visible(reply.content)); }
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
        if (voice) feedVoice(visible(reply.content));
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
      if (reply.content.trim()) {
        var ex = extractActions(reply.content);
        reply.content = ex.text;
        if (ex.results.length) {
          reply.actions = ex.results;
          if (!reply.content) reply.content = ex.results.map(function (x) { return x.label; }).join('. ') + '.';
        }
      }
      if (voice && myGen === gen) endVoiceReply(reply, !!errorState);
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
      if (settings.autoSpeak && !voice && myGen === gen && cur() === chat && !errorState && reply.content.trim()) {
        var ri = chat.messages.indexOf(reply);
        if (ri !== -1) speakMessage(chat, ri);
      }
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
    $('fFastModel').value = settings.fastModel || '';
    $('fGFastModel').value = settings.geminiFastModel || '';
    $('fEngine').value = (settings.ttsEngine === 'elevenlabs' || settings.ttsEngine === 'gemini') ? settings.ttsEngine : 'browser';
    $('fGTtsModel').value = settings.geminiTtsModel || '';
    $('fGVoice').value = settings.geminiVoice || '';
    $('fBarge').checked = !!settings.bargeIn;
    $('fVLang').value = settings.voiceLang || 'hi-IN';
    fillVoices();
    $('fRate').value = settings.ttsRate || 1;
    $('fPitch').value = settings.ttsPitch || 1;
    $('fAuto').checked = !!settings.autoSpeak;
    $('fMicSend').checked = !!settings.micAutoSend;
    $('fElKey').value = settings.elKey || '';
    $('fElKey').type = 'password';
    $('fElVoice').value = settings.elVoiceId || '';
    $('fElModel').value = settings.elModel || '';
    syncVoiceUI();
    refreshPassState();
    refreshInstallUI();
    closeSidebar();
    if (!els.settings.open) {
      if (els.settings.showModal) els.settings.showModal();
      else els.settings.setAttribute('open', '');
    }
  }
  function closeSettings() {
    if (tts.active === null && !asst.on) stopSpeak();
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
    settings.fastModel = $('fFastModel').value.trim() || DEFAULTS.fastModel;
    settings.geminiFastModel = $('fGFastModel').value.trim() || DEFAULTS.geminiFastModel;
    settings.ttsEngine = ['elevenlabs', 'gemini'].indexOf($('fEngine').value) !== -1 ? $('fEngine').value : 'browser';
    settings.geminiTtsModel = $('fGTtsModel').value.trim() || DEFAULTS.geminiTtsModel;
    settings.geminiVoice = $('fGVoice').value.trim() || DEFAULTS.geminiVoice;
    settings.bargeIn = $('fBarge').checked;
    settings.voiceLang = $('fVLang').value || 'hi-IN';
    settings.ttsVoice = $('fVoice').value || '';
    settings.ttsRate = Math.max(0.5, Math.min(2, Number($('fRate').value) || 1));
    settings.ttsPitch = Math.max(0.5, Math.min(2, Number($('fPitch').value) || 1));
    settings.autoSpeak = $('fAuto').checked;
    settings.micAutoSend = $('fMicSend').checked;
    settings.elKey = $('fElKey').value.trim();
    settings.elVoiceId = $('fElVoice').value.trim();
    settings.elModel = $('fElModel').value.trim() || DEFAULTS.elModel;
    settings.maxTokens = max;
    settings.name = $('fName').value.trim() || DEFAULTS.name;
    settings.system = $('fSystem').value.trim();
    settings.theme = $('fTheme').value;
    persistSettings();
    applyTheme();
    renderMode();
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
    if (act === 'speak') {
      var sc = cur();
      var si = Number(btn.dataset.i);
      if (!sc) return;
      if (speakingNow(si)) stopSpeak(); else speakMessage(sc, si);
      return;
    }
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
  $('fEngine').addEventListener('change', syncVoiceUI);
  $('fRate').addEventListener('input', syncVoiceUI);
  $('fPitch').addEventListener('input', syncVoiceUI);
  $('testVoice').addEventListener('click', testVoice);
  $('toggleElKey').addEventListener('click', function () {
    var f = $('fElKey');
    var show = f.type === 'password';
    f.type = show ? 'text' : 'password';
    $('toggleElKey').textContent = show ? 'Chhupao' : 'Dikhao';
  });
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
  window.addEventListener('pagehide', function () { persist(); stopSpeak(); });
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


  /* ---------- read aloud (text to speech) ---------- */
  var tts = { token: 0, active: null, speaker: null };

  function browserTTS() { return 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window; }
  function ttsEngine() {
    if (settings.ttsEngine === 'elevenlabs' && settings.elKey && settings.elVoiceId) return 'elevenlabs';
    if (settings.ttsEngine === 'gemini' && settings.geminiKey) return 'gemini';
    return 'browser';
  }
  function speechAvailable() { return browserTTS() || ttsEngine() !== 'browser'; }
  function speakingNow(i) { return !!(tts.active && tts.active.chatId === currentId && tts.active.idx === i); }

  function ttsOpts() {
    return {
      engine: ttsEngine(),
      voice: settings.ttsVoice, rate: Number(settings.ttsRate) || 1, pitch: Number(settings.ttsPitch) || 1,
      lang: settings.voiceLang || 'hi-IN',
      elKey: settings.elKey, elVoice: settings.elVoiceId, elModel: settings.elModel || DEFAULTS.elModel,
      gKey: settings.geminiKey, gModel: settings.geminiTtsModel || DEFAULTS.geminiTtsModel, gVoice: settings.geminiVoice || DEFAULTS.geminiVoice
    };
  }

  function speechClean(md) {
    var t = String(md || '');
    t = t.replace(/\[\[ACTION:[\s\S]*?\]\]/g, ' ');
    t = t.replace(/```[\s\S]*?(```|$)/g, ' code block. ');
    t = t.replace(/`([^`\n]+)`/g, '$1');
    t = t.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1');
    t = t.replace(/https?:\/\/\S+/g, ' link ');
    t = t.replace(/^\s{0,3}#{1,6}\s+/gm, '');
    t = t.replace(/^\s*>\s?/gm, '');
    t = t.replace(/^\s*([-*+]|\d+[.)])\s+/gm, '');
    t = t.replace(/^\s*\|?[\s:|-]+\|?\s*$/gm, '');
    t = t.replace(/\s*\|\s*/g, ', ');
    t = t.replace(/(\*\*|__|~~|\*)/g, '');
    t = t.replace(/[#>_=~^]{2,}/g, ' ');
    t = t.replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim();
    return t;
  }

  function isDev(s) {
    var dev = (s.match(/[\u0900-\u097F]/g) || []).length;
    var letters = (s.match(/[A-Za-z\u0900-\u097F]/g) || []).length || 1;
    return dev / letters > 0.3;
  }

  function splitChunks(text, max) {
    var sentences = text.match(/[^.!?\u0964\n]+(?:[.!?\u0964]+|\n|$)\s*/g) || [text];
    var out = [];
    var cur2 = '';
    function push(s) { s = s.trim(); if (s) out.push(s); }
    sentences.forEach(function (s) {
      while (s.length > max) {
        var cut = s.lastIndexOf(',', max);
        if (cut < max * 0.4) cut = s.lastIndexOf(' ', max);
        if (cut < max * 0.4) cut = max;
        if (cur2) { push(cur2); cur2 = ''; }
        push(s.slice(0, cut + 1));
        s = s.slice(cut + 1);
      }
      if (cur2 && (isDev(cur2) !== isDev(s) || (cur2 + s).length > max)) { push(cur2); cur2 = s; } else cur2 += s;
    });
    push(cur2);
    return out;
  }

  function chunkLang(chunk, fallback) {
    if (isDev(chunk)) return 'hi-IN';
    return /^en/i.test(fallback) ? fallback : 'en-IN';
  }

  function pickVoice(lang, o) {
    var voices = [];
    try { voices = window.speechSynthesis.getVoices() || []; } catch (e) { voices = []; }
    var pre = lang.slice(0, 2).toLowerCase();
    if (o.voice) {
      var chosen = voices.filter(function (v) { return v.voiceURI === o.voice; })[0];
      if (chosen && chosen.lang.slice(0, 2).toLowerCase() === pre) return chosen;
    }
    var exact = voices.filter(function (v) { return v.lang.replace('_', '-').toLowerCase() === lang.toLowerCase(); });
    var any = voices.filter(function (v) { return v.lang.slice(0, 2).toLowerCase() === pre; });
    var pool = exact.length ? exact : any;
    var good = pool.filter(function (v) { return /natural|neural|online|google/i.test(v.name); });
    return (good[0] || pool[0]) || null;
  }

  function httpErr(res) { var e = new Error('HTTP ' + res.status); e.status = res.status; return e; }

  function pcmToWav(b64, mime) {
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (bytes.length > 4 && bytes[0] === 82 && bytes[1] === 73 && bytes[2] === 70 && bytes[3] === 70) {
      return new Blob([bytes], { type: 'audio/wav' });
    }
    var m = /rate=(\d+)/.exec(mime || '');
    var rate = m ? parseInt(m[1], 10) : 24000;
    var buf = new ArrayBuffer(44 + bytes.length);
    var v = new DataView(buf);
    function str(off, s) { for (var k = 0; k < s.length; k++) v.setUint8(off + k, s.charCodeAt(k)); }
    str(0, 'RIFF'); v.setUint32(4, 36 + bytes.length, true); str(8, 'WAVE'); str(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, bytes.length, true);
    new Uint8Array(buf, 44).set(bytes);
    return new Blob([buf], { type: 'audio/wav' });
  }

  function Speaker(o, onIdle) {
    this.o = o;
    this.token = ++tts.token;
    this.items = [];
    this.running = false;
    this.ended = false;
    this.stopped = false;
    this.onIdle = onIdle || null;
    this.audio = null;
    this.ctrl = new AbortController();
    this.warned = false;
    if (o.engine === 'browser' && browserTTS()) { try { window.speechSynthesis.cancel(); } catch (e) { /* ignore */ } }
  }
  Speaker.prototype.alive = function () { return !this.stopped && this.token === tts.token; };
  Speaker.prototype.add = function (text) {
    var clean = speechClean(text);
    if (!clean) return;
    var self = this;
    var max = this.o.engine === 'browser' ? 200 : 450;
    splitChunks(clean, max).forEach(function (c) {
      var it = { text: c, blob: null };
      if (self.o.engine !== 'browser') { it.blob = self.fetchAudio(c); it.blob.catch(function () { /* handled when played */ }); }
      self.items.push(it);
    });
    this.run();
  };
  Speaker.prototype.end = function () { this.ended = true; if (!this.running) this.idle(); };
  Speaker.prototype.idle = function () {
    if (this.alive() && this.ended && !this.items.length && !this.running) {
      var cb = this.onIdle;
      this.onIdle = null;
      if (cb) cb();
    }
  };
  Speaker.prototype.stop = function () {
    this.stopped = true;
    try { this.ctrl.abort(); } catch (e) { /* ignore */ }
    if (this.audio) { try { this.audio.pause(); } catch (e) { /* ignore */ } this.audio = null; }
    try { if (browserTTS()) window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
  };
  Speaker.prototype.run = function () {
    if (this.running) return;
    this.running = true;
    var self = this;
    (function loop() {
      if (!self.alive()) { self.running = false; return; }
      var it = self.items.shift();
      if (!it) { self.running = false; self.idle(); return; }
      self.play(it).then(loop, loop);
    })();
  };
  Speaker.prototype.play = function (it) {
    var self = this;
    if (this.o.engine === 'browser') return this.playBrowser(it.text);
    return it.blob.then(function (blob) {
      if (!self.alive()) return null;
      if (self.o.engine === 'browser') return self.playBrowser(it.text);
      return self.playBlob(blob);
    }).catch(function (err) {
      if (!self.alive() || (err && err.name === 'AbortError')) return null;
      self.fail(err);
      return self.playBrowser(it.text);
    });
  };
  Speaker.prototype.fail = function (err) {
    var who = this.o.engine === 'gemini' ? 'Gemini voice' : 'ElevenLabs';
    var s = err && err.status;
    var why = (s === 401 || s === 400) ? 'key galat hai'
      : (s === 402 || s === 403) ? 'plan/credits ya access ka issue hai'
      : s === 404 ? 'voice ID ya model nahi mila'
      : s === 422 ? 'voice ID ya model galat hai'
      : s === 429 ? 'limit lag gayi'
      : 'network ya server error';
    if (!this.warned) { toast(who + ': ' + why + ' — browser voice se pad raha hoon.'); this.warned = true; }
    this.o = Object.assign({}, this.o, { engine: 'browser' });
  };
  Speaker.prototype.fetchAudio = function (text) {
    var o = this.o;
    var signal = this.ctrl.signal;
    if (o.engine === 'gemini') {
      return fetch(GEMINI_BASE + encodeURIComponent(o.gModel) + ':generateContent', {
        method: 'POST',
        signal: signal,
        headers: { 'content-type': 'application/json', 'x-goog-api-key': o.gKey },
        body: JSON.stringify({
          contents: [{ parts: [{ text: 'Say in a warm, natural, conversational tone: ' + text }] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: o.gVoice } } }
          }
        })
      }).then(function (res) {
        if (!res.ok) throw httpErr(res);
        return res.json();
      }).then(function (j) {
        var parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
        var p = parts.filter(function (x) { return x && x.inlineData && x.inlineData.data; })[0];
        if (!p) { var e = new Error('no audio'); e.status = 502; throw e; }
        return pcmToWav(p.inlineData.data, p.inlineData.mimeType);
      });
    }
    return fetch('https://api.elevenlabs.io/v1/text-to-speech/' + encodeURIComponent(o.elVoice) + '?output_format=mp3_44100_128', {
      method: 'POST',
      signal: signal,
      headers: { 'xi-api-key': o.elKey, 'content-type': 'application/json', accept: 'audio/mpeg' },
      body: JSON.stringify({ text: text, model_id: o.elModel })
    }).then(function (res) {
      if (!res.ok) throw httpErr(res);
      return res.blob();
    });
  };
  Speaker.prototype.playBlob = function (blob) {
    var self = this;
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(blob);
      var au = new Audio(url);
      self.audio = au;
      au.playbackRate = self.o.rate || 1;
      au.onended = function () { URL.revokeObjectURL(url); resolve(); };
      au.onerror = function () { URL.revokeObjectURL(url); reject(new Error('audio')); };
      var p = au.play();
      if (p && p.catch) p.catch(function (e) { URL.revokeObjectURL(url); reject(e); });
    });
  };
  Speaker.prototype.playBrowser = function (text) {
    var self = this;
    return new Promise(function (resolve) {
      if (!browserTTS() || !self.alive()) { resolve(); return; }
      var u = new SpeechSynthesisUtterance(text);
      var lang = chunkLang(text, self.o.lang);
      u.lang = lang;
      var v = pickVoice(lang, self.o);
      if (v) u.voice = v;
      u.rate = self.o.rate;
      u.pitch = self.o.pitch;
      u.onend = function () { resolve(); };
      u.onerror = function () { resolve(); };
      try { window.speechSynthesis.speak(u); } catch (e) { resolve(); }
    });
  };

  function refreshSpeakButtons() {
    var list = els.messages.querySelectorAll('[data-act="speak"]');
    Array.prototype.forEach.call(list, function (b) {
      var on = speakingNow(Number(b.dataset.i));
      b.innerHTML = (on ? ICONS.mute : ICONS.speak) + '<span>' + (on ? 'Roko' : 'Suno') + '</span>';
    });
  }

  function stopSpeak() {
    tts.token++;
    tts.active = null;
    if (tts.speaker) { tts.speaker.stop(); tts.speaker = null; }
    try { if (browserTTS()) window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    refreshSpeakButtons();
  }

  function speakText(text, o, onDone) {
    stopSpeak();
    var sp = new Speaker(o, function () { if (tts.speaker === sp) { tts.speaker = null; } if (onDone) onDone(); });
    tts.speaker = sp;
    sp.add(text);
    sp.end();
    return sp;
  }

  function speakMessage(chat, idx) {
    var m = chat.messages[idx];
    if (!m || !m.content || !speechClean(m.content)) return;
    stopSpeak();
    var sp = new Speaker(ttsOpts(), function () {
      if (tts.speaker === sp) { tts.speaker = null; tts.active = null; refreshSpeakButtons(); }
    });
    tts.speaker = sp;
    tts.active = { chatId: chat.id, idx: idx };
    refreshSpeakButtons();
    sp.add(m.content);
    sp.end();
  }

  function fillVoices() {
    var sel = $('fVoice');
    if (!sel) return;
    var voices = [];
    try { voices = browserTTS() ? (window.speechSynthesis.getVoices() || []) : []; } catch (e) { voices = []; }
    sel.textContent = '';
    var auto = document.createElement('option');
    auto.value = '';
    auto.textContent = 'Auto (sabse natural voice apne aap chuno)';
    sel.appendChild(auto);
    voices.slice().sort(function (x, y) {
      var nx = /natural|neural|online/i.test(x.name) ? 0 : 1, ny = /natural|neural|online/i.test(y.name) ? 0 : 1;
      var rx = /^(hi|en-IN)/i.test(x.lang) ? 0 : 1, ry = /^(hi|en-IN)/i.test(y.lang) ? 0 : 1;
      return rx - ry || nx - ny || x.lang.localeCompare(y.lang) || x.name.localeCompare(y.name);
    }).forEach(function (v) {
      var op = document.createElement('option');
      op.value = v.voiceURI;
      op.textContent = v.name + ' (' + v.lang + ')';
      sel.appendChild(op);
    });
    sel.value = settings.ttsVoice || '';
    if (sel.value !== (settings.ttsVoice || '')) sel.value = '';
  }
  if (browserTTS()) {
    try { window.speechSynthesis.addEventListener('voiceschanged', fillVoices); } catch (e) { /* ignore */ }
  }

  function syncVoiceUI() {
    var eng = $('fEngine').value;
    $('elBox').hidden = eng !== 'elevenlabs';
    $('gttsBox').hidden = eng !== 'gemini';
    $('browserVoiceBox').hidden = eng !== 'browser';
    $('rateVal').textContent = Number($('fRate').value).toFixed(2) + 'x';
    $('pitchVal').textContent = Number($('fPitch').value).toFixed(1);
  }

  function testVoice() {
    var eng = $('fEngine').value;
    var o = {
      engine: eng === 'elevenlabs' && $('fElKey').value.trim() && $('fElVoice').value.trim() ? 'elevenlabs'
        : eng === 'gemini' && (($('fGKey').value.trim()) || settings.geminiKey) ? 'gemini' : 'browser',
      voice: $('fVoice').value, rate: Number($('fRate').value) || 1, pitch: Number($('fPitch').value) || 1,
      lang: $('fVLang').value || 'hi-IN',
      elKey: $('fElKey').value.trim(), elVoice: $('fElVoice').value.trim(), elModel: $('fElModel').value.trim() || DEFAULTS.elModel,
      gKey: $('fGKey').value.trim() || settings.geminiKey,
      gModel: $('fGTtsModel').value.trim() || DEFAULTS.geminiTtsModel,
      gVoice: $('fGVoice').value.trim() || DEFAULTS.geminiVoice
    };
    var sample = /^en/i.test(o.lang)
      ? 'Hello! This is how I will talk to you.'
      : 'नमस्ते! मैं इसी आवाज़ में आपसे बात करूँगा।';
    speakText(sample, o);
  }


  /* ---------- time context, actions, reminders, notes, todos ---------- */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function localISO(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function nowContext() {
    var d = new Date();
    var tz = '';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { tz = ''; }
    var human = '';
    try { human = d.toLocaleString('en-IN', { dateStyle: 'full', timeStyle: 'short' }); } catch (e) { human = d.toString(); }
    return 'Current date and time for the user: ' + human + (tz ? ' (' + tz + ')' : '') + '. Local ISO time: ' + localISO(d) + '.';
  }

  var ACTION_HELP =
    'You can do tasks on the user\'s device by adding action tags at the very end of your reply, one per line, in exactly this format: ' +
    '[[ACTION:{"type":"timer","seconds":300,"label":"chai"}]]. Available types: ' +
    'timer {seconds, label}; reminder {in_minutes} or {at:"YYYY-MM-DDTHH:MM" in the user\'s local time} plus {text}; ' +
    'note {text}; todo_add {text}; todo_done {text}; open {url (https only)}; search {query}; call {number}; whatsapp {number, text}. ' +
    'Only add a tag when the user clearly asks for that task, and also say in words what you did. ' +
    'You cannot send messages or place calls yourself: open, call and whatsapp only prepare a button the user taps. ' +
    'Reminders and timers work only while this app stays open; mention that briefly when relevant.';

  var VOICE_STYLE =
    'LIVE VOICE CONVERSATION: your reply will be spoken aloud. Talk like a warm, natural friend: usually 1 to 3 short sentences, ' +
    'simple spoken words, contractions, no markdown, no lists, no emojis, no symbols, no URLs read out. ' +
    'Write numbers and times the way they are spoken. Use the same language and script as the user\'s last message ' +
    '(Hindi in Devanagari if they spoke Hindi, Hinglish in Roman letters if they typed Roman). ' +
    'If they ask for a poem, story or longer explanation, give it fully but in natural spoken paragraphs. ' +
    'If the request is unclear, ask one short question.';

  var OPEN_TAG = '[[ACTION:';
  function visible(t) {
    t = String(t || '');
    t = t.replace(/\[\[ACTION:[\s\S]*?\]\]/g, '');
    var k = t.indexOf(OPEN_TAG);
    if (k !== -1) t = t.slice(0, k);
    for (var n = OPEN_TAG.length - 1; n >= 1; n--) {
      if (t.slice(-n) === OPEN_TAG.slice(0, n)) { t = t.slice(0, -n); break; }
    }
    return t.replace(/[ \t]+\n/g, '\n').replace(/\s+$/, function (s) { return s.indexOf('\n') !== -1 ? '' : s; });
  }

  var data = load(KEYS.data, null) || {};
  data = { notes: data.notes || [], todos: data.todos || [], reminders: data.reminders || [] };
  function saveData() { save(KEYS.data, data); }
  var reminderTimers = {};

  function fmtDur(s) {
    if (s < 60) return s + ' second';
    if (s < 3600) return Math.round(s / 60) + ' minute';
    var h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
    return h + ' ghanta' + (m ? ' ' + m + ' minute' : '');
  }
  function fmtWhen(ts) {
    try { return new Date(ts).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); }
    catch (e) { return new Date(ts).toString(); }
  }
  function cleanText(s, n) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n); }

  function beep() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      var ctx = new AC();
      [0, 0.35, 0.7].forEach(function (t) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
        g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
        g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.25);
        o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.3);
      });
      setTimeout(function () { try { ctx.close(); } catch (e) { /* ignore */ } }, 1500);
    } catch (e) { /* ignore */ }
  }

  function fireReminder(r, late) {
    if (r.fired) return;
    r.fired = true;
    saveData();
    delete reminderTimers[r.id];
    var spoken = r.kind === 'timer' ? 'Timer poora hua. ' + (r.text && r.text !== 'Timer' ? r.text : '') : 'Yaad dilana tha. ' + r.text;
    var shown = (r.kind === 'timer' ? 'Timer poora hua' : 'Reminder') + (r.text ? ': ' + r.text : '') + (late ? ' (chhoota hua)' : '');
    toast(shown);
    try {
      if ('Notification' in window && Notification.permission === 'granted') new Notification('Kishan 2.0', { body: shown });
    } catch (e) { /* ignore */ }
    beep();
    if (!late && !tts.active && !(asst.on && (asst.state === 'speaking' || busy))) {
      try { if (speechAvailable()) speakText(spoken, ttsOpts()); } catch (e) { /* ignore */ }
    }
    renderTasks();
  }

  function scheduleReminder(r) {
    if (r.fired || reminderTimers[r.id]) return;
    var delay = r.at - Date.now();
    if (delay <= 0) { fireReminder(r, Date.now() - r.at > 60000); return; }
    if (delay > 2147000000) return; // beyond ~24 days: re-scheduled when app is opened again
    reminderTimers[r.id] = setTimeout(function () { fireReminder(r, false); }, delay);
  }

  function addReminder(kind, at, text) {
    var r = { id: uid(), kind: kind, at: at, text: text, fired: false };
    data.reminders.push(r);
    saveData();
    scheduleReminder(r);
    try {
      if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    } catch (e) { /* ignore */ }
    renderTasks();
    return r;
  }

  function runAction(o) {
    if (!o || typeof o !== 'object') return null;
    var t = String(o.type || '');
    if (t === 'timer') {
      var secs = Math.round(Number(o.seconds));
      if (!isFinite(secs) || secs < 1) return null;
      secs = Math.min(secs, 86400);
      var lab = cleanText(o.label, 60);
      addReminder('timer', Date.now() + secs * 1000, lab || 'Timer');
      return { label: 'Timer set: ' + fmtDur(secs) + (lab ? ' — ' + lab : '') };
    }
    if (t === 'reminder') {
      var text = cleanText(o.text, 200);
      if (!text) return null;
      var at = NaN;
      if (o.in_minutes != null && isFinite(Number(o.in_minutes))) at = Date.now() + Math.max(0, Number(o.in_minutes)) * 60000;
      else if (o.at) at = new Date(String(o.at)).getTime();
      if (!isFinite(at) || at < Date.now() - 60000) return null;
      addReminder('reminder', at, text);
      return { label: 'Reminder set: ' + fmtWhen(at) + ' — ' + text };
    }
    if (t === 'note') {
      var n = cleanText(o.text, 2000);
      if (!n) return null;
      data.notes.unshift({ id: uid(), text: n, at: Date.now() });
      saveData(); renderTasks();
      return { label: 'Note saved' };
    }
    if (t === 'todo_add') {
      var td = cleanText(o.text, 200);
      if (!td) return null;
      data.todos.push({ id: uid(), text: td, done: false });
      saveData(); renderTasks();
      return { label: 'To-do added: ' + td };
    }
    if (t === 'todo_done') {
      var q = cleanText(o.text, 200).toLowerCase();
      if (!q) return null;
      var hit = data.todos.filter(function (x) { return !x.done && x.text.toLowerCase().indexOf(q) !== -1; })[0];
      if (!hit) return null;
      hit.done = true;
      saveData(); renderTasks();
      return { label: 'To-do done: ' + hit.text };
    }
    if (t === 'open') {
      try {
        var u = new URL(String(o.url));
        if (u.protocol !== 'https:') return null;
        return { label: 'Kholo: ' + u.hostname, href: u.href };
      } catch (e) { return null; }
    }
    if (t === 'search') {
      var sq = cleanText(o.query, 200);
      if (!sq) return null;
      return { label: 'Search: ' + sq, href: 'https://www.google.com/search?q=' + encodeURIComponent(sq) };
    }
    if (t === 'call') {
      var num = String(o.number || '').replace(/[\s()-]/g, '');
      if (!/^\+?[0-9]{5,15}$/.test(num)) return null;
      return { label: 'Call: ' + num, href: 'tel:' + num };
    }
    if (t === 'whatsapp') {
      var wn = String(o.number || '').replace(/[\s()+-]/g, '');
      if (!/^[0-9]{6,15}$/.test(wn)) return null;
      var wt = cleanText(o.text, 500);
      return { label: 'WhatsApp: +' + wn, href: 'https://wa.me/' + wn + (wt ? '?text=' + encodeURIComponent(wt) : '') };
    }
    return null;
  }

  function extractActions(text) {
    var results = [];
    var re = /\[\[ACTION:(\{[\s\S]*?\})\]\]/g;
    var m;
    while ((m = re.exec(text))) {
      var obj = null;
      try { obj = JSON.parse(m[1]); } catch (e) { obj = null; }
      var r = null;
      try { r = runAction(obj); } catch (e) { r = null; }
      if (r) results.push(r);
    }
    return { text: visible(text).trim(), results: results };
  }

  /* tasks panel */
  function renderTasks() {
    var dlg = $('tasks');
    if (!dlg) return;
    var rl = $('remList'), tl = $('todoList'), nl = $('noteList');
    rl.textContent = ''; tl.textContent = ''; nl.textContent = '';
    var pend = data.reminders.filter(function (r) { return !r.fired; }).sort(function (x, y) { return x.at - y.at; });
    var done = data.reminders.filter(function (r) { return r.fired; }).sort(function (x, y) { return y.at - x.at; }).slice(0, 5);
    if (!pend.length && !done.length) rl.appendChild(el('div', 'empty-line', 'Koi reminder ya timer nahi hai.'));
    pend.concat(done).forEach(function (r) {
      var row = el('div', 'task-row' + (r.fired ? ' done' : ''));
      row.appendChild(el('span', 'task-text', (r.kind === 'timer' ? 'Timer' : 'Reminder') + ' — ' + fmtWhen(r.at) + ': ' + r.text));
      var b = el('button', 'task-x', '✕'); b.type = 'button'; b.dataset.kind = 'rem'; b.dataset.id = r.id; b.setAttribute('aria-label', 'Hatao');
      row.appendChild(b); rl.appendChild(row);
    });
    if (!data.todos.length) tl.appendChild(el('div', 'empty-line', 'To-do list khaali hai.'));
    data.todos.forEach(function (x) {
      var row = el('div', 'task-row' + (x.done ? ' done' : ''));
      var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = x.done; cb.dataset.kind = 'todo-toggle'; cb.dataset.id = x.id;
      row.appendChild(cb);
      row.appendChild(el('span', 'task-text', x.text));
      var b = el('button', 'task-x', '✕'); b.type = 'button'; b.dataset.kind = 'todo'; b.dataset.id = x.id; b.setAttribute('aria-label', 'Hatao');
      row.appendChild(b); tl.appendChild(row);
    });
    if (!data.notes.length) nl.appendChild(el('div', 'empty-line', 'Koi note nahi hai.'));
    data.notes.forEach(function (x) {
      var row = el('div', 'task-row');
      row.appendChild(el('span', 'task-text', x.text));
      var c = el('button', 'task-x', '⧉'); c.type = 'button'; c.dataset.kind = 'note-copy'; c.dataset.id = x.id; c.setAttribute('aria-label', 'Copy');
      var b = el('button', 'task-x', '✕'); b.type = 'button'; b.dataset.kind = 'note'; b.dataset.id = x.id; b.setAttribute('aria-label', 'Hatao');
      row.appendChild(c); row.appendChild(b); nl.appendChild(row);
    });
  }
  function openTasks() {
    renderTasks();
    closeSidebar();
    if (!$('tasks').open) { if ($('tasks').showModal) $('tasks').showModal(); else $('tasks').setAttribute('open', ''); }
  }
  $('openTasks').addEventListener('click', openTasks);
  $('tasksClose').addEventListener('click', function () { $('tasks').close(); });
  $('tasks').addEventListener('click', function (e) { if (e.target === $('tasks')) $('tasks').close(); });
  $('tasks').addEventListener('click', function (e) {
    var b = e.target.closest('[data-kind]');
    if (!b) return;
    var id = b.dataset.id, kind = b.dataset.kind;
    if (kind === 'rem') {
      if (reminderTimers[id]) { clearTimeout(reminderTimers[id]); delete reminderTimers[id]; }
      data.reminders = data.reminders.filter(function (r) { return r.id !== id; });
    } else if (kind === 'todo') data.todos = data.todos.filter(function (x) { return x.id !== id; });
    else if (kind === 'note') data.notes = data.notes.filter(function (x) { return x.id !== id; });
    else if (kind === 'note-copy') {
      var nn = data.notes.filter(function (x) { return x.id === id; })[0];
      if (nn) copyText(nn.text).then(function (ok) { toast(ok ? 'Note copy ho gaya ✓' : 'Copy nahi ho paya'); });
      return;
    } else return;
    saveData(); renderTasks();
  });
  $('tasks').addEventListener('change', function (e) {
    var c = e.target;
    if (c && c.dataset && c.dataset.kind === 'todo-toggle') {
      var t = data.todos.filter(function (x) { return x.id === c.dataset.id; })[0];
      if (t) { t.done = c.checked; saveData(); renderTasks(); }
    }
  });
  $('todoAdd').addEventListener('click', function () {
    var v = cleanText($('todoInput').value, 200);
    if (!v) return;
    data.todos.push({ id: uid(), text: v, done: false });
    $('todoInput').value = '';
    saveData(); renderTasks();
  });
  $('todoInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); $('todoAdd').click(); } });
  $('noteAdd').addEventListener('click', function () {
    var v = cleanText($('noteInput').value, 2000);
    if (!v) return;
    data.notes.unshift({ id: uid(), text: v, at: Date.now() });
    $('noteInput').value = '';
    saveData(); renderTasks();
  });
  $('noteInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); $('noteAdd').click(); } });

  /* ---------- voice assistant (hands-free conversation) ---------- */
  var asst = { on: false, state: 'idle', rec: null, speaker: null, fedIdx: 0, emptyRuns: 0, muted: false, err: '', wake: null };
  var STATUS = {
    idle: 'Bolne ke liye dabao',
    listening: 'Sun raha hoon…',
    thinking: 'Soch raha hoon…',
    speaking: 'Bol raha hoon…'
  };
  function setState(s, text) {
    asst.state = s;
    $('orb').dataset.state = s;
    $('asStatus').textContent = text || STATUS[s] || '';
  }

  function beginVoiceReply() {
    asst.fedIdx = 0;
    $('asReply').textContent = '';
    setState('thinking');
    var sp = new Speaker(ttsOpts(), function () {
      if (asst.speaker === sp) asst.speaker = null;
      if (tts.speaker === sp) tts.speaker = null;
      setTimeout(function () {
        if (!asst.on || busy) return;
        if (asst.rec) { setState('listening'); return; }
        listen();
      }, 250);
    });
    asst.speaker = sp;
    tts.speaker = sp;
    tts.active = null;
  }

  function speakPart(part) {
    if (!asst.speaker || !part.trim()) return;
    asst.speaker.add(part);
    if (asst.state !== 'speaking' && asst.on) setState('speaking');
  }

  function feedVoice(text) {
    if (!asst.on || !asst.speaker) return;
    var s = text.slice(asst.fedIdx);
    var re = /(?:[.!?\u0964]+(?=\s)|\n+)/g;
    var last = -1, m;
    while ((m = re.exec(s))) last = m.index + m[0].length;
    if (last < 0 && s.length > 240) {
      var c = s.lastIndexOf(',', 240);
      if (c > 60) last = c + 1;
    }
    if (last > 0) {
      asst.fedIdx += last;
      speakPart(s.slice(0, last));
    }
  }

  function endVoiceReply(reply, failed) {
    if (!asst.on || !asst.speaker) return;
    var rest = visible(reply.content).slice(asst.fedIdx);
    if (failed && !visible(reply.content).trim()) {
      var detail = errorState && errorState.text ? errorState.text : 'Kuch gadbad ho gayi.';
      $('asReply').textContent = detail;
      speakPart('Maaf kijiye, abhi jawab nahi ban paya. Thodi der baad dobara try karte hain.');
    } else {
      speakPart(rest);
    }
    asst.speaker.end();
  }

  function stopListening() {
    if (asst.rec) {
      var r = asst.rec;
      asst.rec = null;
      r.onend = null; r.onresult = null; r.onerror = null;
      try { r.abort ? r.abort() : r.stop(); } catch (e) { /* ignore */ }
    }
  }

  function listen() {
    if (!asst.on) return;
    if (asst.muted) { setState('idle'); return; }
    if (!SR) { setState('idle', 'Is browser me mic nahi hai — neeche type karke bolo'); return; }
    if (asst.rec || busy) return;
    if (!(asst.speaker && asst.state === 'speaking')) setState('listening');
    var r = new SR();
    asst.rec = r;
    asst.err = '';
    var finalText = '', interim = '';
    r.lang = settings.voiceLang || 'hi-IN';
    r.interimResults = true;
    r.continuous = false;
    r.maxAlternatives = 1;
    r.onresult = function (e) {
      interim = '';
      for (var i = e.resultIndex; i < e.results.length; i++) {
        var res = e.results[i];
        if (res.isFinal) finalText += res[0].transcript; else interim += res[0].transcript;
      }
      var heard = (finalText + interim).trim();
      $('asCaption').textContent = heard;
      if (heard.length >= 2 && asst.state === 'speaking' && settings.bargeIn) interruptAssistant(true);
    };
    r.onerror = function (e) {
      asst.err = e.error || '';
      if (asst.err === 'not-allowed' || asst.err === 'service-not-allowed') {
        asst.muted = true;
        toast('Mic ki permission do: browser ke address bar me mic allow karo.');
      } else if (asst.err === 'network') {
        toast('Voice input ke liye internet chahiye.');
      }
    };
    r.onend = function () {
      if (asst.rec === r) asst.rec = null;
      if (!asst.on) return;
      var t = (finalText || interim).trim();
      if (t) { asst.emptyRuns = 0; handleUtterance(t); return; }
      if (asst.state === 'speaking' || busy) return;
      if (asst.muted || asst.err === 'not-allowed' || asst.err === 'service-not-allowed') { setState('idle'); return; }
      asst.emptyRuns++;
      if (asst.emptyRuns > 6) { setState('idle', 'Kaafi der se kuch nahi suna. Dabao aur bolo.'); return; }
      setTimeout(listen, 250);
    };
    try { r.start(); } catch (err) { asst.rec = null; setState('idle'); }
  }

  function interruptAssistant(keepListening) {
    stopSpeak();
    asst.speaker = null;
    if (busy) detach();
    if (!keepListening) { stopListening(); }
    if (!keepListening) setTimeout(listen, 150);
    else setState('listening');
  }

  function handleUtterance(text) {
    text = String(text || '').trim();
    if (!text || !asst.on) return;
    if (asst.state === 'speaking' || busy || tts.speaker) interruptAssistant(true);
    stopListening();
    $('asCaption').textContent = text;
    $('asReply').textContent = '';
    setState('thinking');
    send(text);
    if (settings.bargeIn) setTimeout(function () { if (asst.on && busy) listen(); }, 300);
  }

  function startAssistant() {
    if (!activeKey()) {
      toast('Pehle Settings me API key daalo.');
      openSettings();
      return;
    }
    stopSpeak();
    newChat();
    asst.on = true;
    asst.muted = false;
    asst.emptyRuns = 0;
    $('assistant').hidden = false;
    document.body.classList.add('noscroll');
    $('asCaption').textContent = '';
    $('asReply').textContent = '';
    $('asModel').textContent = activeModel();
    try {
      if (navigator.wakeLock && navigator.wakeLock.request) {
        navigator.wakeLock.request('screen').then(function (w) { asst.wake = w; }, function () { /* ignore */ });
      }
    } catch (e) { /* ignore */ }
    if (SR) listen();
    else setState('idle', 'Is browser me mic nahi hai — neeche type karke bolo');
  }

  function endAssistant() {
    asst.on = false;
    stopListening();
    stopSpeak();
    asst.speaker = null;
    if (busy) detach();
    $('assistant').hidden = true;
    document.body.classList.remove('noscroll');
    try { if (asst.wake) { asst.wake.release(); asst.wake = null; } } catch (e) { /* ignore */ }
    setState('idle');
    renderMessages();
    renderSidebar();
  }

  $('openAssistant').addEventListener('click', startAssistant);
  $('openAssistant2').addEventListener('click', startAssistant);
  $('asClose').addEventListener('click', endAssistant);
  $('orb').addEventListener('click', function () {
    if (!asst.on) return;
    if (asst.state === 'speaking' || asst.state === 'thinking') { interruptAssistant(false); return; }
    if (asst.state === 'idle') { asst.muted = false; asst.emptyRuns = 0; listen(); return; }
    if (asst.state === 'listening' && asst.rec) { try { asst.rec.stop(); } catch (e) { /* ignore */ } }
  });
  $('asMute').addEventListener('click', function () {
    asst.muted = !asst.muted;
    $('asMute').classList.toggle('on', asst.muted);
    $('asMute').textContent = asst.muted ? 'Mic band hai' : 'Mic chalu hai';
    if (asst.muted) { stopListening(); if (asst.state === 'listening') setState('idle'); }
    else if (asst.state === 'idle') { asst.emptyRuns = 0; listen(); }
  });
  $('asTypeForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var v = $('asType').value.trim();
    if (!v) return;
    $('asType').value = '';
    handleUtterance(v);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && asst.on && !$('settings').open) endAssistant();
  });

  /* due reminders after reload */
  data.reminders.forEach(function (r) {
    if (!r.fired && r.at < Date.now() && Date.now() - r.at > 12 * 3600 * 1000) { r.fired = true; }
  });
  saveData();
  data.reminders.forEach(scheduleReminder);

  /* ---------- voice input (mic) ---------- */
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var rec = null;
  var listening = false;

  function toggleMic() {
    var btn = $('micBtn');
    if (!SR) { toast('Is browser me voice input nahi hai. Chrome, Edge ya Safari use karo.'); return; }
    if (listening && rec) { rec.stop(); return; }
    if (busy) return;
    stopSpeak();
    var gotSpeech = false;
    var finalText = '';
    var base = els.input.value ? els.input.value.replace(/\s*$/, ' ') : '';
    try {
      rec = new SR();
      rec.lang = settings.voiceLang || 'hi-IN';
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      rec.onresult = function (e) {
        var interim = '';
        for (var i = e.resultIndex; i < e.results.length; i++) {
          var r = e.results[i];
          if (r.isFinal) finalText += r[0].transcript; else interim += r[0].transcript;
        }
        gotSpeech = true;
        els.input.value = base + finalText + interim;
        autosize();
        updateSendBtn();
      };
      rec.onerror = function (e) {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('Mic ki permission do: browser ke address bar me mic allow karo.');
        else if (e.error === 'no-speech') toast('Kuch sunai nahi diya — dobara bolo.');
        else if (e.error === 'network') toast('Voice input ke liye internet chahiye.');
        else if (e.error !== 'aborted') toast('Voice input error: ' + e.error);
      };
      rec.onend = function () {
        listening = false;
        btn.classList.remove('on');
        btn.setAttribute('aria-label', 'Bolkar likho');
        if (settings.micAutoSend && gotSpeech && els.input.value.trim() && !busy) send(els.input.value);
      };
      rec.start();
      listening = true;
      btn.classList.add('on');
      btn.setAttribute('aria-label', 'Sun raha hoon — rokne ke liye dabao');
    } catch (err) {
      listening = false;
      btn.classList.remove('on');
      toast('Mic start nahi ho paya. Dobara koshish karo.');
    }
  }
  if (!SR) $('micBtn').title = 'Is browser me voice input available nahi hai';

  /* ---------- mode (fast / accurate) ---------- */
  function renderMode() {
    $('modeFast').classList.toggle('on', isFast());
    $('modeAcc').classList.toggle('on', !isFast());
    $('modeFast').setAttribute('aria-pressed', String(isFast()));
    $('modeAcc').setAttribute('aria-pressed', String(!isFast()));
    els.modelBadge.textContent = activeModel();
    if ($('asModel')) $('asModel').textContent = activeModel();
    if ($('asFast')) { $('asFast').classList.toggle('on', isFast()); $('asAcc').classList.toggle('on', !isFast()); }
  }
  function setMode(m) {
    settings.mode = m === 'fast' ? 'fast' : 'accurate';
    persistSettings();
    renderMode();
  }
  $('modeFast').addEventListener('click', function () { setMode('fast'); });
  $('modeAcc').addEventListener('click', function () { setMode('accurate'); });
  $('asFast').addEventListener('click', function () { setMode('fast'); });
  $('asAcc').addEventListener('click', function () { setMode('accurate'); });
  $('micBtn').addEventListener('click', toggleMic);

  /* ---------- jump to bottom ---------- */
  var jump = $('jumpBtn');
  els.scroller.addEventListener('scroll', function () {
    var s = els.scroller;
    jump.hidden = (s.scrollHeight - s.scrollTop - s.clientHeight) < 160;
  }, { passive: true });
  jump.addEventListener('click', function () {
    stick = true;
    els.scroller.scrollTo({ top: els.scroller.scrollHeight, behavior: 'smooth' });
  });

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
  renderMode();
  renderTasks();
  updateSendBtn();
  renderSidebar();
  renderMessages();
  if (lockData()) showLock();
})();
