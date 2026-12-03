import { useEffect, useMemo, useState } from 'react';
import { Check, Database } from 'lucide-react';
import Navbar from './components/Navbar.jsx';
import CustomerPage from './pages/CustomerPage.jsx';
import CourierPage from './pages/CourierPage.jsx';
import AdminPage from './pages/AdminPage.jsx';
import { cloneMockDatabase } from './data/mockDatabase.js';
import { findNearestAvailableCourier } from './utils/couriers.js';
import { estimateDeliveryFee, estimateDurationMinutes, generateRouteGeometry, haversineDistanceKm } from './utils/geo.js';
import { roleLabels } from './utils/formatters.js';

const STORAGE_KEY = 'campusgo_mock_database_v1';
const roleDefaultUser = { CUSTOMER: 1, COURIER: 3, ADMIN: 6 };
const roleDefaultPage = { CUSTOMER: 'home', COURIER: 'courier', ADMIN: 'admin' };

function loadDatabase() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return cloneMockDatabase();
    const database = JSON.parse(saved);
    const tables = ['users', 'couriers', 'orders', 'delivery_routes', 'payments', 'ratings'];
    if (tables.some((table) => !Array.isArray(database[table]))) return cloneMockDatabase();
    return database;
  } catch {
    return cloneMockDatabase();
  }
}

function findNextId(rows, key) {
  return rows.reduce((maximum, row) => Math.max(maximum, row[key]), 0) + 1;
}

export default function App() {
  const [database, setDatabase] = useState(loadDatabase);
  const [role, setRole] = useState('CUSTOMER');
  const [userId, setUserId] = useState(roleDefaultUser.CUSTOMER);
  const [page, setPage] = useState(roleDefaultPage.CUSTOMER);
  const [selectedOrderId, setSelectedOrderId] = useState(1);
  const [notice, setNotice] = useState('');
  const [movementSteps, setMovementSteps] = useState({});
  const user = database.users.find((item) => item.user_id === userId) || database.users[0];

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(database));
    } catch (error) {
      setNotice(`Tidak bisa menyimpan simulasi lokal: ${error.message}`);
    }
  }, [database]);

  const switchRole = (nextRole) => {
    setRole(nextRole);
    setUserId(roleDefaultUser[nextRole]);
    setPage(roleDefaultPage[nextRole]);
    setNotice('');
  };

  const changePage = (nextPage) => {
    setPage(nextPage);
    if (nextPage === 'database') {
      requestAnimationFrame(() => document.getElementById('database-inspector')?.scrollIntoView({ behavior: 'smooth' }));
    }
  };

  const updateDatabase = (updater) => {
    setDatabase((current) => typeof updater === 'function' ? updater(current) : updater);
  };

  const createOrder = (draft) => {
    const nearest = findNearestAvailableCourier(database.couriers, draft.pickup_location);
    const courierId = draft.courier_id && database.couriers.some((courier) => courier.courier_id === draft.courier_id && courier.availability_status === 'AVAILABLE')
      ? draft.courier_id
      : nearest?.courier_id || null;
    const courier = database.couriers.find((item) => item.courier_id === courierId);
    const distance = haversineDistanceKm(draft.pickup_location, draft.destination_location);
    const fee = estimateDeliveryFee(distance, courier?.vehicle_type);
    const duration = estimateDurationMinutes(distance, courier?.vehicle_type);
    const routeGeometry = generateRouteGeometry(draft.pickup_location, draft.destination_location);
    const orderId = findNextId(database.orders, 'order_id');
    const now = new Date().toISOString();
    const order = {
      order_id: orderId,
      customer_id: user.user_id,
      courier_id: courierId,
      pickup_address: draft.pickup_address,
      destination_address: draft.destination_address,
      pickup_location: draft.pickup_location,
      destination_location: draft.destination_location,
      item_description: draft.item_description,
      order_status: courier ? 'ASSIGNED' : 'PENDING',
      created_at: now
    };
    const route = {
      route_id: findNextId(database.delivery_routes, 'route_id'),
      order_id: orderId,
      route_geometry: routeGeometry,
      distance_km: Number(distance.toFixed(2)),
      estimated_duration: duration
    };
    const payment = {
      payment_id: findNextId(database.payments, 'payment_id'),
      order_id: orderId,
      payment_method: draft.payment_method,
      delivery_fee: fee,
      payment_status: 'PENDING',
      paid_at: null
    };

    updateDatabase((current) => ({
      ...current,
      orders: [...current.orders, order],
      delivery_routes: [...current.delivery_routes, route],
      payments: [...current.payments, payment],
      couriers: current.couriers.map((item) => item.courier_id === courierId
        ? { ...item, availability_status: 'BUSY' }
        : item)
    }));
    setNotice(courier
      ? `Pesanan dibuat dan ditugaskan kepada ${database.users.find((item) => item.user_id === courier.user_id)?.full_name}.`
      : 'Pesanan dibuat dan menunggu kurir yang tersedia.');
    return order;
  };

  const updateAvailability = (courierId, availabilityStatus) => {
    const hasActiveTasks = database.orders.some((order) => order.courier_id === courierId && ['ASSIGNED', 'PICKED_UP'].includes(order.order_status));
    if (hasActiveTasks && availabilityStatus !== 'BUSY') {
      setNotice('Selesaikan tugas aktif terlebih dahulu sebelum mengubah status dari Sedang bertugas.');
      return;
    }
    updateDatabase((current) => ({
      ...current,
      couriers: current.couriers.map((courier) => courier.courier_id === courierId
        ? { ...courier, availability_status: availabilityStatus }
        : courier)
    }));
    setNotice(`Status kurir diubah menjadi ${availabilityStatus}.`);
  };

  const acceptOrder = (orderId, courierId) => {
    const courier = database.couriers.find((item) => item.courier_id === courierId);
    const order = database.orders.find((item) => item.order_id === orderId);
    if (!courier || courier.availability_status !== 'AVAILABLE' || !order || order.order_status !== 'PENDING') {
      setNotice('Kurir atau pesanan sudah tidak tersedia. Perbarui data dan coba lagi.');
      return;
    }
    updateDatabase((current) => ({
      ...current,
      orders: current.orders.map((order) => order.order_id === orderId && order.order_status === 'PENDING'
        ? { ...order, courier_id: courierId, order_status: 'ASSIGNED' }
        : order),
      couriers: current.couriers.map((courier) => courier.courier_id === courierId
        ? { ...courier, availability_status: 'BUSY' }
        : courier)
    }));
    setSelectedOrderId(orderId);
    setNotice('Pesanan berhasil diambil. Segera menuju lokasi penjemputan.');
  };

  const advanceOrder = (orderId, nextStatus) => {
    const currentOrder = database.orders.find((order) => order.order_id === orderId);
    if (!currentOrder) return;
    const nextAllowed = currentOrder.order_status === 'ASSIGNED' && nextStatus === 'PICKED_UP'
      || currentOrder.order_status === 'PICKED_UP' && nextStatus === 'DELIVERED';
    if (!nextAllowed) {
      setNotice('Progres pesanan tidak dapat melompati tahapan pengiriman.');
      return;
    }
    const hasOtherActiveTasks = nextStatus === 'DELIVERED' && database.orders.some((order) =>
      order.order_id !== orderId
      && order.courier_id === currentOrder.courier_id
      && ['ASSIGNED', 'PICKED_UP'].includes(order.order_status)
    );
    updateDatabase((current) => ({
      ...current,
      orders: current.orders.map((order) => order.order_id === orderId ? { ...order, order_status: nextStatus } : order),
      couriers: current.couriers.map((courier) => courier.courier_id === currentOrder.courier_id
        ? {
          ...courier,
          availability_status: nextStatus === 'DELIVERED' && !hasOtherActiveTasks ? 'AVAILABLE' : 'BUSY',
          current_location: nextStatus === 'DELIVERED' ? currentOrder.destination_location : courier.current_location
        }
        : courier)
    }));
    setNotice(nextStatus === 'DELIVERED' ? 'Paket telah tiba di tujuan. Terima kasih, kurir!' : 'Status pesanan berhasil diperbarui.');
  };

  const advanceTracking = (orderId) => {
    const order = database.orders.find((item) => item.order_id === orderId);
    const courier = database.couriers.find((item) => item.courier_id === order?.courier_id);
    const route = database.delivery_routes.find((item) => item.order_id === orderId);
    if (!order || !courier || !route || order.order_status !== 'PICKED_UP') return;
    const currentStep = movementSteps[orderId] || 0;
    const nextStep = currentStep + 1;
    const routeIndex = Math.min(nextStep, route.route_geometry.length - 1);
    const [lat, lng] = route.route_geometry[routeIndex];
    setMovementSteps((steps) => ({ ...steps, [orderId]: nextStep }));
    if (nextStep >= route.route_geometry.length - 1) {
      advanceOrder(orderId, 'DELIVERED');
      setNotice('Simulasi selesai: kurir telah sampai di tujuan.');
      return;
    }
    updateDatabase((current) => ({
      ...current,
      couriers: current.couriers.map((item) => item.courier_id === courier.courier_id
        ? { ...item, current_location: { lat, lng } }
        : item)
    }));
    setNotice('Posisi kurir bergerak mengikuti rute.');
  };

  const confirmPayment = (paymentId) => {
    updateDatabase((current) => ({
      ...current,
      payments: current.payments.map((payment) => payment.payment_id === paymentId
        ? { ...payment, payment_status: 'PAID', paid_at: new Date().toISOString() }
        : payment)
    }));
    setNotice('Pembayaran telah dikonfirmasi sebagai lunas.');
  };

  const cancelOrder = (orderId) => {
    const order = database.orders.find((item) => item.order_id === orderId);
    if (!order || !['PENDING', 'ASSIGNED'].includes(order.order_status)) return;
    const hasOtherActiveTasks = database.orders.some((item) =>
      item.order_id !== orderId
      && item.courier_id === order.courier_id
      && ['ASSIGNED', 'PICKED_UP'].includes(item.order_status)
    );
    updateDatabase((current) => ({
      ...current,
      orders: current.orders.map((item) => item.order_id === orderId ? { ...item, order_status: 'CANCELLED' } : item),
      payments: current.payments.map((payment) => payment.order_id === orderId
        ? { ...payment, payment_status: 'CANCELLED' }
        : payment),
      couriers: current.couriers.map((courier) => courier.courier_id === order.courier_id
        ? { ...courier, availability_status: hasOtherActiveTasks ? 'BUSY' : 'AVAILABLE' }
        : courier)
    }));
    setNotice('Pesanan berhasil dibatalkan.');
  };

  const rateOrder = (orderId, score, review) => {
    const order = database.orders.find((item) => item.order_id === orderId);
    if (!order || order.order_status !== 'DELIVERED' || database.ratings.some((rating) => rating.order_id === orderId)) return;
    const rating = {
      rating_id: findNextId(database.ratings, 'rating_id'),
      order_id: orderId,
      customer_id: order.customer_id,
      courier_id: order.courier_id,
      score,
      review: review.trim(),
      created_at: new Date().toISOString()
    };
    updateDatabase((current) => ({ ...current, ratings: [...current.ratings, rating] }));
  };

  const resetDemo = () => {
    const fresh = cloneMockDatabase();
    updateDatabase(fresh);
    setSelectedOrderId(1);
    setMovementSteps({});
    setNotice('Data simulasi dikembalikan ke kondisi awal.');
  };

  const activeRoleName = roleLabels[role];
  const pageTitle = useMemo(() => ({
    home: 'Buat pengiriman',
    tracking: 'Pesanan dan pelacakan',
    courier: 'Dashboard kurir',
    admin: 'Monitoring armada',
    database: 'Database inspector'
  })[page], [page]);

  return (
    <div className="app-shell">
      <Navbar role={role} user={user} page={page} onRoleChange={switchRole} onUserChange={setUserId} onPageChange={changePage} />
      <main className="main-container">
        <div className="main-greeting">
          <div><span className="eyebrow">{activeRoleName}</span><h1>{pageTitle}</h1><p>Pengiriman lokal yang dekat, cepat, dan transparan.</p></div>
          <button className="reset-demo-button" onClick={resetDemo}><Database size={15} /> Reset data demo</button>
        </div>
        {notice && <div className="toast-message" role="status"><Check size={17} /> {notice}<button onClick={() => setNotice('')} aria-label="Tutup notifikasi">×</button></div>}
        {role === 'CUSTOMER' && <CustomerPage database={database} user={user} page={page} selectedOrderId={selectedOrderId} setSelectedOrderId={setSelectedOrderId} onCreateOrder={createOrder} onAdvanceTracking={advanceTracking} onRateOrder={rateOrder} onCancelOrder={cancelOrder} />}
        {role === 'COURIER' && <CourierPage database={database} user={user} onAvailabilityChange={updateAvailability} onAcceptOrder={acceptOrder} onAdvanceOrder={advanceOrder} onConfirmPayment={confirmPayment} />}
        {role === 'ADMIN' && <AdminPage database={database} onSelectRole={switchRole} />}
        <footer className="site-footer"><span>CampusGo · Simulasi lokal berbasis geospasial</span><span>{database.orders.length} pesanan · {database.couriers.length} kurir</span></footer>
      </main>
    </div>
  );
}
