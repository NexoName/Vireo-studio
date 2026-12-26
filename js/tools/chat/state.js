export const TOOL_ID = 'chat';
export const MAX_MESSAGES = 12;
export const MAX_MESSAGE_TEXT = 280;
export const MAX_CONTACT = 44;
export const MAX_STATUS = 44;
export const MAX_TIME = 12;

export const CHAT_THEMES = Object.freeze([
  { id: 'night', label: 'Midnight chat' },
  { id: 'daylight', label: 'Daylight chat' },
  { id: 'sage', label: 'Sage chat' },
  { id: 'lilac', label: 'Lilac chat' },
]);

const DEFAULT_MESSAGES = Object.freeze([
  { id: 'msg_1', sender: 'them', text: 'did you see the new studio drop?', time: '9:41 PM' },
  { id: 'msg_2', sender: 'me', text: 'the one with the fake chat maker?', time: '9:42 PM' },
  { id: 'msg_3', sender: 'them', text: 'yes 😭 it looks so real', time: '9:42 PM' },
  { id: 'msg_4', sender: 'me', text: 'sending you a screenshot now', time: '9:43 PM' },
]);

export const DEFAULT_STATE = Object.freeze({
  contactName: 'Sam',
  contactStatus: 'online',
  theme: 'night',
  typing: false,
  wallpaperId: null,
  wallpaperName: '',
  credit: false,
  messages: DEFAULT_MESSAGES.map((message) => ({ ...message })),
});

export function getChatTheme(id) {
  return CHAT_THEMES.find((theme) => theme.id === id) ?? CHAT_THEMES[0];
}

export function nextMessageId(messages = []) {
  const ids = new Set((Array.isArray(messages) ? messages : []).map((message) => message?.id).filter(Boolean));
  let max = 0;
  for (const id of ids) {
    const match = /^msg_(\d+)$/.exec(id);
    if (match) max = Math.max(max, Number(match[1]));
  }
  let candidate = max + 1;
  while (ids.has(`msg_${candidate}`)) candidate += 1;
  return `msg_${candidate}`;
}

export function createMessage(sender = 'them', overrides = {}) {
  return {
    id: overrides.id,
    sender: sender === 'me' ? 'me' : 'them',
    text: typeof overrides.text === 'string' ? overrides.text : '',
    time: typeof overrides.time === 'string' ? overrides.time : '',
  };
}

function validId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{1,48}$/.test(id);
}

/** Return a new messages list with one message moved up or down. IDs never change. */
export function moveMessage(messages, index, direction) {
  const list = Array.isArray(messages) ? messages.map((message) => ({ ...message })) : [];
  const target = index + (direction < 0 ? -1 : direction > 0 ? 1 : 0);
  if (index < 0 || index >= list.length || target < 0 || target >= list.length || target === index) return list;
  const [moved] = list.splice(index, 1);
  list.splice(target, 0, moved);
  return list;
}

export function addMessage(messages, { sender = 'them', text = '', time = '' } = {}) {
  const list = Array.isArray(messages) ? messages.map((message) => ({ ...message })) : [];
  if (list.length >= MAX_MESSAGES) return list;
  list.push({
    id: nextMessageId(list),
    sender: sender === 'me' ? 'me' : 'them',
    text: String(text).slice(0, MAX_MESSAGE_TEXT),
    time: String(time).slice(0, MAX_TIME),
  });
  return list;
}

export function removeMessage(messages, index) {
  const list = Array.isArray(messages) ? messages.map((message) => ({ ...message })) : [];
  if (list.length <= 1 || index < 0 || index >= list.length) return list;
  list.splice(index, 1);
  return list;
}

export function updateMessage(messages, index, patch = {}) {
  const list = Array.isArray(messages) ? messages.map((message) => ({ ...message })) : [];
  if (index < 0 || index >= list.length) return list;
  const current = list[index];
  list[index] = {
    ...current,
    sender: patch.sender === 'me' || patch.sender === 'them' ? patch.sender : current.sender,
    text: typeof patch.text === 'string' ? patch.text.slice(0, MAX_MESSAGE_TEXT) : current.text,
    time: typeof patch.time === 'string' ? patch.time.slice(0, MAX_TIME) : current.time,
  };
  return list;
}

export function normalizeChatState(raw, defaults = DEFAULT_STATE) {
  const base = defaults ?? DEFAULT_STATE;
  const next = {
    contactName: typeof base.contactName === 'string' ? base.contactName.slice(0, MAX_CONTACT) : DEFAULT_STATE.contactName,
    contactStatus: typeof base.contactStatus === 'string' ? base.contactStatus.slice(0, MAX_STATUS) : DEFAULT_STATE.contactStatus,
    theme: CHAT_THEMES.some((theme) => theme.id === base.theme) ? base.theme : DEFAULT_STATE.theme,
    typing: Boolean(base.typing),
    wallpaperId: typeof base.wallpaperId === 'string' && base.wallpaperId ? base.wallpaperId.slice(0, 80) : null,
    wallpaperName: typeof base.wallpaperName === 'string' ? base.wallpaperName.slice(0, 120) : '',
    credit: Boolean(base.credit),
    messages: [],
  };

  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : base;
  if (typeof source.contactName === 'string') next.contactName = source.contactName.slice(0, MAX_CONTACT);
  if (typeof source.contactStatus === 'string') next.contactStatus = source.contactStatus.slice(0, MAX_STATUS);
  if (CHAT_THEMES.some((theme) => theme.id === source.theme)) next.theme = source.theme;
  if (typeof source.typing === 'boolean') next.typing = source.typing;
  if (source.wallpaperId === null) {
    next.wallpaperId = null;
    next.wallpaperName = '';
  } else if (typeof source.wallpaperId === 'string' && source.wallpaperId) {
    next.wallpaperId = source.wallpaperId.slice(0, 80);
    if (typeof source.wallpaperName === 'string') next.wallpaperName = source.wallpaperName.slice(0, 120);
  }
  if (typeof source.credit === 'boolean') next.credit = source.credit;

  const rawMessages = Array.isArray(source.messages) ? source.messages.slice(0, MAX_MESSAGES) : [];
  const used = new Set();
  const pending = [];
  for (const item of rawMessages) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const id = validId(item.id) && !used.has(item.id) ? item.id : null;
    if (id) used.add(id);
    pending.push({ item, id });
  }
  const usedForNew = new Set(used);
  let counter = 1;
  const allocate = () => {
    while (usedForNew.has(`msg_${counter}`)) counter += 1;
    const id = `msg_${counter}`;
    usedForNew.add(id);
    counter += 1;
    return id;
  };
  next.messages = pending.map(({ item, id }) => ({
    id: id ?? allocate(),
    sender: item.sender === 'me' ? 'me' : 'them',
    text: typeof item.text === 'string' ? item.text.slice(0, MAX_MESSAGE_TEXT) : '',
    time: typeof item.time === 'string' ? item.time.slice(0, MAX_TIME) : '',
  }));

  if (next.messages.length === 0) {
    next.messages = (Array.isArray(base.messages) ? base.messages : DEFAULT_MESSAGES).map((message, index) => ({
      id: validId(message.id) ? message.id : `msg_${index + 1}`,
      sender: message.sender === 'me' ? 'me' : 'them',
      text: String(message.text ?? '').slice(0, MAX_MESSAGE_TEXT),
      time: String(message.time ?? '').slice(0, MAX_TIME),
    }));
  }
  return next;
}

export function validateChatState(state) {
  const normalized = normalizeChatState(state);
  const issues = [];
  if (!normalized.contactName.trim()) issues.push({ field: 'contactName', message: 'Add a contact name for the chat header.' });
  if (normalized.messages.length === 0) issues.push({ field: 'messages', message: 'Add at least one message.' });
  if (normalized.messages.length > 0 && normalized.messages.every((message) => !message.text.trim())) {
    issues.push({ field: 'messages', message: 'Add text to at least one message.' });
  }
  return { ok: issues.length === 0, issues, state: normalized };
}

export function buildChatTranscript(state) {
  const normalized = normalizeChatState(state);
  const lines = [`Chat with ${normalized.contactName || 'Contact'}`];
  for (const message of normalized.messages) {
    lines.push(`${message.sender === 'me' ? 'Me' : normalized.contactName || 'Them'}: ${message.text}`);
  }
  if (normalized.credit) lines.push('', 'Made with Vireo Studio');
  return lines.join('\n');
}
