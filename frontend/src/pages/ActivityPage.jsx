import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bike,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  Navigation,
  Package,
  RefreshCw,
  Star,
  XCircle
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../api.js';
import ChatButtonWithBadge from '../components/ChatButtonWithBadge.jsx';
import MapViewer from '../components/MapViewer.jsx';
import OrderChatModal from '../components/OrderChatModal.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { formatRupiah } from '../utils/formatters.js';
import { getUnreadChatCount, playChatMessagePop, unlockAudioContext } from '../utils/notifications.js';

function renderStars(score) {
  const rounded = Math.max(0, Math.min(5, Math.round(Number(score || 0))));
  return `${'★'.repeat(rounded)}${'☆'.repeat(5 - rounded)}`;
}

export default function ActivityPage() {
  const [currentUserId, setCurrentUserId] = useState(null);
  const [orders, setOrders] = useState([]);
  const [zones, setZones] = useState(null);
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [chatOrder, setChatOrder] = useState(null);

  const [ratingScores, setRatingScores] = useState({});
  const [ratingComments, setRatingComments] = useState({});
  const [submittingRatingId, setSubmittingRatingId] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const prevUnreadMapRef = useRef(new Map());

  useEffect(() => {
    const handleFirstGesture = () => unlockAudioContext();
    window.addEventListener('pointerdown', handleFirstGesture, { once: true });
    return () => window.removeEventListener('pointerdown', handleFirstGesture);
  }, []);

  const loadOrders = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [meRes, ordersRes, zonesRes] = await Promise.all([
        apiRequest('/auth/me').catch(() => ({ user: null })),
        apiRequest('/orders'),
        apiRequest('/spatial/zones').catch(() => ({ zones: null }))
      ]);
      if (meRes.user?.id) setCurrentUserId(meRes.user.id);
      const list = ordersRes.orders || [];
      setOrders(list);
      setZones(zonesRes.zones || null);
      if (list.length > 0) {
        setSelectedOrderId((prev) => prev || list[0].id);
      }
      if (!silent) setError('');
    } catch (requestError) {
      if (!silent) setError(requestError.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOrders(false);
    const interval = setInterval(() => loadOrders(true), 5000);
    return () => clearInterval(interval);
  }, [loadOrders]);

  useEffect(() => {
    if (!currentUserId || !orders.length) return;
    let hasNewReply = false;
    const nextMap = new Map();

    for (const item of orders) {
      const unread = getUnreadChatCount(currentUserId, item);
      nextMap.set(item.id, unread);
      const prevUnread = prevUnreadMapRef.current.get(item.id) ?? 0;
      const isModalOpenForOrder = chatOrder && Number(chatOrder.id) === Number(item.id);
      if (unread > prevUnread && !isModalOpenForOrder) {
        hasNewReply = true;
      }
    }

    prevUnreadMapRef.current = nextMap;
    if (hasNewReply) {
      playChatMessagePop();
    }
  }, [orders, currentUserId, chatOrder]);

  const selectedOrder = useMemo(
    () => orders.find((item) => Number(item.id) === Number(selectedOrderId)) || orders[0] || null,
    [orders, selectedOrderId]
  );

  const mapCouriers = useMemo(() => {
    if (!selectedOrder || selectedOrder.courier_lat == null || selectedOrder.courier_lng == null) return [];
    return [{
      courier_id: selectedOrder.courier_id || 'courier',
      full_name: selectedOrder.courier_name ? `Kurir: ${selectedOrder.courier_name}` : 'Posisi Kurir',
      current_location: {
        lat: Number(selectedOrder.courier_lat),
        lng: Number(selectedOrder.courier_lng)
      },
      vehicle_type: selectedOrder.courier_vehicle_type || 'MOTORCYCLE',
      marker_type: 'courier'
    }];
  }, [selectedOrder]);

  const mapRoutes = useMemo(() => ({
    type: 'FeatureCollection',
    features: selectedOrder?.route_geometry
      ? [{ type: 'Feature', geometry: selectedOrder.route_geometry, properties: {} }]
      : []
  }), [selectedOrder]);

  const handleCancelOrder = async (orderId) => {
    if (cancellingId) return;
    setCancellingId(orderId);
    setError('');
    try {
      const res = await apiRequest(`/orders/${orderId}/cancel`, { method: 'PATCH' });
      setMessage(res.message || 'Pesanan dibatalkan.');
      await loadOrders(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setCancellingId(null);
    }
  };

  const handleRateOrder = async (event, orderId) => {
    event.preventDefault();
    const score = Number(ratingScores[orderId] || 5);
    const comment = String(ratingComments[orderId] || '').trim();
    setSubmittingRatingId(orderId);
    setError('');
    try {
      const res = await apiRequest('/ratings', {
        method: 'POST',
        body: JSON.stringify({ order_id: orderId, score, comment })
      });
      setMessage(res.message || 'Terima kasih atas ulasan Anda.');
      await loadOrders(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmittingRatingId(null);
    }
  };

  if (loading) return <div className="app-loading">Memuat aktivitas & pelacakan pesanan…</div>;

  return (
    <div className="page-stack">
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Pelacakan & Riwayat Pesanan</span>
          <h1>Aktivitas pesanan saya</h1>
          <p>Pantau posisi kurir secara langsung di peta, kirim pesan koordinasi, dan beri ulasan setelah pesanan tiba.</p>
        </div>
        <div className="activity-header-actions" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="button-secondary compact" onClick={() => loadOrders(false)}>
            <RefreshCw size={14} /> Segarkan
          </button>
          <Link className="button-primary" to="/customer">Buat Pesanan Baru</Link>
        </div>
      </div>

      {error && <div className="notice error" role="alert">{error}</div>}
      {message && <div className="notice" role="status">{message}</div>}

      {orders.length === 0 ? (
        <section className="panel">
          <div className="empty-note">
            Anda belum memiliki pesanan. <Link to="/customer">Buat pesanan pertama Anda sekarang.</Link>
          </div>
        </section>
      ) : (
        <div className="courier-columns">
          <section className="panel">
            <div className="section-heading">
              <span className="section-icon"><Package size={20} /></span>
              <div>
                <h2>Daftar pesanan ({orders.length})</h2>
                <p>Klik kartu pesanan untuk menampilkan rute dan posisi kurir di peta.</p>
              </div>
            </div>

            <div className="nearby-order-list">
              {orders.map((order) => {
                const statusLower = String(order.status || '').toLowerCase();
                const isSelected = selectedOrder && Number(selectedOrder.id) === Number(order.id);
                const canRate = ['delivered', 'completed'].includes(statusLower) && !Boolean(order.has_rating);

                return (
                  <article
                    key={order.id}
                    className={`nearby-order-card ${isSelected ? 'selected' : ''}`}
                    onClick={() => setSelectedOrderId(order.id)}
                    style={{ cursor: 'pointer' }}
                  >
                    <div className="activity-card-head">
                      <div>
                        <strong>{order.order_code}</strong>
                        {order.service_name && (
                          <small style={{ display: 'block', color: '#0f766e', fontWeight: 600 }}>
                            Mitra: {order.service_name}
                          </small>
                        )}
                      </div>
                      <StatusBadge status={order.status} />
                    </div>

                    <p style={{ margin: '6px 0', fontSize: '0.9rem' }}>
                      <strong>Barang:</strong> {order.item_description}
                    </p>
                    <small style={{ display: 'block', color: '#475569' }}>
                      <MapPin size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                      <strong>Jemput:</strong> {order.pickup_address}
                    </small>
                    <small style={{ display: 'block', color: '#475569' }}>
                      <Navigation size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                      <strong>Tujuan:</strong> {order.dropoff_address}
                    </small>

                    {order.courier_name && (
                      <small style={{ display: 'block', color: '#1e293b', marginTop: '4px' }}>
                        <Bike size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                        Kurir: <strong>{order.courier_name}</strong>
                        {order.courier_phone ? ` (${order.courier_phone})` : ''}
                      </small>
                    )}

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px', flexWrap: 'wrap', gap: '8px' }}>
                      <div>
                        <strong style={{ color: '#15803d' }}>{formatRupiah(order.total_amount)}</strong>
                        <small style={{ color: '#64748b', marginLeft: '6px' }}>
                          ({Number(order.distance_km || 0).toFixed(2)} km · {String(order.payment_status || '').toUpperCase()})
                        </small>
                      </div>

                      <div
                        style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}
                        onClick={(event) => event.stopPropagation()}
                      >
                        <ChatButtonWithBadge
                          order={order}
                          currentUserId={currentUserId}
                          onClick={() => {
                            unlockAudioContext();
                            setChatOrder(order);
                          }}
                        />

                        {order.payment_proof_url && (
                          <a href={order.payment_proof_url} target="_blank" rel="noreferrer" className="button-secondary compact">
                            <ExternalLink size={13} /> Bukti Bayar
                          </a>
                        )}

                        {order.delivery_proof_url && (
                          <a href={order.delivery_proof_url} target="_blank" rel="noreferrer" className="button-secondary compact">
                            <CheckCircle2 size={13} /> Bukti Tiba
                          </a>
                        )}

                        {statusLower === 'pending' && (
                          <button
                            type="button"
                            className="button-secondary compact"
                            disabled={cancellingId === order.id}
                            onClick={() => handleCancelOrder(order.id)}
                          >
                            <XCircle size={13} /> {cancellingId === order.id ? 'Membatalkan…' : 'Batalkan'}
                          </button>
                        )}
                      </div>
                    </div>

                    {Boolean(order.has_rating) && (
                      <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px dashed #cbd5e1', fontSize: '0.84rem' }}>
                        <span style={{ color: '#d97706', fontWeight: 700 }}>
                          Ulasan Anda: {renderStars(order.rating_score)} ({order.rating_score}/5)
                        </span>
                        {Boolean(order.rating_review) && (
                          <p style={{ margin: '2px 0 0', color: '#334155' }}>“{order.rating_review}”</p>
                        )}
                      </div>
                    )}

                    {canRate && (
                      <form
                        onSubmit={(event) => handleRateOrder(event, order.id)}
                        onClick={(event) => event.stopPropagation()}
                        className="payment-instructions"
                        style={{ marginTop: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}
                      >
                        <strong style={{ fontSize: '0.85rem' }}>
                          <Star size={14} style={{ verticalAlign: 'middle', marginRight: '4px', color: '#f59e0b' }} />
                          Beri Rating & Ulasan untuk Kurir / Mitra
                        </strong>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                          <select
                            value={ratingScores[order.id] || 5}
                            onChange={(event) => setRatingScores((prev) => ({ ...prev, [order.id]: Number(event.target.value) }))}
                          >
                            <option value={5}>★★★★★ (5 - Sangat Baik)</option>
                            <option value={4}>★★★★☆ (4 - Baik)</option>
                            <option value={3}>★★★☆☆ (3 - Cukup)</option>
                            <option value={2}>★★☆☆☆ (2 - Kurang)</option>
                            <option value={1}>★☆☆☆☆ (1 - Buruk)</option>
                          </select>
                          <input
                            type="text"
                            style={{ flex: '1 1 180px' }}
                            value={ratingComments[order.id] || ''}
                            onChange={(event) => setRatingComments((prev) => ({ ...prev, [order.id]: event.target.value }))}
                            placeholder="Tulis komentar pengalaman pengantaran…"
                          />
                          <button
                            type="submit"
                            className="button-primary compact"
                            disabled={submittingRatingId === order.id}
                          >
                            {submittingRatingId === order.id ? 'Mengirim…' : 'Kirim Ulasan'}
                          </button>
                        </div>
                      </form>
                    )}
                  </article>
                );
              })}
            </div>
          </section>

          <section className="panel">
            <div className="section-heading">
              <span className="section-icon"><Navigation size={20} /></span>
              <div>
                <h2>Peta pelacakan {selectedOrder?.order_code || ''}</h2>
                <p>Posisi kurir dan rute pengantaran diperbarui otomatis setiap 5 detik.</p>
              </div>
            </div>

            {selectedOrder && (
              <div style={{ marginBottom: '10px', fontSize: '0.86rem', color: '#334155' }}>
                <Clock size={13} style={{ verticalAlign: 'middle', marginRight: '5px' }} />
                Estimasi durasi perjalanan: <strong>±{Math.max(1, Math.ceil(Number(selectedOrder.duration_seconds || 180) / 60))} menit</strong>
              </div>
            )}

            <MapViewer
              center={
                selectedOrder?.courier_lat != null && selectedOrder?.courier_lng != null
                  ? { lat: Number(selectedOrder.courier_lat), lng: Number(selectedOrder.courier_lng) }
                  : selectedOrder?.pickup_lat != null && selectedOrder?.pickup_lng != null
                    ? { lat: Number(selectedOrder.pickup_lat), lng: Number(selectedOrder.pickup_lng) }
                    : { lat: -2.0705, lng: 106.0772 }
              }
              pickup={
                selectedOrder?.pickup_lat != null && selectedOrder?.pickup_lng != null
                  ? { lat: Number(selectedOrder.pickup_lat), lng: Number(selectedOrder.pickup_lng) }
                  : null
              }
              destination={
                selectedOrder?.dropoff_lat != null && selectedOrder?.dropoff_lng != null
                  ? { lat: Number(selectedOrder.dropoff_lat), lng: Number(selectedOrder.dropoff_lng) }
                  : null
              }
              couriers={mapCouriers}
              routes={mapRoutes}
              zones={zones}
              className="courier-map"
            />
          </section>
        </div>
      )}

      {chatOrder && (
        <OrderChatModal
          order={chatOrder}
          currentUserId={currentUserId}
          onClose={() => {
            setChatOrder(null);
            loadOrders(true);
          }}
        />
      )}
    </div>
  );
}