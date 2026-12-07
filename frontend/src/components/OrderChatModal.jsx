import { useCallback, useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, X } from 'lucide-react';
import { apiRequest } from '../api.js';
import { markOrderChatRead } from '../utils/notifications.js';

export default function OrderChatModal({ order, currentUserId, onClose }) {
  const [messages, setMessages] = useState([]);
  const [resolvedUserId, setResolvedUserId] = useState(currentUserId || null);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef(null);

  useEffect(() => {
    if (currentUserId) {
      setResolvedUserId(currentUserId);
      return;
    }
    apiRequest('/auth/me')
      .then((res) => {
        if (res.user?.id) setResolvedUserId(res.user.id);
      })
      .catch(() => {});
  }, [currentUserId]);

  const fetchMessages = useCallback(async (silent = false) => {
    if (!order?.id) return;
    if (!silent) setLoading(true);
    try {
      const res = await apiRequest(`/orders/${order.id}/messages`);
      const fetched = res.messages || [];
      setMessages(fetched);
      setError('');

      if (resolvedUserId) {
        const otherCount = fetched.filter((m) => Number(m.sender_id) !== Number(resolvedUserId)).length;
        markOrderChatRead(
          resolvedUserId,
          order.id,
          Math.max(otherCount, Number(order.other_messages_count || 0))
        );
      }
    } catch (requestError) {
      if (!silent) setError(requestError.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [order?.id, order?.other_messages_count, resolvedUserId]);

  useEffect(() => {
    if (resolvedUserId && order?.id) {
      markOrderChatRead(resolvedUserId, order.id, Number(order.other_messages_count || 0));
    }
  }, [resolvedUserId, order?.id, order?.other_messages_count]);

  useEffect(() => {
    fetchMessages(false);
    const interval = setInterval(() => fetchMessages(true), 3000);
    return () => clearInterval(interval);
  }, [fetchMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (event) => {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setSending(true);
    setError('');
    try {
      const res = await apiRequest(`/orders/${order.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ message_text: trimmed })
      });
      if (res.message) {
        setMessages((prev) => [...prev, res.message]);
      }
      setText('');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSending(false);
    }
  };

  if (!order) return null;

  const isCancelled = String(order.status || '').toLowerCase() === 'cancelled';

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
        zIndex: 1200
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '480px',
          backgroundColor: '#ffffff',
          borderRadius: '16px',
          boxShadow: '0 20px 45px rgba(15, 23, 42, 0.25)',
          display: 'flex',
          flexDirection: 'column',
          maxHeight: '85vh',
          overflow: 'hidden'
        }}
        onClick={(event) => event.stopPropagation()}
      >
        <div
          style={{
            padding: '14px 16px',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '10px',
            backgroundColor: '#f8fafc'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <MessageSquare size={18} color="#0f766e" />
            <div>
              <strong style={{ display: 'block', fontSize: '0.96rem', color: '#0f172a' }}>
                Obrolan Pesanan {order.order_code}
              </strong>
              <small style={{ color: '#64748b' }}>
                {order.courier_name ? `Kurir: ${order.courier_name}` : 'Menunggu kurir'} · {order.customer_name || 'Pelanggan'}
              </small>
            </div>
          </div>
          <button type="button" className="button-secondary compact" onClick={onClose} aria-label="Tutup obrolan">
            <X size={16} />
          </button>
        </div>

        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '14px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            backgroundColor: '#f1f5f9',
            minHeight: '260px'
          }}
        >
          {loading ? (
            <div style={{ textAlign: 'center', color: '#64748b', padding: '24px 0' }}>Memuat riwayat pesan…</div>
          ) : messages.length === 0 ? (
            <div style={{ textAlign: 'center', color: '#64748b', padding: '28px 12px', fontSize: '0.88rem' }}>
              Belum ada pesan pada pesanan ini. Mulai kirim pesan untuk koordinasi penjemputan atau pengantaran.
            </div>
          ) : (
            messages.map((msg) => {
              const isMine = resolvedUserId && Number(msg.sender_id) === Number(resolvedUserId);
              return (
                <div
                  key={msg.id}
                  style={{
                    alignSelf: isMine ? 'flex-end' : 'flex-start',
                    maxWidth: '80%',
                    backgroundColor: isMine ? '#0f766e' : '#ffffff',
                    color: isMine ? '#ffffff' : '#0f172a',
                    border: isMine ? 'none' : '1px solid #e2e8f0',
                    borderRadius: '12px',
                    padding: '9px 12px',
                    boxShadow: '0 1px 2px rgba(15, 23, 42, 0.06)'
                  }}
                >
                  <div style={{ fontSize: '0.73rem', opacity: 0.82, marginBottom: '3px', fontWeight: 600 }}>
                    {isMine ? 'Anda' : `${msg.sender_name} (${msg.sender_role})`}
                  </div>
                  <div style={{ fontSize: '0.9rem', lineHeight: 1.4, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                    {msg.message_text}
                  </div>
                  <div style={{ fontSize: '0.68rem', opacity: 0.72, textAlign: 'right', marginTop: '4px' }}>
                    {msg.created_at ? new Date(msg.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : ''}
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        {error && (
          <div style={{ padding: '8px 14px', backgroundColor: '#fee2e2', color: '#991b1b', fontSize: '0.82rem' }}>
            {error}
          </div>
        )}

        <form
          onSubmit={handleSend}
          style={{
            padding: '10px 12px',
            borderTop: '1px solid #e2e8f0',
            display: 'flex',
            gap: '8px',
            backgroundColor: '#ffffff'
          }}
        >
          <input
            type="text"
            value={text}
            disabled={isCancelled || sending}
            onChange={(event) => setText(event.target.value)}
            placeholder={isCancelled ? 'Pesanan dibatalkan' : 'Tulis pesan untuk koordinasi…'}
            style={{
              flex: 1,
              border: '1px solid #cbd5e1',
              borderRadius: '10px',
              padding: '9px 12px',
              fontSize: '0.9rem'
            }}
          />
          <button
            type="submit"
            className="button-primary compact"
            disabled={isCancelled || sending || !text.trim()}
          >
            <Send size={14} /> Kirim
          </button>
        </form>
      </div>
    </div>
  );
}