import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, LocateFixed, MapPin, PackagePlus, Route } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import MapViewer from '../components/MapViewer.jsx';
import { CAMPUS_CENTER, CAMPUS_PRESETS } from '../data/campus.js';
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
  const [pickupPreset, setPickupPreset] = useState('');
  const [destinationPreset, setDestinationPreset] = useState('');
  const [itemDescription, setItemDescription] = useState('');
  const [pointMode, setPointMode] = useState('pickup');
  const [services, setServices] = useState([]);
  const [serviceId, setServiceId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('E_WALLET');
  const [zones, setZones] = useState(null);
  const [measurement, setMeasurement] = useState(null);
  const [zoneValidation, setZoneValidation] = useState(null);
  const [zoneLoading, setZoneLoading] = useState(true);
  const [zoneError, setZoneError] = useState('');
  const [nearbyCouriers, setNearbyCouriers] = useState([]);
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [nearbyError, setNearbyError] = useState('');
  const [radiusKm, setRadiusKm] = useState(2);
  const [loadingServices, setLoadingServices] = useState(true);
  const [measuring, setMeasuring] = useState(false);
  const [locating, setLocating] = useState(false);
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

  useEffect(() => {
    let active = true;
    setZoneValidation(null);
    setZoneError('');
    setZoneLoading(true);
    apiRequest('/spatial/validate-order-points', {
      method: 'POST',
      body: JSON.stringify({
        pickup_lat: pickup.lat,
        pickup_lng: pickup.lng,
        destination_lat: destination.lat,
        destination_lng: destination.lng
      })
    })
      .then((result) => { if (active) setZoneValidation(result); })
      .catch((requestError) => { if (active) setZoneError(requestError.message); })
      .finally(() => { if (active) setZoneLoading(false); });
    return () => { active = false; };
  }, [pickup, destination]);

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({
      lat: String(pickup.lat),
      lng: String(pickup.lng),
      radius_km: String(radiusKm)
    });
    setNearbyLoading(true);
    setNearbyError('');
    apiRequest(`/spatial/nearby?${query}`)
      .then(({ results }) => {
        if (active) {
          setNearbyCouriers(results
            .filter((item) => item.entity_type === 'courier' && item.availability === 'available')
            .map((item) => ({
              courier_id: `nearby-${item.id}`,
              full_name: item.name,
              vehicle_type: item.vehicle_type,
              marker_type: 'courier',
              current_location: { lat: Number(item.location_lat), lng: Number(item.location_lng) }
            })));
        }
      })
      .catch((requestError) => { if (active) setNearbyError(requestError.message); })
      .finally(() => { if (active) setNearbyLoading(false); });
    return () => { active = false; };
  }, [pickup, radiusKm]);

  const routes = useMemo(() => ({
    type: 'FeatureCollection',
    features: measurement?.route ? [measurement.route] : []
  }), [measurement]);

  const updateMapPoint = (point) => {
    if (pointMode === 'pickup') {
      setPickup(point);
      setPickupAddress(`Titik peta ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`);
      setPickupPreset('');
    } else {
      setDestination(point);
      setDestinationAddress(`Titik peta ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`);
      setDestinationPreset('');
    }
    setError('');
  };

  const selectPreset = (field, presetId) => {
    const preset = CAMPUS_PRESETS.find((item) => item.id === presetId);
    if (!preset) return;
    if (field === 'pickup') {
      setPickup(preset.location);
      setPickupAddress(preset.address);
      setPickupPreset(preset.id);
    } else {
      setDestination(preset.location);
      setDestinationAddress(preset.address);
      setDestinationPreset(preset.id);
    }
    setError('');
  };

  const useGps = () => {
    setError('');
    if (!navigator.geolocation) {
      setError('Browser ini tidak mendukung GPS. Pilih preset atau klik titik pada peta.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const point = { lat: coords.latitude, lng: coords.longitude };
        updateMapPoint(point);
        const address = `Lokasi GPS (${point.lat.toFixed(5)}, ${point.lng.toFixed(5)})`;
        if (pointMode === 'pickup') setPickupAddress(address);
        else setDestinationAddress(address);
        setLocating(false);
      },
      (geoError) => {
        setLocating(false);
        setError(geoError.code === geoError.PERMISSION_DENIED
          ? 'Izin lokasi ditolak. Pilih preset atau titik secara manual di peta.'
          : `Lokasi GPS tidak dapat dibaca: ${geoError.message}`);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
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
            <label className="field-label">Preset titik jemput
              <select value={pickupPreset} onChange={(event) => selectPreset('pickup', event.target.value)}>
                <option value="">Pilih lokasi kampus…</option>
                {CAMPUS_PRESETS.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
              </select>
            </label>
            <label className="field-label">Preset titik tujuan
              <select value={destinationPreset} onChange={(event) => selectPreset('destination', event.target.value)}>
                <option value="">Pilih lokasi kampus…</option>
                {CAMPUS_PRESETS.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
              </select>
            </label>
          </div>
          <div className="preset-grid">
            <label className="field-label">Alamat jemput<input value={pickupAddress} onChange={(event) => setPickupAddress(event.target.value)} maxLength={255} required /></label>
            <label className="field-label">Alamat tujuan<input value={destinationAddress} onChange={(event) => setDestinationAddress(event.target.value)} maxLength={255} required /></label>
          </div>
          <div className="map-pick-controls">
            <span>Pilih titik pada peta</span>
            <div>
              <button type="button" className={`map-pick-button ${pointMode === 'pickup' ? 'active' : ''}`} onClick={() => setPointMode('pickup')}><ArrowUp size={13} /> Jemput</button>
              <button type="button" className={`map-pick-button ${pointMode === 'destination' ? 'active' : ''}`} onClick={() => setPointMode('destination')}><ArrowDown size={13} /> Tujuan</button>
              <button type="button" className="map-pick-button" onClick={useGps} disabled={locating}><LocateFixed size={13} />{locating ? 'Mencari GPS…' : 'Gunakan GPS'}</button>
            </div>
          </div>
          <div className="radius-search-controls">
            <span>Radius pencarian kurir terdekat dari titik jemput</span>
            <div role="group" aria-label="Radius pencarian kurir">
              {[2, 5].map((radius) => <button key={radius} type="button" className={radiusKm === radius ? 'active' : ''} aria-pressed={radiusKm === radius} onClick={() => setRadiusKm(radius)}>{radius} km</button>)}
            </div>
          </div>
          {nearbyError && <div className="notice error" role="alert">Kurir sekitar tidak dapat dimuat: {nearbyError}</div>}
          {!nearbyError && <div className="radius-search-hint" role="status">{nearbyLoading ? 'Mencari kurir tersedia…' : `${nearbyCouriers.length} kurir tersedia dalam radius ${radiusKm} km.`} Lingkaran biru pada peta menunjukkan radius pencarian.</div>}
          <MapViewer
            center={pickup}
            pickup={pickup}
            destination={destination}
            couriers={nearbyCouriers}
            zones={zones}
            routes={routes}
            radiusCenter={pickup}
            radiusMeters={radiusKm * 1000}
            pointMode={pointMode}
            onMapClick={updateMapPoint}
            className="booking-map"
          />
          {zoneLoading && <div className="zone-membership pending" role="status">Memeriksa titik jemput dan tujuan terhadap zona kampus…</div>}
          {zoneError && <div className="notice error" role="alert">Validasi zona gagal: {zoneError}</div>}
          {zoneValidation && <div className="order-zone-status">
            <div className={`zone-membership ${zoneValidation.pickup.inside ? 'inside' : 'outside'}`} role="status">
              Titik jemput: {zoneValidation.pickup.inside ? `di dalam ${zoneValidation.pickup.zones.join(', ')}` : 'di luar zona layanan'} · {zoneValidation.pickup.predicate}.
            </div>
            <div className={`zone-membership ${zoneValidation.destination.inside ? 'inside' : 'outside'}`} role="status">
              Titik tujuan: {zoneValidation.destination.inside ? `di dalam ${zoneValidation.destination.zones.join(', ')}` : 'di luar zona layanan'} · {zoneValidation.destination.predicate}.
            </div>
          </div>}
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
          {measurement?.pricing && <div className="pricing-breakdown">
            <span>Rincian ongkos</span>
            <small>Tarif dasar {formatRupiah(measurement.pricing.base_fee)} + {formatRupiah(measurement.pricing.per_km_fee)} × {measurement.pricing.billable_km} km (pembulatan ke atas)</small>
          </div>}
          <button className="button-primary full-width" type="submit" disabled={submitting || measuring || !measurement || zoneLoading || !zoneValidation?.valid || !serviceId || !services.length}>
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
            <small>{measurement?.pricing ? `Tarif dasar ${formatRupiah(measurement.pricing.base_fee)} + ${formatRupiah(measurement.pricing.per_km_fee)} per km (dibulatkan naik).` : 'Pembayaran dicatat sebagai transaksi berstatus menunggu.'}</small>
          </div>
        </aside>
      </section>
    </div>
  );
}
