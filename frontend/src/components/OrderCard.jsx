import { ArrowDownLeft, ArrowUpRight, Clock3, MapPin } from 'lucide-react';
import StatusBadge from './StatusBadge.jsx';
import { formatDate, formatRupiah, paymentMethodLabels } from '../utils/formatters.js';

export default function OrderCard({ order, user, courier, route, payment, selected, onSelect, actions }) {
  return (
    <article className={`order-card ${selected ? 'selected' : ''}`} onClick={onSelect}>
      <div className="order-card-top">
        <div><div className="order-ref">{`CG-${String(order.order_id).padStart(5, '0')}`}</div><div className="order-time"><Clock3 size={13} /> {formatDate(order.created_at)}</div></div>
        <StatusBadge status={order.order_status} />
      </div>
      <div className="order-item-name">{order.item_description}</div>
      <div className="order-route-address">
        <span><ArrowUpRight size={14} /> {order.pickup_address}</span>
        <span><ArrowDownLeft size={14} /> {order.destination_address}</span>
      </div>
      <div className="order-card-bottom">
        <span><MapPin size={14} /> {route?.distance_km?.toFixed(2) || '0.00'} km</span>
        <span>{formatRupiah(payment?.delivery_fee)}</span>
        {user && <span>{user.full_name}</span>}
        {courier && <span>Kurir: {courier.full_name}</span>}
        {payment && <span>{paymentMethodLabels[payment.payment_method]}</span>}
      </div>
      {actions && <div className="order-actions" onClick={(event) => event.stopPropagation()}>{actions}</div>}
    </article>
  );
}
