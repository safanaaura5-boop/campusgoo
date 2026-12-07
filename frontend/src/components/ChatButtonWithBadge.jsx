import { useEffect, useState } from 'react';
import { MessageSquare } from 'lucide-react';
import { getUnreadChatCount, subscribeChatReadUpdates } from '../utils/notifications.js';
import './ChatButtonWithBadge.css';

export default function ChatButtonWithBadge({
  order,
  currentUserId,
  onClick,
  label = 'Chat',
  className = 'button-secondary compact'
}) {
  const [unreadCount, setUnreadCount] = useState(() => getUnreadChatCount(currentUserId, order));

  useEffect(() => {
    setUnreadCount(getUnreadChatCount(currentUserId, order));
  }, [currentUserId, order, order?.id, order?.other_messages_count, order?.last_message_id]);

  useEffect(() => {
    return subscribeChatReadUpdates(() => {
      setUnreadCount(getUnreadChatCount(currentUserId, order));
    });
  }, [currentUserId, order]);

  const hasUnread = unreadCount > 0;

  return (
    <button
      type="button"
      className={`${className} chat-badge-btn ${hasUnread ? 'has-unread' : ''}`}
      onClick={onClick}
      aria-label={hasUnread ? `${label} (${unreadCount} pesan baru belum dibaca)` : label}
      title={order?.last_message_text ? `Pesan terakhir: ${order.last_message_text}` : 'Buka obrolan pesanan'}
    >
      <MessageSquare size={14} />
      <span>{label}</span>
      {hasUnread && (
        <>
          <span className="chat-unread-pill">{unreadCount > 9 ? '9+' : unreadCount}</span>
          <span className="chat-unread-dot" aria-hidden="true" />
        </>
      )}
    </button>
  );
}