import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, LocateFixed, MapPin, PackagePlus, Route, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import MapViewer from '../components/MapViewer.jsx';
import { CAMPUS_CENTER, CAMPUS_PRESETS } from '../data/campus.js';
import { formatRupiah } from '../utils/formatters.js';

const initialPoint = { lat: CAMPUS_CENTER.lat, lng: CAMPUS_CENTER.lng };

function formatDuration(seconds) {
  const totalMinutes = Math.ceil(Number(seconds || 0) / 60);
  if (totalMinutes < 60) {
    return `${totalMinutes} menit`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const remMinutes = totalMinutes - hours * 60;
  return `${hours} jam ${remMinutes} menit`;
}

export default function CustomerPage() {
  const { user } = useAuth();
  const hasSavedLocation = user.location_lat !== null && user.location_lat !== undefined && user.location_lng !== null && user.location_lng !== undefined;
  const savedLocation = hasSavedLocation
    ? { lat: Number(user.location_lat), lng: Number(user.location_lng) }
    : initialPoint;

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
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [pickupResolved, setPickupResolved] = useState(true);
  const [destinationResolved, setDestinationResolved] = useState(true);
  const [pickupResults, setPickupResults] = useState([]);
  const [destinationResults, setDestinationResults] = useState([]);
  const [searchingLocation, setSearchingLocation] = useState('');
  const [paymentProof, setPaymentProof] = useState(null);
  const [copyMessage, setCopyMessage] = useState('');
  const proofInputRef = useRef(null);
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
  const proofPreview = useMemo(() => (paymentProof ? URL.createObjectURL(paymentProof) : ''), [paymentProof]);

  useEffect(() => () => {
    if (proofPreview) URL.revokeObjectURL(proofPreview);
  }, [proofPreview]);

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
      setPickupResolved(true);
      setPickupResults([]);
    } else {
      setDestination(point);
      setDestinationAddress(`Titik peta ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`);
      setDestinationPreset('');
      setDestinationResolved(true);
      setDestinationResults([]);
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
      setPickupResolved(true);
      setPickupResults([]);
    } else {
      setDestination(preset.location);
      setDestinationAddress(preset.address);
      setDestinationPreset(preset.id);
      setDestinationResolved(true);
      setDestinationResults([]);
    }
    setError('');
  };

  const searchAddress = async (field) => {
    const address = field === 'pickup' ? pickupAddress : destinationAddress;
    setSearchingLocation(field);
    setError('');
    try {
      const { results } = await apiRequest(`/geocoding/search?q=${encodeURIComponent(address)}`);
      if (field === 'pickup') setPickupResults(results);
      else setDestinationResults(results);
      if (!results.length) setError(`Alamat ${field === 'pickup' ? 'jemput' : 'tujuan'} tidak ditemukan. Coba preset atau titik di peta.`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSearchingLocation('');
    }
  };

  const chooseAddress = (field, result) => {
    const point = { lat: result.lat, lng: result.lng };
    if (field === 'pickup') {
      setPickup(point);
      setPickupAddress(result.label.slice(0, 255));
      setPickupResolved(true);
      setPickupPreset('');
      setPickupResults([]);
    } else {
      setDestination(point);
      setDestinationAddress(result.label.slice(0, 255));
      setDestinationResolved(true);
      setDestinationPreset('');
      setDestinationResults([]);
    }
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
        if (pointMode === 'pickup') {
          setPickupAddress(address);
          setPickupResolved(true);
        } else {
          setDestinationAddress(address);
          setDestinationResolved(true);
        }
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

  const copyPaymentNumber = async (number) => {
    try {
      await navigator.clipboard.writeText(number);
      setCopyMessage('Nomor rekening berhasil disalin.');
    } catch (copyError) {
      setCopyMessage('Tidak dapat menyalin otomatis. Silakan salin nomor yang tertera.');
    }
  };

  const setProofFile = (file) => {
    if (file && (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 5 * 1024 * 1024)) {
      setError('Bukti pembayaran harus berupa JPG/PNG dengan ukuran maksimal 5 MB.');
      setPaymentProof(null);
      if (proofInputRef.current) proofInputRef.current.value = '';
      return;
    }
    setError('');
    setPaymentProof(file || null);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!pickupResolved || !destinationResolved) {
      setError('Cari dan pilih hasil alamat agar koordinat lokasi sesuai, atau pilih preset/klik peta.');
      return;
    }
    if (paymentMethod !== 'CASH' && !paymentProof) {
      setError('Unggah bukti pembayaran untuk Transfer Bank atau E-Wallet.');
      return;
    }
    setSubmitting(true);
    setError('');
    setMessage('');
    try {
      const body = new FormData();
      body.append('pickup_address', pickupAddress);
      body.append('destination_address', destinationAddress);
      body.append('item_description', itemDescription);
      body.append('pickup_lat', String(pickup.lat));
      body.append('pickup_lng', String(pickup.lng));
      body.append('destination_lat', String(destination.lat));
      body.append('destination_lng', String(destination.lng));
      body.append('partner_service_id', String(Number(serviceId)));
      body.append('payment_method', paymentMethod);
      if (paymentProof) body.append('payment_proof', paymentProof);
      const { order } = await apiRequest('/orders', {
        method: 'POST',
        body
      });
      setMessage(`Pesanan ${order.order_code} dibuat. Status awal: Menunggu kurir.`);
      setItemDescription('');
      setPaymentProof(null);
      if (proofInputRef.current) proofInputRef.current.value = '';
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
                <option value="">Pilih lokasi kampus...</option>
                {CAMPUS_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>{preset.label || preset.name || preset.address}</option>
                ))}
              </select>
            </label>
            <label className="field-label">Preset titik tujuan
              <select value={destinationPreset} onChange={(event) => selectPreset('destination', event.target.value)}>
                <option value="">Pilih lokasi kampus...</option>
                {CAMPUS_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>{preset.label || preset.name || preset.address}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="preset-grid">
            <div className="location-search-field">
              <label className="field-label" htmlFor="pickup-address">Alamat / nama lokasi jemput</label>
              <div className="location-search-input">
                <input id="pickup-address" value={pickupAddress} onChange={(event) => { setPickupAddress(event.target.value); setPickupResolved(false); setPickupResults([]); }} maxLength={255} required placeholder="Ketik alamat atau nama tempat" />
                <button type="button" className="button-secondary compact" onClick={() => searchAddress('pickup')} disabled={searchingLocation === 'pickup' || pickupAddress.trim().length < 3}><Search size={14} />{searchingLocation === 'pickup' ? 'Mencari…' : 'Cari'}</button>
              </div>
              {!pickupResolved && <small className="location-resolution-hint">Pilih hasil pencarian supaya titik jemput di peta ikut diperbarui.</small>}
              {pickupResults.length > 0 && <div className="location-search-results">{pickupResults.map((result, index) => <button key={`${result.lat}-${result.lng}-${index}`} type="button" onClick={() => chooseAddress('pickup', result)}>{result.label}</button>)}</div>}
            </div>
            <div className="location-search-field">
              <label className="field-label" htmlFor="destination-address">Alamat / nama lokasi tujuan</label>
              <div className="location-search-input">
                <input id="destination-address" value={destinationAddress} onChange={(event) => { setDestinationAddress(event.target.value); setDestinationResolved(false); setDestinationResults([]); }} maxLength={255} required placeholder="Ketik alamat atau nama tempat" />
                <button type="button" className="button-secondary compact" onClick={() => searchAddress('destination')} disabled={searchingLocation === 'destination' || destinationAddress.trim().length < 3}><Search size={14} />{searchingLocation === 'destination' ? 'Mencari…' : 'Cari'}</button>
              </div>
              {!destinationResolved && <small className="location-resolution-hint">Pilih hasil pencarian supaya titik tujuan di peta ikut diperbarui.</small>}
              {destinationResults.length > 0 && <div className="location-search-results">{destinationResults.map((result, index) => <button key={`${result.lat}-${result.lng}-${index}`} type="button" onClick={() => chooseAddress('destination', result)}>{result.label}</button>)}</div>}
            </div>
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
                <option value="CASH">Tunai</option>
                <option value="TRANSFER">Transfer Bank</option>
                <option value="E_WALLET">E-Wallet</option>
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
            <small>Biaya admin CampusGo 10%: {formatRupiah(Math.round(measurement.delivery_fee * 0.1))} · Pendapatan bersih kurir: {formatRupiah(measurement.delivery_fee - Math.round(measurement.delivery_fee * 0.1))}</small>
          </div>}
          {paymentMethod !== 'CASH' && <div className="payment-instructions">
            <strong>{paymentMethod === 'TRANSFER' ? 'Rekening resmi CampusGo' : 'Tujuan E-Wallet resmi CampusGo'}</strong>
            <span>{paymentMethod === 'TRANSFER' ? 'BRI · 1234-01-009876-53-2 · a.n. CampusGo Official' : 'DANA / GoPay · 0812-3456-7890 · a.n. CampusGo Official'}</span>
            <button type="button" className="button-secondary compact" onClick={() => copyPaymentNumber(paymentMethod === 'TRANSFER' ? '1234-01-009876-53-2' : '0812-3456-7890')}><Copy size={14} />Salin Nomor</button>
            {copyMessage && <small role="status">{copyMessage}</small>}
            <label className="field-label">Upload bukti pembayaran (JPG/PNG, maks. 5 MB)
              <input ref={proofInputRef} type="file" accept="image/jpeg,image/png,.jpg,.jpeg,.png" required onChange={(event) => setProofFile(event.target.files?.[0])} />
            </label>
            {proofPreview && <img className="payment-proof-preview" src={proofPreview} alt="Pratinjau bukti pembayaran" />}
          </div>}
          <button className="button-primary full-width" type="submit" disabled={submitting || measuring || !measurement || zoneLoading || !zoneValidation?.valid || !serviceId || !services.length || !pickupResolved || !destinationResolved || (paymentMethod !== 'CASH' && !paymentProof)}>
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