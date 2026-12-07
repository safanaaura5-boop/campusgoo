import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bike,
  Camera,
  CircleDollarSign,
  LocateFixed,
  MapPin,
  MessageSquare,
  PackageCheck,
  RefreshCw,
  Route,
  Save,
  Star,
  Store
} from 'lucide-react';
import { apiRequest } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import MapViewer from '../components/MapViewer.jsx';
import OrderChatModal from '../components/OrderChatModal.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { availabilityLabels, formatRupiah } from '../utils/formatters.js';

const activeStatuses = ['accepted', 'assigned', 'picked_up'];
const verificationLabels = {
  pending: 'Menunggu Verifikasi Admin',
  approved: 'Terverifikasi (Aktif)',
  rejected: 'Ditolak Admin'
};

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
  const [partnerService, setPartnerService] = useState(null);
  const [serviceForm, setServiceForm] = useState({
    service_name: '',
    service_area: '',
    description: ''
  });
  const serviceInitializedRef = useRef(false);
  const [orders, setOrders] = useState([]);
  const [incoming, setIncoming] = useState([]);
  const [zones, setZones] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [chatOrder, setChatOrder] = useState(null);
  const [deliveryProofs, setDeliveryProofs] = useState({});
  const [proofPreviews, setProofPreviews] = useState({});
  const previewsRef = useRef({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [savingService, setSavingService] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    previewsRef.current = proofPreviews;
  }, [proofPreviews]);

  useEffect(() => () => {
    Object.values(previewsRef.current).forEach((url) => {
      if (url) URL.revokeObjectURL(url);
    });
  }, []);

  const load = useCallback(async () => {
    const [courierResult, orderResult, nearbyResult, serviceResult] = await Promise.all([
      apiRequest('/couriers/me'),
      apiRequest('/orders'),
      apiRequest('/couriers/orders/nearby?radius_km=5'),
      apiRequest('/partner/services/me').catch(() => ({ service: null }))
    ]);
    setCourier(courierResult.courier);
    setOrders(orderResult.orders);
    setIncoming(nearbyResult.orders);
    setPartnerService(serviceResult.service);
    if (serviceResult.service && !serviceInitializedRef.current) {
      serviceInitializedRef.current = true;
      setServiceForm({
        service_name: serviceResult.service.service_name || '',
        service_area: serviceResult.service.service_area || '',
        description: serviceResult.service.description || ''
      });
    }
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
  const courierRating = courier?.rating != null ? `${Number(courier.rating).toFixed(1)} / 5,0` : 'Belum ada';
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

  const savePartnerService = async (event, syncWithCourierLocation = false) => {
    if (event) event.preventDefault();
    setSavingService(true);
    setError('');
    setMessage('');
    try {
      const payload = {
        service_name: serviceForm.service_name,
        service_area: serviceForm.service_area,
        description: serviceForm.description,
        ...(syncWithCourierLocation && location
          ? { location_lat: location.lat, location_lng: location.lng }
          : {})
      };
      const result = await apiRequest('/partner/services/me', {
        method: 'PATCH',
        body: JSON.stringify(payload)
      });
      setPartnerService(result.service);
      setServiceForm({
        service_name: result.service.service_name || '',
        service_area: result.service.service_area || '',
        description: result.service.description || ''
      });
      setMessage(
        syncWithCourierLocation
          ? 'Profil dan titik lokasi layanan mitra berhasil disamakan dengan posisi kurir.'
          : 'Profil layanan mitra berhasil diperbarui.'
      );
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingService(false);
    }
  };

  const handleDeliveryProofChange = (orderId, file) => {
    if (!file) {
      setDeliveryProofs((prev) => {
        const next = { ...prev };
        delete next[orderId];
        return next;
      });
      setProofPreviews((prev) => {
        if (prev[orderId]) URL.revokeObjectURL(prev[orderId]);
        const next = { ...prev };
        delete next[orderId];
        return next;
      });
      return;
    }
    if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError('Bukti pengantaran harus berupa gambar JPG atau PNG dengan ukuran maksimal 5 MB.');
      return;
    }
    setError('');
    setDeliveryProofs((prev) => ({ ...prev, [orderId]: file }));
    setProofPreviews((prev) => {
      if (prev[orderId]) URL.revokeObjectURL(prev[orderId]);
      return { ...prev, [orderId]: URL.createObjectURL(file) };
    });
  };

  const completeDelivery = async (order) => {
    const proofFile = deliveryProofs[order.id];
    if (!proofFile) {
      setError('Unggah foto bukti barang sudah diantar (JPG/PNG) terlebih dahulu.');
      return;
    }
    const formData = new FormData();
    formData.append('status', 'completed');
    formData.append('delivery_proof', proofFile);

    await perform(async () => {
      await apiRequest(`/orders/${order.id}/status`, { method: 'PATCH', body: formData });
      setDeliveryProofs((prev) => {
        const next = { ...prev };
        delete next[order.id];
        return next;
      });
      setProofPreviews((prev) => {
        if (prev[order.id]) URL.revokeObjectURL(prev[order.id]);
        const next = { ...prev };
        delete next[order.id];
        return next;
      });
    }, 'Pengantaran selesai. Bukti pengantaran tersimpan dan status kurir kembali tersedia.');
  };

  if (loading) return <div className="app-loading">Memuat dashboard kurir…</div>;
  return (
    <div className="page-stack">
      <div className="page-title-row">
        <div><span className="eyebrow">Area kurir</span><h1>Dashboard pengantaran</h1><p>Pesanan terdekat dihitung berdasarkan posisi tersimpan dalam radius 5 km.</p></div>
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
        <article className="panel courier-quick-stat"><span><Star size={19} /> Rating kurir</span><strong>{courierRating}</strong><small>Rata-rata penilaian pelanggan.</small></article>
        <article className="panel courier-quick-stat"><span><CircleDollarSign size={19} /> Pendapatan bersih kurir</span><strong>{formatRupiah(courierEarnings)}</strong><small>Sesudah potongan admin CampusGo 10% pada order lunas.</small></article>
      </section>

      <div className="courier-columns">
        <section className="panel">
          <div className="section-heading"><span className="section-icon"><Bike size={20} /></span><div><h2>Order terdekat</h2><p>Diurutkan dari jarak jemput · radius 5 km.</p></div></div>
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
          <div className="section-heading courier-task-heading"><span className="section-icon"><PackageCheck size={20} /></span><div><h2>Pengantaran aktif</h2><p>Terima order → ambil barang → unggah bukti antar → selesaikan.</p></div></div>
          {activeOrders.length
            ? <div className="nearby-order-list">{activeOrders.map((order) => {
              const isPickedUp = order.status === 'picked_up';
              return (
                <article className={`nearby-order-card ${selectedOrder?.id === order.id ? 'selected' : ''}`} key={order.id} onClick={() => setSelectedId(order.id)}>
                  <div className="activity-card-head"><strong>{order.order_code}</strong><StatusBadge status={order.status} /></div>
                  <p>{order.item_description}</p>
                  <div className="activity-route"><span><MapPin size={14} />{order.pickup_address}</span><span><MapPin size={14} />{order.dropoff_address}</span></div>
                  <small>Metode: {order.payment_method === 'transfer' ? 'Transfer Bank' : order.payment_method === 'e_wallet' ? 'E-Wallet' : 'Tunai'} · Pendapatan bersih {formatRupiah(order.courier_earning)}</small>
                  {order.payment_proof_url && <a className="payment-proof-link" href={order.payment_proof_url} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()}>Lihat bukti pembayaran</a>}

                  {isPickedUp && (
                    <div className="payment-instructions" style={{ marginTop: '8px' }} onClick={(event) => event.stopPropagation()}>
                      <label className="field-label">
                        <span><Camera size={14} style={{ verticalAlign: 'middle', marginRight: '4px' }} />Foto bukti barang sudah diantar (wajib, JPG/PNG maks. 5 MB)</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,.jpg,.jpeg,.png"
                          onChange={(event) => handleDeliveryProofChange(order.id, event.target.files?.[0])}
                        />
                      </label>
                      {proofPreviews[order.id] && (
                        <img
                          className="payment-proof-preview"
                          src={proofPreviews[order.id]}
                          alt={`Pratinjau bukti pengantaran ${order.order_code}`}
                        />
                      )}
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
                    {!isPickedUp
                      ? <button className="button-primary compact" type="button" onClick={(event) => { event.stopPropagation(); updateStatus(order, 'picked_up', 'Barang sudah dijemput.'); }} disabled={busy}>Ambil Barang</button>
                      : <button className="button-primary compact" type="button" onClick={(event) => { event.stopPropagation(); completeDelivery(order); }} disabled={busy || !deliveryProofs[order.id]}>Selesaikan Pengantaran</button>}
                    <button className="button-secondary compact" type="button" onClick={(event) => { event.stopPropagation(); setChatOrder(order); }}>
                      <MessageSquare size={14} /> Chat Pelanggan
                    </button>
                  </div>
                </article>
              );
            })}</div>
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

      {partnerService && (
        <section className="panel">
          <div className="section-heading">
            <span className="section-icon"><Store size={20} /></span>
            <div>
              <h2>Profil layanan mitra</h2>
              <p>
                Status: <strong>{verificationLabels[partnerService.verification_status] || partnerService.verification_status}</strong>
                {partnerService.location_lat != null && partnerService.location_lng != null
                  ? ` · Titik layanan: ${Number(partnerService.location_lat).toFixed(5)}, ${Number(partnerService.location_lng).toFixed(5)}`
                  : ''}
              </p>
            </div>
          </div>
          <form className="booking-form" onSubmit={(event) => savePartnerService(event, false)}>
            <div className="preset-grid">
              <label className="field-label">Nama layanan / toko mitra
                <input
                  value={serviceForm.service_name}
                  onChange={(event) => setServiceForm((prev) => ({ ...prev, service_name: event.target.value }))}
                  maxLength={120}
                  required
                  placeholder="Contoh: Kurir Cepat UBB / Print & Antar Balunijuk"
                />
              </label>
              <label className="field-label">Area layanan
                <input
                  value={serviceForm.service_area}
                  onChange={(event) => setServiceForm((prev) => ({ ...prev, service_area: event.target.value }))}
                  maxLength={150}
                  required
                  placeholder="Contoh: Kampus Terpadu UBB Balunijuk, Merawang"
                />
              </label>
            </div>
            <label className="field-label">Deskripsi layanan
              <input
                value={serviceForm.description}
                onChange={(event) => setServiceForm((prev) => ({ ...prev, description: event.target.value }))}
                maxLength={255}
                placeholder="Contoh: Menerima titip beli makanan, cetak dokumen, dan antar paket sekitar kampus"
              />
            </label>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button type="submit" className="button-primary" disabled={savingService}>
                <Save size={15} /> {savingService ? 'Menyimpan…' : 'Simpan profil layanan'}
              </button>
              {location && (
                <button
                  type="button"
                  className="button-secondary"
                  disabled={savingService}
                  onClick={() => savePartnerService(null, true)}
                >
                  <LocateFixed size={15} /> Samakan titik layanan dengan posisi kurir
                </button>
              )}
            </div>
          </form>
        </section>
      )}

      {chatOrder && <OrderChatModal order={chatOrder} onClose={() => setChatOrder(null)} />}
    </div>
  );
}