import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bike,
  Calendar,
  CheckCircle2,
  CreditCard,
  Download,
  ExternalLink,
  MapPin,
  Package,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Store,
  Users,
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
  const [zones, setZones] = useState(null);

  // Filter tanggal untuk tab Laporan Omzet & Penjualan
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [assignCourierByOrder, setAssignCourierByOrder] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadAdminData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [usersRes, partnersRes, ordersRes, paymentsRes, couriersRes, zonesRes] = await Promise.all([
        apiRequest('/admin/users').catch(() => ({ users: [] })),
        apiRequest('/admin/partners')
          .catch(() => apiRequest('/partner/services?include_unverified=1'))
          .catch(() => ({ partners: [], services: [] })),
        apiRequest('/admin/orders')
          .catch(() => apiRequest('/orders'))
          .catch(() => ({ orders: [] })),
        apiRequest('/admin/payments').catch(() => ({ payments: [] })),
        apiRequest('/couriers').catch(() => ({ couriers: [] })),
        apiRequest('/spatial/zones').catch(() => ({ zones: null }))
      ]);

      setUsers(usersRes.users || []);
      setPartners(partnersRes.partners || partnersRes.services || []);
      setOrders(ordersRes.orders || []);
      setPayments(paymentsRes.payments || []);
      setCouriers(couriersRes.couriers || []);
      setZones(zonesRes.zones || null);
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

  // Gabungkan transaksi lunas dari endpoint /admin/payments atau fallback dari /orders
  const allPaidTransactions = useMemo(() => {
    const sourceList = payments.length > 0 ? payments : orders;
    return sourceList
      .filter((item) => {
        const payStatus = String(item.payment_status || item.status || '').toLowerCase();
        const orderStatus = String(item.order_status || item.status || '').toLowerCase();
        return payStatus === 'paid' || orderStatus === 'completed' || orderStatus === 'delivered';
      })
      .map((item) => {
        const gross = Number(item.total_amount ?? item.delivery_fee ?? item.total_price ?? 0);
        const adminFee = item.admin_fee != null ? Number(item.admin_fee) : Math.round(gross * 0.1);
        const courierNet = item.courier_earning != null ? Number(item.courier_earning) : Math.max(0, gross - adminFee);
        const rawDate = item.paid_at || item.created_at || item.order_created_at || '';
        return {
          id: item.payment_id || item.order_id || item.id,
          order_code: item.order_code || `CG-${String(item.order_id || item.id || '').padStart(6, '0')}`,
          customer_name: item.customer_name || 'Pelanggan',
          courier_name: item.courier_name || '—',
          service_name: item.service_name || 'Reguler',
          payment_method: String(item.payment_method || 'CASH').toUpperCase(),
          payment_status: String(item.payment_status || 'PAID').toUpperCase(),
          transaction_date: rawDate,
          gross_amount: gross,
          admin_fee: adminFee,
          courier_earning: courierNet
        };
      });
  }, [payments, orders]);

  // Terapkan filter rentang tanggal (Dari Tanggal - Sampai Tanggal)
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

  // Hitung rekapitulasi omzet kotor, biaya admin 10%, pendapatan kurir, dan metode bayar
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

  const handleVerifyPartner = async (partnerId, status) => {
    if (busyAction) return;
    setBusyAction(true);
    setError('');
    try {
      await apiRequest(`/admin/partners/${partnerId}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({ verification_status: status })
      });
      setMessage(`Status verifikasi mitra diperbarui menjadi ${status}.`);
      await loadAdminData(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction(false);
    }
  };

  const handleVerifyPayment = async (paymentId, status) => {
    if (busyAction) return;
    setBusyAction(true);
    setError('');
    try {
      await apiRequest(`/admin/payments/${paymentId}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({ payment_status: status })
      });
      setMessage(`Status pembayaran diperbarui menjadi ${status}.`);
      await loadAdminData(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction(false);
    }
  };

  const handleManualAssignCourier = async (orderId) => {
    const courierId = assignCourierByOrder[orderId];
    if (!courierId || busyAction) return;
    setBusyAction(true);
    setError('');
    try {
      await apiRequest(`/admin/orders/${orderId}/assign`, {
        method: 'PATCH',
        body: JSON.stringify({ courier_id: Number(courierId) })
      });
      setMessage('Kurir berhasil ditugaskan ke pesanan.');
      await loadAdminData(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleUserActive = async (user) => {
    if (busyAction) return;
    setBusyAction(true);
    setError('');
    try {
      await apiRequest(`/admin/users/${user.id || user.user_id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !user.is_active })
      });
      setMessage('Status akun pengguna diperbarui.');
      await loadAdminData(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction(false);
    }
  };

  const mapCouriers = useMemo(() => {
    return couriers
      .filter((c) => c.location_lat != null && c.location_lng != null)
      .map((c) => ({
        courier_id: c.courier_id || c.id,
        full_name: `${c.full_name} (${c.availability_status})`,
        current_location: { lat: Number(c.location_lat), lng: Number(c.location_lng) },
        vehicle_type: c.vehicle_type || 'MOTORCYCLE',
        marker_type: 'courier'
      }));
  }, [couriers]);

  if (loading) return <div className="app-loading">Memuat dashboard administrator CampusGo…</div>;

  return (
    <div className="page-stack">
      <div className="page-title-row no-print">
        <div>
          <span className="eyebrow">Panel Kontrol Administrator</span>
          <h1>Dashboard manajemen & keuangan CampusGo</h1>
          <p>Kelola pengguna, verifikasi mitra, monitoring pesanan & peta spasial, serta cetak laporan omzet bersih.</p>
        </div>
        <div className="activity-header-actions">
          <button type="button" className="button-secondary compact" onClick={() => loadAdminData(false)}>
            <RefreshCw size={14} /> Segarkan Data
          </button>
        </div>
      </div>

      {error && <div className="notice error no-print" role="alert">{error}</div>}
      {message && <div className="notice no-print" role="status">{message}</div>}

      {/* Tab Navigasi Admin (disembunyikan saat print) */}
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
          <Package size={14} /> Pesanan & Peta ({orders.length})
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
          <Users size={14} /> Pengguna ({users.length})
        </button>
      </div>

      {/* =================================================================
          TAB 1: LAPORAN OMZET & PENJUALAN (FILTER TANGGAL, CSV, CLEAN PRINT)
         ================================================================= */}
      {activeTab === 'sales' && (
        <section className="panel">
          {/* Toolbar Filter & Ekspor (tidak ikut tercetak) */}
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

            {/* Blok Tanda Tangan (hanya muncul saat dicetak) */}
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
          TAB 2: MONITORING PESANAN & PETA SPASIAL
         ================================================================= */}
      {activeTab === 'orders' && (
        <div className="courier-columns no-print">
          <section className="panel">
            <div className="section-heading">
              <span className="section-icon"><Package size={20} /></span>
              <div>
                <h2>Daftar seluruh pesanan ({orders.length})</h2>
                <p>Pantau status pengantaran dan tugaskan kurir secara manual bila diperlukan.</p>
              </div>
            </div>

            <div className="nearby-order-list">
              {orders.map((order) => {
                const orderId = order.id || order.order_id;
                const statusLower = String(order.status || order.order_status || '').toLowerCase();
                return (
                  <article key={orderId} className="nearby-order-card">
                    <div className="activity-card-head">
                      <div>
                        <strong>{order.order_code || `CG-${String(orderId).padStart(6, '0')}`}</strong>
                        <small style={{ display: 'block', color: '#475569' }}>
                          Pelanggan: {order.customer_name} {order.courier_name ? `· Kurir: ${order.courier_name}` : ''}
                        </small>
                      </div>
                      <StatusBadge status={statusLower} />
                    </div>

                    <p style={{ margin: '5px 0', fontSize: '0.88rem' }}>{order.item_description}</p>
                    <small style={{ display: 'block', color: '#475569' }}>
                      {order.pickup_address} → {order.dropoff_address || order.destination_address}
                    </small>

                    {statusLower === 'pending' && couriers.length > 0 && (
                      <div style={{ display: 'flex', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
                        <select
                          value={assignCourierByOrder[orderId] || ''}
                          onChange={(e) => setAssignCourierByOrder((prev) => ({ ...prev, [orderId]: e.target.value }))}
                        >
                          <option value="">-- Pilih Kurir --</option>
                          {couriers.map((c) => (
                            <option key={c.courier_id || c.id} value={c.courier_id || c.id}>
                              {c.full_name} ({c.availability_status})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="button-primary compact"
                          disabled={busyAction || !assignCourierByOrder[orderId]}
                          onClick={() => handleManualAssignCourier(orderId)}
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
          TAB 3: VERIFIKASI PEMBAYARAN
         ================================================================= */}
      {activeTab === 'payments' && (
        <section className="panel no-print">
          <div className="section-heading">
            <span className="section-icon"><CreditCard size={20} /></span>
            <div>
              <h2>Verifikasi pembayaran pelanggan ({payments.length})</h2>
              <p>Periksa bukti transfer / e-wallet dan konfirmasi status pelunasan.</p>
            </div>
          </div>

          {payments.length === 0 ? (
            <div className="empty-note">Belum ada data pembayaran yang tercatat.</div>
          ) : (
            <div className="nearby-order-list">
              {payments.map((pay) => {
                const payId = pay.payment_id || pay.id;
                const statusLower = String(pay.payment_status || '').toLowerCase();
                return (
                  <article key={payId} className="nearby-order-card">
                    <div className="activity-card-head">
                      <div>
                        <strong>{pay.order_code} · {pay.customer_name}</strong>
                        <small style={{ display: 'block', color: '#475569' }}>
                          Metode: {String(pay.payment_method || '').toUpperCase()} · Nominal: {formatRupiah(pay.total_amount || pay.delivery_fee)}
                        </small>
                      </div>
                      <StatusBadge status={statusLower} />
                    </div>

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
                      {pay.payment_proof_url && (
                        <a href={pay.payment_proof_url} target="_blank" rel="noreferrer" className="button-secondary compact">
                          <ExternalLink size={13} /> Lihat Bukti Bayar
                        </a>
                      )}
                      {statusLower !== 'paid' && (
                        <button
                          type="button"
                          className="button-primary compact"
                          disabled={busyAction}
                          onClick={() => handleVerifyPayment(payId, 'PAID')}
                        >
                          <CheckCircle2 size={13} /> Tandai Lunas (PAID)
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
                const partnerId = partner.id;
                const verStatus = String(partner.verification_status || 'pending').toLowerCase();
                return (
                  <article key={partnerId} className="nearby-order-card">
                    <div className="activity-card-head">
                      <div>
                        <strong>{partner.service_name}</strong>
                        <small style={{ display: 'block', color: '#475569' }}>
                          Pengelola: {partner.partner_name} · Area: {partner.service_area}
                        </small>
                      </div>
                      <StatusBadge status={verStatus} />
                    </div>

                    <p style={{ margin: '5px 0', fontSize: '0.88rem' }}>{partner.description || '—'}</p>

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
                      {verStatus !== 'verified' && (
                        <button
                          type="button"
                          className="button-primary compact"
                          disabled={busyAction}
                          onClick={() => handleVerifyPartner(partnerId, 'VERIFIED')}
                        >
                          <ShieldCheck size={13} /> Verifikasi Mitra
                        </button>
                      )}
                      {verStatus !== 'rejected' && (
                        <button
                          type="button"
                          className="button-secondary compact"
                          disabled={busyAction}
                          onClick={() => handleVerifyPartner(partnerId, 'REJECTED')}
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
          TAB 5: MANAJEMEN PENGGUNA
         ================================================================= */}
      {activeTab === 'users' && (
        <section className="panel no-print">
          <div className="section-heading">
            <span className="section-icon"><Users size={20} /></span>
            <div>
              <h2>Daftar pengguna terdaftar ({users.length})</h2>
              <p>Kelola status aktif akun pelanggan, kurir, dan administrator.</p>
            </div>
          </div>

          <div className="nearby-order-list">
            {users.map((user) => {
              const uid = user.id || user.user_id;
              return (
                <article key={uid} className="nearby-order-card">
                  <div className="activity-card-head">
                    <div>
                      <strong>{user.full_name}</strong>
                      <small style={{ display: 'block', color: '#475569' }}>
                        {user.email} · Peran: {String(user.role || '').toUpperCase()}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="button-secondary compact"
                      disabled={busyAction}
                      onClick={() => handleToggleUserActive(user)}
                    >
                      <Bike size={13} /> {user.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}