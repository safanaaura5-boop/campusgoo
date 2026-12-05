import { useEffect, useMemo, useState } from 'react';
import { BadgeCheck, CircleDollarSign, MapPinned, PackageCheck, Search, Users } from 'lucide-react';
import { apiRequest } from '../api.js';
import MapViewer from '../components/MapViewer.jsx';
import { CAMPUS_CENTER } from '../data/mockDatabase.js';

const statusNames = { pending: 'Menunggu', approved: 'Disetujui', rejected: 'Ditolak' };
const entityNames = { courier: 'Kurir', partner: 'Mitra terverifikasi' };
const formatDistance = (meters) => meters < 1000
  ? `${meters.toLocaleString('id-ID', { maximumFractionDigits: 1 })} m`
  : `${(meters / 1000).toLocaleString('id-ID', { maximumFractionDigits: 3 })} km`;

export default function AdminDashboardPage() {
  const [overview, setOverview] = useState(null);
  const [locations, setLocations] = useState([]);
  const [zones, setZones] = useState(null);
  const [routes, setRoutes] = useState(null);
  const [partners, setPartners] = useState([]);
  const [nearby, setNearby] = useState([]);
  const [radiusKm, setRadiusKm] = useState(3);
  const [nearbyLoading, setNearbyLoading] = useState(true);
  const [nearbyError, setNearbyError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savingId, setSavingId] = useState(null);

  const load = async () => {
    const [overviewResult, partnersResult] = await Promise.all([
      apiRequest('/admin/overview'),
      apiRequest('/admin/partners')
    ]);
    setOverview(overviewResult.overview);
    setLocations(overviewResult.locations);
    setZones(overviewResult.zones);
    setRoutes(overviewResult.routes);
    setPartners(partnersResult.partners);
  };

  useEffect(() => {
    let active = true;
    Promise.all([apiRequest('/admin/overview'), apiRequest('/admin/partners')])
      .then(([overviewResult, partnersResult]) => {
        if (!active) return;
        setOverview(overviewResult.overview);
        setLocations(overviewResult.locations);
        setZones(overviewResult.zones);
        setRoutes(overviewResult.routes);
        setPartners(partnersResult.partners);
      })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setNearbyLoading(true);
    setNearbyError('');
    apiRequest(`/spatial/nearby?lat=${CAMPUS_CENTER.lat}&lng=${CAMPUS_CENTER.lng}&radius_km=${radiusKm}`)
      .then(({ results }) => { if (active) setNearby(results); })
      .catch((requestError) => { if (active) setNearbyError(requestError.message); })
      .finally(() => { if (active) setNearbyLoading(false); });
    return () => { active = false; };
  }, [radiusKm]);

  const mapMarkers = useMemo(() => locations.map((item) => ({
    courier_id: `${item.spatial_type}-${item.feature_id}`,
    full_name: item.label,
    current_location: { lat: Number(item.location_lat), lng: Number(item.location_lng) }
  })), [locations]);

  const changeVerification = async (partner, verification_status) => {
    setSavingId(partner.user_id);
    setError('');
    try {
      await apiRequest(`/admin/partners/${partner.user_id}/verification`, {
        method: 'PATCH',
        body: JSON.stringify({ verification_status })
      });
      await load();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingId(null);
    }
  };

  if (loading) return <div className="app-loading">Memuat dashboard Admin…</div>;
  const stats = overview ? [
    { label: 'Pengguna aktif', value: overview.customers, icon: Users },
    { label: 'Mitra terdaftar', value: overview.partners, icon: BadgeCheck },
    { label: 'Total pesanan', value: overview.orders, icon: MapPinned },
    { label: 'Pesanan aktif', value: overview.active_orders, icon: PackageCheck },
    { label: 'Menunggu verifikasi', value: overview.pending_partners, icon: BadgeCheck },
    { label: 'Pembayaran lunas', value: `Rp ${Number(overview.paid_total).toLocaleString('id-ID')}`, icon: CircleDollarSign }
  ] : [];

  return (
    <div className="page-stack">
      <div className="page-title-row"><div><span className="eyebrow">Ruang administrasi</span><h1>Dashboard Admin</h1><p>Pantau aktivitas dan verifikasi mitra dengan akses lintas akun.</p></div></div>
      {error && <div className="notice error" role="alert">{error}</div>}
      <section className="admin-stats role-dashboard-stats">
        {stats.map(({ label, value, icon: Icon }) => <article className="admin-stat-card" key={label}><span className="admin-stat-icon"><Icon size={20} /></span><span className="admin-stat-title">{label}</span><strong>{value}</strong></article>)}
      </section>
      <section className="panel admin-map-panel">
        <div className="section-heading"><span className="section-icon"><MapPinned size={20} /></span><div><h2>Inspeksi titik spasial</h2><p>{mapMarkers.length} titik profil, layanan, kurir, pickup, dan tujuan</p></div></div>
        {mapMarkers.length
          ? <MapViewer couriers={mapMarkers} zones={zones} routes={routes} className="admin-map" />
          : <div className="empty-note">Belum ada profil atau lokasi layanan yang memiliki koordinat.</div>}
        <div className="map-legend spatial-legend"><span><i className="legend-area" /> Zona kampus (POLYGON)</span><span><i className="legend-line" /> Rute (LINESTRING)</span><span><i className="legend-dot courier-dot" /> Titik spasial (POINT)</span></div>
      </section>
      <section className="panel nearby-panel">
        <div className="section-heading"><span className="section-icon"><Search size={20} /></span><div><h2>Pencarian terdekat</h2><p>Jarak dihitung oleh MySQL ST_Distance_Sphere dari pusat area kampus.</p></div></div>
        <div className="nearby-toolbar">
          <span className="nearby-origin">Pusat pencarian · {CAMPUS_CENTER.lat.toFixed(5)}, {CAMPUS_CENTER.lng.toFixed(5)}</span>
          <div className="radius-picker" role="group" aria-label="Radius pencarian">
            {[1, 3, 5].map((radius) => <button key={radius} className={radiusKm === radius ? 'active' : ''} type="button" aria-pressed={radiusKm === radius} onClick={() => setRadiusKm(radius)}>{radius} km</button>)}
          </div>
        </div>
        {nearbyError && <div className="notice error" role="alert">{nearbyError}</div>}
        {nearbyLoading ? <div className="empty-note">Menghitung jarak geospasial…</div>
          : nearby.length
            ? <div className="nearby-results">{nearby.map((item) => (
              <article className="nearby-result" key={`${item.entity_type}-${item.id}`}>
                <span className="nearby-result-type">{entityNames[item.entity_type] || item.entity_type}</span>
                <strong>{item.name}</strong>
                <span>{item.availability === 'available' ? 'Tersedia' : item.availability === 'busy' ? 'Sedang bertugas' : statusNames[item.availability] || item.availability}</span>
                <b>{formatDistance(item.distance_meters)}</b>
              </article>
            ))}</div>
            : !nearbyError && <div className="empty-note">Tidak ada mitra atau kurir dalam radius {radiusKm} km.</div>}
      </section>
      <section className="panel partner-review-panel">
        <div className="section-heading"><span className="section-icon"><BadgeCheck size={20} /></span><div><h2>Verifikasi data mitra</h2><p>{overview?.pending_partners || 0} mitra menunggu verifikasi.</p></div></div>
        {partners.length
          ? <div className="partner-review-list">{partners.map((partner) => (
            <article className="partner-review-card" key={partner.user_id}>
              <div><strong>{partner.service_name}</strong><span>{partner.name} · {partner.email}</span><small>{partner.service_area || 'Area layanan belum diatur'} · {statusNames[partner.verification_status] || partner.verification_status}</small></div>
              <div className="partner-review-actions">
                <button className="button-secondary compact" disabled={savingId === partner.user_id || partner.verification_status === 'approved'} onClick={() => changeVerification(partner, 'approved')}>Setujui</button>
                <button className="button-danger compact" disabled={savingId === partner.user_id || partner.verification_status === 'rejected'} onClick={() => changeVerification(partner, 'rejected')}>Tolak</button>
              </div>
            </article>
          ))}</div>
          : <div className="empty-note">Belum ada mitra terdaftar.</div>}
      </section>
    </div>
  );
}
