import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownLeft, ArrowUpRight, Bike, Check, ChevronRight, CircleDollarSign,
  ClipboardList, Clock3, LogOut, MapPin, PackageCheck, Plus, Send, ShieldCheck,
  Star, Users
} from 'lucide-react';
import DeliveryMap from './components/DeliveryMap.jsx';
import { api } from './api.js';

const initialPoint = { lat: -6.914744, lng: 107.60981 };
const initialDestination = { lat: -6.9118, lng: 107.6121 };
const statusNames = {
  pending: 'Menunggu kurir',
  picked_up: 'Sudah dijemput',
  in_transit: 'Dalam perjalanan',
  delivered: 'Terkirim',
  cancelled: 'Dibatalkan',
  paid: 'Lunas',
  failed: 'Gagal',
  refunded: 'Dikembalikan'
};

function formatPrice(value) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(value || 0));
}

function formatDate(value) {
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
}

function App() {
  const [token, setToken] = useState(() => localStorage.getItem('campusgo_token') || '');
  const [user, setUser] = useState(null);
  const [orders, setOrders] = useState([]);
  const [users, setUsers] = useState([]);
  const [couriers, setCouriers] = useState([]);
  const [payments, setPayments] = useState([]);
  const [ratings, setRatings] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [availability, setAvailability] = useState(false);
  const [view, setView] = useState('orders');
  const [selectedId, setSelectedId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const refresh = useCallback(async (activeToken, activeUser) => {
    if (!activeToken || !activeUser) return;
    const [{ orders: nextOrders }] = await Promise.all([
      api('/orders', { token: activeToken })
    ]);
    setOrders(nextOrders);
    if (activeUser.role === 'courier') {
      const { courier } = await api('/couriers/me', { token: activeToken });
      setAvailability(Boolean(courier.is_available));
    }
    if (activeUser.role === 'admin') {
      const [userData, courierData, paymentData, ratingData, routeData] = await Promise.all([
        api('/admin/users', { token: activeToken }),
        api('/couriers', { token: activeToken }),
        api('/admin/payments', { token: activeToken }),
        api('/admin/ratings', { token: activeToken }),
        api('/admin/routes', { token: activeToken })
      ]);
      setUsers(userData.users);
      setCouriers(courierData.couriers);
      setPayments(paymentData.payments);
      setRatings(ratingData.ratings);
      setRoutes(routeData.routes);
    }
  }, []);

  useEffect(() => {
    if (!token) return;
    let active = true;
    api('/auth/me', { token })
      .then(({ user: currentUser }) => {
        if (active) setUser(currentUser);
      })
      .catch(() => {
        localStorage.removeItem('campusgo_token');
        if (active) {
          setToken('');
          setUser(null);
        }
      });
    return () => { active = false; };
  }, [token]);

  useEffect(() => {
    if (!token || !user) return;
    refresh(token, user).catch((error) => setNotice({ type: 'error', text: error.message }));
  }, [token, user, refresh]);

  const run = async (action, successMessage) => {
    setBusy(true);
    setNotice(null);
    try {
      await action();
      if (successMessage) setNotice({ type: 'success', text: successMessage });
      if (token && user) await refresh(token, user);
      return true;
    } catch (error) {
      setNotice({ type: 'error', text: error.message });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const authenticate = (data) => {
    localStorage.setItem('campusgo_token', data.token);
    setToken(data.token);
    setUser(data.user);
    setView(data.user.role === 'admin' ? 'orders' : 'orders');
    setNotice(null);
  };

  const logout = () => {
    localStorage.removeItem('campusgo_token');
    setToken('');
    setUser(null);
    setOrders([]);
    setNotice(null);
  };

  if (!token || !user) {
    return <AuthPage onAuthenticated={authenticate} />;
  }

  const selectedOrder = orders.find((order) => order.id === selectedId) || orders[0] || null;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand"><span className="brand-mark"><Bike size={23} strokeWidth={2.8} /></span><span>Campus<span>Go</span></span></div>
        <div className="topbar-actions">
          <div className="user-chip"><span className="avatar">{user.name?.slice(0, 1).toUpperCase()}</span><span>{user.name}<span className="muted small"> · {roleName(user.role)}</span></span></div>
          <button className="btn btn-ghost btn-small" onClick={logout} aria-label="Keluar"><LogOut size={17} /> Keluar</button>
        </div>
      </header>

      <main className="main-wrap">
        <div className="welcome-row">
          <div>
            <div className="eyebrow">{roleName(user.role)} workspace</div>
            <h1>{greeting(user.name)} 👋</h1>
            <p className="welcome-copy">Kirim barang dekat kampus, cepat dan tanpa ribet.</p>
          </div>
          {user.role === 'customer' && <button className="btn btn-primary" onClick={() => document.getElementById('new-order')?.scrollIntoView({ behavior: 'smooth' })}><Plus size={19} /> Buat pesanan</button>}
        </div>

        {notice && <div className={`notice ${notice.type === 'error' ? 'error' : ''}`} role="status">{notice.text}</div>}
        <Stats user={user} orders={orders} users={users} payments={payments} />

        {user.role === 'customer' && (
          <CustomerView
            orders={orders} selectedOrder={selectedOrder} selectedId={selectedId} setSelectedId={setSelectedId}
            token={token} busy={busy} run={run}
          />
        )}
        {user.role === 'courier' && (
          <CourierView
            orders={orders} selectedOrder={selectedOrder} selectedId={selectedId} setSelectedId={setSelectedId}
            availability={availability} token={token} busy={busy} run={run}
          />
        )}
        {user.role === 'admin' && (
          <AdminView
            view={view} setView={setView} orders={orders} users={users} couriers={couriers}
            payments={payments} ratings={ratings} routes={routes} selectedOrder={selectedOrder} selectedId={selectedId}
            setSelectedId={setSelectedId} token={token} busy={busy} run={run}
          />
        )}
      </main>
    </div>
  );
}

function roleName(role) {
  return ({ customer: 'Customer', courier: 'Courier', admin: 'Admin' })[role] || role;
}

function greeting(name = '') {
  return `Halo, ${name.split(' ')[0]}`;
}

function Stats({ user, orders, users, payments }) {
  const delivered = orders.filter((order) => order.status === 'delivered').length;
  const open = orders.filter((order) => !['delivered', 'cancelled'].includes(order.status)).length;
  const items = user.role === 'admin'
    ? [
      { label: 'Total pesanan', value: orders.length, icon: ClipboardList },
      { label: 'Pengguna aktif', value: users.filter((item) => item.is_active).length, icon: Users },
      { label: 'Pembayaran menunggu', value: payments.filter((item) => item.status === 'pending').length, icon: CircleDollarSign }
    ]
    : user.role === 'courier'
      ? [
        { label: 'Tugas aktif', value: open, icon: Bike },
        { label: 'Pesanan terkirim', value: delivered, icon: PackageCheck },
        { label: 'Total tugas', value: orders.length, icon: ClipboardList }
      ]
      : [
        { label: 'Pesanan aktif', value: open, icon: Clock3 },
        { label: 'Sudah terkirim', value: delivered, icon: PackageCheck },
        { label: 'Total pesanan', value: orders.length, icon: ClipboardList }
      ];
  return <section className="grid stats-grid">{items.map(({ label, value, icon: Icon }) => (
    <div className="stat-card" key={label}><div><div className="stat-label">{label}</div><p className="stat-value">{value}</p></div><span className="stat-icon"><Icon size={22} /></span></div>
  ))}</section>;
}

function CustomerView({ orders, selectedOrder, selectedId, setSelectedId, token, busy, run }) {
  const [pickup, setPickup] = useState(initialPoint);
  const [dropoff, setDropoff] = useState(initialDestination);
  const [pointMode, setPointMode] = useState('pickup');
  const [ratingOrder, setRatingOrder] = useState(null);

  const createOrder = async (event) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const payload = {
      pickup_address: form.get('pickup_address'),
      dropoff_address: form.get('dropoff_address'),
      item_description: form.get('item_description'),
      payment_method: form.get('payment_method'),
      pickup_lat: pickup.lat, pickup_lng: pickup.lng,
      dropoff_lat: dropoff.lat, dropoff_lng: dropoff.lng
    };
    await run(async () => {
      await api('/orders', { token, method: 'POST', body: JSON.stringify(payload) });
      formElement.reset();
    }, 'Pesanan berhasil dibuat. Admin akan mencarikan kurir untuk Anda.');
  };

  const currentMapOrder = selectedOrder && !ratingOrder ? selectedOrder : null;
  return (
    <div className="grid content-grid">
      <section className="panel" id="new-order">
        <div className="panel-heading"><div><h2>Buat pengiriman</h2><p>Antar barang di sekitar kampus.</p></div><span className="stat-icon"><Send size={20} /></span></div>
        <form className="form-grid" onSubmit={createOrder}>
          <Field label="Lokasi penjemputan"><input name="pickup_address" required defaultValue="Gerbang utama kampus" placeholder="Contoh: Gerbang utama kampus" /></Field>
          <Field label="Lokasi tujuan"><input name="dropoff_address" required defaultValue="Kantin Fakultas Teknik" placeholder="Contoh: Kantin fakultas" /></Field>
          <Field label="Barang yang dikirim"><input name="item_description" required defaultValue="Paket dokumen" placeholder="Contoh: Dokumen / makanan" /></Field>
          <Field label="Pembayaran"><select name="payment_method"><option value="cash">Tunai ke kurir</option><option value="transfer">Transfer bank</option><option value="ewallet">E-wallet</option></select></Field>
          <div className="field full">
            <label>Pilih titik pada peta</label>
            <div className="point-tabs">
              <button type="button" className={`point-tab ${pointMode === 'pickup' ? 'active' : ''}`} onClick={() => setPointMode('pickup')}><ArrowUpRight size={14} /> Titik jemput</button>
              <button type="button" className={`point-tab ${pointMode === 'dropoff' ? 'active' : ''}`} onClick={() => setPointMode('dropoff')}><ArrowDownLeft size={14} /> Titik tujuan</button>
            </div>
            <div className="map-box"><DeliveryMap pickup={pickup} dropoff={dropoff} pointMode={pointMode} onPointSelect={pointMode === 'pickup' ? setPickup : setDropoff} /></div>
            {import.meta.env.VITE_GOOGLE_MAPS_API_KEY && <p className="map-hint"><MapPin size={15} /> Klik peta untuk memindahkan pin {pointMode === 'pickup' ? 'penjemputan' : 'tujuan'}.</p>}
          </div>
          <div className="field full"><button className="btn btn-primary" disabled={busy}><Plus size={18} /> {busy ? 'Mengirim…' : 'Pesan kurir · Rp10.000'}</button></div>
        </form>
      </section>

      <section className="panel">
        <div className="panel-heading"><div><h2>Pesanan saya</h2><p>Pantau perjalanan paket Anda.</p></div><span className="stat-icon"><PackageCheck size={20} /></span></div>
        <div className="order-list">
          {orders.length ? orders.map((order) => (
            <OrderCard key={order.id} order={order} selected={selectedOrder?.id === order.id} onSelect={() => setSelectedId(order.id)}>
              {order.status === 'delivered' && <button className="btn btn-ghost btn-small" onClick={(event) => { event.stopPropagation(); setRatingOrder(order); }}><Star size={15} /> Beri ulasan</button>}
            </OrderCard>
          )) : <EmptyState title="Belum ada pesanan" detail="Pesanan pertama Anda bisa dibuat di formulir sebelah." />}
        </div>
        {selectedOrder && <div className="map-detail"><div className="panel-heading" style={{ marginTop: 22 }}><div><h3>Rute pengiriman</h3><p>{selectedOrder.order_code} · {selectedOrder.courier_name || 'Menunggu kurir'}</p></div></div><div className="map-box large"><DeliveryMap order={currentMapOrder} /></div></div>}
        {ratingOrder && <RatingForm order={ratingOrder} token={token} busy={busy} run={run} onClose={() => setRatingOrder(null)} />}
      </section>
    </div>
  );
}

function CourierView({ orders, selectedOrder, selectedId, setSelectedId, availability, token, busy, run }) {
  const nextStatus = { pending: 'picked_up', picked_up: 'in_transit', in_transit: 'delivered' };
  const nextLabel = { pending: 'Konfirmasi dijemput', picked_up: 'Mulai antar', in_transit: 'Tandai terkirim' };
  return (
    <div className="grid content-grid">
      <section className="panel">
        <div className={`availability ${availability ? '' : 'offline'}`}>
          <button className={`toggle ${availability ? '' : 'off'}`} aria-label="Ubah ketersediaan" onClick={() => run(
            () => api('/couriers/availability', { token, method: 'PATCH', body: JSON.stringify({ is_available: !availability }) }),
            `Status Anda sekarang ${availability ? 'offline' : 'siap menerima tugas'}.`
          )}><span /></button>
          <div><strong>{availability ? 'Siap menerima pesanan' : 'Sedang tidak tersedia'}</strong><div className="muted small">{availability ? 'Pastikan tetap dekat area kampus.' : 'Aktifkan untuk menerima tugas baru.'}</div></div>
        </div>
        <div className="panel-heading" style={{ marginTop: 25 }}><div><h2>Tugas pengiriman</h2><p>Perbarui status saat paket bergerak.</p></div></div>
        <div className="order-list">
          {orders.length ? orders.map((order) => (
            <OrderCard key={order.id} order={order} selected={selectedOrder?.id === order.id} onSelect={() => setSelectedId(order.id)}>
              {nextStatus[order.status] && <button className="btn btn-primary btn-small" disabled={busy} onClick={(event) => {
                event.stopPropagation();
                run(() => api(`/orders/${order.id}/status`, { token, method: 'PATCH', body: JSON.stringify({ status: nextStatus[order.status] }) }), 'Status pengiriman berhasil diperbarui.');
              }}><Check size={15} /> {nextLabel[order.status]}</button>}
            </OrderCard>
          )) : <EmptyState title="Belum ada tugas" detail="Pesanan baru akan muncul setelah admin menugaskan kurir." />}
        </div>
      </section>
      <section className="panel">
        <div className="panel-heading"><div><h2>Rute aktif</h2><p>{selectedOrder ? `${selectedOrder.order_code} · ${selectedOrder.customer_name}` : 'Pilih tugas untuk melihat rutenya.'}</p></div></div>
        <div className="map-box large"><DeliveryMap order={selectedOrder} /></div>
      </section>
    </div>
  );
}

const adminTabs = [
  { id: 'orders', label: 'Pesanan', icon: ClipboardList },
  { id: 'users', label: 'Pengguna', icon: Users },
  { id: 'couriers', label: 'Kurir', icon: Bike },
  { id: 'routes', label: 'Rute', icon: MapPin },
  { id: 'payments', label: 'Pembayaran', icon: CircleDollarSign },
  { id: 'ratings', label: 'Ulasan', icon: Star }
];

function AdminView({ view, setView, orders, users, couriers, payments, ratings, routes, selectedOrder, selectedId, setSelectedId, token, busy, run }) {
  return (
    <section className="panel">
      <div className="panel-heading"><div><h2>Panel administrasi</h2><p>Kelola operasional CampusGo dari satu tempat.</p></div><span className="stat-icon"><ShieldCheck size={20} /></span></div>
      <div className="tabs" role="tablist">
        {adminTabs.map(({ id, label, icon: Icon }) => <button key={id} role="tab" aria-selected={view === id} className={`tab ${view === id ? 'active' : ''}`} onClick={() => setView(id)}><Icon size={15} /> {label}</button>)}
      </div>
      {view === 'orders' && <AdminOrders orders={orders} couriers={couriers} selectedOrder={selectedOrder} selectedId={selectedId} setSelectedId={setSelectedId} token={token} busy={busy} run={run} />}
      {view === 'users' && <AdminUsers users={users} token={token} busy={busy} run={run} />}
      {view === 'couriers' && <AdminCouriers couriers={couriers} token={token} busy={busy} run={run} />}
      {view === 'routes' && <AdminRoutes routes={routes} selectedOrder={selectedOrder} setSelectedId={setSelectedId} token={token} busy={busy} run={run} />}
      {view === 'payments' && <AdminPayments payments={payments} token={token} busy={busy} run={run} />}
      {view === 'ratings' && <AdminRatings ratings={ratings} token={token} busy={busy} run={run} />}
    </section>
  );
}

function AdminOrders({ orders, couriers, selectedOrder, selectedId, setSelectedId, token, busy, run }) {
  const [courierAssignments, setCourierAssignments] = useState({});
  return (
    <>
      <div className="grid content-grid">
        <div className="order-list">
          {orders.length ? orders.map((order) => (
            <OrderCard key={order.id} order={order} selected={selectedOrder?.id === order.id} onSelect={() => setSelectedId(order.id)}>
              {order.status !== 'delivered' && order.status !== 'cancelled' && (
                <div className="order-actions">
                  <select aria-label={`Pilih kurir untuk ${order.order_code}`} value={courierAssignments[order.id] || order.courier_id || ''} onChange={(event) => setCourierAssignments({ ...courierAssignments, [order.id]: event.target.value })}>
                    <option value="">Pilih kurir</option>
                    {couriers.map((courier) => <option key={courier.id} value={courier.id}>{courier.name} · {courier.is_available ? 'tersedia' : 'offline'}</option>)}
                  </select>
                  <button className="btn btn-dark btn-small" disabled={busy || !courierAssignments[order.id]} onClick={(event) => {
                    event.stopPropagation();
                    run(() => api(`/orders/${order.id}/assign`, { token, method: 'PATCH', body: JSON.stringify({ courier_id: Number(courierAssignments[order.id]) }) }), 'Kurir berhasil ditugaskan.');
                  }}>Tugaskan kurir</button>
                </div>
              )}
            </OrderCard>
          )) : <EmptyState title="Belum ada pesanan" detail="Pesanan pelanggan akan tampil di sini." />}
        </div>
        <div>
          <div className="panel-heading"><div><h3>Peta rute</h3><p>{selectedOrder?.order_code || 'Pilih pesanan'}</p></div></div>
          <div className="map-box large"><DeliveryMap order={selectedOrder} /></div>
        </div>
      </div>
    </>
  );
}

function AdminUsers({ users, token, busy, run }) {
  return <div className="table-wrap"><table><thead><tr><th>Nama</th><th>Email</th><th>Peran</th><th>Status</th><th>Aksi</th></tr></thead><tbody>
    {users.map((item) => <tr key={item.id}><td>{item.name}</td><td>{item.email}</td><td>{roleName(item.role)}</td><td><span className={`status ${item.is_active ? 'paid' : 'cancelled'}`}>{item.is_active ? 'Aktif' : 'Nonaktif'}</span></td><td><button className="btn btn-ghost btn-small" disabled={busy} onClick={() => run(
      () => api(`/admin/users/${item.id}/active`, { token, method: 'PATCH', body: JSON.stringify({ is_active: !item.is_active }) }),
      `Akun ${item.name} ${item.is_active ? 'dinonaktifkan' : 'diaktifkan'}.`
    )}>{item.is_active ? 'Nonaktifkan' : 'Aktifkan'}</button></td></tr>)}
  </tbody></table></div>;
}

function AdminCouriers({ couriers, token, busy, run }) {
  return <div className="table-wrap"><table><thead><tr><th>Nama kurir</th><th>Kontak</th><th>Ketersediaan</th><th>Rating</th><th>Aksi</th></tr></thead><tbody>
    {couriers.map((courier) => <tr key={courier.id}><td>{courier.name}</td><td>{courier.phone || courier.email}</td><td><span className={`status ${courier.is_available ? 'paid' : ''}`}>{courier.is_available ? 'Tersedia' : 'Offline'}</span></td><td><span className="rating-row"><Star size={14} fill="currentColor" /> {Number(courier.rating).toFixed(1)}</span></td><td><button className="btn btn-ghost btn-small" disabled={busy} onClick={() => run(
      () => api(`/admin/couriers/${courier.id}/availability`, { token, method: 'PATCH', body: JSON.stringify({ is_available: !courier.is_available }) }),
      `Kurir ${courier.name} diperbarui.`
    )}>{courier.is_available ? 'Nonaktifkan' : 'Aktifkan'}</button></td></tr>)}
  </tbody></table></div>;
}

function AdminRoutes({ routes, selectedOrder, setSelectedId, token, busy, run }) {
  return (
    <div className="grid" style={{ gap: 18 }}>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Pesanan & lokasi</th><th>Status rute</th><th>Geometri</th><th>Jarak / durasi</th></tr></thead>
          <tbody>
            {routes.map((route) => (
              <AdminRouteRow
                key={route.id}
                route={route}
                selected={selectedOrder?.id === route.order_id}
                onShowMap={() => setSelectedId(route.order_id)}
                token={token}
                busy={busy}
                run={run}
              />
            ))}
          </tbody>
        </table>
        {!routes.length && <EmptyState title="Belum ada data rute" detail="Data rute akan dibuat otomatis saat pesanan baru dibuat." />}
      </div>
      {selectedOrder && <div>
        <div className="panel-heading"><div><h3>Peta rute · {selectedOrder.order_code}</h3><p>{selectedOrder.pickup_address} → {selectedOrder.dropoff_address}</p></div></div>
        <div className="map-box large"><DeliveryMap order={selectedOrder} /></div>
      </div>}
    </div>
  );
}

function AdminRouteRow({ route, selected, onShowMap, token, busy, run }) {
  const [distance, setDistance] = useState(route.distance_meters ?? '');
  const [duration, setDuration] = useState(route.duration_seconds ?? '');

  useEffect(() => {
    setDistance(route.distance_meters ?? '');
    setDuration(route.duration_seconds ?? '');
  }, [route.distance_meters, route.duration_seconds]);

  const saveMetrics = (event) => {
    event.preventDefault();
    run(() => api(`/admin/routes/${route.id}`, {
      token,
      method: 'PATCH',
      body: JSON.stringify({
        distance_meters: distance === '' ? null : Number(distance),
        duration_seconds: duration === '' ? null : Number(duration)
      })
    }), `Data rute ${route.order_code} disimpan.`);
  };

  return (
    <tr>
      <td>
        <strong>{route.order_code}</strong>
        <div className="route-text small">
          <span>{route.pickup_address}</span>
          <span>{route.dropoff_address}</span>
        </div>
        <button className="text-button small" onClick={onShowMap}>{selected ? 'Peta dipilih' : 'Lihat peta'}</button>
      </td>
      <td><Status status={route.order_status} /></td>
      <td>{route.route_path_wkt
        ? <details className="route-geometry"><summary>Tersimpan</summary><code>{route.route_path_wkt}</code></details>
        : <span className="muted small">Belum tersimpan</span>}</td>
      <td>
        <form className="route-metric-form" onSubmit={saveMetrics}>
          <label><span>Meter</span><input aria-label={`Jarak rute ${route.order_code}`} type="number" min="0" step="1" value={distance} onChange={(event) => setDistance(event.target.value)} /></label>
          <label><span>Detik</span><input aria-label={`Durasi rute ${route.order_code}`} type="number" min="0" step="1" value={duration} onChange={(event) => setDuration(event.target.value)} /></label>
          <button className="btn btn-ghost btn-small" disabled={busy}>Simpan</button>
        </form>
      </td>
    </tr>
  );
}

function AdminPayments({ payments, token, busy, run }) {
  return <div className="table-wrap"><table><thead><tr><th>Pesanan</th><th>Pelanggan</th><th>Jumlah</th><th>Metode</th><th>Status</th><th>Aksi</th></tr></thead><tbody>
    {payments.map((payment) => <tr key={payment.id}><td>{payment.order_code}</td><td>{payment.customer_name}</td><td>{formatPrice(payment.amount)}</td><td>{payment.method}</td><td><Status status={payment.status} /></td><td><select disabled={busy} value={payment.status} aria-label={`Status ${payment.order_code}`} onChange={(event) => run(
      () => api(`/admin/payments/${payment.id}/status`, { token, method: 'PATCH', body: JSON.stringify({ status: event.target.value }) }),
      'Status pembayaran diperbarui.'
    )}><option value="pending">Menunggu</option><option value="paid">Lunas</option><option value="failed">Gagal</option><option value="refunded">Dikembalikan</option></select></td></tr>)}
  </tbody></table></div>;
}

function AdminRatings({ ratings, token, busy, run }) {
  return <div className="order-list">{ratings.length ? ratings.map((rating) => (
    <article className="order-item" key={rating.id}><div><div className="order-code">{rating.order_code} · {rating.customer_name} {!rating.is_visible && <span className="status cancelled">Disembunyikan</span>}</div><div className="rating-row">{Array.from({ length: 5 }, (_, i) => <Star key={i} size={15} fill={i < rating.score ? 'currentColor' : 'none'} />)} <span className="muted small">untuk {rating.courier_name || 'kurir'}</span></div><p className="muted" style={{ margin: '9px 0 0' }}>{rating.comment || 'Tanpa komentar'}</p></div><div><span className="muted small">{formatDate(rating.created_at)}</span><button className="btn btn-ghost btn-small" disabled={busy} style={{ marginLeft: 8 }} onClick={() => run(
      () => api(`/admin/ratings/${rating.id}/visibility`, { token, method: 'PATCH', body: JSON.stringify({ is_visible: !rating.is_visible }) }),
      `Ulasan ${rating.is_visible ? 'disembunyikan' : 'ditampilkan'}.`
    )}>{rating.is_visible ? 'Sembunyikan' : 'Tampilkan'}</button></div></article>
  )) : <EmptyState title="Belum ada ulasan" detail="Ulasan pelanggan akan tampil setelah pengiriman selesai." />}</div>;
}

function OrderCard({ order, selected, onSelect, children }) {
  return (
    <article className={`order-item ${selected ? 'selected' : ''}`} onClick={onSelect}>
      <div>
        <div className="order-code">{order.order_code} <span className="muted small">· {formatDate(order.created_at)}</span></div>
        <div className="route-text"><span className="route-line"><i className="route-dot" />{order.pickup_address}</span><span className="route-line"><i className="route-dot end" />{order.dropoff_address}</span></div>
        <div className="muted small" style={{ marginTop: 8 }}>{order.customer_name || ''}{order.courier_name ? ` · Kurir ${order.courier_name}` : ''} · {formatPrice(order.total_price)}</div>
      </div>
      <Status status={order.status} />
      {children && <div className="order-actions" onClick={(event) => event.stopPropagation()}>{children}</div>}
    </article>
  );
}

function Status({ status }) {
  return <span className={`status ${status}`}>{statusNames[status] || status}</span>;
}

function EmptyState({ title, detail }) {
  return <div className="empty-state"><strong>{title}</strong><div className="small" style={{ marginTop: 5 }}>{detail}</div></div>;
}

function Field({ label, children }) {
  return <div className="field"><label>{label}</label>{children}</div>;
}

function RatingForm({ order, token, busy, run, onClose }) {
  const submit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const saved = await run(() => api('/ratings', {
      token, method: 'POST',
      body: JSON.stringify({ order_id: order.id, score: Number(form.get('score')), comment: form.get('comment') })
    }), 'Ulasan Anda berhasil dikirim.');
    if (saved) onClose();
  };
  return <div className="rating-form panel" style={{ marginTop: 18 }}>
    <div className="panel-heading"><div><h3>Beri ulasan · {order.order_code}</h3><p>Ceritakan pengalaman pengiriman Anda.</p></div><button className="text-button" onClick={onClose}>Tutup</button></div>
    <form className="form-grid" onSubmit={submit}><Field label="Nilai"><select name="score" defaultValue="5"><option value="5">5 — Sangat baik</option><option value="4">4 — Baik</option><option value="3">3 — Cukup</option><option value="2">2 — Kurang</option><option value="1">1 — Buruk</option></select></Field><Field label="Komentar"><input name="comment" placeholder="Opsional" maxLength="500" /></Field><div className="field full"><button className="btn btn-primary" disabled={busy}><Star size={16} /> Kirim ulasan</button></div></form>
  </div>;
}

function AuthPage({ onAuthenticated }) {
  const [mode, setMode] = useState('login');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(form.entries());
    try {
      const data = await api(`/auth/${mode === 'login' ? 'login' : 'register'}`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      onAuthenticated(data);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };
  const fillDemo = (role) => {
    const email = role === 'admin' ? 'admin@campusgo.test' : role === 'courier' ? 'courier@campusgo.test' : 'customer@campusgo.test';
    const emailInput = document.querySelector('input[name="email"]');
    const passwordInput = document.querySelector('input[name="password"]');
    if (emailInput) emailInput.value = email;
    if (passwordInput) passwordInput.value = 'password';
  };
  return (
    <div className="auth-page">
      <section className="auth-hero">
        <div className="brand"><span className="brand-mark"><Bike size={23} strokeWidth={2.8} /></span><span>Campus<span>Go</span></span></div>
        <div className="auth-copy"><div className="eyebrow">Antar dekat, tumbuh bersama</div><h1>Kirim cepat.<br />Tetap dekat.</h1><p>Layanan kurir lokal untuk kebutuhan mahasiswa, pengajar, dan usaha sekitar kampus.</p></div>
        <div className="footer-note">Dari kampus, untuk sekitar kampus. 🧡</div>
      </section>
      <section className="auth-card-wrap">
        <div className="auth-card">
          <div className="eyebrow">{mode === 'login' ? 'Selamat datang kembali' : 'Mulai bersama CampusGo'}</div>
          <h2>{mode === 'login' ? 'Masuk ke akun' : 'Buat akun baru'}</h2>
          <p className="muted">{mode === 'login' ? 'Masuk untuk mengelola pengiriman Anda.' : 'Daftar sebagai pelanggan atau kurir.'}</p>
          {error && <div className="notice error" role="alert">{error}</div>}
          <form onSubmit={submit}>
            {mode === 'register' && <>
              <Field label="Nama lengkap"><input name="name" required placeholder="Nama Anda" /></Field>
              <Field label="Nomor telepon"><input name="phone" placeholder="08xx xxxx xxxx" /></Field>
              <Field label="Daftar sebagai"><select name="role"><option value="customer">Customer</option><option value="courier">Courier</option></select></Field>
            </>}
            <Field label="Email"><input name="email" type="email" required placeholder="nama@email.com" /></Field>
            <Field label="Kata sandi"><input name="password" type="password" required minLength={mode === 'register' ? 8 : undefined} placeholder={mode === 'register' ? 'Minimal 8 karakter' : 'Masukkan kata sandi'} /></Field>
            <button className="btn btn-primary" disabled={busy}>{busy ? 'Memproses…' : mode === 'login' ? 'Masuk' : 'Daftar sekarang'} <ChevronRight size={18} /></button>
          </form>
          {mode === 'login' && <div className="demo-box"><strong>Akun demo untuk mencoba:</strong><br />Semua akun: password <div style={{ display: 'flex', gap: 7, marginTop: 8, flexWrap: 'wrap' }}>{['customer', 'courier', 'admin'].map((role) => <button key={role} type="button" className="text-button" onClick={() => fillDemo(role)}>{roleName(role)}</button>)}</div></div>}
          <div className="auth-switch">{mode === 'login' ? 'Belum punya akun?' : 'Sudah memiliki akun?'} <button className="text-button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>{mode === 'login' ? 'Daftar' : 'Masuk'}</button></div>
        </div>
      </section>
    </div>
  );
}

export default App;
