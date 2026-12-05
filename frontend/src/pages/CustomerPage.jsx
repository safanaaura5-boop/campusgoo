import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, MapPin, PackagePlus, Route } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import MapViewer from '../components/MapViewer.jsx';
import { CAMPUS_CENTER } from '../data/mockDatabase.js';
import { formatRupiah, paymentMethodLabels } from '../utils/formatters.js';

const initialPoint = { lat: CAMPUS_CENTER.lat, lng: CAMPUS_CENTER.lng };
const formatDuration = (seconds) => {
  const minutes = Math.ceil(Number(seconds || 0) / 60);
  return minutes < 60 ? `${minutes} menit` : `${Math.floor(minutes / 60)} jam ${minutes % 60} menit`;
};

export default function CustomerPage() {
  const { user } = useAuth();
  const savedLocation = user.location_lat == null || user.location_lng == null
    ? initialPoint
    : { lat: Number(user.location_lat), lng: Number(user.location_lng) };
  const [pickup, setPickup] = useState(savedLocation);
  const [destination, setDestination] = useState({ lat: savedLocation.lat + 0.0012, lng: savedLocation.lng + 0.001 });
  const [pickupAddress, setPickupAddress] = useState('Lokasi saya, area Kampus UBB');
  const [destinationAddress, setDestinationAddress] = useState('Tujuan di sekitar Kampus UBB');
  const [itemDescription, setItemDescription] = useState('');
  const [pointMode, setPointMode] = useState('pickup');
  const [services, setServices] = useState([]);
  const [serviceId, setServiceId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('E_WALLET');
  const [zones, setZones] = useState(null);
  const [measurement, setMeasurement] = useState(null);
  const [loadingServices, setLoadingServices] = useState(true);
  const [measuring, setMeasuring] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([apiRequest('/partner/services'), apiRequest('/spatial/zones')])
      .then(([{ services: available }, { zones: zoneFeatures }]) => {
        if (!active) return;
        setServices(available);
        setServiceId(available[0] ? String(available[0].id) : '');
        setZones(zoneFeatures);
      })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoadingServices(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({
      from_lat: String(pickup.lat),
      from_lng: String(pickup.lng),
      to_lat: String(destination.lat),
      to_lng: String(destination.lng)
    });
    setMeasuring(true);
    setMeasurement(null);
    apiRequest(`/spatial/distance?${query}`)
      .then((result) => { if (active) setMeasurement(result); })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setMeasuring(false); });
    return () => { active = false; };
  }, [pickup, destination]);

  const routes = useMemo(() => ({
    type: 'FeatureCollection',
    features: measurement?.route ? [measurement.route] : []
  }), [measurement]);

  const updateMapPoint = (point) => {
    if (pointMode === 'pickup') {
      setPickup(point);
      setPickupAddress(`Titik peta ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`);
    } else {
      setDestination(point);
      setDestinationAddress(`Titik peta ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`);
    }
    setError('');
  };

  const submit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    setMessage('');
    try {
      const { order } = await apiRequest('/orders', {
        method: 'POST',
        body: JSON.stringify({
          pickup_address: pickupAddress,
          destination_address: destinationAddress,
          item_description: itemDescription,
          pickup_lat: pickup.lat,
          pickup_lng: pickup.lng,
          destination_lat: destination.lat,
          destination_lng: destination.lng,
          partner_service_id: Number(serviceId),
          payment_method: paymentMethod
        })
      });
      setMessage(`Pesanan ${order.order_code} dibuat. Status awal: Menunggu kurir.`);
      setItemDescription('');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="page-stack">
      <div className="page-title-row">
        <div><span className="eyebrow">Layanan pelanggan</span><h1>Buat pesanan kurir</h1><p>Pilih titik jemput, tujuan, dan mitra. Jarak serta tarif dihitung oleh API spasial.</p></div>
        <Link className="button-secondary" to="/customer/activity">Lihat pesanan saya</Link>
      </div>
      {error && <div className="notice error" role="alert">{error}</div>}
      {message && <div className="notice" role="status">{message} <Link to="/customer/activity">Pantau pesanan</Link></div>}
      <section className="panel order-booking-grid">
        <form className="booking-form" onSubmit={submit}>
          <div className="section-heading"><span className="section-icon"><PackagePlus size={20} /></span><div><h2>Detail pengiriman</h2><p>Pesanan baru akan berstatus menunggu kurir.</p></div></div>
          <label className="field-label">Barang yang dikirim
            <input value={itemDescription} onChange={(event) => setItemDescription(event.target.value)} maxLength={255} required placeholder="Contoh: Dokumen tugas dalam map" />
          </label>
          <label className="field-label">Mitra / layanan terverifikasi
            <select value={serviceId} onChange={(event) => setServiceId(event.target.value)} required disabled={loadingServices || !services.length}>
              <option value="">{loadingServices ? 'Memuat layanan…' : 'Pilih layanan mitra'}</option>
              {services.map((service) => <option key={service.id} value={service.id}>{service.service_name} · {service.partner_name}</option>)}
            </select>
          </label>
          {!loadingServices && services.length === 0 && <div className="notice error">Belum ada layanan mitra yang disetujui Admin, sehingga pesanan belum dapat dibuat.</div>}
          <div className="preset-grid">
            <label className="field-label">Alamat jemput<input value={pickupAddress} onChange={(event) => setPickupAddress(event.target.value)} maxLength={255} required /></label>
            <label className="field-label">Alamat tujuan<input value={destinationAddress} onChange={(event) => setDestinationAddress(event.target.value)} maxLength={255} required /></label>
          </div>
          <div className="map-pick-controls">
            <span>Pilih titik pada peta</span>
            <div>
              <button type="button" className={`map-pick-button ${pointMode === 'pickup' ? 'active' : ''}`} onClick={() => setPointMode('pickup')}><ArrowUp size={13} /> Jemput</button>
              <button type="button" className={`map-pick-button ${pointMode === 'destination' ? 'active' : ''}`} onClick={() => setPointMode('destination')}><ArrowDown size={13} /> Tujuan</button>
            </div>
          </div>
          <MapViewer
            center={pickup}
            pickup={pickup}
            destination={destination}
            zones={zones}
            routes={routes}
            pointMode={pointMode}
            onMapClick={updateMapPoint}
            className="booking-map"
          />
          <div className="preset-grid payment-fields">
            <label className="field-label">Metode pembayaran
              <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
                {Object.entries(paymentMethodLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <div className="estimated-cost" aria-live="polite">
              <span>{measuring ? 'Menghitung jarak spasial…' : measurement ? `${measurement.distance_km.toFixed(2)} km · ±${formatDuration(measurement.duration_seconds)}` : 'Jarak belum tersedia'}</span>
              <strong>{measurement ? formatRupiah(measurement.delivery_fee) : '—'}</strong>
            </div>
          </div>
          {measurement && <div className="coordinate-summary"><span><MapPin size={14} />Jarak database: {(measurement.distance_meters < 1000 ? `${measurement.distance_meters.toFixed(0)} m` : `${measurement.distance_km.toFixed(2)} km`)}</span></div>}
          <button className="button-primary full-width" type="submit" disabled={submitting || measuring || !measurement || !serviceId || !services.length}>
            <PackagePlus size={17} />{submitting ? 'Membuat pesanan…' : 'Buat pesanan'}
          </button>
        </form>
        <aside className="booking-aside">
          <div className="section-heading"><span className="section-icon"><Route size={20} /></span><div><h2>Rute pengiriman</h2><p>Garis pada peta berasal dari query ST_AsGeoJSON.</p></div></div>
          <div className="route-summary-card">
            <span>Jarak & waktu estimasi</span>
            <strong>{measurement ? `${measurement.distance_km.toFixed(2)} km` : measuring ? 'Menghitung…' : '—'}</strong>
            <small>{measurement ? `Sekitar ${formatDuration(measurement.duration_seconds)}` : 'Pilih titik jemput dan tujuan.'}</small>
          </div>
          <div className="route-summary-card">
            <span>Ongkos kirim</span>
            <strong>{measurement ? formatRupiah(measurement.delivery_fee) : '—'}</strong>
            <small>Pembayaran dicatat sebagai transaksi berstatus menunggu.</small>
          </div>
        </aside>
      </section>
    </div>
  );
}
