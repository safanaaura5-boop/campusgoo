import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Award,
  Bike,
  CheckCircle2,
  Crosshair,
  FileText,
  Info,
  MapPin,
  Navigation,
  Package,
  Search,
  ShieldCheck,
  Star,
  Store,
  Upload,
  UserCheck,
  Wallet
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../api.js';
import MapViewer from '../components/MapViewer.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { PICKUP_AREA_PRESETS, UBB_CAMPUS_BUILDINGS } from '../data/campus.js';
import { formatRupiah } from '../utils/formatters.js';
import './CustomerPage.css';

function normalizePreset(item, index) {
  const label = item.label || item.name || `Lokasi ${index + 1}`;
  const address = item.address || label;
  const lat = Number(item.location?.lat ?? item.lat);
  const lng = Number(item.location?.lng ?? item.lng);
  const category = item.category || item.group || '';
  return {
    id: item.id || `${label}-${index}`,
    label,
    address,
    lat,
    lng,
    category
  };
}

function haversineMeters(a, b) {
  if (!a || !b) return null;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const earthRadius = 6371000;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * earthRadius * Math.asin(Math.min(1, Math.sqrt(h)));
}

function formatDistanceLabel(meters) {
  if (meters == null || !Number.isFinite(meters)) return '—';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

function renderStars(score) {
  const rounded = Math.max(0, Math.min(5, Math.round(Number(score || 0))));
  return `${'★'.repeat(rounded)}${'☆'.repeat(5 - rounded)}`;
}

function availabilityLabel(status) {
  const normalized = String(status || '').toUpperCase();
  if (normalized === 'AVAILABLE') return 'Siap Antar';
  if (normalized === 'BUSY') return 'Sedang Mengantar';
  return 'Offline';
}

export default function CustomerPage() {
  const pickupPresets = useMemo(
    () => (Array.isArray(PICKUP_AREA_PRESETS) ? PICKUP_AREA_PRESETS.map(normalizePreset) : []),
    []
  );
  const buildingPresets = useMemo(
    () => (Array.isArray(UBB_CAMPUS_BUILDINGS) ? UBB_CAMPUS_BUILDINGS.map(normalizePreset) : []),
    []
  );

  const groupedBuildings = useMemo(() => {
    const groups = new Map();
    for (const item of buildingPresets) {
      const key = item.category || 'Gedung & Fasilitas Kampus Terpadu UBB';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }
    return Array.from(groups.entries());
  }, [buildingPresets]);

  const initialPickup = pickupPresets[0] || {
    address: 'Simpang & Pasar Balunijuk',
    lat: -2.0768,
    lng: 106.0825
  };
  const initialDropoff = buildingPresets[0] || {
    address: 'Kampus Terpadu UBB (Balunijuk)',
    lat: -2.0705,
    lng: 106.0772
  };

  const [profileUser, setProfileUser] = useState(null);
  const [services, setServices] = useState([]);
  const [zones, setZones] = useState(null);
  const [nearbyCouriers, setNearbyCouriers] = useState([]);
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [partnerFilter, setPartnerFilter] = useState('all');

  const [selectedPickupPresetId, setSelectedPickupPresetId] = useState(initialPickup.id || '');
  const [pickupAddress, setPickupAddress] = useState(initialPickup.address);
  const [pickupPoint, setPickupPoint] = useState({ lat: initialPickup.lat, lng: initialPickup.lng });

  const [selectedDropoffPresetId, setSelectedDropoffPresetId] = useState(initialDropoff.id || '');
  const [dropoffAddress, setDropoffAddress] = useState(initialDropoff.address);
  const [destinationPoint, setDestinationPoint] = useState({ lat: initialDropoff.lat, lng: initialDropoff.lng });

  const [mapClickTarget, setMapClickTarget] = useState('pickup');

  const [pickupSearchQuery, setPickupSearchQuery] = useState('');
  const [pickupSearchResults, setPickupSearchResults] = useState([]);
  const [searchingPickup, setSearchingPickup] = useState(false);

  const [dropoffSearchQuery, setDropoffSearchQuery] = useState('');
  const [dropoffSearchResults, setDropoffSearchResults] = useState([]);
  const [searchingDropoff, setSearchingDropoff] = useState(false);

  const [itemDescription, setItemDescription] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('E_WALLET');
  const [paymentProof, setPaymentProof] = useState(null);

  const [quote, setQuote] = useState(null);
  const [zoneValidation, setZoneValidation] = useState(null);
  const [createdOrder, setCreatedOrder] = useState(null);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest('/partner/services'),
      apiRequest('/spatial/zones').catch(() => ({ zones: null })),
      apiRequest('/auth/me').catch(() => ({ user: null }))
    ])
      .then(([servicesRes, zonesRes, meRes]) => {
        if (!active) return;
        setServices(servicesRes.services || []);
        setZones(zonesRes.zones || null);
        setProfileUser(meRes.user || null);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!pickupPoint || !Number.isFinite(pickupPoint.lat) || !Number.isFinite(pickupPoint.lng)) return undefined;
    let active = true;
    apiRequest(`/spatial/nearby?lat=${pickupPoint.lat}&lng=${pickupPoint.lng}&radius_km=25`)
      .then((res) => {
        if (active) setNearbyCouriers(res.results || []);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [pickupPoint]);

  useEffect(() => {
    if (
      !pickupPoint || !destinationPoint ||
      !Number.isFinite(pickupPoint.lat) || !Number.isFinite(pickupPoint.lng) ||
      !Number.isFinite(destinationPoint.lat) || !Number.isFinite(destinationPoint.lng)
    ) {
      return undefined;
    }
    let active = true;
    Promise.all([
      apiRequest(`/spatial/distance?from_lat=${pickupPoint.lat}&from_lng=${pickupPoint.lng}&to_lat=${destinationPoint.lat}&to_lng=${destinationPoint.lng}`),
      apiRequest('/spatial/validate-order-points', {
        method: 'POST',
        body: JSON.stringify({
          pickup_lat: pickupPoint.lat,
          pickup_lng: pickupPoint.lng,
          destination_lat: destinationPoint.lat,
          destination_lng: destinationPoint.lng
        })
      })
    ])
      .then(([distanceRes, validationRes]) => {
        if (!active) return;
        setQuote(distanceRes);
        setZoneValidation(validationRes);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      });
    return () => { active = false; };
  }, [pickupPoint, destinationPoint]);

  const selectedService = useMemo(() => {
    if (!selectedServiceId) return null;
    return services.find((item) => String(item.id) === String(selectedServiceId)) || null;
  }, [services, selectedServiceId]);

  const visibleServices = useMemo(() => {
    if (partnerFilter === 'available') {
      return services.filter((item) => String(item.availability_status || '').toUpperCase() === 'AVAILABLE');
    }
    return services;
  }, [services, partnerFilter]);

  const selectedPartnerDistance = useMemo(() => {
    if (!selectedService || selectedService.location_lat == null || selectedService.location_lng == null || !pickupPoint) {
      return null;
    }
    return haversineMeters(
      { lat: Number(selectedService.location_lat), lng: Number(selectedService.location_lng) },
      pickupPoint
    );
  }, [selectedService, pickupPoint]);

  const mapCouriers = useMemo(() => {
    const markers = [];
    if (selectedService && selectedService.location_lat != null && selectedService.location_lng != null) {
      markers.push({
        courier_id: `partner-${selectedService.id}`,
        full_name: `${selectedService.service_name} (${selectedService.partner_name})`,
        current_location: {
          lat: Number(selectedService.location_lat),
          lng: Number(selectedService.location_lng)
        },
        vehicle_type: selectedService.vehicle_type || 'MOTORCYCLE',
        marker_type: 'courier'
      });
    }
    for (const item of nearbyCouriers.slice(0, 8)) {
      if (item.entity_type !== 'courier') continue;
      markers.push({
        courier_id: `nearby-${item.id}`,
        full_name: `${item.name} · ${formatDistanceLabel(item.distance_meters)}`,
        current_location: { lat: Number(item.location_lat), lng: Number(item.location_lng) },
        vehicle_type: item.vehicle_type || 'MOTORCYCLE',
        marker_type: 'courier'
      });
    }
    return markers;
  }, [selectedService, nearbyCouriers]);

  const previewRoutes = useMemo(() => ({
    type: 'FeatureCollection',
    features: quote?.route ? [quote.route] : []
  }), [quote]);

  const applyLocationToTarget = useCallback((target, label, lat, lng, presetId = '') => {
    const point = { lat: Number(lat), lng: Number(lng) };
    if (target === 'pickup') {
      if (label !== null) setPickupAddress(label);
      setPickupPoint(point);
      setSelectedPickupPresetId(presetId);
      setPickupSearchResults([]);
    } else {
      if (label !== null) setDropoffAddress(label);
      setDestinationPoint(point);
      setSelectedDropoffPresetId(presetId);
      setDropoffSearchResults([]);
    }
    setError('');
  }, []);

  const handleSearchTargetAddress = async (target) => {
    const query = (target === 'pickup' ? pickupSearchQuery : dropoffSearchQuery).trim();
    if (query.length < 3) {
      setError('Masukkan nama lokasi atau jalan minimal 3 karakter.');
      return;
    }
    if (target === 'pickup') setSearchingPickup(true);
    else setSearchingDropoff(true);
    setError('');
    try {
      const res = await apiRequest(`/geocoding/search?q=${encodeURIComponent(query)}`);
      const results = res.results || [];
      if (target === 'pickup') setPickupSearchResults(results);
      else setDropoffSearchResults(results);
      if (!results.length) {
        setMessage('Alamat tidak ditemukan. Coba pilih daftar area cepat atau klik titik langsung di peta.');
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      if (target === 'pickup') setSearchingPickup(false);
      else setSearchingDropoff(false);
    }
  };

  const handleUseGpsForTarget = (target) => {
    if (!navigator.geolocation) {
      setError('Browser tidak mendukung GPS. Silakan pilih titik langsung di peta.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        applyLocationToTarget(target, `Lokasi GPS Saya (${lat}, ${lng})`, lat, lng, '');
        setMessage(
          target === 'pickup'
            ? 'Titik penjemputan diperbarui sesuai lokasi GPS Anda.'
            : 'Titik tujuan diperbarui sesuai lokasi GPS Anda.'
        );
      },
      () => setError('Gagal mengakses GPS perangkat. Pastikan izin lokasi aktif atau klik titik di peta.'),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleUseProfileLocationForTarget = (target) => {
    if (!profileUser || profileUser.location_lat == null || profileUser.location_lng == null) {
      setError('Lokasi tersimpan belum diatur di halaman Profil Anda.');
      return;
    }
    const lat = Number(Number(profileUser.location_lat).toFixed(6));
    const lng = Number(Number(profileUser.location_lng).toFixed(6));
    applyLocationToTarget(target, `Lokasi Profil (${profileUser.name})`, lat, lng, '');
    setMessage(
      target === 'pickup'
        ? 'Titik penjemputan menggunakan lokasi tersimpan di profil Anda.'
        : 'Titik tujuan menggunakan lokasi tersimpan di profil Anda.'
    );
  };

  const handleSwapLocations = () => {
    const prevPickupAddr = pickupAddress;
    const prevPickupPt = pickupPoint;
    const prevPickupPreset = selectedPickupPresetId;
    setPickupAddress(dropoffAddress);
    setPickupPoint(destinationPoint);
    setSelectedPickupPresetId(selectedDropoffPresetId);
    setDropoffAddress(prevPickupAddr);
    setDestinationPoint(prevPickupPt);
    setSelectedDropoffPresetId(prevPickupPreset);
  };

  const handleMapClick = (coordsOrLat, maybeLng) => {
    const lat = typeof coordsOrLat === 'object' ? coordsOrLat?.lat : coordsOrLat;
    const lng = typeof coordsOrLat === 'object' ? coordsOrLat?.lng : maybeLng;
    if (lat == null || lng == null) return;
    const formattedLat = Number(lat).toFixed(6);
    const formattedLng = Number(lng).toFixed(6);
    applyLocationToTarget(
      mapClickTarget,
      `Titik Peta (${formattedLat}, ${formattedLng})`,
      formattedLat,
      formattedLng,
      ''
    );
  };

  const handleUsePartnerLocationAsPickup = () => {
    if (!selectedService || selectedService.location_lat == null || selectedService.location_lng == null) return;
    applyLocationToTarget(
      'pickup',
      `${selectedService.service_name} (${selectedService.service_area})`,
      Number(selectedService.location_lat),
      Number(selectedService.location_lng),
      ''
    );
    setMessage(`Titik penjemputan diatur ke pangkalan ${selectedService.service_name}.`);
  };

  const handleSubmitOrder = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');

    if (!pickupAddress.trim() || !dropoffAddress.trim() || !itemDescription.trim()) {
      setError('Alamat penjemputan, alamat tujuan, dan rincian barang wajib diisi.');
      return;
    }
    if (zoneValidation && !zoneValidation.valid) {
      setError('Titik penjemputan atau tujuan berada di luar area layanan CampusGo.');
      return;
    }
    if (paymentMethod !== 'CASH' && !paymentProof) {
      setError('Unggah foto bukti pembayaran (JPG/PNG) untuk Transfer Bank atau E-Wallet.');
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('pickup_address', pickupAddress.trim());
      formData.append('destination_address', dropoffAddress.trim());
      formData.append('dropoff_address', dropoffAddress.trim());
      formData.append('item_description', itemDescription.trim());
      formData.append('pickup_lat', String(pickupPoint.lat));
      formData.append('pickup_lng', String(pickupPoint.lng));
      formData.append('destination_lat', String(destinationPoint.lat));
      formData.append('destination_lng', String(destinationPoint.lng));
      formData.append('dropoff_lat', String(destinationPoint.lat));
      formData.append('dropoff_lng', String(destinationPoint.lng));
      formData.append('payment_method', paymentMethod);
      if (selectedServiceId) {
        formData.append('partner_service_id', String(selectedServiceId));
      }
      if (paymentMethod !== 'CASH' && paymentProof) {
        formData.append('payment_proof', paymentProof);
      }

      const response = await apiRequest('/orders', {
        method: 'POST',
        body: formData
      });
      setCreatedOrder(response.order);
      setItemDescription('');
      setPaymentProof(null);
      setMessage(`Pesanan ${response.order.order_code} berhasil dibuat!`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <div className="app-loading">Memuat formulir pemesanan & data mitra…</div>;

  return (
    <div className="customer-order-page">
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Layanan Antar & Titip Kampus</span>
          <h1>Buat pesanan baru</h1>
          <p>Pilih mitra layanan terverifikasi, tentukan titik jemput & tujuan pada peta, lalu pantau pengantaran langsung.</p>
        </div>
        <div className="activity-header-actions">
          <Link className="button-secondary" to="/activity">Lihat pesanan saya</Link>
        </div>
      </div>

      {error && <div className="notice error" role="alert">{error}</div>}

      {createdOrder && (
        <div className="co-success-banner" role="status">
          <div>
            <strong style={{ color: '#065f46', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '1rem' }}>
              <CheckCircle2 size={17} />
              Pesanan {createdOrder.order_code} Berhasil Dibuat!
            </strong>
            <small style={{ color: '#047857', display: 'block', marginTop: '3px' }}>
              Total Ongkir: <strong>{formatRupiah(createdOrder.total_amount)}</strong>
              {' · '}Jarak Rute: {Number(createdOrder.distance_km).toFixed(2)} km
              {' · '}Estimasi: ±{Math.max(1, Math.ceil(Number(createdOrder.duration_seconds || 180) / 60))} menit
            </small>
          </div>
          <Link className="button-primary" to="/activity">
            Lacak Posisi Kurir di Peta
          </Link>
        </div>
      )}

      {!createdOrder && message && <div className="notice" role="status">{message}</div>}

      <div className="customer-order-grid">
        {/* KOLOM KIRI: FORM PEMESANAN */}
        <section className="panel">
          <div className="section-heading">
            <span className="section-icon"><Package size={20} /></span>
            <div>
              <h2>Detail pesanan & pemilihan mitra</h2>
              <p>Bandingkan deskripsi layanan, cakupan area, dan ulasan mitra sebelum memesan.</p>
            </div>
          </div>

          <form className="customer-form-stack" onSubmit={handleSubmitOrder}>
            {/* Pemilihan Mitra */}
            <div className="co-field">
              <label className="co-label" htmlFor="partner-select">
                <Store size={15} /> Pilih Mitra Layanan / Kurir
              </label>
              <select
                id="partner-select"
                className="co-select"
                value={selectedServiceId}
                onChange={(event) => setSelectedServiceId(event.target.value)}
              >
                <option value="">
                  Semua Mitra Tersedia (Siapa Cepat Dia Dapat · {services.length} mitra terverifikasi)
                </option>
                {services.map((service) => {
                  const ratingText = service.rating != null
                    ? `★ ${Number(service.rating).toFixed(1)} (${service.rating_count})`
                    : 'Baru';
                  return (
                    <option key={service.id} value={service.id}>
                      {service.service_name} · {service.partner_name} [{availabilityLabel(service.availability_status)}] · {ratingText}
                    </option>
                  );
                })}
              </select>
            </div>

            {selectedService ? (
              <article className="co-partner-detail-card">
                <div className="co-partner-header">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '1.02rem', color: '#0f172a' }}>{selectedService.service_name}</strong>
                      <span className="co-verified-pill">
                        <ShieldCheck size={13} /> Mitra Terverifikasi
                      </span>
                    </div>
                    <small style={{ color: '#475569', display: 'block', marginTop: '3px' }}>
                      Pengelola: <strong>{selectedService.partner_name}</strong>
                      {selectedService.partner_phone ? ` · ${selectedService.partner_phone}` : ''}
                    </small>
                  </div>
                  <StatusBadge status={selectedService.availability_status || 'OFFLINE'} />
                </div>

                <div className="co-partner-metrics">
                  <div className="co-metric-box">
                    <span className="co-metric-label">Rating Pelanggan</span>
                    <span className="co-metric-value rating">
                      {selectedService.rating != null
                        ? `${Number(selectedService.rating).toFixed(1)} / 5.0 ${renderStars(selectedService.rating)}`
                        : 'Belum ada ulasan'}
                    </span>
                    <small style={{ color: '#64748b' }}>({selectedService.rating_count} ulasan)</small>
                  </div>

                  <div className="co-metric-box">
                    <span className="co-metric-label">Pengantaran Selesai</span>
                    <span className="co-metric-value">
                      <Bike size={14} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                      {selectedService.completed_deliveries} pengantaran
                    </span>
                  </div>

                  <div className="co-metric-box">
                    <span className="co-metric-label">Jarak ke Titik Jemput</span>
                    <span className="co-metric-value">{formatDistanceLabel(selectedPartnerDistance)}</span>
                  </div>
                </div>

                <div style={{ fontSize: '0.88rem', color: '#1e293b' }}>
                  <strong style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.82rem', color: '#475569' }}>
                    <Info size={14} /> Deskripsi & Spesialisasi Layanan
                  </strong>
                  <p style={{ margin: '4px 0 0', lineHeight: 1.45 }}>
                    {selectedService.description?.trim()
                      ? selectedService.description
                      : 'Melayani pengantaran barang, dokumen kampus, dan titip beli di sekitar Kampus Terpadu UBB dan Pangkalpinang.'}
                  </p>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  <small style={{ color: '#475569' }}>
                    <MapPin size={13} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                    Area Cakupan: <strong>{selectedService.service_area}</strong>
                  </small>
                  {selectedService.location_lat != null && selectedService.location_lng != null && (
                    <button
                      type="button"
                      className="button-secondary compact"
                      onClick={handleUsePartnerLocationAsPickup}
                    >
                      Jemput dari Lokasi Mitra
                    </button>
                  )}
                </div>

                <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '10px' }}>
                  <strong style={{ fontSize: '0.83rem', color: '#475569', display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '8px' }}>
                    <Star size={14} style={{ color: '#f59e0b' }} />
                    Ulasan Pelanggan Terbaru
                  </strong>
                  {selectedService.recent_reviews?.length ? (
                    <div className="co-review-list">
                      {selectedService.recent_reviews.map((review) => (
                        <div key={review.id} className="co-review-item">
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                            <strong>{review.customer_name}</strong>
                            <span style={{ color: '#d97706', fontWeight: 700 }}>
                              {renderStars(review.score)} ({review.score}/5)
                            </span>
                          </div>
                          <p style={{ margin: '3px 0 0', color: '#334155' }}>
                            {review.comment ? `“${review.comment}”` : 'Memberikan rating bintang tanpa komentar tertulis.'}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <small style={{ color: '#64748b' }}>
                      Mitra ini baru bergabung dan belum memiliki ulasan tertulis.
                    </small>
                  )}
                </div>
              </article>
            ) : (
              <div className="payment-instructions" style={{ fontSize: '0.86rem' }}>
                <strong><Store size={14} style={{ verticalAlign: 'middle', marginRight: '5px' }} />Mode Siapa Cepat Dia Dapat</strong>
                <p style={{ margin: '4px 0 0' }}>
                  Pesanan akan dikirimkan ke seluruh kurir terverifikasi yang sedang aktif di sekitar titik penjemputan, atau pilih salah satu mitra di daftar untuk melihat deskripsi & ulasannya.
                </p>
              </div>
            )}

            {/* 1. TITIK PENJEMPUTAN */}
            <div className={`co-location-card ${mapClickTarget === 'pickup' ? 'active-map-target' : ''}`}>
              <div className="co-location-header">
                <div className="co-location-title">
                  <span className="co-step-badge">1</span>
                  <span>Titik Penjemputan (Pickup)</span>
                </div>
                {zoneValidation?.pickup && (
                  <span className={`co-zone-pill ${zoneValidation.pickup.inside ? 'valid' : 'invalid'}`}>
                    {zoneValidation.pickup.inside ? 'Dalam Zona Layanan' : 'Di Luar Zona Layanan'}
                  </span>
                )}
              </div>

              <div className="co-field">
                <label className="co-label" htmlFor="pickup-preset">Pilih Area Penjemputan Cepat</label>
                <select
                  id="pickup-preset"
                  className="co-select"
                  value={selectedPickupPresetId}
                  onChange={(event) => {
                    const preset = pickupPresets.find((item) => String(item.id) === event.target.value);
                    if (preset) {
                      applyLocationToTarget('pickup', preset.address, preset.lat, preset.lng, String(preset.id));
                    } else {
                      setSelectedPickupPresetId('');
                    }
                  }}
                >
                  <option value="">-- Pilih wilayah Balunijuk, Merawang, Pagarawan, Pangkalpinang --</option>
                  {pickupPresets.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="co-field">
                <label className="co-label" htmlFor="pickup-address">Alamat Lengkap Penjemputan</label>
                <input
                  id="pickup-address"
                  type="text"
                  className="co-input"
                  required
                  value={pickupAddress}
                  onChange={(event) => {
                    setPickupAddress(event.target.value);
                    setSelectedPickupPresetId('');
                  }}
                  placeholder="Contoh: Percetakan Balunijuk / Warung Makan Merawang"
                />
              </div>

              <div className="co-field">
                <span className="co-label">Cari Alamat / Nama Tempat Jemput</span>
                <div className="co-search-row">
                  <input
                    type="text"
                    className="co-input"
                    value={pickupSearchQuery}
                    onChange={(event) => setPickupSearchQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        handleSearchTargetAddress('pickup');
                      }
                    }}
                    placeholder="Ketik nama jalan / tempat lalu klik Cari…"
                  />
                  <button
                    type="button"
                    className="button-secondary compact"
                    disabled={searchingPickup}
                    onClick={() => handleSearchTargetAddress('pickup')}
                  >
                    <Search size={14} /> {searchingPickup ? 'Mencari…' : 'Cari'}
                  </button>
                </div>
              </div>

              {pickupSearchResults.length > 0 && (
                <div className="co-search-results">
                  {pickupSearchResults.map((item, index) => (
                    <button
                      key={`pick-res-${item.lat}-${item.lng}-${index}`}
                      type="button"
                      className="co-search-result-item"
                      onClick={() => applyLocationToTarget('pickup', item.label, item.lat, item.lng, '')}
                    >
                      <MapPin size={14} />
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="co-action-bar">
                <button
                  type="button"
                  className="co-action-btn"
                  onClick={() => handleUseGpsForTarget('pickup')}
                >
                  <Crosshair size={14} /> GPS Saya
                </button>
                <button
                  type="button"
                  className="co-action-btn"
                  onClick={() => handleUseProfileLocationForTarget('pickup')}
                >
                  <UserCheck size={14} /> Lokasi Profil
                </button>
                <button
                  type="button"
                  className={`co-action-btn ${mapClickTarget === 'pickup' ? 'active' : ''}`}
                  onClick={() => setMapClickTarget('pickup')}
                >
                  <MapPin size={14} /> {mapClickTarget === 'pickup' ? 'Aktif di Peta' : 'Pilih di Peta'}
                </button>
              </div>

              <div className="co-coord-grid">
                <div className="co-field">
                  <label className="co-label" htmlFor="pickup-lat">Latitude Jemput</label>
                  <input
                    id="pickup-lat"
                    type="number"
                    step="any"
                    className="co-input"
                    value={pickupPoint.lat}
                    onChange={(event) => setPickupPoint((prev) => ({ ...prev, lat: Number(event.target.value) }))}
                  />
                </div>
                <div className="co-field">
                  <label className="co-label" htmlFor="pickup-lng">Longitude Jemput</label>
                  <input
                    id="pickup-lng"
                    type="number"
                    step="any"
                    className="co-input"
                    value={pickupPoint.lng}
                    onChange={(event) => setPickupPoint((prev) => ({ ...prev, lng: Number(event.target.value) }))}
                  />
                </div>
              </div>
            </div>

            <div className="co-swap-divider">
              <button
                type="button"
                className="button-secondary compact"
                onClick={handleSwapLocations}
              >
                <ArrowUpDown size={14} /> Tukar Titik Jemput & Tujuan
              </button>
            </div>

            {/* 2. TITIK TUJUAN PENGANTARAN */}
            <div className={`co-location-card ${mapClickTarget === 'destination' ? 'active-map-target' : ''}`}>
              <div className="co-location-header">
                <div className="co-location-title">
                  <span className="co-step-badge">2</span>
                  <span>Titik Tujuan Pengantaran (Dropoff)</span>
                </div>
                {zoneValidation?.destination && (
                  <span className={`co-zone-pill ${zoneValidation.destination.inside ? 'valid' : 'invalid'}`}>
                    {zoneValidation.destination.inside ? 'Dalam Zona Layanan' : 'Di Luar Zona Layanan'}
                  </span>
                )}
              </div>

              <div className="co-field">
                <label className="co-label" htmlFor="dropoff-preset">Pilih Gedung Kampus UBB / Tujuan Cepat</label>
                <select
                  id="dropoff-preset"
                  className="co-select"
                  value={selectedDropoffPresetId}
                  onChange={(event) => {
                    const value = event.target.value;
                    const building = buildingPresets.find((item) => String(item.id) === value);
                    const area = pickupPresets.find((item) => String(item.id) === value);
                    const found = building || area;
                    if (found) {
                      applyLocationToTarget('destination', found.address, found.lat, found.lng, String(found.id));
                    } else {
                      setSelectedDropoffPresetId('');
                    }
                  }}
                >
                  <option value="">-- Pilih Gedung Kampus Terpadu UBB atau Wilayah Tujuan --</option>
                  {groupedBuildings.map(([groupName, items]) => (
                    <optgroup key={groupName} label={groupName}>
                      {items.map((building) => (
                        <option key={building.id} value={building.id}>
                          {building.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                  {pickupPresets.length > 0 && (
                    <optgroup label="Wilayah Balunijuk, Merawang & Pangkalpinang">
                      {pickupPresets.map((area) => (
                        <option key={`dest-${area.id}`} value={area.id}>
                          {area.label}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              <div className="co-field">
                <label className="co-label" htmlFor="dropoff-address">Alamat / Gedung Tujuan Lengkap</label>
                <input
                  id="dropoff-address"
                  type="text"
                  className="co-input"
                  required
                  value={dropoffAddress}
                  onChange={(event) => {
                    setDropoffAddress(event.target.value);
                    setSelectedDropoffPresetId('');
                  }}
                  placeholder="Contoh: Gedung Babel 2 / Perpustakaan Kampus Terpadu UBB"
                />
              </div>

              <div className="co-field">
                <span className="co-label">Cari Gedung / Alamat Tujuan</span>
                <div className="co-search-row">
                  <input
                    type="text"
                    className="co-input"
                    value={dropoffSearchQuery}
                    onChange={(event) => setDropoffSearchQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        handleSearchTargetAddress('destination');
                      }
                    }}
                    placeholder="Ketik nama gedung / alamat tujuan lalu klik Cari…"
                  />
                  <button
                    type="button"
                    className="button-secondary compact"
                    disabled={searchingDropoff}
                    onClick={() => handleSearchTargetAddress('destination')}
                  >
                    <Search size={14} /> {searchingDropoff ? 'Mencari…' : 'Cari'}
                  </button>
                </div>
              </div>

              {dropoffSearchResults.length > 0 && (
                <div className="co-search-results">
                  {dropoffSearchResults.map((item, index) => (
                    <button
                      key={`drop-res-${item.lat}-${item.lng}-${index}`}
                      type="button"
                      className="co-search-result-item"
                      onClick={() => applyLocationToTarget('destination', item.label, item.lat, item.lng, '')}
                    >
                      <MapPin size={14} />
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="co-action-bar">
                <button
                  type="button"
                  className="co-action-btn"
                  onClick={() => handleUseGpsForTarget('destination')}
                >
                  <Crosshair size={14} /> GPS Saya
                </button>
                <button
                  type="button"
                  className="co-action-btn"
                  onClick={() => handleUseProfileLocationForTarget('destination')}
                >
                  <UserCheck size={14} /> Lokasi Profil
                </button>
                <button
                  type="button"
                  className={`co-action-btn ${mapClickTarget === 'destination' ? 'active' : ''}`}
                  onClick={() => setMapClickTarget('destination')}
                >
                  <MapPin size={14} /> {mapClickTarget === 'destination' ? 'Aktif di Peta' : 'Pilih di Peta'}
                </button>
              </div>

              <div className="co-coord-grid">
                <div className="co-field">
                  <label className="co-label" htmlFor="dropoff-lat">Latitude Tujuan</label>
                  <input
                    id="dropoff-lat"
                    type="number"
                    step="any"
                    className="co-input"
                    value={destinationPoint.lat}
                    onChange={(event) => setDestinationPoint((prev) => ({ ...prev, lat: Number(event.target.value) }))}
                  />
                </div>
                <div className="co-field">
                  <label className="co-label" htmlFor="dropoff-lng">Longitude Tujuan</label>
                  <input
                    id="dropoff-lng"
                    type="number"
                    step="any"
                    className="co-input"
                    value={destinationPoint.lng}
                    onChange={(event) => setDestinationPoint((prev) => ({ ...prev, lng: Number(event.target.value) }))}
                  />
                </div>
              </div>
            </div>

            {/* Rincian Barang */}
            <div className="co-field">
              <label className="co-label" htmlFor="item-description">Rincian Barang / Pesanan Titip</label>
              <textarea
                id="item-description"
                className="co-textarea"
                rows={3}
                required
                value={itemDescription}
                onChange={(event) => setItemDescription(event.target.value)}
                placeholder="Contoh: Cetak laporan 25 halaman jilid mika, atau ambil paket buku di kos Balunijuk…"
              />
            </div>

            {quote && (
              <div className="co-quote-card">
                <div className="co-quote-grid">
                  <div className="co-quote-stat">
                    <span>Jarak Rute Jalan</span>
                    <strong>{Number(quote.distance_km).toFixed(2)} km</strong>
                  </div>
                  <div className="co-quote-stat">
                    <span>Estimasi Waktu Motor</span>
                    <strong>±{Math.max(1, Math.ceil(Number(quote.duration_seconds || 180) / 60))} menit</strong>
                  </div>
                  <div className="co-quote-stat">
                    <span>Total Ongkos Kirim</span>
                    <strong>{formatRupiah(quote.delivery_fee)}</strong>
                  </div>
                </div>
                <small style={{ color: '#166534' }}>
                  Rincian tarif: Dasar {formatRupiah(quote.pricing?.base_fee || 5000)} + {formatRupiah(quote.pricing?.per_km_fee || 1000)}/km.
                </small>
                {zoneValidation && !zoneValidation.valid && (
                  <small style={{ color: '#b91c1c', fontWeight: 600 }}>
                    Perhatian: Salah satu titik berada di luar zona layanan aktif CampusGo.
                  </small>
                )}
              </div>
            )}

            <div className="co-field">
              <label className="co-label" htmlFor="payment-method">
                <Wallet size={15} /> Metode Pembayaran Ongkir
              </label>
              <select
                id="payment-method"
                className="co-select"
                value={paymentMethod}
                onChange={(event) => setPaymentMethod(event.target.value)}
              >
                <option value="E_WALLET">E-Wallet (DANA / GoPay / OVO)</option>
                <option value="TRANSFER">Transfer Bank</option>
                <option value="CASH">Tunai (Bayar di Tempat ke Kurir)</option>
              </select>
            </div>

            {paymentMethod !== 'CASH' && (
              <div className="payment-instructions">
                <p style={{ margin: '0 0 8px', fontSize: '0.86rem' }}>
                  {paymentMethod === 'E_WALLET'
                    ? 'Transfer ke DANA CampusGo: 0812-7100-4455 (a.n. CampusGo UBB).'
                    : 'Transfer ke Bank Sumsel Babel / BRI: 1400-01-009821-53-2 (a.n. CampusGo UBB).'}
                </p>
                <div className="co-field">
                  <label className="co-label" htmlFor="payment-proof-input">
                    <Upload size={14} /> Unggah Bukti Pembayaran (JPG/PNG, maks 5 MB)
                  </label>
                  <input
                    id="payment-proof-input"
                    type="file"
                    className="co-input"
                    accept="image/jpeg,image/png"
                    required
                    onChange={(event) => setPaymentProof(event.target.files?.[0] || null)}
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              className="button-primary co-submit-btn"
              disabled={submitting || (zoneValidation && !zoneValidation.valid)}
            >
              {submitting ? 'Mengirim Pesanan…' : `Pesan Sekarang${quote ? ` · ${formatRupiah(quote.delivery_fee)}` : ''}`}
            </button>
          </form>
        </section>

        {/* KOLOM KANAN: PETA & KATALOG MITRA */}
        <div className="customer-right-column">
          <section className="panel">
            <div className="section-heading">
              <span className="section-icon"><Navigation size={20} /></span>
              <div>
                <h2>Peta penjemputan, tujuan & rute jalan</h2>
                <p>Klik titik langsung pada peta sesuai mode aktif untuk memperbarui rute pengantaran.</p>
              </div>
            </div>

            <div className="courier-map-actions">
              <span>Mode klik peta:</span>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={mapClickTarget === 'pickup' ? 'button-primary compact' : 'button-secondary compact'}
                  onClick={() => setMapClickTarget('pickup')}
                >
                  Atur Titik Jemput
                </button>
                <button
                  type="button"
                  className={mapClickTarget === 'destination' ? 'button-primary compact' : 'button-secondary compact'}
                  onClick={() => setMapClickTarget('destination')}
                >
                  Atur Titik Tujuan
                </button>
              </div>
            </div>

            <MapViewer
              center={pickupPoint}
              pickup={pickupPoint}
              destination={destinationPoint}
              couriers={mapCouriers}
              routes={previewRoutes}
              zones={zones}
              onMapClick={handleMapClick}
              onSelectLocation={handleMapClick}
              className="courier-map"
            />

            <div className="map-legend spatial-legend" style={{ marginTop: '10px' }}>
              <span><i className="legend-dot courier-dot" /> Mitra / Kurir sekitar</span>
              <span><i className="legend-line" /> Estimasi rute jalan</span>
              <span><i className="legend-area" /> Zona layanan</span>
            </div>
          </section>

          <section className="panel">
            <div className="section-heading">
              <span className="section-icon"><Award size={20} /></span>
              <div>
                <h2>Daftar mitra terverifikasi ({services.length})</h2>
                <p>Klik kartu mitra di bawah untuk melihat detail layanan & memilihnya.</p>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
              <button
                type="button"
                className={partnerFilter === 'all' ? 'button-primary compact' : 'button-secondary compact'}
                onClick={() => setPartnerFilter('all')}
              >
                Semua Mitra ({services.length})
              </button>
              <button
                type="button"
                className={partnerFilter === 'available' ? 'button-primary compact' : 'button-secondary compact'}
                onClick={() => setPartnerFilter('available')}
              >
                Siap Antar ({services.filter((s) => String(s.availability_status || '').toUpperCase() === 'AVAILABLE').length})
              </button>
            </div>

            {visibleServices.length ? (
              <div className="co-partner-catalog">
                {visibleServices.map((service) => {
                  const isSelected = String(service.id) === String(selectedServiceId);
                  return (
                    <article
                      key={service.id}
                      className={`co-partner-card ${isSelected ? 'selected' : ''}`}
                      onClick={() => setSelectedServiceId(isSelected ? '' : String(service.id))}
                    >
                      <div className="activity-card-head">
                        <div>
                          <strong style={{ color: '#0f172a' }}>{service.service_name}</strong>
                          <small style={{ display: 'block', color: '#64748b' }}>
                            {service.partner_name} · {service.completed_deliveries} pengantaran selesai
                          </small>
                        </div>
                        <StatusBadge status={service.availability_status || 'OFFLINE'} />
                      </div>

                      <p style={{ margin: 0, fontSize: '0.86rem', color: '#334155', lineHeight: 1.45 }}>
                        {service.description?.trim()
                          ? service.description
                          : 'Layanan antar & titip beli wilayah Kampus UBB, Balunijuk, Merawang, dan Pangkalpinang.'}
                      </p>

                      <div className="co-partner-card-footer">
                        <span style={{ color: '#b45309', fontWeight: 700 }}>
                          {service.rating != null
                            ? `${renderStars(service.rating)} ${Number(service.rating).toFixed(1)} (${service.rating_count} ulasan)`
                            : '☆☆☆☆☆ Belum ada rating'}
                        </span>
                        <span style={{ color: '#475569' }}>
                          <FileText size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                          {service.service_area}
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="empty-note">Belum ada mitra yang sesuai dengan filter status saat ini.</div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}