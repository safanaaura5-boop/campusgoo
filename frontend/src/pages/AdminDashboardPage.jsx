import { useEffect, useMemo, useState } from 'react';
import { BadgeCheck, CircleDollarSign, MapPinned, PackageCheck, Users } from 'lucide-react';
import { apiRequest } from '../api.js';
import MapViewer from '../components/MapViewer.jsx';
import SpatialRouteExplorer from '../components/SpatialRouteExplorer.jsx';
import { useAuth } from '../auth/AuthContext.jsx';

const statusNames = { pending: 'Menunggu', approved: 'Disetujui', rejected: 'Ditolak' };

export default function AdminDashboardPage() {
  const { user } = useAuth();
  const [overview, setOverview] = useState(null);
  const [locations, setLocations] = useState([]);
  const [zones, setZones] = useState(null);
  const [routes, setRoutes] = useState(null);
  const [partners, setPartners] = useState([]);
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
          ? <MapViewer
            center={user.location_lat == null || user.location_lng == null
              ? undefined
              : { lat: Number(user.location_lat), lng: Number(user.location_lng) }}
            couriers={mapMarkers}
            zones={zones}
            routes={routes}
            className="admin-map"
          />
          : <div className="empty-note">Belum ada profil atau lokasi layanan yang memiliki koordinat.</div>}
        <div className="map-legend spatial-legend"><span><i className="legend-area" /> Zona kampus (POLYGON)</span><span><i className="legend-line" /> Rute (LINESTRING)</span><span><i className="legend-dot courier-dot" /> Titik spasial (POINT)</span></div>
      </section>
      <SpatialRouteExplorer user={user} zones={zones} routes={routes} extraLocations={mapMarkers} />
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
