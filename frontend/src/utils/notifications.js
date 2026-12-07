const SOUND_PREF_KEY = 'campusgo_sound_notifications_enabled';
const CHAT_READ_EVENT = 'campusgo:chat-read-updated';

let sharedAudioCtx = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export function unlockAudioContext() {
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
}

export function isSoundEnabled() {
  try {
    const saved = localStorage.getItem(SOUND_PREF_KEY);
    return saved === null ? true : saved === 'true';
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled) {
  try {
    localStorage.setItem(SOUND_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // Abaikan jika storage dibatasi
  }
  if (enabled) unlockAudioContext();
}

export function playNewOrderChime() {
  if (!isSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  const now = ctx.currentTime;
  const notes = [
    { freq: 659.25, start: now, duration: 0.16, peak: 0.24 },
    { freq: 880.0, start: now + 0.14, duration: 0.28, peak: 0.28 }
  ];

  for (const note of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(note.freq, note.start);

    gain.gain.setValueAtTime(0.0001, note.start);
    gain.gain.exponentialRampToValueAtTime(note.peak, note.start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, note.start + note.duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(note.start);
    osc.stop(note.start + note.duration + 0.02);
  }
}

export function playChatMessagePop() {
  if (!isSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(520, now);
  osc.frequency.exponentialRampToValueAtTime(780, now + 0.09);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.18, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + 0.16);
}

function seenStorageKey(userId, orderId) {
  return `campusgo_chat_seen_${userId}_${orderId}`;
}

export function getSeenOtherMessagesCount(userId, orderId) {
  if (!userId || !orderId) return 0;
  try {
    const raw = localStorage.getItem(seenStorageKey(userId, orderId));
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function getUnreadChatCount(userId, order) {
  if (!userId || !order) return 0;
  const totalFromOther = Number(order.other_messages_count || 0);
  const seenCount = getSeenOtherMessagesCount(userId, order.id);
  return Math.max(0, totalFromOther - seenCount);
}

export function markOrderChatRead(userId, orderId, otherMessagesCount) {
  if (!userId || !orderId) return;
  const safeCount = Math.max(0, Number(otherMessagesCount || 0));
  const currentSeen = getSeenOtherMessagesCount(userId, orderId);
  if (safeCount > currentSeen) {
    try {
      localStorage.setItem(seenStorageKey(userId, orderId), String(safeCount));
    } catch {
      // Abaikan jika storage dibatasi
    }
    window.dispatchEvent(new CustomEvent(CHAT_READ_EVENT, { detail: { userId, orderId, count: safeCount } }));
  }
}

export function subscribeChatReadUpdates(callback) {
  window.addEventListener(CHAT_READ_EVENT, callback);
  return () => window.removeEventListener(CHAT_READ_EVENT, callback);
}