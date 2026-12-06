import { useCallback, useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, X } from 'lucide-react';
import { apiRequest } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';

export default function OrderChatModal({ order, onClose }) {
  const { user } = useAuth();
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef(null);

  const loadMessages = useCallback(async () => {
    try {
      const data = await apiRequest(`/orders/${order.id}/messages`);
      setMessages(data.messages || []);
      setError('');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [order.id]);

  useEffect(() => {
    loadMessages();
    const timer = window.setInterval(loadMessages, 3500);
    return () => window.clearInterval(timer);
  }, [loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const sendMessage = async (event) => {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setSending(true);
    setError('');
    try {
      const { message } = await apiRequest(`/orders/${order.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ message_text: trimmed })
      });
      setMessages((prev) => [...prev, message]);
      setText('');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSending(false);
    }
  };

  const partnerLabel = user.role === 'courier'
    ? `Pelanggan: ${order.customer_name || 'Customer'}`
    : `Kurir: ${order.courier_name || 'Menunggu kurir'}`;

  return (
    <div className="chat-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="chat-modal-card" onClick={(event) => event.stopPropagation()}>
        <div className="chat-modal-header">
          <div className="chat-modal-title">
            <MessageSquare size={18} />
            <div>
              <strong>Chat Pesanan {order.order_code}</strong>
              <small>{partnerLabel}</small>
            </div>
          </div>
          <button type="button" className="button-secondary compact" onClick={onClose} aria-label="Tutup chat">
            <X size={16} />
          </button>
        </div>

        <div className="chat-modal-body">
          {loading && <p className="chat-empty">Memuat percakapan…</p>}
          {!loading && messages.length === 0 && (
            <p className="chat-empty">Belum ada pesan. Kirim pesan untuk berkoordinasi titik jemput atau pengantaran.</p>
          )}
          {messages.map((msg) => {
            const isMine = Number(msg.sender_id) === Number(user.id);
            return (
              <div key={msg.id} className={`chat-bubble-row ${isMine ? 'mine' : 'theirs'}`}>
                <div className={`chat-bubble ${isMine ? 'mine' : 'theirs'}`}>
                  <span className="chat-sender">{isMine ? 'Anda' : msg.sender_name}</span>
                  <p>{msg.message_text}</p>
                  <time>{new Date(msg.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</time>
                </div>
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>

        {error && <div className="notice error" style={{ margin: '0 14px 8px' }}>{error}</div>}

        <form className="chat-modal-form" onSubmit={sendMessage}>
          <input
            type="text"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={order.status === 'cancelled' ? 'Pesanan dibatalkan' : 'Tulis pesan…'}
            maxLength={1000}
            disabled={sending || order.status === 'cancelled'}
          />
          <button
            type="submit"
            className="button-primary compact"
            disabled={sending || !text.trim() || order.status === 'cancelled'}
          >
            <Send size={15} /> Kirim
          </button>
        </form>
      </div>
    </div>
  );
}