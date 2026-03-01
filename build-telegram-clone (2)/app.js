/* ═══════════════════════════════════════════
   Telegram Clone — Client Application
   ═══════════════════════════════════════════ */

const API_BASE = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? `http://${window.location.hostname}:5000`
  : window.location.origin;

const SOCKET_URL = API_BASE;

// ─── State ───
const state = {
  token: localStorage.getItem('tg_token') || null,
  currentUser: null,
  currentChatId: null,
  chats: [],
  messages: {},
  socket: null,
  typingTimeout: null,
  replyTo: null,
  contextTarget: null,
  groupSelectedMembers: [],
  searchTimeout: null,
  isMobile: window.innerWidth <= 768,
  isRecording: false,
  mediaRecorder: null,
  audioChunks: [],
  recordingStartTime: null,
  recordingInterval: null,
  deleteMessageTarget: null,
};

const EMOJIS = [
  '😀','😃','😄','😁','😅','😂','🤣','😊','😇','🥰',
  '😍','🤩','😘','😗','😚','😙','🥲','😋','😛','😜',
  '🤪','😝','🤑','🤗','🤭','🤫','🤔','🤐','🤨','😐',
  '😑','😶','😏','😒','🙄','😬','😌','😔','😪','😴',
  '😷','🤒','🤕','🤧','🥵','🥶','😱','😨','😰','😥',
  '👋','🤚','✋','🖐️','👌','🤌','🤏','✌️','🤞','🫰',
  '👍','👎','👊','✊','🤛','🤜','👏','🙌','🫶','🤝',
  '❤️','🧡','💛','💚','💙','💜','🖤','🤍','💔','❤️‍🔥',
  '🔥','⭐','🌟','✨','💫','🎉','🎊','🎁','🎈','🏆',
  '🚀','💡','🌈','☀️','🌙','⚡','💎','🎯','🎵','🎶'
];

/* ════════════════════════════════════════
   INIT
════════════════════════════════════════ */

document.addEventListener('DOMContentLoaded', () => {
  initEmojiPicker();
  window.addEventListener('resize', () => { state.isMobile = window.innerWidth <= 768; });

  if (state.token) autoLogin();

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#context-menu')) closeContextMenu();
    if (!e.target.closest('#emoji-picker') && !e.target.closest('.input-action-btn')) closeEmojiPicker();
    if (!e.target.closest('#attach-menu') && !e.target.closest('.input-action-btn')) closeAttachMenu();
    if (!e.target.closest('.search-bar') && !e.target.closest('#search-results')) {
      document.getElementById('search-results').classList.remove('visible');
    }
  });

  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) overlay.classList.remove('visible');
    });
  });
});

function initEmojiPicker() {
  const grid = document.getElementById('emoji-grid');
  EMOJIS.forEach(emoji => {
    const item = document.createElement('div');
    item.className = 'emoji-item';
    item.textContent = emoji;
    item.onclick = () => insertEmoji(emoji);
    grid.appendChild(item);
  });
}

async function autoLogin() {
  try {
    const user = await apiRequest('/api/me');
    state.currentUser = user;
    showApp();
    await loadChats();
    initSocket();
  } catch {
    state.token = null;
    localStorage.removeItem('tg_token');
  }
}

/* ════════════════════════════════════════
   AUTH
════════════════════════════════════════ */

function switchTab(tab) {
  document.querySelectorAll('.auth-tab').forEach((t, i) => {
    t.classList.toggle('active', (tab === 'login' && i === 0) || (tab === 'register' && i === 1));
  });
  document.getElementById('login-form').classList.toggle('active', tab === 'login');
  document.getElementById('register-form').classList.toggle('active', tab === 'register');
  document.querySelectorAll('.auth-error').forEach(e => e.classList.remove('show'));
}

async function handleLogin(e) {
  e.preventDefault();
  const btn = document.getElementById('login-btn');
  const errorEl = document.getElementById('login-error');
  const username = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value;

  errorEl.classList.remove('show');
  btn.classList.add('loading');

  try {
    const data = await apiRequest('/api/login', 'POST', { username, password });
    state.token = data.token;
    state.currentUser = data.user;
    localStorage.setItem('tg_token', data.token);
    showApp();
    await loadChats();
    initSocket();
    showToast('Добро пожаловать, ' + data.user.display_name + '!', 'success');
  } catch (err) {
    errorEl.querySelector('span').textContent = err.message || 'Ошибка входа';
    errorEl.classList.add('show');
  } finally {
    btn.classList.remove('loading');
  }
}

async function handleRegister(e) {
  e.preventDefault();
  const btn = document.getElementById('register-btn');
  const errorEl = document.getElementById('register-error');

  const display_name = document.getElementById('reg-display-name').value.trim();
  const username = document.getElementById('reg-username').value.trim();
  const phone = document.getElementById('reg-phone').value.trim();
  const password = document.getElementById('reg-password').value;

  errorEl.classList.remove('show');
  btn.classList.add('loading');

  try {
    const data = await apiRequest('/api/register', 'POST', { display_name, username, phone, password });
    state.token = data.token;
    state.currentUser = data.user;
    localStorage.setItem('tg_token', data.token);
    showApp();
    await loadChats();
    initSocket();
    showToast('Аккаунт создан! Добро пожаловать!', 'success');
  } catch (err) {
    errorEl.querySelector('span').textContent = err.message || 'Ошибка регистрации';
    errorEl.classList.add('show');
  } finally {
    btn.classList.remove('loading');
  }
}

function logout() {
  if (!confirm('Выйти из аккаунта?')) return;
  if (state.socket) state.socket.disconnect();
  state.token = null;
  state.currentUser = null;
  state.currentChatId = null;
  state.chats = [];
  state.messages = {};
  localStorage.removeItem('tg_token');
  document.getElementById('app').classList.remove('visible');
  document.getElementById('auth-screen').style.display = 'flex';
  closeDrawer();
}

/* ════════════════════════════════════════
   UI
════════════════════════════════════════ */

function showApp() {
  document.getElementById('auth-screen').style.display = 'none';
  document.getElementById('app').classList.add('visible');
  updateDrawerInfo();
}

function updateDrawerInfo() {
  const u = state.currentUser;
  if (!u) return;
  document.getElementById('drawer-avatar').textContent = getInitials(u.display_name);
  document.getElementById('drawer-name').textContent = u.display_name;
  document.getElementById('drawer-phone').textContent = u.phone || ('@' + u.username);
}

/* ════════════════════════════════════════
   SOCKET.IO
════════════════════════════════════════ */

function initSocket() {
  if (typeof io === 'undefined') {
    const script = document.createElement('script');
    script.src = API_BASE + '/socket.io/socket.io.js';
    script.onload = connectSocket;
    script.onerror = () => {
      const s2 = document.createElement('script');
      s2.src = 'https://cdn.socket.io/4.7.5/socket.io.min.js';
      s2.onload = connectSocket;
      document.head.appendChild(s2);
    };
    document.head.appendChild(script);
  } else {
    connectSocket();
  }
}

function connectSocket() {
  try {
    state.socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1000,
    });

    state.socket.on('connect', () => {
      console.log('Socket connected');
      state.socket.emit('authenticate', { token: state.token });
    });

    state.socket.on('authenticated', (data) => {
      console.log('Authenticated as', data.username);
      if (state.currentChatId) {
        state.socket.emit('join_chat', { token: state.token, chat_id: state.currentChatId });
      }
    });

    state.socket.on('new_message', handleNewMessage);
    state.socket.on('new_chat', handleNewChat);
    state.socket.on('chat_updated', handleChatUpdated);
    state.socket.on('user_typing', handleTypingEvent);
    state.socket.on('user_online', (d) => updateUserOnlineStatus(d.username, true));
    state.socket.on('user_offline', (d) => updateUserOnlineStatus(d.username, false));
    state.socket.on('messages_read', (d) => markMessagesRead(d.chat_id));
    state.socket.on('message_deleted', handleMessageDeleted);
    state.socket.on('disconnect', () => console.log('Socket disconnected'));
    state.socket.on('connect_error', (err) => console.warn('Socket error:', err.message));
  } catch (e) {
    console.warn('Socket.IO not available:', e);
  }
}

/* ════════════════════════════════════════
   API
════════════════════════════════════════ */

async function apiRequest(path, method = 'GET', body = null) {
  const options = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (state.token) options.headers['Authorization'] = 'Bearer ' + state.token;
  if (body) options.body = JSON.stringify(body);

  const res = await fetch(API_BASE + path, options);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

async function uploadFile(file, type = 'file') {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('type', type);

  const res = await fetch(API_BASE + '/api/upload', {
    method: 'POST',
    headers: {
      'Authorization': 'Bearer ' + state.token
    },
    body: formData
  });

  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Upload failed');
  return data;
}

/* ════════════════════════════════════════
   CHATS
════════════════════════════════════════ */

async function loadChats() {
  try {
    state.chats = await apiRequest('/api/chats');
    renderChatList();
  } catch (err) {
    console.error('Failed to load chats:', err);
  }
}

function renderChatList() {
  const list = document.getElementById('chat-list');
  const emptyEl = document.getElementById('empty-chats');

  list.querySelectorAll('.chat-item').forEach(el => el.remove());

  if (state.chats.length === 0) {
    emptyEl.style.display = 'flex';
    return;
  }

  emptyEl.style.display = 'none';

  state.chats.forEach(chat => {
    list.appendChild(createChatListItem(chat));
  });
}

function createChatListItem(chat) {
  const item = document.createElement('div');
  item.className = 'chat-item' + (chat.id === state.currentChatId ? ' active' : '');
  item.dataset.chatId = chat.id;

  const lastMsg = chat.last_message;
  const timeStr = lastMsg ? formatTime(lastMsg.timestamp) : '';
  
  let previewText = 'Нет сообщений';
  if (lastMsg) {
    if (lastMsg.type === 'voice') {
      previewText = (lastMsg.sender === state.currentUser?.username ? 'Вы: ' : '') + '🎤 Голосовое сообщение';
    } else if (lastMsg.type === 'photo') {
      previewText = (lastMsg.sender === state.currentUser?.username ? 'Вы: ' : '') + '📷 Фото';
    } else if (lastMsg.type === 'video') {
      previewText = (lastMsg.sender === state.currentUser?.username ? 'Вы: ' : '') + '🎬 Видео';
    } else if (lastMsg.type === 'file') {
      previewText = (lastMsg.sender === state.currentUser?.username ? 'Вы: ' : '') + '📎 ' + (lastMsg.file_name || 'Файл');
    } else {
      previewText = (lastMsg.sender === state.currentUser?.username ? 'Вы: ' : '') + lastMsg.text;
    }
  }

  const isGroup = chat.type === 'group';
  const avatarClass = isGroup ? 'avatar group-avatar' : 'avatar';

  item.innerHTML = `
    <div class="${avatarClass}" style="background:${isGroup ? '' : chat.avatar_color}">
      ${getInitials(chat.name)}
      ${chat.online && !isGroup ? '<div class="online-dot"></div>' : ''}
    </div>
    <div class="chat-info">
      <div class="chat-top">
        <span class="chat-name">${escapeHtml(chat.name)}</span>
        <span class="chat-time">${timeStr}</span>
      </div>
      <div class="chat-preview">
        <span class="chat-last-msg">${escapeHtml(previewText)}</span>
        ${chat.unread > 0 ? `<span class="unread-badge">${chat.unread}</span>` : ''}
      </div>
    </div>
  `;

  item.addEventListener('click', () => openChat(chat));
  return item;
}

async function openChat(chat) {
  document.querySelectorAll('.chat-item').forEach(el => {
    el.classList.toggle('active', el.dataset.chatId === chat.id);
  });

  state.currentChatId = chat.id;

  const idx = state.chats.findIndex(c => c.id === chat.id);
  if (idx !== -1) state.chats[idx] = { ...state.chats[idx], ...chat };

  const isGroup = chat.type === 'group';
  const avatarEl = document.getElementById('chat-avatar');
  avatarEl.style.background = chat.avatar_color || 'linear-gradient(135deg, #5eb5f7, #3a8fd4)';
  avatarEl.className = isGroup ? 'avatar group-avatar' : 'avatar';
  avatarEl.innerHTML = getInitials(chat.name);
  if (chat.online && !isGroup) avatarEl.innerHTML += '<div class="online-dot"></div>';

  document.getElementById('chat-header-name').textContent = chat.name;
  updateChatStatus(chat);

  document.getElementById('chat-welcome').style.display = 'none';
  document.getElementById('active-chat').style.display = 'flex';

  if (state.isMobile) {
    document.getElementById('sidebar').classList.add('hidden-mobile');
    document.getElementById('chat-area').classList.add('visible-mobile');
    document.getElementById('back-btn').style.display = 'flex';
  }

  if (state.socket) {
    state.socket.emit('join_chat', { token: state.token, chat_id: chat.id });
  }

  await loadMessages(chat.id);

  if (state.socket) {
    state.socket.emit('read_messages', { token: state.token, chat_id: chat.id });
  }

  document.getElementById('message-input').focus();
}

function updateChatStatus(chat) {
  const el = document.getElementById('chat-header-status');
  if (chat.type === 'dm') {
    if (chat.online) {
      el.textContent = 'в сети';
      el.className = 'chat-header-status online';
    } else {
      el.textContent = 'был(а) недавно';
      el.className = 'chat-header-status';
    }
  } else {
    el.textContent = `${chat.members?.length || 0} участников`;
    el.className = 'chat-header-status';
  }
}

function updateChatInList(chatId, message) {
  const chatIdx = state.chats.findIndex(c => c.id === chatId);
  if (chatIdx !== -1) {
    state.chats[chatIdx].last_message = message;
  }

  const item = document.querySelector(`.chat-item[data-chat-id="${chatId}"]`);
  if (item) {
    const preview = item.querySelector('.chat-last-msg');
    const timeEl = item.querySelector('.chat-time');
    
    if (preview) {
      let previewText;
      if (message.type === 'voice') {
        previewText = '🎤 Голосовое сообщение';
      } else if (message.type === 'photo') {
        previewText = '📷 Фото';
      } else if (message.type === 'video') {
        previewText = '🎬 Видео';
      } else if (message.type === 'file') {
        previewText = '📎 ' + (message.file_name || 'Файл');
      } else {
        previewText = message.text;
      }
      const prefix = message.sender === state.currentUser?.username ? 'Вы: ' : '';
      preview.textContent = prefix + previewText;
    }
    if (timeEl) timeEl.textContent = formatTime(message.timestamp);

    const list = document.getElementById('chat-list');
    const firstItem = list.querySelector('.chat-item');
    if (firstItem && firstItem !== item) {
      list.insertBefore(item, firstItem);
    }
  }
}

function handleNewChat(chat) {
  if (!state.chats.find(c => c.id === chat.id)) {
    state.chats.unshift(chat);
    const list = document.getElementById('chat-list');
    document.getElementById('empty-chats').style.display = 'none';
    const item = createChatListItem(chat);
    const firstItem = list.querySelector('.chat-item');
    if (firstItem) {
      list.insertBefore(item, firstItem);
    } else {
      list.appendChild(item);
    }
  }
}

function handleChatUpdated(chat) {
  const existing = state.chats.find(c => c.id === chat.id);
  if (!existing) {
    state.chats.unshift(chat);
    const list = document.getElementById('chat-list');
    document.getElementById('empty-chats').style.display = 'none';
    const item = createChatListItem(chat);
    const firstItem = list.querySelector('.chat-item');
    if (firstItem) {
      list.insertBefore(item, firstItem);
    } else {
      list.appendChild(item);
    }
  } else {
    Object.assign(existing, chat);
  }
}

/* ════════════════════════════════════════
   MESSAGES
════════════════════════════════════════ */

async function loadMessages(chatId) {
  const container = document.getElementById('messages-container');
  container.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;flex:1;color:var(--text-muted)"><div class="typing-dots" style="display:flex;gap:5px"><span style="width:10px;height:10px;background:var(--text-muted);border-radius:50%;animation:typingBounce 1.4s ease infinite"></span><span style="width:10px;height:10px;background:var(--text-muted);border-radius:50%;animation:typingBounce 1.4s ease infinite 0.2s"></span><span style="width:10px;height:10px;background:var(--text-muted);border-radius:50%;animation:typingBounce 1.4s ease infinite 0.4s"></span></div></div>';

  try {
    const msgs = await apiRequest(`/api/chats/${chatId}/messages`);
    state.messages[chatId] = msgs;
    renderMessages(chatId, msgs);
  } catch {
    container.innerHTML = '<div style="text-align:center;padding:40px;color:var(--red)">Ошибка загрузки сообщений</div>';
  }
}

function renderMessages(chatId, msgs) {
  const container = document.getElementById('messages-container');
  container.innerHTML = '';

  if (msgs.length === 0) {
    container.innerHTML = `
      <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;flex:1;color:var(--text-muted);gap:16px;padding:40px 20px;text-align:center;">
        <div style="width:80px;height:80px;border-radius:50%;background:var(--bg-hover);display:flex;align-items:center;justify-content:center;">
          <svg class="icon icon-xl" style="stroke:var(--text-muted);"><use href="#icon-message-circle"/></svg>
        </div>
        <p style="font-size:15px;line-height:1.5">Нет сообщений.<br>Напишите первое!</p>
      </div>
    `;
    return;
  }

  let lastDate = null;
  const isGroup = state.chats.find(c => c.id === chatId)?.type === 'group';

  msgs.forEach(msg => {
    const msgDate = new Date(msg.timestamp).toLocaleDateString('ru-RU', {
      day: 'numeric', month: 'long', year: 'numeric'
    });

    if (msgDate !== lastDate) {
      const divider = document.createElement('div');
      divider.className = 'message-day-divider';
      divider.innerHTML = `<span>${msgDate}</span>`;
      container.appendChild(divider);
      lastDate = msgDate;
    }

    container.appendChild(createMessageElement(msg, isGroup));
  });

  scrollToBottom();
}

function createMessageElement(msg, showSender = false) {
  const isOwn = msg.sender === state.currentUser?.username;
  const wrapper = document.createElement('div');
  wrapper.className = `message-wrapper ${isOwn ? 'outgoing' : 'incoming'}`;
  wrapper.dataset.messageId = msg.id;

  let senderHtml = '';
  if (!isOwn && showSender) {
    senderHtml = `<div class="message-sender-name" style="color:${msg.sender_color}">${escapeHtml(msg.sender_name)}</div>`;
  }

  let replyHtml = '';
  if (msg.reply_to) {
    replyHtml = `
      <div class="reply-preview" onclick="scrollToMessage('${msg.reply_to.id}')">
        <div class="reply-sender">${escapeHtml(msg.reply_to.sender_name || '')}</div>
        <div class="reply-text">${escapeHtml(msg.reply_to.text || '')}</div>
      </div>
    `;
  }

  let contentHtml = '';
  
  if (msg.type === 'voice') {
    contentHtml = createVoiceMessageHtml(msg);
  } else if (msg.type === 'photo') {
    contentHtml = `
      <div class="message-media">
        <img src="${msg.file_url}" alt="Photo" onclick="openMediaViewer('${msg.file_url}', 'image')" />
      </div>
      ${msg.text ? `<div class="message-text">${formatMessageText(msg.text)}</div>` : ''}
    `;
  } else if (msg.type === 'video') {
    contentHtml = `
      <div class="message-media">
        <video src="${msg.file_url}" controls></video>
      </div>
      ${msg.text ? `<div class="message-text">${formatMessageText(msg.text)}</div>` : ''}
    `;
  } else if (msg.type === 'file') {
    contentHtml = `
      <div class="file-message" onclick="downloadFile('${msg.file_url}', '${escapeHtml(msg.file_name)}')">
        <div class="file-icon">
          <svg class="icon"><use href="#icon-file"/></svg>
        </div>
        <div class="file-info">
          <div class="file-name">${escapeHtml(msg.file_name)}</div>
          <div class="file-size">${formatFileSize(msg.file_size)}</div>
        </div>
      </div>
    `;
  } else {
    contentHtml = `<div class="message-text">${formatMessageText(msg.text)}</div>`;
  }

  const timeStr = new Date(msg.timestamp).toLocaleTimeString('ru-RU', {
    hour: '2-digit', minute: '2-digit'
  });

  const checkIcon = msg.read ? '#icon-check-double' : '#icon-check';
  const statusClass = msg.read ? 'read' : '';

  wrapper.innerHTML = `
    ${senderHtml}
    <div class="message-bubble">
      ${replyHtml}
      ${contentHtml}
      <div class="message-meta">
        <span class="message-time">${timeStr}</span>
        ${isOwn ? `<span class="message-status ${statusClass}"><svg><use href="${checkIcon}"/></svg></span>` : ''}
      </div>
    </div>
  `;

  wrapper.addEventListener('contextmenu', (e) => { e.preventDefault(); showMessageContextMenu(e, msg); });

  let pressTimer;
  wrapper.addEventListener('touchstart', (e) => {
    pressTimer = setTimeout(() => showMessageContextMenu(null, msg, wrapper), 500);
  }, { passive: true });
  wrapper.addEventListener('touchend', () => clearTimeout(pressTimer));
  wrapper.addEventListener('touchmove', () => clearTimeout(pressTimer));

  return wrapper;
}

function createVoiceMessageHtml(msg) {
  const duration = msg.duration || 0;
  const bars = 30;
  let barsHtml = '';
  for (let i = 0; i < bars; i++) {
    const height = Math.random() * 20 + 8;
    barsHtml += `<div class="bar" style="height:${height}px"></div>`;
  }
  
  return `
    <div class="voice-message" data-audio-url="${msg.file_url}" data-duration="${duration}">
      <button class="voice-play-btn" onclick="toggleVoicePlay(this)">
        <svg><use href="#icon-play"/></svg>
      </button>
      <div class="voice-waveform">${barsHtml}</div>
      <span class="voice-duration">${formatDuration(duration)}</span>
    </div>
  `;
}

function toggleVoicePlay(btn) {
  const voiceMsg = btn.closest('.voice-message');
  const audioUrl = voiceMsg.dataset.audioUrl;
  const icon = btn.querySelector('svg use');
  
  let audio = voiceMsg.querySelector('audio');
  if (!audio) {
    audio = document.createElement('audio');
    audio.src = audioUrl;
    voiceMsg.appendChild(audio);
    
    audio.addEventListener('ended', () => {
      icon.setAttribute('href', '#icon-play');
      btn.classList.remove('playing');
    });
    
    audio.addEventListener('timeupdate', () => {
      const progress = audio.currentTime / audio.duration;
      const bars = voiceMsg.querySelectorAll('.voice-waveform .bar');
      const playedCount = Math.floor(progress * bars.length);
      bars.forEach((bar, i) => {
        bar.classList.toggle('played', i < playedCount);
      });
    });
  }
  
  if (audio.paused) {
    document.querySelectorAll('.voice-message audio').forEach(a => {
      if (a !== audio) {
        a.pause();
        a.currentTime = 0;
        const otherBtn = a.closest('.voice-message').querySelector('.voice-play-btn');
        otherBtn.querySelector('svg use').setAttribute('href', '#icon-play');
      }
    });
    
    audio.play();
    icon.setAttribute('href', '#icon-pause');
    btn.classList.add('playing');
  } else {
    audio.pause();
    icon.setAttribute('href', '#icon-play');
    btn.classList.remove('playing');
  }
}

function formatMessageText(text) {
  if (!text) return '';
  let escaped = escapeHtml(text);
  escaped = escaped.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  escaped = escaped.replace(/(https?:\/\/[^\s]+)/g, '<a href="$1" target="_blank" style="color:var(--accent);text-decoration:underline">$1</a>');
  return escaped;
}

function handleNewMessage(message) {
  const chatId = message.chat_id;

  if (state.messages[chatId]) {
    if (state.messages[chatId].find(m => m.id === message.id)) return;
  }

  if (!state.messages[chatId]) state.messages[chatId] = [];
  state.messages[chatId].push(message);

  if (chatId === state.currentChatId) {
    const container = document.getElementById('messages-container');
    const emptyState = container.querySelector('[style*="flex-direction:column"]');
    if (emptyState && emptyState.querySelector('svg')) container.innerHTML = '';

    const isGroup = state.chats.find(c => c.id === chatId)?.type === 'group';
    container.appendChild(createMessageElement(message, isGroup));
    scrollToBottom();

    if (state.socket && message.sender !== state.currentUser?.username) {
      state.socket.emit('read_messages', { token: state.token, chat_id: chatId });
    }
  } else if (message.sender !== state.currentUser?.username) {
    showToast(`${message.sender_name}: ${message.text?.substring(0, 50) || 'Новое сообщение'}`, 'info');
  }

  updateChatInList(chatId, message);
}

function handleMessageDeleted(data) {
  const { chat_id, message_id, delete_for } = data;
  
  if (delete_for === 'all' || delete_for === state.currentUser?.username) {
    if (state.messages[chat_id]) {
      state.messages[chat_id] = state.messages[chat_id].filter(m => m.id !== message_id);
    }
    
    const el = document.querySelector(`[data-message-id="${message_id}"]`);
    if (el) {
      el.style.animation = 'fadeOutMsg 0.2s ease forwards';
      setTimeout(() => el.remove(), 200);
    }
  }
}

/* ════════════════════════════════════════
   SEND MESSAGE
════════════════════════════════════════ */

function handleInputChange() {
  const input = document.getElementById('message-input');
  const sendBtn = document.getElementById('send-btn');
  const voiceBtn = document.getElementById('voice-btn');

  input.style.height = 'auto';
  input.style.height = Math.min(input.scrollHeight, 150) + 'px';

  const hasText = input.value.trim().length > 0;
  sendBtn.classList.toggle('visible', hasText);
  voiceBtn.style.display = hasText ? 'none' : 'flex';

  if (state.socket && state.currentChatId && hasText) {
    state.socket.emit('typing', { token: state.token, chat_id: state.currentChatId, typing: true });
    clearTimeout(state.typingTimeout);
    state.typingTimeout = setTimeout(() => {
      if (state.socket) state.socket.emit('typing', { token: state.token, chat_id: state.currentChatId, typing: false });
    }, 2000);
  }
}

function handleKeyDown(e) {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
}

function sendMessage(type = 'text', fileData = null) {
  const input = document.getElementById('message-input');
  const text = input.value.trim();
  
  if (type === 'text' && !text) return;
  if (!state.currentChatId) return;

  const messageData = {
    token: state.token,
    chat_id: state.currentChatId,
    text: text,
    type: type,
    reply_to: state.replyTo ? { id: state.replyTo.id, sender_name: state.replyTo.sender_name, text: state.replyTo.text } : null
  };

  if (fileData) {
    Object.assign(messageData, fileData);
  }

  if (state.socket) {
    state.socket.emit('send_message', messageData);
  }

  input.value = '';
  input.style.height = 'auto';
  document.getElementById('send-btn').classList.remove('visible');
  document.getElementById('voice-btn').style.display = 'flex';
  cancelReply();
  closeEmojiPicker();
  closeAttachMenu();
}

/* ════════════════════════════════════════
   VOICE RECORDING
════════════════════════════════════════ */

async function startVoiceRecording() {
  if (state.isRecording) return;
  
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    state.mediaRecorder = new MediaRecorder(stream);
    state.audioChunks = [];
    
    state.mediaRecorder.ondataavailable = (e) => {
      state.audioChunks.push(e.data);
    };
    
    state.mediaRecorder.start();
    state.isRecording = true;
    state.recordingStartTime = Date.now();
    
    document.getElementById('voice-btn').classList.add('recording');
    document.getElementById('recording-overlay').classList.add('visible');
    
    state.recordingInterval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - state.recordingStartTime) / 1000);
      document.getElementById('recording-time').textContent = formatDuration(elapsed);
    }, 100);
    
  } catch (err) {
    showToast('Не удалось получить доступ к микрофону', 'error');
  }
}

function stopVoiceRecording() {
  if (!state.isRecording || !state.mediaRecorder) return;
  
  const minDuration = 500;
  const elapsed = Date.now() - state.recordingStartTime;
  
  if (elapsed < minDuration) {
    cancelVoiceRecording();
    return;
  }
  
  state.mediaRecorder.onstop = async () => {
    const audioBlob = new Blob(state.audioChunks, { type: 'audio/webm' });
    const duration = Math.floor((Date.now() - state.recordingStartTime) / 1000);
    
    try {
      const formData = new FormData();
      formData.append('file', audioBlob, 'voice.webm');
      formData.append('type', 'voice');
      formData.append('duration', duration);
      
      const res = await fetch(API_BASE + '/api/upload', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + state.token },
        body: formData
      });
      
      const data = await res.json();
      if (data.url) {
        sendMessage('voice', {
          file_url: data.url,
          file_name: 'voice.webm',
          duration: duration
        });
      }
    } catch (err) {
      showToast('Ошибка отправки голосового сообщения', 'error');
    }
    
    cleanupRecording();
  };
  
  state.mediaRecorder.stop();
  state.mediaRecorder.stream.getTracks().forEach(track => track.stop());
}

function cancelVoiceRecording() {
  if (state.mediaRecorder && state.isRecording) {
    state.mediaRecorder.stop();
    state.mediaRecorder.stream.getTracks().forEach(track => track.stop());
  }
  cleanupRecording();
}

function sendVoiceRecording() {
  stopVoiceRecording();
}

function cleanupRecording() {
  state.isRecording = false;
  state.mediaRecorder = null;
  state.audioChunks = [];
  state.recordingStartTime = null;
  clearInterval(state.recordingInterval);
  
  document.getElementById('voice-btn').classList.remove('recording');
  document.getElementById('recording-overlay').classList.remove('visible');
  document.getElementById('recording-time').textContent = '0:00';
}

/* ════════════════════════════════════════
   FILE UPLOADS
════════════════════════════════════════ */

function toggleAttachMenu(e) {
  e.stopPropagation();
  closeEmojiPicker();
  document.getElementById('attach-menu').classList.toggle('visible');
}

function closeAttachMenu() {
  document.getElementById('attach-menu').classList.remove('visible');
}

function attachPhoto() {
  closeAttachMenu();
  document.getElementById('photo-input').click();
}

function attachVideo() {
  closeAttachMenu();
  document.getElementById('video-input').click();
}

function attachFile() {
  closeAttachMenu();
  document.getElementById('file-input').click();
}

async function handlePhotoUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  
  await uploadAndSendFile(file, 'photo');
  e.target.value = '';
}

async function handleVideoUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  
  await uploadAndSendFile(file, 'video');
  e.target.value = '';
}

async function handleFileUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  
  await uploadAndSendFile(file, 'file');
  e.target.value = '';
}

async function uploadAndSendFile(file, type) {
  showToast('Загрузка файла...', 'info');
  
  try {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('type', type);
    
    const res = await fetch(API_BASE + '/api/upload', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + state.token },
      body: formData
    });
    
    const data = await res.json();
    if (data.url) {
      sendMessage(type, {
        file_url: data.url,
        file_name: file.name,
        file_size: file.size
      });
      showToast('Файл отправлен!', 'success');
    } else {
      throw new Error('Upload failed');
    }
  } catch (err) {
    showToast('Ошибка загрузки файла', 'error');
  }
}

function downloadFile(url, filename) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
}

/* ════════════════════════════════════════
   TYPING
════════════════════════════════════════ */

let typingTimers = {};

function handleTypingEvent(data) {
  if (data.chat_id !== state.currentChatId) return;
  if (data.username === state.currentUser?.username) return;

  const indicator = document.getElementById('typing-indicator');
  const textEl = document.getElementById('typing-text');

  if (data.typing) {
    typingTimers[data.username] = { name: data.display_name };
    clearTimeout(typingTimers[data.username + '_t']);
    typingTimers[data.username + '_t'] = setTimeout(() => {
      delete typingTimers[data.username];
      delete typingTimers[data.username + '_t'];
      updateTypingUI();
    }, 3000);
  } else {
    delete typingTimers[data.username];
    clearTimeout(typingTimers[data.username + '_t']);
    delete typingTimers[data.username + '_t'];
  }
  updateTypingUI();
}

function updateTypingUI() {
  const indicator = document.getElementById('typing-indicator');
  const textEl = document.getElementById('typing-text');
  const names = Object.entries(typingTimers)
    .filter(([k]) => !k.endsWith('_t'))
    .map(([, v]) => v.name);

  if (names.length > 0) {
    textEl.textContent = names.join(', ') + (names.length > 1 ? ' печатают...' : ' печатает...');
    indicator.classList.add('visible');
  } else {
    indicator.classList.remove('visible');
  }
}

function markMessagesRead(chatId) {
  if (chatId !== state.currentChatId) return;
  document.querySelectorAll('.message-wrapper.outgoing .message-status').forEach(el => {
    el.innerHTML = '<svg><use href="#icon-check-double"/></svg>';
    el.classList.add('read');
  });
}

/* ════════════════════════════════════════
   SEARCH
════════════════════════════════════════ */

function handleSearch(query) {
  const resultsEl = document.getElementById('search-results');

  if (!query || query.length < 1) {
    resultsEl.classList.remove('visible');
    return;
  }

  clearTimeout(state.searchTimeout);
  state.searchTimeout = setTimeout(async () => {
    try {
      const results = await apiRequest(`/api/users/search?q=${encodeURIComponent(query)}`);
      renderSearchResults(results, resultsEl);
    } catch (err) {
      console.error('Search error:', err);
    }
  }, 250);
}

function renderSearchResults(results, container) {
  container.innerHTML = '';

  if (results.length === 0) {
    container.innerHTML = '<div style="padding:24px;text-align:center;color:var(--text-muted);font-size:14px">Никого не найдено</div>';
    container.classList.add('visible');
    return;
  }

  results.forEach(user => {
    const item = document.createElement('div');
    item.className = 'search-result-item';
    item.innerHTML = `
      <div class="avatar" style="background:${user.avatar_color};width:46px;height:46px;font-size:18px;">
        ${getInitials(user.display_name)}
        ${user.online ? '<div class="online-dot" style="width:12px;height:12px;border-width:2px"></div>' : ''}
      </div>
      <div class="search-result-info">
        <div class="search-result-name">${escapeHtml(user.display_name)}</div>
        <div class="search-result-username">@${escapeHtml(user.username)}</div>
      </div>
    `;
    item.addEventListener('click', () => startDM(user));
    container.appendChild(item);
  });

  container.classList.add('visible');
}

async function startDM(user) {
  document.getElementById('search-results').classList.remove('visible');
  document.getElementById('search-input').value = '';

  try {
    const chat = await apiRequest(`/api/chats/dm/${user.username}`, 'POST');

    if (!state.chats.find(c => c.id === chat.id)) {
      state.chats.unshift(chat);
      renderChatList();
    }

    openChat(chat);
  } catch (err) {
    showToast('Ошибка: ' + err.message, 'error');
  }
}

/* ════════════════════════════════════════
   NEW CHAT MODAL
════════════════════════════════════════ */

function openNewChatModal() {
  document.getElementById('new-chat-search').value = '';
  document.getElementById('new-chat-results').innerHTML = '';
  openModal('new-chat-modal');
  setTimeout(() => document.getElementById('new-chat-search').focus(), 100);
}

async function searchForNewChat(query) {
  const container = document.getElementById('new-chat-results');
  if (!query || query.length < 1) { container.innerHTML = ''; return; }

  try {
    const results = await apiRequest(`/api/users/search?q=${encodeURIComponent(query)}`);
    container.innerHTML = '';

    if (results.length === 0) {
      container.innerHTML = '<div style="padding:24px;text-align:center;color:var(--text-muted)">Никого не найдено</div>';
      return;
    }

    results.forEach(user => {
      const item = document.createElement('div');
      item.className = 'search-result-item';
      item.style.borderRadius = '12px';
      item.innerHTML = `
        <div class="avatar" style="background:${user.avatar_color};width:48px;height:48px;font-size:18px;">
          ${getInitials(user.display_name)}
          ${user.online ? '<div class="online-dot" style="width:12px;height:12px;border-width:2px"></div>' : ''}
        </div>
        <div class="search-result-info">
          <div class="search-result-name">${escapeHtml(user.display_name)}</div>
          <div class="search-result-username">@${escapeHtml(user.username)}${user.bio ? ' · ' + escapeHtml(user.bio) : ''}</div>
        </div>
      `;
      item.addEventListener('click', () => { closeModal('new-chat-modal'); startDM(user); });
      container.appendChild(item);
    });
  } catch (err) {
    console.error(err);
  }
}

/* ════════════════════════════════════════
   CREATE GROUP
════════════════════════════════════════ */

function openCreateGroup() {
  closeDrawer();
  state.groupSelectedMembers = [];
  document.getElementById('group-name-input').value = '';
  document.getElementById('group-member-search').value = '';
  document.getElementById('group-member-results').innerHTML = '';
  updateGroupMemberChips();
  openModal('create-group-modal');
}

async function searchGroupMembers(query) {
  const container = document.getElementById('group-member-results');
  if (!query || query.length < 1) { container.innerHTML = ''; return; }

  try {
    const results = await apiRequest(`/api/users/search?q=${encodeURIComponent(query)}`);
    container.innerHTML = '';

    results.forEach(user => {
      const isSelected = state.groupSelectedMembers.some(m => m.username === user.username);
      const item = document.createElement('div');
      item.className = `member-item ${isSelected ? 'selected' : ''}`;
      item.innerHTML = `
        <div class="avatar" style="background:${user.avatar_color};width:40px;height:40px;font-size:15px;">${getInitials(user.display_name)}</div>
        <div style="flex:1">
          <div style="font-weight:600;font-size:14px;">${escapeHtml(user.display_name)}</div>
          <div style="font-size:12px;color:var(--text-secondary)">@${escapeHtml(user.username)}</div>
        </div>
        <div class="member-check">${isSelected ? '<svg class="icon icon-sm"><use href="#icon-check"/></svg>' : ''}</div>
      `;
      item.addEventListener('click', () => toggleGroupMember(user, item));
      container.appendChild(item);
    });
  } catch (err) { console.error(err); }
}

function toggleGroupMember(user, el) {
  const idx = state.groupSelectedMembers.findIndex(m => m.username === user.username);
  if (idx === -1) {
    state.groupSelectedMembers.push(user);
    el.classList.add('selected');
    el.querySelector('.member-check').innerHTML = '<svg class="icon icon-sm"><use href="#icon-check"/></svg>';
  } else {
    state.groupSelectedMembers.splice(idx, 1);
    el.classList.remove('selected');
    el.querySelector('.member-check').innerHTML = '';
  }
  updateGroupMemberChips();
}

function updateGroupMemberChips() {
  const container = document.getElementById('selected-members-chips');
  container.innerHTML = '';
  state.groupSelectedMembers.forEach(user => {
    const chip = document.createElement('div');
    chip.className = 'user-chip';
    chip.innerHTML = `
      <div class="chip-avatar" style="background:${user.avatar_color}">${getInitials(user.display_name)}</div>
      ${escapeHtml(user.display_name)}
      <button class="chip-remove" onclick="removeGroupMember('${user.username}')">
        <svg class="icon icon-sm"><use href="#icon-x"/></svg>
      </button>
    `;
    container.appendChild(chip);
  });
}

function removeGroupMember(username) {
  state.groupSelectedMembers = state.groupSelectedMembers.filter(m => m.username !== username);
  updateGroupMemberChips();
}

function createGroup() {
  const name = document.getElementById('group-name-input').value.trim();
  if (!name) { showToast('Введите название группы', 'error'); return; }
  if (state.groupSelectedMembers.length === 0) { showToast('Добавьте участников', 'error'); return; }

  if (state.socket) {
    state.socket.emit('create_group', {
      token: state.token,
      name,
      members: state.groupSelectedMembers.map(m => m.username)
    });
    closeModal('create-group-modal');
    showToast('Группа «' + name + '» создана!', 'success');
  } else {
    showToast('Нет подключения к серверу', 'error');
  }
}

/* ════════════════════════════════════════
   PROFILE
════════════════════════════════════════ */

function openMyProfile() {
  closeDrawer();
  const u = state.currentUser;
  if (!u) return;

  document.getElementById('profile-modal-avatar').textContent = getInitials(u.display_name);
  document.getElementById('profile-modal-avatar').style.background = u.avatar_color || 'linear-gradient(135deg, #5eb5f7, #3a8fd4)';
  document.getElementById('profile-modal-name').textContent = u.display_name;
  document.getElementById('profile-modal-username').textContent = '@' + u.username;
  document.getElementById('edit-display-name').value = u.display_name;
  document.getElementById('edit-bio').value = u.bio || '';
  document.getElementById('edit-phone').value = u.phone || '';
  openModal('profile-modal');
}

async function saveProfile() {
  const display_name = document.getElementById('edit-display-name').value.trim();
  const bio = document.getElementById('edit-bio').value.trim();
  const phone = document.getElementById('edit-phone').value.trim();

  try {
    const updated = await apiRequest('/api/profile', 'PUT', { display_name, bio, phone });
    state.currentUser = updated;
    updateDrawerInfo();
    closeModal('profile-modal');
    showToast('Профиль обновлён!', 'success');
  } catch (err) {
    showToast('Ошибка: ' + err.message, 'error');
  }
}

function openChatProfile() {
  const chat = state.chats.find(c => c.id === state.currentChatId);
  if (!chat) return;

  const panel = document.getElementById('profile-panel');
  const bg = document.getElementById('profile-header-bg');
  const avatar = document.getElementById('profile-panel-avatar');
  const nameEl = document.getElementById('profile-panel-name');
  const usernameEl = document.getElementById('profile-panel-username');
  const itemsEl = document.getElementById('profile-panel-items');

  bg.style.background = `linear-gradient(135deg, ${chat.avatar_color || '#5eb5f7'}, ${darkenColor(chat.avatar_color || '#5eb5f7')})`;
  avatar.textContent = getInitials(chat.name);
  avatar.style.background = 'rgba(255,255,255,0.15)';
  nameEl.textContent = chat.name;

  if (chat.type === 'dm') {
    usernameEl.textContent = '@' + chat.username;
    itemsEl.innerHTML = `
      <div class="profile-info-item">
        <span class="info-icon"><svg class="icon"><use href="#icon-info"/></svg></span>
        <div class="info-content">
          <div class="info-label">Статус</div>
          <div class="info-value">${chat.online ? 'В сети' : 'Не в сети'}</div>
        </div>
      </div>
      <div class="profile-info-item" onclick="copyToClipboard('@${chat.username}');showToast('Скопировано!','success')">
        <span class="info-icon"><svg class="icon"><use href="#icon-at-sign"/></svg></span>
        <div class="info-content">
          <div class="info-label">Имя пользователя</div>
          <div class="info-value">@${escapeHtml(chat.username)}</div>
        </div>
      </div>
    `;
  } else {
    usernameEl.textContent = `${chat.members?.length || 0} участников`;
    const membersHtml = (chat.members || []).map(m => {
      return `<div style="display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--border)">
        <div class="avatar" style="width:36px;height:36px;font-size:14px;">${getInitials(m)}</div>
        <div style="font-size:14px">${escapeHtml(m)}</div>
      </div>`;
    }).join('');
    itemsEl.innerHTML = `
      <div class="profile-info-item" style="flex-direction:column;align-items:stretch;gap:0">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
          <span class="info-icon"><svg class="icon"><use href="#icon-users"/></svg></span>
          <span class="info-label" style="margin:0">Участники</span>
        </div>
        ${membersHtml}
      </div>
    `;
  }

  panel.classList.add('visible');
}

function closeProfilePanel() {
  document.getElementById('profile-panel').classList.remove('visible');
}

function openSettings() { 
  closeDrawer(); 
  openModal('settings-modal');
}

function showContacts() { closeDrawer(); openNewChatModal(); }
function openSavedMessages() { closeDrawer(); showToast('Избранное будет добавлено позже', 'info'); }
function openHelp() { closeDrawer(); showToast('Центр помощи будет добавлен позже', 'info'); }
function openAbout() { closeDrawer(); showToast('Telegram Clone v1.0 — учебный проект', 'info'); }
function toggleTheme() { showToast('Смена темы будет добавлена позже', 'info'); }
function startCall(type) { showToast('Звонки будут добавлены позже', 'info'); }

/* ════════════════════════════════════════
   ONLINE STATUS
════════════════════════════════════════ */

function updateUserOnlineStatus(username, isOnline) {
  state.chats.forEach(chat => {
    if (chat.type === 'dm' && chat.username === username) chat.online = isOnline;
  });

  document.querySelectorAll('.chat-item').forEach(item => {
    const chat = state.chats.find(c => c.id === item.dataset.chatId);
    if (chat && chat.type === 'dm' && chat.username === username) {
      const avatar = item.querySelector('.avatar');
      const dot = avatar.querySelector('.online-dot');
      if (isOnline && !dot) {
        const d = document.createElement('div');
        d.className = 'online-dot';
        avatar.appendChild(d);
      } else if (!isOnline && dot) {
        dot.remove();
      }
    }
  });

  if (state.currentChatId) {
    const chat = state.chats.find(c => c.id === state.currentChatId);
    if (chat && chat.type === 'dm' && chat.username === username) {
      updateChatStatus(chat);
      const headerAvatar = document.getElementById('chat-avatar');
      const dot = headerAvatar.querySelector('.online-dot');
      if (isOnline && !dot) {
        const d = document.createElement('div');
        d.className = 'online-dot';
        headerAvatar.appendChild(d);
      } else if (!isOnline && dot) {
        dot.remove();
      }
    }
  }
}

/* ════════════════════════════════════════
   CONTEXT MENU
════════════════════════════════════════ */

function showMessageContextMenu(e, msg, el) {
  state.contextTarget = msg;
  const menu = document.getElementById('context-menu');
  const isOwn = msg.sender === state.currentUser?.username;

  menu.innerHTML = `
    <div class="context-item" onclick="ctxReply()">
      <span class="ctx-icon"><svg class="icon icon-sm"><use href="#icon-reply"/></svg></span>
      Ответить
    </div>
    <div class="context-item" onclick="ctxCopy()">
      <span class="ctx-icon"><svg class="icon icon-sm"><use href="#icon-copy"/></svg></span>
      Копировать
    </div>
    <div class="context-item" onclick="ctxForward()">
      <span class="ctx-icon"><svg class="icon icon-sm"><use href="#icon-forward"/></svg></span>
      Переслать
    </div>
    <div class="context-item danger" onclick="openDeleteDialog()">
      <span class="ctx-icon"><svg class="icon icon-sm"><use href="#icon-trash"/></svg></span>
      Удалить
    </div>
  `;

  if (e) {
    menu.style.left = Math.min(e.clientX, window.innerWidth - 220) + 'px';
    menu.style.top = Math.min(e.clientY, window.innerHeight - 200) + 'px';
  } else if (el) {
    const rect = el.getBoundingClientRect();
    menu.style.left = Math.min(rect.left + 20, window.innerWidth - 220) + 'px';
    menu.style.top = Math.min(rect.top, window.innerHeight - 200) + 'px';
  }

  menu.classList.add('visible');
}

function closeContextMenu() { document.getElementById('context-menu').classList.remove('visible'); }

function ctxReply() { 
  closeContextMenu(); 
  if (state.contextTarget) setReplyTo(state.contextTarget); 
}

function ctxCopy() {
  closeContextMenu();
  if (state.contextTarget && state.contextTarget.text) { 
    copyToClipboard(state.contextTarget.text); 
    showToast('Скопировано!', 'success'); 
  }
}

function ctxForward() {
  closeContextMenu();
  showToast('Пересылка будет добавлена позже', 'info');
}

function openDeleteDialog() {
  closeContextMenu();
  state.deleteMessageTarget = state.contextTarget;
  
  const isOwn = state.deleteMessageTarget?.sender === state.currentUser?.username;
  const deleteForAllOption = document.getElementById('delete-for-all-option');
  deleteForAllOption.style.display = isOwn ? 'flex' : 'none';
  
  document.querySelector('input[name="delete-type"][value="me"]').checked = true;
  
  openModal('delete-modal');
}

function confirmDeleteMessage() {
  if (!state.deleteMessageTarget || !state.currentChatId) {
    closeModal('delete-modal');
    return;
  }
  
  const deleteType = document.querySelector('input[name="delete-type"]:checked').value;
  
  if (state.socket) {
    state.socket.emit('delete_message', {
      token: state.token,
      chat_id: state.currentChatId,
      message_id: state.deleteMessageTarget.id,
      delete_for: deleteType
    });
  }
  
  closeModal('delete-modal');
  state.deleteMessageTarget = null;
}

/* ════════════════════════════════════════
   REPLY
════════════════════════════════════════ */

function setReplyTo(msg) {
  state.replyTo = msg;
  document.getElementById('reply-sender').textContent = msg.sender_name;
  document.getElementById('reply-text-preview').textContent = msg.text?.substring(0, 100) || 'Медиа';
  document.getElementById('reply-bar').classList.add('visible');
  document.getElementById('message-input').focus();
}

function cancelReply() {
  state.replyTo = null;
  document.getElementById('reply-bar').classList.remove('visible');
}

function scrollToMessage(msgId) {
  const el = document.querySelector(`[data-message-id="${msgId}"]`);
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.style.background = 'rgba(94,181,247,0.15)';
    setTimeout(() => { el.style.background = ''; }, 2000);
  }
}

/* ════════════════════════════════════════
   EMOJI
════════════════════════════════════════ */

function toggleEmojiPicker(e) {
  e.stopPropagation();
  closeAttachMenu();
  document.getElementById('emoji-picker').classList.toggle('visible');
}

function closeEmojiPicker() { document.getElementById('emoji-picker').classList.remove('visible'); }

function insertEmoji(emoji) {
  const input = document.getElementById('message-input');
  const start = input.selectionStart;
  const end = input.selectionEnd;
  input.value = input.value.substring(0, start) + emoji + input.value.substring(end);
  input.selectionStart = input.selectionEnd = start + emoji.length;
  input.focus();
  handleInputChange();
}

/* ════════════════════════════════════════
   DRAWER / MODALS
════════════════════════════════════════ */

function openDrawer() {
  document.getElementById('sidebar-drawer').classList.add('open');
  document.getElementById('drawer-overlay').classList.add('visible');
}

function closeDrawer() {
  document.getElementById('sidebar-drawer').classList.remove('open');
  document.getElementById('drawer-overlay').classList.remove('visible');
}

function openModal(id) { document.getElementById(id).classList.add('visible'); }
function closeModal(id) { document.getElementById(id).classList.remove('visible'); }

/* ════════════════════════════════════════
   MOBILE
════════════════════════════════════════ */

function goBackToList(e) {
  e.stopPropagation();
  if (state.isMobile) {
    document.getElementById('sidebar').classList.remove('hidden-mobile');
    document.getElementById('chat-area').classList.remove('visible-mobile');
    document.getElementById('back-btn').style.display = 'none';
  }
}

/* ════════════════════════════════════════
   CHAT HEADER MENU
════════════════════════════════════════ */

function openChatMenu(e) {
  e.stopPropagation();
  const menu = document.getElementById('context-menu');

  menu.innerHTML = `
    <div class="context-item" onclick="openChatProfile();closeContextMenu()">
      <span class="ctx-icon"><svg class="icon icon-sm"><use href="#icon-user"/></svg></span>
      Профиль
    </div>
    <div class="context-item" onclick="closeContextMenu();showToast('Поиск будет добавлен','info')">
      <span class="ctx-icon"><svg class="icon icon-sm"><use href="#icon-search"/></svg></span>
      Поиск
    </div>
    <div class="context-item" onclick="closeContextMenu();showToast('Уведомления','info')">
      <span class="ctx-icon"><svg class="icon icon-sm"><use href="#icon-bell"/></svg></span>
      Уведомления
    </div>
    <div class="context-item danger" onclick="closeContextMenu();showToast('Очистка чата','info')">
      <span class="ctx-icon"><svg class="icon icon-sm"><use href="#icon-trash"/></svg></span>
      Очистить чат
    </div>
  `;

  const rect = e.currentTarget.getBoundingClientRect();
  menu.style.left = (rect.right - 210) + 'px';
  menu.style.top = (rect.bottom + 8) + 'px';
  menu.classList.add('visible');
}

/* ════════════════════════════════════════
   TOASTS
════════════════════════════════════════ */

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;

  const icons = { 
    success: '#icon-check', 
    error: '#icon-x', 
    info: '#icon-info' 
  };
  
  toast.innerHTML = `
    <span class="toast-icon"><svg class="icon"><use href="${icons[type] || icons.info}"/></svg></span>
    <span style="flex:1;min-width:0;word-break:break-word">${escapeHtml(message)}</span>
  `;

  container.appendChild(toast);
  setTimeout(() => {
    toast.style.animation = 'toastOut 0.3s ease forwards';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

/* ════════════════════════════════════════
   UTILITIES
════════════════════════════════════════ */

function scrollToBottom() {
  const c = document.getElementById('messages-container');
  requestAnimationFrame(() => { c.scrollTop = c.scrollHeight; });
}

function getInitials(name) {
  if (!name) return '?';
  const p = name.trim().split(/\s+/);
  if (p.length >= 2) return (p[0][0] + p[1][0]).toUpperCase();
  return name[0].toUpperCase();
}

function formatTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const now = new Date();
  const diff = now - d;
  const day = 86400000;

  if (diff < day && d.getDate() === now.getDate()) {
    return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  } else if (diff < 7 * day) {
    return d.toLocaleDateString('ru-RU', { weekday: 'short' });
  }
  return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
}

function formatDuration(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function formatFileSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return bytes + ' Б';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' КБ';
  return (bytes / (1024 * 1024)).toFixed(1) + ' МБ';
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

function copyToClipboard(text) {
  navigator.clipboard.writeText(text).catch(() => {
    const el = document.createElement('textarea');
    el.value = text;
    document.body.appendChild(el);
    el.select();
    document.execCommand('copy');
    el.remove();
  });
}

function darkenColor(hex) {
  if (!hex || !hex.startsWith('#')) return '#3a8fd4';
  const num = parseInt(hex.replace('#',''), 16);
  const r = Math.max(0, (num >> 16) - 40);
  const g = Math.max(0, ((num >> 8) & 0xff) - 40);
  const b = Math.max(0, (num & 0xff) - 40);
  return '#' + [r,g,b].map(v => v.toString(16).padStart(2,'0')).join('');
}
