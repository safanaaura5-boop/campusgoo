import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Bike,
  CheckCircle2,
  Crosshair,
  DollarSign,
  ExternalLink,
  History,
  MapPin,
  Navigation,
  Package,
  Phone,
  Power,
  RefreshCw,
  ShieldCheck,
  Star,
  Store,
  Upload,
  Volume2,
  VolumeX
} from 'lucide-react';
import { apiRequest } from '../api.js';
import ChatButtonWithBadge from '../components/ChatButtonWithBadge.jsx';
import MapViewer from '../components/MapViewer.jsx';
import OrderChatModal from '../components/OrderChatModal.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { formatRupiah } from '../utils/formatters.js';
import {
  getUnreadChatCount,
  isSoundEnabled,
  playChatMessagePop,
  playNewOrderChime,
  setSoundEnabled,
  unlockAudioContext
} from '../utils/notifications.js';

function formatDistanceLabel(meters) {
  if (meters == null || !Number.isFinite(Number(meters))) return '—';
  const value = Number(meters);
  if (value < 1000) return `${Math.round(value)} m`;
  return `${(value / 1000).toFixed(2)} km`;
}

function renderStars(score) {
  const rounded = Math.max(0, Math.min(5, Math.round(Number(score || 0))));
  return `${'★'.repeat(rounded)}${'☆'.repeat(5 - rounded)}`;
}

export default function CourierDashboardPage() {
  const [currentUserId, setCurrentUserId] = useState(null);
  const [courier, setCourier] = useState(null);
  const [orders, setOrders] = useState([]);
  const [nearbyOrders, setNearbyOrders] = useState([]);
  const [ratings, setRatings] = useState([]);
  const [zones, setZones] = useState(null);

  const [activeTab, setActiveTab] = useState('operations');
  const [radiusKm, setRadiusKm] = useState(10);
  const [selectedNearbyOrderId, setSelectedNearbyOrderId] = useState(null);
  const [mapClickMode, setMapClickMode] = useState('courier_location');

  const [deliveryProofFiles, setDeliveryProofFiles] = useState({});
  const [chatOrder, setChatOrder] = useState(null);

  const [partnerService, setPartnerService] = useState(null);
  const [serviceName, setServiceName] = useState('');
  const [serviceArea, setServiceArea] = useState('');
  const [serviceDescription, setServiceDescription] = useState('');
  const [serviceLat, setServiceLat] = useState(-2.0705);
  const [serviceLng, setServiceLng] = useState(106.0772);
  const [savingPartner, setSavingPartner] = useState(false);

  const [soundActive, setSoundActive] = useState(() => isSoundEnabled());
  const [newOrderAlert, setNewOrderAlert] = useState(null);

  const knownNearbyIdsRef = useRef(null);
  const prevUnreadMapRef = useRef(new Map());

  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const handleFirstGesture = () => unlockAudioContext();
    window.addEventListener('pointerdown', handleFirstGesture, { once: true });
    return () => window.removeEventListener('pointerdown', handleFirstGesture);
  }, []);

  const loadDashboardData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [meRes, courierRes, ordersRes, nearbyRes, ratingsRes, partnerRes, zonesRes] = await Promise.all([
        apiRequest('/auth/me').catch(() => ({ user: null })),
        apiRequest('/couriers/me'),
        apiRequest('/orders'),
        apiRequest(`/couriers/orders/nearby?radius_km=${radiusKm}`),
        apiRequest('/couriers/ratings').catch(() => ({ ratings: [] })),
        apiRequest('/partner/services/me').catch(() => ({ service: null })),
        apiRequest('/spatial/zones').catch(() => ({ zones: null }))
      ]);

      if (meRes.user?.id) setCurrentUserId(meRes.user.id);
      setCourier(courierRes.courier || null);
      setOrders(ordersRes.orders || []);
      setNearbyOrders(nearbyRes.orders || []);
      setRatings(ratingsRes.ratings || []);
      setZones(zonesRes.zones || null);

      if (partnerRes.service && !silent) {
        setPartnerService(partnerRes.service);
        setServiceName(partnerRes.service.service_name || '');
        setServiceArea(partnerRes.service.service_area || '');
        setServiceDescription(partnerRes.service.description || '');
        if (partnerRes.service.location_lat != null) setServiceLat(Number(partnerRes.service.location_lat));
        if (partnerRes.service.location_lng != null) setServiceLng(Number(partnerRes.service.location_lng));
      } else if (partnerRes.service) {
        setPartnerService(partnerRes.service);
      }
      if (!silent) setError('');
    } catch (requestError) {
      if (!silent) setError(requestError.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [radiusKm]);

  useEffect(() => {
    loadDashboardData(false);
    const interval = setInterval(() => loadDashboardData(true), 5000);
    return () => clearInterval(interval);
  }, [loadDashboardData]);

  useEffect(() => {
    if (!Array.isArray(nearbyOrders)) return;
    const currentIds = new Set(nearbyOrders.map((item) => item.id));

    if (knownNearbyIdsRef.current === null) {
      knownNearbyIdsRef.current = currentIds;
      return;
    }

    const freshlyArrived = nearbyOrders.filter((item) => !knownNearbyIdsRef.current.has(item.id));
    knownNearbyIdsRef.current = currentIds;

    if (freshlyArrived.length > 0) {
      playNewOrderChime();
      const latest = freshlyArrived[0];
      setNewOrderAlert(
        freshlyArrived.length === 1
          ? `Pesanan baru ${latest.order_code} masuk di radius Anda (${latest.pickup_address})!`
          : `${freshlyArrived.length} pesanan baru masuk ke radius pencarian Anda!`
      );
    }
  }, [nearbyOrders]);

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

  const activeOrders = useMemo(
    () => orders.filter((item) => ['accepted', 'assigned', 'picked_up'].includes(String(item.status || '').toLowerCase())),
    [orders]
  );

  const historyOrders = useMemo(
    () => orders.filter((item) => ['delivered', 'completed', 'cancelled'].includes(String(item.status || '').toLowerCase())),
    [orders]
  );

  const focusedOrder = useMemo(() => {
    if (activeOrders[0]) return activeOrders[0];
    if (selectedNearbyOrderId) {
      return nearbyOrders.find((item) => Number(item.id) === Number(selectedNearbyOrderId)) || nearbyOrders[0] || null;
    }
    return nearbyOrders[0] || null;
  }, [activeOrders, nearbyOrders, selectedNearbyOrderId]);

  const courierPoint = useMemo(() => {
    if (!courier || courier.location_lat == null || courier.location_lng == null) {
      return { lat: -2.0705, lng: 106.0772 };
    }
    return { lat: Number(courier.location_lat), lng: Number(courier.location_lng) };
  }, [courier]);

  const mapCouriers = useMemo(() => ([{
    courier_id: courier?.id || 'me',
    full_name: 'Posisi Anda (Kurir)',
    current_location: courierPoint,
    vehicle_type: 'MOTORCYCLE',
    marker_type: 'courier'
  }]), [courier?.id, courierPoint]);

  const mapRoutes = useMemo(() => ({
    type: 'FeatureCollection',
    features: focusedOrder?.route_geometry
      ? [{ type: 'Feature', geometry: focusedOrder.route_geometry, properties: {} }]
      : []
  }), [focusedOrder]);

  const handleToggleAvailability = async () => {
    if (!courier || busyAction) return;
    const nextStatus = courier.availability_status === 'AVAILABLE' ? 'OFFLINE' : 'AVAILABLE';
    setBusyAction(true);
    setError('');
    try {
      const res = await apiRequest('/couriers/availability', {
        method: 'PATCH',
        body: JSON.stringify({ availability_status: nextStatus })
      });
      setMessage(res.message || 'Status ketersediaan diperbarui.');
      await loadDashboardData(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction(false);
    }
  };

  const updateCourierCoordinates = async (lat, lng, successText = 'Lokasi kurir diperbarui.') => {
    setBusyAction(true);
    setError('');
    try {
      await apiRequest('/couriers/location', {
        method: 'PATCH',
        body: JSON.stringify({ lat: Number(lat), lng: Number(lng) })
      });
      setMessage(successText);
      await loadDashboardData(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction(false);
    }
  };

  const handleUseGpsLocation = () => {
    if (!navigator.geolocation) {
      setError('Browser tidak mendukung GPS. Klik titik lokasi Anda pada peta.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        updateCourierCoordinates(lat, lng, `Lokasi kurir diperbarui ke koordinat GPS (${lat}, ${lng}).`);
      },
      () => setError('Gagal membaca GPS perangkat. Pastikan izin lokasi aktif atau klik titik di peta.'),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleMapClick = (coordsOrLat, maybeLng) => {
    const lat = typeof coordsOrLat === 'object' ? coordsOrLat?.lat : coordsOrLat;
    const lng = typeof coordsOrLat === 'object' ? coordsOrLat?.lng : maybeLng;
    if (lat == null || lng == null) return;
    const formattedLat = Number(lat).toFixed(6);
    const formattedLng = Number(lng).toFixed(6);

    if (mapClickMode === 'partner_service') {
      setServiceLat(Number(formattedLat));
      setServiceLng(Number(formattedLng));
      setMessage(`Titik pangkalan layanan mitra diatur ke (${formattedLat}, ${formattedLng}). Klik Simpan Profil Mitra.`);
      return;
    }
    updateCourierCoordinates(formattedLat, formattedLng, `Posisi kurir diperbarui ke (${formattedLat}, ${formattedLng}).`);
  };

  const handleAcceptOrder = async (orderId) => {
    if (busyAction) return;
    unlockAudioContext();
    setBusyAction(true);
    setError('');
    try {
      const res = await apiRequest(`/orders/${orderId}/accept`, { method: 'POST' });
      setMessage(res.message || 'Pesanan berhasil diterima.');
      setNewOrderAlert(null);
      await loadDashboardData(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction(false);
    }
  };

  const handleUpdateOrderStatus = async (orderId, nextStatus) => {
    if (busyAction) return;
    const proofFile = deliveryProofFiles[orderId];
    if (nextStatus === 'delivered' && !proofFile) {
      setError('Unggah foto bukti pengantaran (JPG/PNG) terlebih dahulu sebelum menyelesaikan pesanan.');
      return;
    }

    setBusyAction(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('status', nextStatus);
      if (proofFile) {
        formData.append('delivery_proof', proofFile);
      }

      const res = await apiRequest(`/orders/${orderId}/status`, {
        method: 'PATCH',
        body: formData
      });
      setMessage(res.message || 'Status pengantaran diperbarui.');
      setDeliveryProofFiles((prev) => {
        const copy = { ...prev };
        delete copy[orderId];
        return copy;
      });
      await loadDashboardData(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction(false);
    }
  };

  const handleSavePartnerService = async (event) => {
    event.preventDefault();
    if (!serviceName.trim() || !serviceArea.trim()) {
      setError('Nama layanan dan area cakupan mitra wajib diisi.');
      return;
    }
    setSavingPartner(true);
    setError('');
    try {
      const res = await apiRequest('/partner/services/me', {
        method: 'PATCH',
        body: JSON.stringify({
          service_name: serviceName.trim(),
          description: serviceDescription.trim(),
          service_area: serviceArea.trim(),
          location_lat: Number(serviceLat),
          location_lng: Number(serviceLng)
        })
      });
      setPartnerService(res.service);
      setMessage('Profil & deskripsi layanan mitra berhasil disimpan.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingPartner(false);
    }
  };

  if (loading) return <div className="app-loading">Memuat dashboard kurir & mitra…</div>;

  const isAvailable = courier?.availability_status === 'AVAILABLE';
  const isBusy = courier?.availability_status === 'BUSY';

  return (
    <div className="page-stack">
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Dashboard Kurir & Mitra</span>
          <h1>Operasional pengantaran kampus</h1>
          <p>Kelola status ketersediaan, terima pesanan dalam radius pencarian, dan koordinasi langsung dengan pelanggan.</p>
        </div>

        <div className="activity-header-actions" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="button-secondary compact"
            onClick={() => {
              const next = !soundActive;
              setSoundActive(next);
              setSoundEnabled(next);
              if (next) playNewOrderChime();
            }}
          >
            {soundActive ? <Volume2 size={14} /> : <VolumeX size={14} />}
            {soundActive ? 'Suara Notifikasi Aktif' : 'Suara Dibisukan'}
          </button>

          <button
            type="button"
            className="button-secondary compact"
            onClick={() => loadDashboardData(false)}
          >
            <RefreshCw size={14} /> Segarkan
          </button>

          <button
            type="button"
            className={isAvailable ? 'button-secondary compact' : 'button-primary compact'}
            disabled={busyAction || isBusy}
            onClick={handleToggleAvailability}
          >
            <Power size={14} />
            {isBusy ? 'Sedang Mengantar' : isAvailable ? 'Set Offline' : 'Aktifkan Siap Antar'}
          </button>
        </div>
      </div>

      {error && <div className="notice error" role="alert">{error}</div>}
      {message && <div className="notice" role="status">{message}</div>}

      {newOrderAlert && (
        <div
          style={{
            background: '#fef3c7',
            border: '1px solid #f59e0b',
            color: '#92400e',
            borderRadius: '12px',
            padding: '12px 16px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '10px',
            fontWeight: 600
          }}
          role="status"
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Bell size={16} /> {newOrderAlert}
          </span>
          <button type="button" className="button-secondary compact" onClick={() => setNewOrderAlert(null)}>
            Tutup
          </button>
        </div>
      )}

      <div className="stats-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px' }}>
        <div className="panel" style={{ padding: '14px' }}>
          <small style={{ color: '#64748b' }}>Status Operasional</small>
          <div style={{ marginTop: '6px' }}>
            <StatusBadge status={courier?.availability_status || 'OFFLINE'} />
          </div>
        </div>

        <div className="panel" style={{ padding: '14px' }}>
          <small style={{ color: '#64748b' }}>Pengantaran Selesai</small>
          <strong style={{ display: 'block', fontSize: '1.25rem', marginTop: '4px' }}>
            <Bike size={16} style={{ verticalAlign: 'middle', marginRight: '6px' }} />
            {Number(courier?.completed_deliveries || 0)} order
          </strong>
        </div>

        <div className="panel" style={{ padding: '14px' }}>
          <small style={{ color: '#64748b' }}>Pendapatan Bersih (Lunas)</small>
          <strong style={{ display: 'block', fontSize: '1.25rem', color: '#15803d', marginTop: '4px' }}>
            <DollarSign size={16} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
            {formatRupiah(courier?.total_earnings || 0)}
          </strong>
        </div>

        <div className="panel" style={{ padding: '14px' }}>
          <small style={{ color: '#64748b' }}>Rating Pelanggan</small>
          <strong style={{ display: 'block', fontSize: '1.25rem', color: '#b45309', marginTop: '4px' }}>
            <Star size={16} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
            {courier?.rating != null ? `${Number(courier.rating).toFixed(1)} / 5.0` : 'Baru'}
          </strong>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <button
          type="button"
          className={activeTab === 'operations' ? 'button-primary compact' : 'button-secondary compact'}
          onClick={() => setActiveTab('operations')}
        >
          <Package size={14} /> Operasional & Order Sekitar ({nearbyOrders.length})
        </button>
        <button
          type="button"
          className={activeTab === 'history' ? 'button-primary compact' : 'button-secondary compact'}
          onClick={() => setActiveTab('history')}
        >
          <History size={14} /> Riwayat & Ulasan ({historyOrders.length})
        </button>
        <button
          type="button"
          className={activeTab === 'partner' ? 'button-primary compact' : 'button-secondary compact'}
          onClick={() => setActiveTab('partner')}
        >
          <Store size={14} /> Profil Layanan Mitra
        </button>
      </div>

      {activeTab === 'operations' && (
        <div className="courier-columns">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <section className="panel">
              <div className="section-heading">
                <span className="section-icon"><Bike size={20} /></span>
                <div>
                  <h2>Tugas pengantaran aktif ({activeOrders.length})</h2>
                  <p>Perbarui status pengambilan, kirim pesan ke pelanggan, dan unggah foto bukti tiba.</p>
                </div>
              </div>

              {activeOrders.length ? (
                <div className="nearby-order-list">
                  {activeOrders.map((order) => {
                    const statusLower = String(order.status || '').toLowerCase();
                    return (
                      <article key={order.id} className="nearby-order-card selected">
                        <div className="activity-card-head">
                          <div>
                            <strong>{order.order_code} · {order.customer_name}</strong>
                            {order.customer_phone && (
                              <small style={{ display: 'block', color: '#475569' }}>
                                <Phone size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                                {order.customer_phone}
                              </small>
                            )}
                          </div>
                          <StatusBadge status={order.status} />
                        </div>

                        <p style={{ margin: '6px 0', fontSize: '0.9rem' }}>
                          <strong>Barang:</strong> {order.item_description}
                        </p>
                        <small style={{ display: 'block', color: '#334155' }}>
                          <strong>Jemput:</strong> {order.pickup_address}
                        </small>
                        <small style={{ display: 'block', color: '#334155' }}>
                          <strong>Tujuan:</strong> {order.dropoff_address}
                        </small>
                        <small style={{ display: 'block', color: '#15803d', fontWeight: 600, marginTop: '4px' }}>
                          Pendapatan Kurir: {formatRupiah(order.courier_earning)} · Metode: {String(order.payment_method || '').toUpperCase()}
                        </small>

                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px', alignItems: 'center' }}>
                          <ChatButtonWithBadge
                            order={order}
                            currentUserId={currentUserId}
                            onClick={() => {
                              unlockAudioContext();
                              setChatOrder(order);
                            }}
                          />

                          {['accepted', 'assigned'].includes(statusLower) && (
                            <button
                              type="button"
                              className="button-primary compact"
                              disabled={busyAction}
                              onClick={() => handleUpdateOrderStatus(order.id, 'picked_up')}
                            >
                              Barang Sudah Dijemput
                            </button>
                          )}
                        </div>

                        {statusLower === 'picked_up' && (
                          <div className="payment-instructions" style={{ marginTop: '10px' }}>
                            <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.84rem' }}>
                              <span>
                                <Upload size={14} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                                Foto Bukti Barang Tiba di Tujuan (JPG/PNG, wajib):
                              </span>
                              <input
                                type="file"
                                accept="image/jpeg,image/png"
                                onChange={(event) => {
                                  const file = event.target.files?.[0] || null;
                                  setDeliveryProofFiles((prev) => ({ ...prev, [order.id]: file }));
                                }}
                              />
                            </label>
                            <button
                              type="button"
                              className="button-primary compact"
                              style={{ marginTop: '8px' }}
                              disabled={busyAction || !deliveryProofFiles[order.id]}
                              onClick={() => handleUpdateOrderStatus(order.id, 'delivered')}
                            >
                              <CheckCircle2 size={14} /> Selesaikan Pengantaran
                            </button>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="empty-note">Belum ada pengantaran aktif. Ambil pesanan baru dari daftar di bawah.</div>
              )}
            </section>

            <section className="panel">
              <div className="section-heading">
                <span className="section-icon"><Bell size={20} /></span>
                <div>
                  <h2>Pesanan baru di radius Anda ({nearbyOrders.length})</h2>
                  <p>Otomatis diperbarui setiap 5 detik dengan notifikasi suara saat order baru masuk.</p>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px', flexWrap: 'wrap' }}>
                <label htmlFor="radius-select" style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                  Radius pencarian:
                </label>
                <select
                  id="radius-select"
                  value={radiusKm}
                  onChange={(event) => {
                    knownNearbyIdsRef.current = null;
                    setRadiusKm(Number(event.target.value));
                  }}
                >
                  <option value={3}>3 km</option>
                  <option value={5}>5 km</option>
                  <option value={10}>10 km</option>
                  <option value={25}>25 km</option>
                </select>
              </div>

              {nearbyOrders.length ? (
                <div className="nearby-order-list">
                  {nearbyOrders.map((order) => (
                    <article
                      key={order.id}
                      className={`nearby-order-card ${Number(selectedNearbyOrderId) === Number(order.id) ? 'selected' : ''}`}
                      onClick={() => setSelectedNearbyOrderId(order.id)}
                      style={{ cursor: 'pointer' }}
                    >
                      <div className="activity-card-head">
                        <div>
                          <strong>{order.order_code}</strong>
                          <small style={{ display: 'block', color: '#0f766e', fontWeight: 600 }}>
                            Jarak dari posisi Anda: {formatDistanceLabel(order.distance_meters)}
                          </small>
                        </div>
                        <strong style={{ color: '#15803d' }}>{formatRupiah(order.courier_earning)}</strong>
                      </div>

                      <p style={{ margin: '5px 0', fontSize: '0.88rem' }}>{order.item_description}</p>
                      <small style={{ display: 'block', color: '#475569' }}>
                        <strong>Jemput:</strong> {order.pickup_address}
                      </small>
                      <small style={{ display: 'block', color: '#475569' }}>
                        <strong>Tujuan:</strong> {order.dropoff_address}
                      </small>

                      <div style={{ marginTop: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                        <small style={{ color: '#64748b' }}>
                          {order.service_name ? `Khusus Mitra: ${order.service_name}` : 'Terbuka untuk semua kurir'}
                        </small>
                        <button
                          type="button"
                          className="button-primary compact"
                          disabled={busyAction || !isAvailable}
                          onClick={(event) => {
                            event.stopPropagation();
                            handleAcceptOrder(order.id);
                          }}
                        >
                          {isAvailable ? 'Terima Pesanan' : 'Aktifkan Status Dulu'}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="empty-note">Belum ada pesanan menunggu di dalam radius {radiusKm} km.</div>
              )}
            </section>
          </div>

          <section className="panel">
            <div className="section-heading">
              <span className="section-icon"><Navigation size={20} /></span>
              <div>
                <h2>Peta posisi kurir & rute pengantaran</h2>
                <p>Klik pada peta untuk memperbarui lokasi Anda atau gunakan GPS perangkat.</p>
              </div>
            </div>

            <div className="courier-map-actions">
              <button type="button" className="button-secondary compact" onClick={handleUseGpsLocation}>
                <Crosshair size={14} /> Perbarui dari GPS Saya
              </button>
              <small style={{ color: '#475569' }}>
                Koordinat Anda: {courierPoint.lat.toFixed(5)}, {courierPoint.lng.toFixed(5)}
              </small>
            </div>

            <MapViewer
              center={courierPoint}
              pickup={
                focusedOrder?.pickup_lat != null && focusedOrder?.pickup_lng != null
                  ? { lat: Number(focusedOrder.pickup_lat), lng: Number(focusedOrder.pickup_lng) }
                  : null
              }
              destination={
                focusedOrder?.dropoff_lat != null && focusedOrder?.dropoff_lng != null
                  ? { lat: Number(focusedOrder.dropoff_lat), lng: Number(focusedOrder.dropoff_lng) }
                  : null
              }
              couriers={mapCouriers}
              routes={mapRoutes}
              zones={zones}
              onMapClick={handleMapClick}
              onSelectLocation={handleMapClick}
              className="courier-map"
            />
          </section>
        </div>
      )}

      {activeTab === 'history' && (
        <div className="courier-columns">
          <section className="panel">
            <div className="section-heading">
              <span className="section-icon"><History size={20} /></span>
              <div>
                <h2>Riwayat pengantaran ({historyOrders.length})</h2>
                <p>Daftar pesanan yang telah selesai diantar maupun dibatalkan.</p>
              </div>
            </div>

            {historyOrders.length ? (
              <div className="nearby-order-list">
                {historyOrders.map((order) => (
                  <article key={order.id} className="nearby-order-card">
                    <div className="activity-card-head">
                      <div>
                        <strong>{order.order_code} · {order.customer_name}</strong>
                        <small style={{ display: 'block', color: '#64748b' }}>
                          {new Date(order.created_at).toLocaleString('id-ID')}
                        </small>
                      </div>
                      <StatusBadge status={order.status} />
                    </div>
                    <p style={{ margin: '5px 0', fontSize: '0.88rem' }}>{order.item_description}</p>
                    <small style={{ display: 'block', color: '#475569' }}>
                      {order.pickup_address} → {order.dropoff_address}
                    </small>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px', flexWrap: 'wrap', gap: '8px' }}>
                      <strong style={{ color: '#15803d' }}>Pendapatan: {formatRupiah(order.courier_earning)}</strong>
                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                        {order.delivery_proof_url && (
                          <a href={order.delivery_proof_url} target="_blank" rel="noreferrer" className="button-secondary compact">
                            <ExternalLink size={13} /> Bukti Tiba
                          </a>
                        )}
                        <ChatButtonWithBadge
                          order={order}
                          currentUserId={currentUserId}
                          onClick={() => {
                            unlockAudioContext();
                            setChatOrder(order);
                          }}
                        />
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="empty-note">Belum ada riwayat pengantaran.</div>
            )}
          </section>

          <section className="panel">
            <div className="section-heading">
              <span className="section-icon"><Star size={20} /></span>
              <div>
                <h2>Ulasan dari pelanggan ({ratings.length})</h2>
                <p>Skor bintang dan komentar pelanggan yang tampil pada profil mitra Anda.</p>
              </div>
            </div>

            {ratings.length ? (
              <div className="nearby-order-list">
                {ratings.map((item) => (
                  <article key={item.id} className="nearby-order-card">
                    <div className="activity-card-head">
                      <strong>{item.customer_name} · {item.order_code}</strong>
                      <span style={{ color: '#d97706', fontWeight: 700 }}>
                        {renderStars(item.score)} ({item.score}/5)
                      </span>
                    </div>
                    <p style={{ margin: '4px 0 0', fontSize: '0.88rem' }}>
                      {item.comment ? `“${item.comment}”` : 'Memberikan penilaian tanpa komentar tertulis.'}
                    </p>
                  </article>
                ))}
              </div>
            ) : (
              <div className="empty-note">Belum ada ulasan dari pelanggan.</div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'partner' && (
        <section className="panel">
          <div className="section-heading">
            <span className="section-icon"><Store size={20} /></span>
            <div>
              <h2>Profil & deskripsi layanan mitra</h2>
              <p>Informasi ini dilihat langsung oleh pelanggan saat memilih mitra di halaman pemesanan.</p>
            </div>
          </div>

          {partnerService && (
            <div style={{ marginBottom: '12px' }}>
              <StatusBadge status={partnerService.verification_status || 'pending'} />
            </div>
          )}

          <form className="form-grid" onSubmit={handleSavePartnerService}>
            <label className="field">
              <span className="field-label">Nama Layanan Mitra</span>
              <input
                type="text"
                required
                value={serviceName}
                onChange={(event) => setServiceName(event.target.value)}
                placeholder="Contoh: Kurir Cepat Balunijuk & UBB"
              />
            </label>

            <label className="field">
              <span className="field-label">Area Cakupan Wilayah</span>
              <input
                type="text"
                required
                value={serviceArea}
                onChange={(event) => setServiceArea(event.target.value)}
                placeholder="Contoh: Kampus Terpadu UBB, Balunijuk, Merawang, Pangkalpinang"
              />
            </label>

            <label className="field">
              <span className="field-label">Deskripsi & Spesialisasi Layanan</span>
              <textarea
                rows={3}
                value={serviceDescription}
                onChange={(event) => setServiceDescription(event.target.value)}
                placeholder="Jelaskan layanan unggulan Anda (misalnya antar dokumen kampus, titip beli makanan, dll.)…"
              />
            </label>

            <div className="form-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
              <label className="field">
                <span className="field-label">Latitude Pangkalan</span>
                <input
                  type="number"
                  step="any"
                  value={serviceLat}
                  onChange={(event) => setServiceLat(Number(event.target.value))}
                />
              </label>
              <label className="field">
                <span className="field-label">Longitude Pangkalan</span>
                <input
                  type="number"
                  step="any"
                  value={serviceLng}
                  onChange={(event) => setServiceLng(Number(event.target.value))}
                />
              </label>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="button-secondary compact"
                onClick={() => {
                  setMapClickMode('partner_service');
                  setActiveTab('operations');
                  setMessage('Klik titik pangkalan mitra pada peta di tab Operasional.');
                }}
              >
                <MapPin size={14} /> Pilih Titik Pangkalan di Peta
              </button>
              <button type="submit" className="button-primary" disabled={savingPartner}>
                <ShieldCheck size={15} /> {savingPartner ? 'Menyimpan…' : 'Simpan Profil Mitra'}
              </button>
            </div>
          </form>
        </section>
      )}

      {chatOrder && (
        <OrderChatModal
          order={chatOrder}
          currentUserId={currentUserId}
          onClose={() => {
            setChatOrder(null);
            loadDashboardData(true);
          }}
        />
      )}
    </div>
  );
}