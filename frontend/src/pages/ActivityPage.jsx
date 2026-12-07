import { useCallback, useEffect, useState } from 'react';
import { ClipboardList, Image as ImageIcon, MapPin, MessageSquare, PackageCheck, RefreshCw, Star, XCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import MapViewer from '../components/MapViewer.jsx';
import OrderChatModal from '../components/OrderChatModal.jsx';
import RatingModal from '../components/RatingModal.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { formatRupiah, paymentMethodLabels } from '../utils/formatters.js';

export default function ActivityPage() {
  const { user } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [ratingOrder, setRatingOrder] = useState(null);
  const [chatOrder, setChatOrder] = useState(null);
  const [cancelingId, setCancelingId] = useState(null);
  const [message, setMessage] = useState('');

  const refresh = useCallback(async (background = false) => {
    if (background) setRefreshing(true);
    try {
      const { orders: result } = await apiRequest('/orders');
      setOrders(result);
      setError('');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    let timer;
    const poll = async () => {
      try {
        const { orders: result } = await apiRequest('/orders');
        if (active) {
          setOrders(result);
          setError('');
        }
      } catch (requestError) {
        if (active) setError(requestError.message);
      } finally {
        if (active) {
          setLoading(false);
          timer = window.setTimeout(poll, 5000);
        }
      }
    };
    poll();
    return () => { active = false; window.clearTimeout(timer); };
  }, []);

  const submitRating = async ({ score, review }) => {
    try {
      await apiRequest('/ratings', {
        method: 'POST',
        body: JSON.stringify({ order_id: ratingOrder.id, score, comment: review })
      });
      setRatingOrder(null);
      setMessage('Terima kasih, ulasan Anda sudah tersimpan.');
      await refresh(true);
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const cancelOrder = async (order) => {
    setCancelingId(order.id);
    setError('');
    setMessage('');
    try {
      const result = await apiRequest(`/orders/${order.id}/cancel`, { method: 'PATCH' });
      setMessage(result.message);
      await refresh(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setCancelingId(null);
    }
  };

  const isCustomer = user.role === 'customer';
  return (
    <div className="page-stack">
      <div className="page-title-row">
        <div><span className="eyebrow">{isCustomer ? 'Area pelanggan' : 'Area kurir'}</span><h1>{isCustomer ? 'Pesanan saya' : 'Aktivitas pengantaran'}</h1><p>Status diperbarui otomatis dari server setiap beberapa detik.</p></div>
        <div className="activity-header-actions">
          <button type="button" className="button-secondary" onClick={() => refresh(true)} disabled={refreshing}><RefreshCw size={15} />{refreshing ? 'Memuat…' : 'Perbarui'}</button>
          {isCustomer && <Link className="button-primary" to="/customer/order">Buat pesanan</Link>}
        </div>
      </div>
      {error && <div className="notice error" role="alert">{error}</div>}
      {message && <div className="notice" role="status">{message}</div>}
      {loading ? <div className="panel app-loading">Memuat pesanan…</div> : orders.length
        ? <section className="activity-list">{orders.map((order) => {
          const route = order.route_geometry
            ? { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: order.route_geometry, properties: { order_code: order.order_code } }] }
            : null;
          const canRate = isCustomer && ['completed', 'delivered'].includes(order.status) && !order.has_rating;
          return (
            <article className="panel activity-card" key={order.id}>
              <div className="activity-card-head">
                <div><span className="activity-code">{order.order_code}</span><small>{new Date(order.created_at).toLocaleString('id-ID')}</small></div>
                <StatusBadge status={order.status} />
              </div>
              <h2>{order.item_description}</h2>
              <div className="activity-route"><span><MapPin size={15} />{order.pickup_address}</span><span><MapPin size={15} />{order.dropoff_address}</span></div>
              <div className="activity-meta">
                <span><PackageCheck size={15} />{order.courier_name ? `Kurir: ${order.courier_name}` : `Mitra: ${order.service_name || 'Menunggu kurir'}`}</span>
                <strong>{formatRupiah(order.total_price)}</strong>
              </div>
              <div className="activity-payment">
                <span>Pembayaran: <StatusBadge status={(order.payment_status || 'pending').toUpperCase()} kind="payment" /></span>
                <small>{paymentMethodLabels[String(order.payment_method || '').toUpperCase()] || 'Metode belum dipilih'}</small>
                {order.distance_km != null && <small>{Number(order.distance_km).toFixed(2)} km · ±{Math.ceil(Number(order.duration_seconds || 0) / 60)} menit</small>}
              </div>
              {order.delivery_proof_url && (
                <div className="payment-instructions" style={{ marginTop: '8px' }}>
                  <strong><ImageIcon size={14} style={{ verticalAlign: 'middle', marginRight: '4px' }} />Bukti barang sudah diantar</strong>
                  <a href={order.delivery_proof_url} target="_blank" rel="noreferrer">
                    <img className="payment-proof-preview" src={order.delivery_proof_url} alt={`Bukti pengantaran ${order.order_code}`} />
                  </a>
                  <a className="payment-proof-link" href={order.delivery_proof_url} target="_blank" rel="noreferrer">Buka ukuran penuh</a>
                </div>
              )}
              {route && <MapViewer
                pickup={{ lat: Number(order.pickup_lat), lng: Number(order.pickup_lng) }}
                destination={{ lat: Number(order.dropoff_lat), lng: Number(order.dropoff_lng) }}
                routes={route}
                className="activity-map"
              />}
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px' }}>
                {order.courier_id && (
                  <button type="button" className="button-secondary compact" onClick={() => setChatOrder(order)}>
                    <MessageSquare size={15} /> {isCustomer ? 'Chat Kurir' : 'Chat Pelanggan'}
                  </button>
                )}
                {isCustomer && order.status === 'pending' && (
                  <button
                    type="button"
                    className="button-danger compact cancel-order-button"
                    disabled={cancelingId === order.id}
                    onClick={() => cancelOrder(order)}
                  >
                    <XCircle size={15} />{cancelingId === order.id ? 'Membatalkan…' : 'Batalkan Pesanan'}
                  </button>
                )}
                {canRate && (
                  <button type="button" className="button-secondary compact" onClick={() => setRatingOrder(order)}>
                    <Star size={15} /> Beri rating kurir
                  </button>
                )}
              </div>
            </article>
          );
        })}</section>
        : <div className="panel empty-note"><ClipboardList size={23} /><strong>Belum ada aktivitas</strong><span>Pesanan yang terkait dengan akun ini akan tampil di sini.</span>{isCustomer && <Link className="button-primary" to="/customer/order">Pesan kurir</Link>}</div>}
      {ratingOrder && <RatingModal order={{ order_id: ratingOrder.id }} courierName={ratingOrder.courier_name || 'kurir'} onClose={() => setRatingOrder(null)} onSubmit={submitRating} />}
      {chatOrder && <OrderChatModal order={chatOrder} onClose={() => setChatOrder(null)} />}
    </div>
  );
}