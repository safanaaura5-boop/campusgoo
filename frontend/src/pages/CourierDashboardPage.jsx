import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bike, CircleDollarSign, LocateFixed, MapPin, MessageSquare, PackageCheck, RefreshCw, Route } from 'lucide-react';
import { apiRequest } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import MapViewer from '../components/MapViewer.jsx';
import OrderChatModal from '../components/OrderChatModal.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { availabilityLabels, formatRupiah } from '../utils/formatters.js';

const activeStatuses = ['accepted', 'assigned', 'picked_up'];
const routeCollection = (order) => ({
  type: 'FeatureCollection',
  features: order?.route_geometry ? [{
    type: 'Feature',
    geometry: order.route_geometry,
    properties: { order_code: order.order_code, order_status: order.status }
  }] : []
});

export default function CourierDashboardPage() {
  const { user } = useAuth();
  const [courier, setCourier] = useState(null);
  const [orders, setOrders] = useState([]);
  const [incoming, setIncoming] = useState([]);
  const [zones, setZones] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [chatOrder, setChatOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    const [courierResult, orderResult, nearbyResult] = await Promise.all([
      apiRequest('/couriers/me'),
      apiRequest('/orders'),
      apiRequest('/couriers/orders/nearby?radius_km=5')
    ]);
    setCourier(courierResult.courier);
    setOrders(orderResult.orders);
    setIncoming(nearbyResult.orders);
  }, []);

  useEffect(() => {
    let active = true;
    let timer;
    const poll = async () => {
      try {
        await load();
        if (active) setError('');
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
  }, [load]);

  useEffect(() => {
    let active = true;
    apiRequest('/spatial/zones')
      .then(({ zones: zoneFeatures }) => { if (active) setZones(zoneFeatures); })
      .catch((requestError) => { if (active) setError(requestError.message); });
    return () => { active = false; };
  }, []);

  const activeOrders = orders.filter((order) => activeStatuses.includes(order.status));
  const selectedOrder = orders.find((order) => order.id === selectedId)
    || activeOrders[0]
    || null;
  const location = courier ? { lat: Number(courier.location_lat), lng: Number(courier.location_lng) } : null;
  const courierMarker = location ? [{
    courier_id: courier.id,
    full_name: `${user.name} · posisi kurir`,
    current_location: location,
    vehicle_type: 'MOTORCYCLE'
  }] : [];
  const deliveredCount = orders.filter((order) => ['completed', 'delivered'].includes(order.status)).length;
  const completedDeliveries = Number(courier?.completed_deliveries ?? deliveredCount);
  const courierEarnings = Number(courier?.total_earnings || 0);
  const route = useMemo(() => routeCollection(selectedOrder), [selectedOrder]);

  const perform = async (operation, successMessage) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await operation();
      await load();
      setMessage(successMessage);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const changeAvailability = () => {
    if (!courier) return;
    const next = courier.availability_status === 'AVAILABLE' ? 'OFFLINE' : 'AVAILABLE';
    perform(
      () => apiRequest('/couriers/availability', { method: 'PATCH', body: JSON.stringify({ availability_status: next }) }),
      `Status ketersediaan: ${availabilityLabels[next]}.`
    );
  };

  const updateLocation = (point) => perform(
    () => apiRequest('/couriers/location', { method: 'PATCH', body: JSON.stringify(point) }),
    'Titik posisi kurir berhasil diperbarui.'
  );

  const useGps = () => {
    setError('');
    if (!navigator.geolocation) {
      setError('Browser ini tidak mendukung akses GPS. Klik peta untuk memilih titik.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        updateLocation({ lat: coords.latitude, lng: coords.longitude });
      },
      (geoError) => {
        setLocating(false);
        setError(geoError.code === geoError.PERMISSION_DENIED
          ? 'Izin GPS ditolak. Pilih lokasi secara manual dengan klik pada peta.'
          : `Lokasi GPS tidak dapat dibaca: ${geoError.message}`);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const acceptOrder = (order) => {
    setSelectedId(order.id);
    perform(
      () => apiRequest(`/orders/${order.id}/accept`, { method: 'POST' }),
      `Pesanan ${order.order_code} diterima.`
    );
  };

  const updateStatus = (order, status, label) => perform(
    () => apiRequest(`/orders/${order.id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    label
  );

  if (loading) return <div className="app-loading">Memuat dashboard kurir…</div>;
  return (
    <div className="page-stack">
      <div className="page-title-row">
        <div><span className="eyebrow">Area kurir</span><h1>Dashboard pengantaran</h1><p>Pesanan terdekat dihitung berdasarkan posisi tersimpan dan query jarak spasial MySQL.</p></div>
        <button type="button" className="button-secondary" onClick={() => load().catch((requestError) => setError(requestError.message))}><RefreshCw size={15} /> Perbarui data</button>
      </div>
      {error && <div className="notice error" role="alert">{error}</div>}
      {message && <div className="notice" role="status">{message}</div>}
      <section className="courier-summary-grid">
        <article className="panel courier-status-card">
          <div className={`availability-light ${(activeOrders.length ? 'busy' : courier?.availability_status?.toLowerCase())}`} />
          <div><span>Status kurir</span><strong>{activeOrders.length ? availabilityLabels.BUSY : availabilityLabels[courier?.availability_status]}</strong><small>{activeOrders.length ? 'Selesaikan order aktif untuk mengubah status.' : 'Atur apakah Anda menerima pesanan baru.'}</small></div>
          <button type="button" className={`button-primary ${courier?.availability_status === 'AVAILABLE' ? 'button-secondary' : ''}`} onClick={changeAvailability} disabled={busy || activeOrders.length > 0}>{courier?.availability_status === 'AVAILABLE' ? 'Jadi offline' : 'Aktif menerima order'}</button>
        </article>
        <article className="panel courier-quick-stat"><span><Route size={19} /> Pesanan aktif</span><strong>{Number(courier?.active_orders ?? activeOrders.length)}</strong></article>
        <article className="panel courier-quick-stat"><span><PackageCheck size={19} /> Selesai diantar</span><strong>{completedDeliveries}</strong></article>
        <article className="panel courier-quick-stat"><span><CircleDollarSign size={19} /> Pendapatan bersih kurir</span><strong>{formatRupiah(courierEarnings)}</strong><small>Sesudah potongan admin CampusGo 10% pada order lunas.</small></article>
      </section>

      <div className="courier-columns">
        <section className="panel">
          <div className="section-heading"><span className="section-icon"><Bike size={20} /></span><div><h2>Order terdekat</h2><p>Diurutkan dari jarak jemput berdasarkan ST_Distance_Sphere · radius 5 km.</p></div></div>
          {incoming.length
            ? <div className="nearby-order-list">{incoming.map((order) => (
              <article className="nearby-order-card" key={order.id}>
                <div className="activity-card-head"><strong>{order.order_code} · {order.distance_meters < 1000 ? `${Math.round(order.distance_meters)} m` : `${(order.distance_meters / 1000).toFixed(2)} km`}</strong><strong>{formatRupiah(order.delivery_fee)}</strong></div>
                <p>{order.item_description}</p>
                <div className="activity-route"><span><MapPin size={14} />{order.pickup_address}</span><span><MapPin size={14} />{order.dropoff_address}</span></div>
                <small>Admin CampusGo {formatRupiah(order.admin_fee)} · Pendapatan bersih kurir {formatRupiah(order.courier_earning)}</small>
                {order.payment_proof_url && <a className="payment-proof-link" href={order.payment_proof_url} target="_blank" rel="noreferrer">Lihat bukti pembayaran</a>}
                <small>{order.service_name || 'Pesanan umum'} · {new Date(order.created_at).toLocaleString('id-ID')}</small>
                <button className="button-primary compact" type="button" onClick={() => acceptOrder(order)} disabled={busy || courier?.availability_status !== 'AVAILABLE'}>Terima Order</button>
              </article>
            ))}</div>
            : <div className="empty-note">{courier?.availability_status === 'AVAILABLE' ? 'Tidak ada pesanan menunggu dalam radius pencarian.' : 'Aktifkan status ketersediaan untuk menerima order.'}</div>}
          <div className="section-heading courier-task-heading"><span className="section-icon"><PackageCheck size={20} /></span><div><h2>Pengantaran aktif</h2><p>Terima order → ambil barang → selesaikan pengantaran.</p></div></div>
          {activeOrders.length
            ? <div className="nearby-order-list">{activeOrders.map((order) => (
              <article className={`nearby-order-card ${selectedOrder?.id === order.id ? 'selected' : ''}`} key={order.id} onClick={() => setSelectedId(order.id)}>
                <div className="activity-card-head"><strong>{order.order_code}</strong><StatusBadge status={order.status} /></div>
                <p>{order.item_description}</p>
                <div className="activity-route"><span><MapPin size={14} />{order.pickup_address}</span><span><MapPin size={14} />{order.dropoff_address}</span></div>
                <small>Metode: {order.payment_method === 'transfer' ? 'Transfer Bank' : order.payment_method === 'e_wallet' ? 'E-Wallet' : 'Tunai'} · Pendapatan bersih {formatRupiah(order.courier_earning)}</small>
                {order.payment_proof_url && <a className="payment-proof-link" href={order.payment_proof_url} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()}>Lihat bukti pembayaran</a>}
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
                  {order.status === 'accepted' || order.status === 'assigned'
                    ? <button className="button-primary compact" type="button" onClick={(event) => { event.stopPropagation(); updateStatus(order, 'picked_up', 'Barang sudah dijemput.'); }} disabled={busy}>Ambil Barang</button>
                    : <button className="button-primary compact" type="button" onClick={(event) => { event.stopPropagation(); updateStatus(order, 'completed', 'Pengantaran selesai. Status kurir kembali tersedia.'); }} disabled={busy}>Selesaikan Pengantaran</button>}
                  <button className="button-secondary compact" type="button" onClick={(event) => { event.stopPropagation(); setChatOrder(order); }}>
                    <MessageSquare size={14} /> Chat Pelanggan
                  </button>
                </div>
              </article>
            ))}</div>
            : <div className="empty-note">Belum ada order yang Anda terima.</div>}
        </section>

        <section className="panel">
          <div className="section-heading"><span className="section-icon"><MapPin size={20} /></span><div><h2>Posisi & rute kurir</h2><p>Klik peta untuk menyimpan titik posisi terbaru ke database.</p></div></div>
          <div className="courier-map-actions"><span>{location ? `${location.lat.toFixed(6)}, ${location.lng.toFixed(6)}` : 'Koordinat belum tersedia'}</span><button type="button" className="button-secondary compact" onClick={useGps} disabled={locating || busy}><LocateFixed size={14} />{locating ? 'Mencari GPS…' : 'Gunakan GPS'}</button></div>
          <MapViewer
            center={location || undefined}
            pickup={selectedOrder ? { lat: Number(selectedOrder.pickup_lat), lng: Number(selectedOrder.pickup_lng) } : undefined}
            destination={selectedOrder ? { lat: Number(selectedOrder.dropoff_lat), lng: Number(selectedOrder.dropoff_lng) } : undefined}
            couriers={courierMarker}
            routes={route}
            zones={zones}
            pointMode="pickup"
            onMapClick={updateLocation}
            className="courier-map"
          />
          {selectedOrder && <div className="map-route-summary"><span><MapPin size={14} /> Jemput: {selectedOrder.pickup_address}</span><span><MapPin size={14} /> Tujuan: {selectedOrder.dropoff_address}</span><StatusBadge status={selectedOrder.status} /></div>}
        </section>
      </div>

      {chatOrder && <OrderChatModal order={chatOrder} onClose={() => setChatOrder(null)} />}
    </div>
  );
}