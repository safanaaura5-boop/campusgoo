import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bike,
  Calendar,
  CheckCircle2,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Image as ImageIcon,
  MapPin,
  Package,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Star,
  Store,
  Users,
  X,
  XCircle
} from 'lucide-react';
import { apiRequest } from '../api.js';
import MapViewer from '../components/MapViewer.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { formatRupiah } from '../utils/formatters.js';
import './AdminDashboardPage.css';

function toLocalDateInputValue(dateObj) {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDateId(dateString) {
  if (!dateString) return '—';
  const parsed = new Date(dateString);
  if (Number.isNaN(parsed.getTime())) return String(dateString);
  return parsed.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

function escapeCsvCell(value) {
  const str = value == null ? '' : String(value);
  if (/[",\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function AdminDashboardPage() {
  const [activeTab, setActiveTab] = useState('sales');

  const [users, setUsers] = useState([]);
  const [partners, setPartners] = useState([]);
  const [orders, setOrders] = useState([]);
  const [payments, setPayments] = useState([]);
  const [couriers, setCouriers] = useState([]);
  const [ratings, setRatings] = useState([]);
  const [spatialLocations, setSpatialLocations] = useState([]);
  const [zones, setZones] = useState(null);

  // Filter tanggal untuk tab Laporan Omzet & Penjualan
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Modal pratinjau foto bukti pengantaran / pembayaran
  const [previewProof, setPreviewProof] = useState(null);

  const [assignCourierByOrder, setAssignCourierByOrder] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadAdminData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [usersRes, partnersRes, ordersRes, paymentsRes, couriersRes, ratingsRes, overviewRes] = await Promise.all([
        apiRequest('/admin/users').catch(() => ({ users: [] })),
        apiRequest('/admin/partners').catch(() => ({ partners: [] })),
        apiRequest('/admin/orders').catch(() => ({ orders: [] })),
        apiRequest('/admin/payments').catch(() => ({ payments: [] })),
        apiRequest('/couriers').catch(() => ({ couriers: [] })),
        apiRequest('/admin/ratings').catch(() => ({ ratings: [] })),
        apiRequest('/admin/overview').catch(() => ({ locations: [], zones: null }))
      ]);

      setUsers(usersRes.users || []);
      setPartners(partnersRes.partners || []);
      setOrders(ordersRes.orders || []);
      setPayments(paymentsRes.payments || []);
      setCouriers(couriersRes.couriers || []);
      setRatings(ratingsRes.ratings || []);
      setSpatialLocations(overviewRes.locations || []);
      setZones(overviewRes.zones || null);
      if (!silent) setError('');
    } catch (requestError) {
      if (!silent) setError(requestError.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAdminData(false);
    const interval = setInterval(() => loadAdminData(true), 10000);
    return () => clearInterval(interval);
  }, [loadAdminData]);

  const orderById = useMemo(() => {
    const map = new Map();
    for (const ord of orders) {
      map.set(Number(ord.id), ord);
    }
    return map;
  }, [orders]);

  // Gabungkan data pembayaran lunas (/admin/payments) dengan detail kurir & mitra dari (/admin/orders)
  const allPaidTransactions = useMemo(() => {
    if (payments.length > 0) {
      return payments
        .filter((pay) => String(pay.status || '').toLowerCase() === 'paid')
        .map((pay) => {
          const linkedOrder = orderById.get(Number(pay.order_id));
          const gross = Number(pay.total_amount ?? pay.amount ?? 0);
          const adminFee = pay.admin_fee != null ? Number(pay.admin_fee) : Math.round(gross * 0.1);
          const courierNet = pay.courier_earning != null ? Number(pay.courier_earning) : Math.max(0, gross - adminFee);
          return {
            id: pay.id,
            order_id: pay.order_id,
            order_code: pay.order_code || linkedOrder?.order_code || `CG-${String(pay.order_id).padStart(6, '0')}`,
            customer_name: pay.customer_name || linkedOrder?.customer_name || 'Pelanggan',
            courier_name: linkedOrder?.courier_name || '—',
            service_name: linkedOrder?.service_name || 'Reguler',
            payment_method: String(pay.method || linkedOrder?.payment_method || 'CASH').toUpperCase(),
            transaction_date: pay.paid_at || pay.created_at || linkedOrder?.created_at || '',
            gross_amount: gross,
            admin_fee: adminFee,
            courier_earning: courierNet
          };
        });
    }

    return orders
      .filter((ord) => String(ord.payment_status || '').toLowerCase() === 'paid')
      .map((ord) => {
        const gross = Number(ord.total_amount ?? ord.delivery_fee ?? 0);
        const adminFee = ord.admin_fee != null ? Number(ord.admin_fee) : Math.round(gross * 0.1);
        const courierNet = ord.courier_earning != null ? Number(ord.courier_earning) : Math.max(0, gross - adminFee);
        return {
          id: ord.payment_id || ord.id,
          order_id: ord.id,
          order_code: ord.order_code,
          customer_name: ord.customer_name || 'Pelanggan',
          courier_name: ord.courier_name || '—',
          service_name: ord.service_name || 'Reguler',
          payment_method: String(ord.payment_method || 'CASH').toUpperCase(),
          transaction_date: ord.created_at || '',
          gross_amount: gross,
          admin_fee: adminFee,
          courier_earning: courierNet
        };
      });
  }, [payments, orders, orderById]);

  // Filter berdasarkan rentang tanggal (Dari Tanggal - Sampai Tanggal)
  const filteredTransactions = useMemo(() => {
    return allPaidTransactions.filter((trx) => {
      if (!startDate && !endDate) return true;
      if (!trx.transaction_date) return false;
      const parsed = new Date(trx.transaction_date);
      if (Number.isNaN(parsed.getTime())) return false;
      const localYmd = toLocalDateInputValue(parsed);
      if (startDate && localYmd < startDate) return false;
      if (endDate && localYmd > endDate) return false;
      return true;
    });
  }, [allPaidTransactions, startDate, endDate]);

  // Hitung rekapitulasi omzet kotor, biaya admin 10%, pendapatan bersih kurir, dan metode pembayaran
  const salesSummary = useMemo(() => {
    let grossTotal = 0;
    let adminTotal = 0;
    let courierTotal = 0;
    const byMethod = {
      E_WALLET: { count: 0, total: 0 },
      TRANSFER: { count: 0, total: 0 },
      CASH: { count: 0, total: 0 }
    };

    for (const trx of filteredTransactions) {
      grossTotal += trx.gross_amount;
      adminTotal += trx.admin_fee;
      courierTotal += trx.courier_earning;
      const methodKey = byMethod[trx.payment_method] ? trx.payment_method : 'CASH';
      byMethod[methodKey].count += 1;
      byMethod[methodKey].total += trx.gross_amount;
    }

    return {
      transactionCount: filteredTransactions.length,
      grossTotal,
      adminTotal,
      courierTotal,
      byMethod
    };
  }, [filteredTransactions]);

  const periodLabel = useMemo(() => {
    if (startDate && endDate) return `${formatDateId(startDate)} s.d. ${formatDateId(endDate)}`;
    if (startDate) return `Mulai ${formatDateId(startDate)}`;
    if (endDate) return `Sampai dengan ${formatDateId(endDate)}`;
    return 'Semua Periode Transaksi';
  }, [startDate, endDate]);

  const handleApplyDatePreset = (preset) => {
    const today = new Date();
    if (preset === 'all') {
      setStartDate('');
      setEndDate('');
      return;
    }
    if (preset === 'today') {
      const ymd = toLocalDateInputValue(today);
      setStartDate(ymd);
      setEndDate(ymd);
      return;
    }
    if (preset === '7days') {
      const past = new Date(today);
      past.setDate(today.getDate() - 6);
      setStartDate(toLocalDateInputValue(past));
      setEndDate(toLocalDateInputValue(today));
      return;
    }
    if (preset === 'month') {
      const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
      setStartDate(toLocalDateInputValue(firstDay));
      setEndDate(toLocalDateInputValue(today));
    }
  };

  const handleExportCsv = () => {
    if (!filteredTransactions.length) {
      setError('Tidak ada data transaksi lunas pada rentang tanggal ini untuk diekspor.');
      return;
    }
    setError('');

    const headers = [
      'No',
      'Kode Pesanan',
      'Tanggal Transaksi',
      'Pelanggan',
      'Kurir / Mitra',
      'Metode Pembayaran',
      'Omzet Kotor (Rp)',
      'Biaya Admin 10% (Rp)',
      'Pendapatan Bersih Kurir (Rp)'
    ];

    const rows = filteredTransactions.map((trx, idx) => [
      idx + 1,
      trx.order_code,
      formatDateId(trx.transaction_date),
      trx.customer_name,
      `${trx.courier_name} (${trx.service_name})`,
      trx.payment_method,
      trx.gross_amount,
      trx.admin_fee,
      trx.courier_earning
    ]);

    rows.push([]);
    rows.push([
      '',
      'TOTAL REKAPITULASI',
      periodLabel,
      `${salesSummary.transactionCount} Transaksi`,
      '',
      '',
      salesSummary.grossTotal,
      salesSummary.adminTotal,
      salesSummary.courierTotal
    ]);

    const csvContent = '\uFEFF' + [headers, ...rows]
      .map((row) => row.map(escapeCsvCell).join(','))
      .join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const suffix = startDate || endDate ? `${startDate || 'awal'}_sd_${endDate || 'akhir'}` : toLocalDateInputValue(new Date());
    link.href = url;
    link.download = `laporan-omzet-campusgo-${suffix}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setMessage('File laporan CSV berhasil diunduh.');
  };

  const handlePrintReport = () => {
    window.print();
  };

  // Sesuai server.js: PATCH /api/admin/partners/:userId/verification
  const handleVerifyPartner = async (partnerUserId, verificationStatus) => {
    if (busyAction) return;
    setBusyAction(true);
    setError('');
    try {
      const res = await apiRequest(`/admin/partners/${partnerUserId}/verification`, {
        method: 'PATCH',
        body: JSON.stringify({ verification_status: verificationStatus })
      });
      setMessage(res.message || `Status verifikasi mitra diperbarui menjadi ${verificationStatus.toUpperCase()}.`);
      await loadAdminData(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction(false);
    }
  };

  // Sesuai server.js: PATCH /api/admin/payments/:id/status
  const handleVerifyPayment = async (paymentId, status) => {
    if (busyAction) return;
    setBusyAction(true);
    setError('');
    try {
      const res = await apiRequest(`/admin/payments/${paymentId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status })
      });
      setMessage(res.message || `Status pembayaran diperbarui menjadi ${status}.`);
      await loadAdminData(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction(false);
    }
  };

  // Sesuai server.js: PATCH /api/orders/:id/assign
  const handleManualAssignCourier = async (orderId) => {
    const courierId = assignCourierByOrder[orderId];
    if (!courierId || busyAction) return;
    setBusyAction(true);
    setError('');
    try {
      const res = await apiRequest(`/orders/${orderId}/assign`, {
        method: 'PATCH',
        body: JSON.stringify({ courier_id: Number(courierId) })
      });
      setMessage(res.message || 'Kurir berhasil ditugaskan ke pesanan.');
      await loadAdminData(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction(false);
    }
  };

  // Sesuai server.js: PATCH /api/admin/users/:id/active
  const handleToggleUserActive = async (user) => {
    if (busyAction) return;
    setBusyAction(true);
    setError('');
    try {
      const res = await apiRequest(`/admin/users/${user.id}/active`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !Boolean(user.is_active) })
      });
      setMessage(res.message || 'Status akun pengguna diperbarui.');
      await loadAdminData(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction(false);
    }
  };

  // Sesuai server.js: PATCH /api/admin/ratings/:id/visibility
  const handleToggleRatingVisibility = async (rating) => {
    if (busyAction) return;
    setBusyAction(true);
    setError('');
    try {
      const res = await apiRequest(`/admin/ratings/${rating.id}/visibility`, {
        method: 'PATCH',
        body: JSON.stringify({ is_visible: !Boolean(rating.is_visible) })
      });
      setMessage(res.message || 'Visibilitas ulasan pelanggan diperbarui.');
      await loadAdminData(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction(false);
    }
  };

  const mapCouriers = useMemo(() => {
    return spatialLocations
      .filter((loc) => loc.spatial_type === 'courier' && loc.location_lat != null && loc.location_lng != null)
      .map((loc) => ({
        courier_id: loc.feature_id,
        full_name: loc.label,
        current_location: { lat: Number(loc.location_lat), lng: Number(loc.location_lng) },
        vehicle_type: 'MOTORCYCLE',
        marker_type: 'courier'
      }));
  }, [spatialLocations]);

  if (loading) return <div className="app-loading">Memuat dashboard administrator CampusGo…</div>;

  return (
    <div className="page-stack">
      <div className="page-title-row no-print">
        <div>
          <span className="eyebrow">Panel Kontrol Administrator</span>
          <h1>Dashboard manajemen & keuangan CampusGo</h1>
          <p>Kelola pengguna, verifikasi mitra, monitoring pesanan & bukti antar kurir, serta cetak laporan omzet bersih.</p>
        </div>
        <div className="activity-header-actions">
          <button type="button" className="button-secondary compact" onClick={() => loadAdminData(false)}>
            <RefreshCw size={14} /> Segarkan Data
          </button>
        </div>
      </div>

      {error && <div className="notice error no-print" role="alert">{error}</div>}
      {message && <div className="notice no-print" role="status">{message}</div>}

      {/* Tab Navigasi Admin (disembunyikan saat cetak) */}
      <div className="no-print" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <button
          type="button"
          className={activeTab === 'sales' ? 'button-primary compact' : 'button-secondary compact'}
          onClick={() => setActiveTab('sales')}
        >
          <BarChart3 size={14} /> Laporan Omzet & Penjualan
        </button>
        <button
          type="button"
          className={activeTab === 'orders' ? 'button-primary compact' : 'button-secondary compact'}
          onClick={() => setActiveTab('orders')}
        >
          <Package size={14} /> Pesanan & Bukti Antar ({orders.length})
        </button>
        <button
          type="button"
          className={activeTab === 'payments' ? 'button-primary compact' : 'button-secondary compact'}
          onClick={() => setActiveTab('payments')}
        >
          <CreditCard size={14} /> Verifikasi Pembayaran ({payments.length})
        </button>
        <button
          type="button"
          className={activeTab === 'partners' ? 'button-primary compact' : 'button-secondary compact'}
          onClick={() => setActiveTab('partners')}
        >
          <Store size={14} /> Verifikasi Mitra ({partners.length})
        </button>
        <button
          type="button"
          className={activeTab === 'users' ? 'button-primary compact' : 'button-secondary compact'}
          onClick={() => setActiveTab('users')}
        >
          <Users size={14} /> Pengguna & Ulasan ({users.length})
        </button>
      </div>

      {/* =================================================================
          TAB 1: LAPORAN OMZET & PENJUALAN (FILTER TANGGAL, CSV, CLEAN PRINT)
         ================================================================= */}
      {activeTab === 'sales' && (
        <section className="panel">
          <div className="admin-report-toolbar no-print">
            <div className="admin-report-filters">
              <label className="admin-date-field" htmlFor="filter-start-date">
                <span><Calendar size={13} style={{ verticalAlign: 'middle', marginRight: '4px' }} />Dari Tanggal</span>
                <input
                  id="filter-start-date"
                  type="date"
                  value={startDate}
                  onChange={(event) => setStartDate(event.target.value)}
                />
              </label>

              <label className="admin-date-field" htmlFor="filter-end-date">
                <span><Calendar size={13} style={{ verticalAlign: 'middle', marginRight: '4px' }} />Sampai Tanggal</span>
                <input
                  id="filter-end-date"
                  type="date"
                  value={endDate}
                  onChange={(event) => setEndDate(event.target.value)}
                />
              </label>

              <div className="admin-preset-group">
                <button
                  type="button"
                  className={!startDate && !endDate ? 'button-primary compact' : 'button-secondary compact'}
                  onClick={() => handleApplyDatePreset('all')}
                >
                  Semua
                </button>
                <button
                  type="button"
                  className="button-secondary compact"
                  onClick={() => handleApplyDatePreset('today')}
                >
                  Hari Ini
                </button>
                <button
                  type="button"
                  className="button-secondary compact"
                  onClick={() => handleApplyDatePreset('7days')}
                >
                  7 Hari Terakhir
                </button>
                <button
                  type="button"
                  className="button-secondary compact"
                  onClick={() => handleApplyDatePreset('month')}
                >
                  Bulan Ini
                </button>
                {(startDate || endDate) && (
                  <button
                    type="button"
                    className="button-secondary compact"
                    onClick={() => handleApplyDatePreset('all')}
                    title="Reset filter tanggal"
                  >
                    <RotateCcw size={13} /> Reset
                  </button>
                )}
              </div>

              <div className="admin-export-actions">
                <button
                  type="button"
                  className="button-secondary compact"
                  onClick={handleExportCsv}
                >
                  <Download size={14} /> Unduh CSV
                </button>
                <button
                  type="button"
                  className="button-primary compact"
                  onClick={handlePrintReport}
                >
                  <Printer size={14} /> Cetak Laporan
                </button>
              </div>
            </div>
          </div>

          {/* AREA BERSIH YANG DICETAK OLEH @media print */}
          <div id="printable-sales-report" className="print-report-sheet">
            <div className="print-letterhead">
              <div className="print-letterhead-brand">
                <h2>LAPORAN OMZET & BAGI HASIL CAMPUSGO</h2>
                <p>Layanan Antar & Mobilitas Kampus Terpadu Universitas Bangka Belitung (Balunijuk – Pangkalpinang)</p>
              </div>
              <div className="print-letterhead-meta">
                <div><strong>Periode:</strong> {periodLabel}</div>
                <div><strong>Tanggal Cetak:</strong> {new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' })}</div>
              </div>
            </div>

            <div className="print-summary-grid">
              <div className="print-summary-card">
                <small>Total Transaksi Lunas</small>
                <strong>{salesSummary.transactionCount} transaksi</strong>
              </div>
              <div className="print-summary-card">
                <small>Omzet Kotor</small>
                <strong>{formatRupiah(salesSummary.grossTotal)}</strong>
              </div>
              <div className="print-summary-card">
                <small>Pendapatan Biaya Admin (10%)</small>
                <strong style={{ color: '#0f766e' }}>{formatRupiah(salesSummary.adminTotal)}</strong>
              </div>
              <div className="print-summary-card">
                <small>Pendapatan Bersih Kurir (90%)</small>
                <strong style={{ color: '#15803d' }}>{formatRupiah(salesSummary.courierTotal)}</strong>
              </div>
            </div>

            <div className="print-method-row">
              <strong>Rincian Metode Pembayaran:</strong>
              <span>E-Wallet: {salesSummary.byMethod.E_WALLET.count}x ({formatRupiah(salesSummary.byMethod.E_WALLET.total)})</span>
              <span>·</span>
              <span>Transfer Bank: {salesSummary.byMethod.TRANSFER.count}x ({formatRupiah(salesSummary.byMethod.TRANSFER.total)})</span>
              <span>·</span>
              <span>Tunai (Cash): {salesSummary.byMethod.CASH.count}x ({formatRupiah(salesSummary.byMethod.CASH.total)})</span>
            </div>

            <div className="print-table-wrapper">
              <table className="print-report-table">
                <thead>
                  <tr>
                    <th style={{ width: '42px' }}>No</th>
                    <th>Kode Order</th>
                    <th>Tanggal</th>
                    <th>Pelanggan</th>
                    <th>Kurir / Mitra</th>
                    <th>Metode</th>
                    <th className="num">Omzet Kotor</th>
                    <th className="num">Admin (10%)</th>
                    <th className="num">Hak Kurir</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTransactions.length === 0 ? (
                    <tr>
                      <td colSpan={9} style={{ textAlign: 'center', color: '#64748b', padding: '18px' }}>
                        Tidak ada transaksi lunas pada periode tanggal yang dipilih.
                      </td>
                    </tr>
                  ) : (
                    filteredTransactions.map((trx, index) => (
                      <tr key={`${trx.id}-${index}`}>
                        <td>{index + 1}</td>
                        <td><strong>{trx.order_code}</strong></td>
                        <td>{formatDateId(trx.transaction_date)}</td>
                        <td>{trx.customer_name}</td>
                        <td>{trx.courier_name}</td>
                        <td>{trx.payment_method}</td>
                        <td className="num">{formatRupiah(trx.gross_amount)}</td>
                        <td className="num">{formatRupiah(trx.admin_fee)}</td>
                        <td className="num">{formatRupiah(trx.courier_earning)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
                {filteredTransactions.length > 0 && (
                  <tfoot>
                    <tr>
                      <td colSpan={6}>TOTAL ({salesSummary.transactionCount} TRANSAKSI LUNAS)</td>
                      <td className="num">{formatRupiah(salesSummary.grossTotal)}</td>
                      <td className="num">{formatRupiah(salesSummary.adminTotal)}</td>
                      <td className="num">{formatRupiah(salesSummary.courierTotal)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>

            <div className="print-signature-block">
              <div className="print-signature-box">
                <div>Pangkalpinang, {new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' })}</div>
                <div>Administrator CampusGo</div>
                <div className="print-signature-space" />
                <div><strong>( _______________________ )</strong></div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* =================================================================
          TAB 2: MONITORING PESANAN, BUKTI ANTAR KURIR & PETA SPASIAL
         ================================================================= */}
      {activeTab === 'orders' && (
        <div className="courier-columns no-print">
          <section className="panel">
            <div className="section-heading">
              <span className="section-icon"><Package size={20} /></span>
              <div>
                <h2>Daftar seluruh pesanan ({orders.length})</h2>
                <p>Pantau status pengantaran, periksa foto bukti barang tiba dari kurir, dan tugaskan kurir manual.</p>
              </div>
            </div>

            <div className="nearby-order-list">
              {orders.map((order) => {
                const statusLower = String(order.status || '').toLowerCase();
                return (
                  <article key={order.id} className="nearby-order-card">
                    <div className="activity-card-head">
                      <div>
                        <strong>{order.order_code}</strong>
                        <small style={{ display: 'block', color: '#475569' }}>
                          Pelanggan: {order.customer_name} {order.courier_name ? `· Kurir: ${order.courier_name}` : ''}
                        </small>
                      </div>
                      <StatusBadge status={statusLower} />
                    </div>

                    <p style={{ margin: '5px 0', fontSize: '0.88rem' }}>{order.item_description}</p>
                    <small style={{ display: 'block', color: '#475569' }}>
                      {order.pickup_address} → {order.dropoff_address}
                    </small>
                    <small style={{ display: 'block', color: '#334155', marginTop: '4px' }}>
                      Tarif: <strong>{formatRupiah(order.total_amount || order.delivery_fee)}</strong> · Pembayaran:{' '}
                      <strong>{String(order.payment_method || 'CASH').toUpperCase()}</strong> ({String(order.payment_status || 'PENDING').toUpperCase()})
                    </small>

                    {/* Tombol Lihat Bukti Barang Diantar oleh Kurir & Bukti Pembayaran */}
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px', alignItems: 'center' }}>
                      {order.delivery_proof_url ? (
                        <button
                          type="button"
                          className="button-primary compact"
                          onClick={() =>
                            setPreviewProof({
                              title: `Bukti Barang Diantar · ${order.order_code}`,
                              subtitle: `Kurir: ${order.courier_name || '—'} · Tujuan: ${order.dropoff_address}`,
                              url: order.delivery_proof_url
                            })
                          }
                        >
                          <CheckCircle2 size={13} /> Lihat Bukti Barang Diantar
                        </button>
                      ) : (
                        ['delivered', 'completed'].includes(statusLower) && (
                          <small style={{ color: '#b45309', fontWeight: 600 }}>
                            Belum ada foto bukti pengantaran
                          </small>
                        )
                      )}

                      {order.payment_proof_url && (
                        <button
                          type="button"
                          className="button-secondary compact"
                          onClick={() =>
                            setPreviewProof({
                              title: `Bukti Pembayaran · ${order.order_code}`,
                              subtitle: `Pelanggan: ${order.customer_name} · Metode: ${String(order.payment_method || '').toUpperCase()}`,
                              url: order.payment_proof_url
                            })
                          }
                        >
                          <ImageIcon size={13} /> Lihat Bukti Bayar
                        </button>
                      )}
                    </div>

                    {statusLower === 'pending' && couriers.length > 0 && (
                      <div style={{ display: 'flex', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
                        <select
                          value={assignCourierByOrder[order.id] || ''}
                          onChange={(e) => setAssignCourierByOrder((prev) => ({ ...prev, [order.id]: e.target.value }))}
                        >
                          <option value="">-- Pilih Kurir --</option>
                          {couriers.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name} ({c.availability_status})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="button-primary compact"
                          disabled={busyAction || !assignCourierByOrder[order.id]}
                          onClick={() => handleManualAssignCourier(order.id)}
                        >
                          Tugaskan Kurir
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>

          <section className="panel">
            <div className="section-heading">
              <span className="section-icon"><MapPin size={20} /></span>
              <div>
                <h2>Peta sebaran kurir & zona layanan</h2>
                <p>Visualisasi real-time koordinat kurir aktif di area UBB dan Pangkalpinang.</p>
              </div>
            </div>
            <MapViewer
              center={{ lat: -2.0705, lng: 106.0772 }}
              couriers={mapCouriers}
              zones={zones}
              className="courier-map"
            />
          </section>
        </div>
      )}

      {/* =================================================================
          TAB 3: VERIFIKASI PEMBAYARAN & CEK BUKTI PENGANTARAN
         ================================================================= */}
      {activeTab === 'payments' && (
        <section className="panel no-print">
          <div className="section-heading">
            <span className="section-icon"><CreditCard size={20} /></span>
            <div>
              <h2>Verifikasi pembayaran pelanggan ({payments.length})</h2>
              <p>Periksa bukti pembayaran pelanggan serta bukti barang sudah diantar kurir sebelum konfirmasi lunas.</p>
            </div>
          </div>

          {payments.length === 0 ? (
            <div className="empty-note">Belum ada data pembayaran yang tercatat.</div>
          ) : (
            <div className="nearby-order-list">
              {payments.map((pay) => {
                const statusLower = String(pay.status || '').toLowerCase();
                const linkedOrder = orderById.get(Number(pay.order_id));
                const deliveryProofUrl = linkedOrder?.delivery_proof_url;
                const orderStatusLabel = linkedOrder?.status ? String(linkedOrder.status).toUpperCase() : null;

                return (
                  <article key={pay.id} className="nearby-order-card">
                    <div className="activity-card-head">
                      <div>
                        <strong>{pay.order_code} · {pay.customer_name}</strong>
                        <small style={{ display: 'block', color: '#475569' }}>
                          Metode: {String(pay.method || '').toUpperCase()} · Nominal: {formatRupiah(pay.total_amount || pay.amount)}
                          {orderStatusLabel ? ` · Status Order: ${orderStatusLabel}` : ''}
                        </small>
                        {linkedOrder?.courier_name && (
                          <small style={{ display: 'block', color: '#334155' }}>
                            Kurir Pengantar: <strong>{linkedOrder.courier_name}</strong>
                          </small>
                        )}
                      </div>
                      <StatusBadge status={statusLower} />
                    </div>

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
                      {pay.payment_proof_url && (
                        <button
                          type="button"
                          className="button-secondary compact"
                          onClick={() =>
                            setPreviewProof({
                              title: `Bukti Pembayaran · ${pay.order_code}`,
                              subtitle: `Pelanggan: ${pay.customer_name} · Nominal: ${formatRupiah(pay.total_amount || pay.amount)}`,
                              url: pay.payment_proof_url
                            })
                          }
                        >
                          <ImageIcon size={13} /> Lihat Bukti Bayar
                        </button>
                      )}

                      {deliveryProofUrl && (
                        <button
                          type="button"
                          className="button-secondary compact"
                          onClick={() =>
                            setPreviewProof({
                              title: `Bukti Barang Diantar · ${pay.order_code}`,
                              subtitle: `Kurir: ${linkedOrder?.courier_name || '—'} · Tujuan: ${linkedOrder?.dropoff_address || '—'}`,
                              url: deliveryProofUrl
                            })
                          }
                        >
                          <CheckCircle2 size={13} /> Lihat Bukti Barang Diantar
                        </button>
                      )}

                      {statusLower !== 'paid' && (
                        <button
                          type="button"
                          className="button-primary compact"
                          disabled={busyAction}
                          onClick={() => handleVerifyPayment(pay.id, 'PAID')}
                        >
                          <CheckCircle2 size={13} /> Tandai Lunas (PAID)
                        </button>
                      )}

                      {statusLower === 'pending' && (
                        <button
                          type="button"
                          className="button-secondary compact"
                          disabled={busyAction}
                          onClick={() => handleVerifyPayment(pay.id, 'CANCELLED')}
                        >
                          <XCircle size={13} /> Batalkan
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* =================================================================
          TAB 4: VERIFIKASI MITRA LAYANAN
         ================================================================= */}
      {activeTab === 'partners' && (
        <section className="panel no-print">
          <div className="section-heading">
            <span className="section-icon"><Store size={20} /></span>
            <div>
              <h2>Verifikasi layanan mitra ({partners.length})</h2>
              <p>Setujui atau tolak pendaftaran layanan mitra sebelum tampil di katalog pelanggan.</p>
            </div>
          </div>

          {partners.length === 0 ? (
            <div className="empty-note">Belum ada layanan mitra terdaftar.</div>
          ) : (
            <div className="nearby-order-list">
              {partners.map((partner) => {
                const verStatus = String(partner.verification_status || 'pending').toLowerCase();
                return (
                  <article key={partner.id} className="nearby-order-card">
                    <div className="activity-card-head">
                      <div>
                        <strong>{partner.service_name}</strong>
                        <small style={{ display: 'block', color: '#475569' }}>
                          Pengelola: {partner.name} ({partner.email}) · Area: {partner.service_area}
                        </small>
                      </div>
                      <StatusBadge status={verStatus} />
                    </div>

                    <p style={{ margin: '5px 0', fontSize: '0.88rem' }}>{partner.description || '—'}</p>

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
                      {verStatus !== 'approved' && (
                        <button
                          type="button"
                          className="button-primary compact"
                          disabled={busyAction}
                          onClick={() => handleVerifyPartner(partner.user_id, 'approved')}
                        >
                          <ShieldCheck size={13} /> Setujui Mitra
                        </button>
                      )}
                      {verStatus !== 'rejected' && (
                        <button
                          type="button"
                          className="button-secondary compact"
                          disabled={busyAction}
                          onClick={() => handleVerifyPartner(partner.user_id, 'rejected')}
                        >
                          <XCircle size={13} /> Tolak
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* =================================================================
          TAB 5: MANAJEMEN PENGGUNA & MODERASI ULASAN
         ================================================================= */}
      {activeTab === 'users' && (
        <div className="courier-columns no-print">
          <section className="panel">
            <div className="section-heading">
              <span className="section-icon"><Users size={20} /></span>
              <div>
                <h2>Daftar pengguna terdaftar ({users.length})</h2>
                <p>Kelola status aktif akun pelanggan, kurir, dan administrator.</p>
              </div>
            </div>

            <div className="nearby-order-list">
              {users.map((user) => (
                <article key={user.id} className="nearby-order-card">
                  <div className="activity-card-head">
                    <div>
                      <strong>{user.name || user.full_name || 'Pengguna'}</strong>
                      <small style={{ display: 'block', color: '#475569' }}>
                        {user.email} · Peran: {String(user.role || '').toUpperCase()} · Status:{' '}
                        <strong>{Boolean(user.is_active) ? 'AKTIF' : 'NONAKTIF'}</strong>
                      </small>
                    </div>
                    <button
                      type="button"
                      className="button-secondary compact"
                      disabled={busyAction}
                      onClick={() => handleToggleUserActive(user)}
                    >
                      <Bike size={13} /> {Boolean(user.is_active) ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>

          <section className="panel">
            <div className="section-heading">
              <span className="section-icon"><Star size={20} /></span>
              <div>
                <h2>Moderasi ulasan pelanggan ({ratings.length})</h2>
                <p>Tampilkan atau sembunyikan ulasan pelanggan pada profil publik mitra.</p>
              </div>
            </div>

            {ratings.length === 0 ? (
              <div className="empty-note">Belum ada ulasan dari pelanggan.</div>
            ) : (
              <div className="nearby-order-list">
                {ratings.map((item) => (
                  <article key={item.id} className="nearby-order-card">
                    <div className="activity-card-head">
                      <div>
                        <strong>{item.order_code} · {item.customer_name}</strong>
                        <small style={{ display: 'block', color: '#d97706', fontWeight: 700 }}>
                          Skor: {item.score}/5 {item.courier_name ? `· Kurir: ${item.courier_name}` : ''}
                        </small>
                      </div>
                      <button
                        type="button"
                        className="button-secondary compact"
                        disabled={busyAction}
                        onClick={() => handleToggleRatingVisibility(item)}
                      >
                        {Boolean(item.is_visible) ? <><EyeOff size={13} /> Sembunyikan</> : <><Eye size={13} /> Tampilkan</>}
                      </button>
                    </div>
                    <p style={{ margin: '4px 0 0', fontSize: '0.88rem' }}>
                      {item.comment ? `“${item.comment}”` : 'Tanpa komentar tertulis.'}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* =================================================================
          MODAL PRATINJAU FOTO BUKTI BARANG DIANTAR / BUKTI PEMBAYARAN
         ================================================================= */}
      {previewProof && (
        <div
          className="no-print"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
            zIndex: 1300
          }}
          onClick={() => setPreviewProof(null)}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '560px',
              backgroundColor: '#ffffff',
              borderRadius: '16px',
              boxShadow: '0 20px 45px rgba(15, 23, 42, 0.3)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column'
            }}
            onClick={(event) => event.stopPropagation()}
          >
            <div
              style={{
                padding: '14px 16px',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '10px',
                backgroundColor: '#f8fafc'
              }}
            >
              <div>
                <strong style={{ display: 'block', fontSize: '0.96rem', color: '#0f172a' }}>
                  {previewProof.title}
                </strong>
                <small style={{ color: '#475569' }}>{previewProof.subtitle}</small>
              </div>
              <button
                type="button"
                className="button-secondary compact"
                onClick={() => setPreviewProof(null)}
                aria-label="Tutup pratinjau"
              >
                <X size={16} />
              </button>
            </div>

            <div
              style={{
                padding: '16px',
                backgroundColor: '#f1f5f9',
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                maxHeight: '68vh',
                overflow: 'auto'
              }}
            >
              <img
                src={previewProof.url}
                alt={previewProof.title}
                style={{
                  maxWidth: '100%',
                  maxHeight: '62vh',
                  borderRadius: '10px',
                  border: '1px solid #cbd5e1',
                  objectFit: 'contain',
                  backgroundColor: '#ffffff'
                }}
              />
            </div>

            <div
              style={{
                padding: '12px 16px',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '8px',
                backgroundColor: '#ffffff'
              }}
            >
              <a
                href={previewProof.url}
                target="_blank"
                rel="noreferrer"
                className="button-secondary compact"
              >
                <ExternalLink size={14} /> Buka Ukuran Penuh
              </a>
              <button
                type="button"
                className="button-primary compact"
                onClick={() => setPreviewProof(null)}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}