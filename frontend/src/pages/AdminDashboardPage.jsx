import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  BarChart3,
  CircleDollarSign,
  MapPinned,
  PackageCheck,
  Printer,
  RefreshCw,
  Route,
  Users
} from 'lucide-react';
import { apiRequest } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import MapViewer from '../components/MapViewer.jsx';
import SpatialRouteExplorer from '../components/SpatialRouteExplorer.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { formatRupiah } from '../utils/formatters.js';

const statusNames = { pending: 'Menunggu', approved: 'Disetujui', rejected: 'Ditolak' };
const activeStatus = ['pending', 'accepted', 'assigned', 'picked_up'];
const tabs = [
  { id: 'overview', label: 'Ringkasan & Peta', icon: MapPinned },
  { id: 'partners', label: 'Mitra', icon: BadgeCheck },
  { id: 'orders', label: 'Pesanan', icon: PackageCheck },
  { id: 'payments', label: 'Pembayaran', icon: CircleDollarSign },
  { id: 'routes', label: 'Rute', icon: Route },
  { id: 'sales', label: 'Omzet & Laporan', icon: BarChart3 }
];

export default function AdminDashboardPage() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [locations, setLocations] = useState([]);
  const [zones, setZones] = useState(null);
  const [routes, setRoutes] = useState([]);
  const [partners, setPartners] = useState([]);
  const [orders, setOrders] = useState([]);
  const [payments, setPayments] = useState([]);
  const [routeEdits, setRouteEdits] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [savingId, setSavingId] = useState(null);

  const load = useCallback(async () => {
    const [overviewResult, routeResult, partnerResult, orderResult, paymentResult] = await Promise.all([
      apiRequest('/admin/overview'),
      apiRequest('/admin/routes'),
      apiRequest('/admin/partners'),
      apiRequest('/admin/orders'),
      apiRequest('/admin/payments')
    ]);
    setOverview(overviewResult.overview);
    setLocations(overviewResult.locations);
    setZones(overviewResult.zones);
    setRoutes(routeResult.routes);

    const uniquePartners = [];
    const seenPartnerKeys = new Set();
    for (const p of partnerResult.partners) {
      const key = `${p.user_id}-${String(p.service_name || '').trim().toLowerCase()}`;
      if (seenPartnerKeys.has(key)) continue;
      seenPartnerKeys.add(key);
      uniquePartners.push(p);
    }
    setPartners(uniquePartners);
    setOrders(orderResult.orders);
    setPayments(paymentResult.payments);
    setRouteEdits((current) => {
      const next = { ...current };
      routeResult.routes.forEach((route) => {
        if (!next[route.id]) next[route.id] = {
          distance_meters: Math.round(Number(route.distance_km || 0) * 1000),
          duration_seconds: Number(route.duration_seconds || 0)
        };
      });
      return next;
    });
  }, []);

  useEffect(() => {
    let active = true;
    let timer;
    const refresh = async () => {
      try {
        await load();
        if (active) setError('');
      } catch (requestError) {
        if (active) setError(requestError.message);
      } finally {
        if (active) {
          setLoading(false);
          timer = window.setTimeout(refresh, 6000);
        }
      }
    };
    refresh();
    return () => { active = false; window.clearTimeout(timer); };
  }, [load]);

  const mapMarkers = useMemo(() => {
    const seen = new Set();
    return locations
      .filter((item) => {
        const key = `${item.spatial_type}-${Number(item.location_lat).toFixed(5)}-${Number(item.location_lng).toFixed(5)}-${item.label}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map((item) => ({
        courier_id: `${item.spatial_type}-${item.feature_id}`,
        full_name: item.label,
        current_location: { lat: Number(item.location_lat), lng: Number(item.location_lng) },
        marker_type: item.spatial_type === 'service' ? 'partner' : 'courier'
      }));
  }, [locations]);

  const routeFeatures = useMemo(() => ({
    type: 'FeatureCollection',
    features: routes.filter((route) => activeStatus.includes(route.order_status)).map((route) => ({
      type: 'Feature',
      geometry: route.route_geometry,
      properties: { order_code: route.order_code, order_status: route.order_status }
    }))
  }), [routes]);

  const salesSummary = useMemo(() => {
    const paidRows = payments.filter((p) => String(p.status).toLowerCase() === 'paid');
    const grossOmzet = paidRows.reduce((sum, p) => sum + Number(p.total_amount ?? p.amount ?? 0), 0);
    const adminIncome = paidRows.reduce((sum, p) => sum + Number(p.admin_fee || 0), 0);
    const courierIncome = paidRows.reduce((sum, p) => sum + Number(p.courier_earning || 0), 0);
    const byMethod = { cash: 0, transfer: 0, e_wallet: 0 };
    for (const p of paidRows) {
      const m = String(p.method || '').toLowerCase();
      const val = Number(p.total_amount ?? p.amount ?? 0);
      if (m in byMethod) byMethod[m] += val;
    }
    return { paidCount: paidRows.length, grossOmzet, adminIncome, courierIncome, byMethod, paidRows };
  }, [payments]);

  const refreshNow = async () => {
    setError('');
    try {
      await load();
      setMessage('Data monitoring diperbarui.');
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const changeVerification = async (partner, verification_status) => {
    setSavingId(`partner-${partner.user_id}`);
    setError('');
    setMessage('');
    try {
      await apiRequest(`/admin/partners/${partner.user_id}/verification`, {
        method: 'PATCH',
        body: JSON.stringify({ verification_status })
      });
      await load();
      setMessage(`Status layanan ${partner.service_name} diubah menjadi ${statusNames[verification_status]}.`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingId(null);
    }
  };

  const updatePayment = async (payment, status) => {
    setSavingId(`payment-${payment.id}`);
    setError('');
    try {
      await apiRequest(`/admin/payments/${payment.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: status.toUpperCase() })
      });
      await load();
      setMessage(`Pembayaran ${payment.order_code} diperbarui.`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingId(null);
    }
  };

  const saveRoute = async (route) => {
    const values = routeEdits[route.id];
    setSavingId(`route-${route.id}`);
    setError('');
    try {
      await apiRequest(`/admin/routes/${route.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          distance_meters: Number(values.distance_meters),
          duration_seconds: Number(values.duration_seconds)
        })
      });
      await load();
      setMessage(`Data rute ${route.order_code} disimpan.`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingId(null);
    }
  };

  if (loading) return <div className="app-loading">Memuat dashboard Admin…</div>;

  const stats = overview ? [
    { label: 'Pengguna aktif', value: overview.customers, icon: Users, tab: 'overview' },
    { label: 'Mitra terdaftar', value: overview.partners, icon: BadgeCheck, tab: 'partners' },
    { label: 'Total pesanan', value: overview.orders, icon: MapPinned, tab: 'orders' },
    { label: 'Pesanan aktif', value: overview.active_orders, icon: PackageCheck, tab: 'orders' },
    { label: 'Menunggu verifikasi', value: overview.pending_partners, icon: BadgeCheck, tab: 'partners' },
    { label: 'Pembayaran lunas', value: formatRupiah(overview.paid_total), icon: CircleDollarSign, tab: 'payments' },
    { label: 'Pendapatan biaya admin CampusGo', value: formatRupiah(overview.total_admin_fees), icon: CircleDollarSign, tab: 'sales' }
  ] : [];

  return (
    <div className="page-stack">
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Ruang administrasi</span>
          <h1>Monitoring CampusGo</h1>
          <p>Pilih tab atau klik kartu statistik di atas untuk membuka bagian yang dibutuhkan.</p>
        </div>
        <div className="activity-header-actions">
          {activeTab === 'sales' && (
            <button type="button" className="button-primary" onClick={() => window.print()}>
              <Printer size={15} /> Cetak Laporan
            </button>
          )}
          <button type="button" className="button-secondary" onClick={refreshNow}>
            <RefreshCw size={15} /> Perbarui sekarang
          </button>
        </div>
      </div>

      {error && <div className="notice error" role="alert">{error}</div>}
      {message && <div className="notice" role="status">{message}</div>}

      <section className="admin-stats role-dashboard-stats">
        {stats.map(({ label, value, icon: Icon, tab }) => (
          <button
            type="button"
            className={`admin-stat-card ${activeTab === tab ? 'active' : ''}`}
            style={{ cursor: 'pointer', textAlign: 'left' }}
            key={label}
            onClick={() => setActiveTab(tab)}
          >
            <span className="admin-stat-icon"><Icon size={20} /></span>
            <span className="admin-stat-title">{label}</span>
            <strong>{value}</strong>
          </button>
        ))}
      </section>

      <nav className="panel" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', padding: '10px' }} aria-label="Bagian dashboard admin">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={activeTab === id ? 'button-primary compact' : 'button-secondary compact'}
            onClick={() => setActiveTab(id)}
          >
            <Icon size={15} /> {label}
          </button>
        ))}
      </nav>

      {activeTab === 'overview' && (
        <>
          <section className="panel admin-map-panel">
            <div className="section-heading">
              <span className="section-icon"><MapPinned size={20} /></span>
              <div><h2>Peta armada & transaksi aktif</h2><p>{mapMarkers.length} titik spasial · {routeFeatures.features.length} rute aktif</p></div>
            </div>
            <MapViewer
              center={user.location_lat == null || user.location_lng == null ? undefined : { lat: Number(user.location_lat), lng: Number(user.location_lng) }}
              couriers={mapMarkers}
              zones={zones}
              routes={routeFeatures}
              className="admin-map"
            />
            <div className="map-legend spatial-legend">
              <span><i className="legend-area" /> Zona kampus</span>
              <span><i className="legend-line" /> Rute aktif LINESTRING</span>
              <span><i className="legend-dot courier-dot" /> Kurir, pickup, tujuan</span>
            </div>
          </section>
          <SpatialRouteExplorer user={user} zones={zones} routes={routeFeatures} extraLocations={mapMarkers} />
        </>
      )}

      {activeTab === 'partners' && (
        <section className="panel partner-review-panel">
          <div className="section-heading">
            <span className="section-icon"><BadgeCheck size={20} /></span>
            <div><h2>Kelola & verifikasi layanan mitra</h2><p>{overview?.pending_partners || 0} layanan menunggu verifikasi.</p></div>
          </div>
          {partners.length
            ? <div className="partner-review-list">{partners.map((partner) => (
              <article className="partner-review-card" key={partner.user_id}>
                <div>
                  <strong>{partner.service_name}</strong>
                  <span>{partner.name} · {partner.email}</span>
                  <small>{partner.service_area || 'Area layanan belum diatur'} · {statusNames[partner.verification_status] || partner.verification_status}</small>
                </div>
                <div className="partner-review-actions">
                  <button className="button-secondary compact" disabled={savingId === `partner-${partner.user_id}` || partner.verification_status === 'approved'} onClick={() => changeVerification(partner, 'approved')}>Setujui</button>
                  <button className="button-danger compact" disabled={savingId === `partner-${partner.user_id}` || partner.verification_status === 'rejected'} onClick={() => changeVerification(partner, 'rejected')}>Tolak</button>
                </div>
              </article>
            ))}</div>
            : <div className="empty-note">Belum ada layanan mitra.</div>}
        </section>
      )}

      {activeTab === 'orders' && (
        <section className="panel admin-table-panel">
          <div className="section-heading">
            <span className="section-icon"><MapPinned size={20} /></span>
            <div><h2>Monitoring seluruh pesanan</h2><p>Status order dan pembayaran dari tabel orders/payments.</p></div>
          </div>
          <div className="table-wrap"><table><thead><tr><th>Order</th><th>Pelanggan / kurir</th><th>Layanan</th><th>Status</th><th>Pembayaran</th><th>Total / admin / kurir</th><th>Bukti</th></tr></thead>
            <tbody>{orders.map((order) => <tr key={order.id}><td><strong>{order.order_code}</strong><small>{order.item_description}</small></td><td>{order.customer_name}<small>{order.courier_name || 'Kurir belum menerima'}</small></td><td>{order.service_name || 'Umum'}</td><td><StatusBadge status={order.status} /></td><td><StatusBadge status={(order.payment_status || 'pending').toUpperCase()} kind="payment" /></td><td>{formatRupiah(order.total_amount || order.delivery_fee)}<small>Admin {formatRupiah(order.admin_fee)} · kurir {formatRupiah(order.courier_earning)}</small></td><td>{order.payment_proof_url ? <a className="payment-proof-link" href={order.payment_proof_url} target="_blank" rel="noreferrer">Lihat foto</a> : '—'}</td></tr>)}</tbody>
          </table></div>
        </section>
      )}

      {activeTab === 'payments' && (
        <section className="panel admin-table-panel">
          <div className="section-heading">
            <span className="section-icon"><CircleDollarSign size={20} /></span>
            <div><h2>Kelola pembayaran</h2><p>Perbarui status transaksi pembayaran.</p></div>
          </div>
          <div className="table-wrap"><table><thead><tr><th>Order</th><th>Pelanggan</th><th>Metode</th><th>Total / potongan</th><th>Status</th><th>Bukti</th><th>Aksi</th></tr></thead>
            <tbody>{payments.map((payment) => <tr key={payment.id}><td>{payment.order_code}</td><td>{payment.customer_name}</td><td>{payment.method === 'transfer' ? 'Transfer Bank' : payment.method === 'e_wallet' ? 'E-Wallet' : payment.method}</td><td>{formatRupiah(payment.total_amount || payment.amount)}<small>Admin {formatRupiah(payment.admin_fee)} · kurir {formatRupiah(payment.courier_earning)}</small></td><td><StatusBadge status={payment.status.toUpperCase()} kind="payment" /></td><td>{payment.payment_proof_url ? <a className="payment-proof-link" href={payment.payment_proof_url} target="_blank" rel="noreferrer">Lihat foto</a> : '—'}</td><td><select aria-label={`Status pembayaran ${payment.order_code}`} value={payment.status} disabled={savingId === `payment-${payment.id}`} onChange={(event) => updatePayment(payment, event.target.value)}><option value="pending">Menunggu</option><option value="paid">Lunas</option><option value="cancelled">Dibatalkan</option></select></td></tr>)}</tbody>
          </table></div>
        </section>
      )}

      {activeTab === 'routes' && (
        <section className="panel admin-table-panel">
          <div className="section-heading">
            <span className="section-icon"><PackageCheck size={20} /></span>
            <div><h2>Kelola data rute</h2><p>Geometri berasal dari LINESTRING spasial, jarak tersimpan dalam km, durasi dalam detik.</p></div>
          </div>
          <div className="table-wrap"><table><thead><tr><th>Order / status</th><th>Geometri</th><th>Jarak (meter)</th><th>Durasi (detik)</th><th>Aksi</th></tr></thead>
            <tbody>{routes.map((route) => <tr key={route.id}><td>{route.order_code}<small>{route.order_status}</small></td><td><code className="route-geometry">{route.route_path_wkt}</code></td><td><input type="number" min="0" value={routeEdits[route.id]?.distance_meters ?? ''} onChange={(event) => setRouteEdits((current) => ({ ...current, [route.id]: { ...current[route.id], distance_meters: event.target.value } }))} aria-label={`Jarak rute ${route.order_code} dalam meter`} /></td><td><input type="number" min="0" value={routeEdits[route.id]?.duration_seconds ?? ''} onChange={(event) => setRouteEdits((current) => ({ ...current, [route.id]: { ...current[route.id], duration_seconds: event.target.value } }))} aria-label={`Durasi rute ${route.order_code} dalam detik`} /></td><td><button className="button-secondary compact" disabled={savingId === `route-${route.id}`} onClick={() => saveRoute(route)}>Simpan</button></td></tr>)}</tbody>
          </table></div>
        </section>
      )}

      {activeTab === 'sales' && (
        <section className="panel admin-table-panel">
          <div className="section-heading">
            <span className="section-icon"><BarChart3 size={20} /></span>
            <div>
              <h2>Laporan Omzet & Penjualan CampusGo</h2>
              <p>Dicetak pada {new Date().toLocaleString('id-ID')} · {salesSummary.paidCount} transaksi lunas</p>
            </div>
          </div>

          <div className="admin-stats role-dashboard-stats" style={{ marginBottom: '16px' }}>
            <article className="admin-stat-card">
              <span className="admin-stat-title">Total Omzet Kotor (Lunas)</span>
              <strong>{formatRupiah(salesSummary.grossOmzet)}</strong>
            </article>
            <article className="admin-stat-card">
              <span className="admin-stat-title">Pendapatan Biaya Admin (10%)</span>
              <strong>{formatRupiah(salesSummary.adminIncome)}</strong>
            </article>
            <article className="admin-stat-card">
              <span className="admin-stat-title">Pendapatan Bersih Kurir</span>
              <strong>{formatRupiah(salesSummary.courierIncome)}</strong>
            </article>
          </div>

          <div className="pricing-breakdown" style={{ marginBottom: '16px' }}>
            <span>Ringkasan per Metode Pembayaran (Lunas)</span>
            <small>Tunai: {formatRupiah(salesSummary.byMethod.cash)} · Transfer Bank: {formatRupiah(salesSummary.byMethod.transfer)} · E-Wallet: {formatRupiah(salesSummary.byMethod.e_wallet)}</small>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Kode Order</th>
                  <th>Pelanggan</th>
                  <th>Metode</th>
                  <th>Omzet</th>
                  <th>Biaya Admin</th>
                  <th>Hak Kurir</th>
                  <th>Tanggal Lunas</th>
                </tr>
              </thead>
              <tbody>
                {salesSummary.paidRows.length ? salesSummary.paidRows.map((row) => (
                  <tr key={row.id}>
                    <td><strong>{row.order_code}</strong></td>
                    <td>{row.customer_name}</td>
                    <td>{row.method === 'transfer' ? 'Transfer Bank' : row.method === 'e_wallet' ? 'E-Wallet' : 'Tunai'}</td>
                    <td>{formatRupiah(row.total_amount ?? row.amount)}</td>
                    <td>{formatRupiah(row.admin_fee)}</td>
                    <td>{formatRupiah(row.courier_earning)}</td>
                    <td>{row.paid_at ? new Date(row.paid_at).toLocaleString('id-ID') : new Date(row.created_at).toLocaleString('id-ID')}</td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center' }}>Belum ada transaksi berstatus lunas.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}