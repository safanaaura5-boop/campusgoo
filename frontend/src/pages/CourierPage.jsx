import { useMemo, useState } from 'react';
import { Bike, CheckCircle2, CircleDollarSign, MapPin, PackageCheck, Route } from 'lucide-react';
import MapViewer from '../components/MapViewer.jsx';
import OrderCard from '../components/OrderCard.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { availabilityLabels, formatRupiah, paymentStatusLabels } from '../utils/formatters.js';

const availabilityOptions = ['AVAILABLE', 'BUSY', 'OFFLINE'];

export default function CourierPage({ database, user, onAvailabilityChange, onAcceptOrder, onAdvanceOrder, onConfirmPayment }) {
  const courier = database.couriers.find((item) => item.user_id === user.user_id);
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const tasks = database.orders.filter((order) => order.courier_id === courier?.courier_id);
  const incoming = database.orders.filter((order) => order.order_status === 'PENDING' && courier?.availability_status === 'AVAILABLE');
  const activeOrders = tasks.filter((order) => ['ASSIGNED', 'PICKED_UP'].includes(order.order_status));
  const nextAvailable = availabilityOptions[(availabilityOptions.indexOf(courier?.availability_status || 'OFFLINE') + 1) % availabilityOptions.length];
  const active = selectedOrderId || activeOrders[0]?.order_id;
  const order = database.orders.find((item) => item.order_id === active);
  const route = database.delivery_routes.find((item) => item.order_id === order?.order_id);
  const assignedCourierData = courier && { ...courier, full_name: user.full_name };
  const stats = useMemo(() => [
    { label: 'Pesanan aktif', value: activeOrders.length, icon: Route },
    { label: 'Sudah diantar', value: tasks.filter((item) => item.order_status === 'DELIVERED').length, icon: PackageCheck },
    { label: 'Pendapatan terkirim', value: database.payments.filter((payment) => tasks.some((task) => task.order_id === payment.order_id) && payment.payment_status === 'PAID').reduce((sum, payment) => sum + payment.delivery_fee, 0), icon: CircleDollarSign, money: true }
  ], [activeOrders.length, tasks, database.payments]);

  return (
    <div className="page-stack">
      <section className="courier-welcome panel">
        <div><span className="eyebrow">Dashboard kurir mahasiswa</span><h1>Halo, {user.full_name.split(' ')[0]}!</h1><p>Antar paket sekitar kampus, dapatkan penghasilan tambahan.</p></div>
        <div className="availability-widget"><span className={`availability-light ${courier?.availability_status?.toLowerCase()}`} /><div><strong>{availabilityLabels[courier?.availability_status]}</strong><small>{activeOrders.length ? 'Selesaikan tugas untuk mengubah status.' : 'Ubah status ketersediaan'}</small></div><select aria-label="Status ketersediaan kurir" value={courier?.availability_status} onChange={(event) => onAvailabilityChange(courier.courier_id, event.target.value)}>{availabilityOptions.map((option) => <option key={option} value={option} disabled={activeOrders.length > 0 && option !== 'BUSY'}>{availabilityLabels[option]}</option>)}</select></div>
      </section>

      <section className="stats-grid courier-stats">
        {stats.map(({ label, value, icon: Icon, money }) => <article className="stat-card" key={label}><span className="stat-icon"><Icon size={20} /></span><div><span>{label}</span><strong>{money ? formatRupiah(value) : value}</strong></div></article>)}
      </section>

      <div className="courier-columns">
        <section className="panel">
          <div className="section-heading"><span className="section-icon"><Bike size={20} /></span><div><h2>Tugas pengiriman</h2><p>Perbarui status saat paket bergerak.</p></div></div>
          <div className="task-list">
            {tasks.map((task) => {
              const customer = database.users.find((item) => item.user_id === task.customer_id);
              const payment = database.payments.find((item) => item.order_id === task.order_id);
              const taskRoute = database.delivery_routes.find((item) => item.order_id === task.order_id);
              const next = task.order_status === 'ASSIGNED' ? 'PICKED_UP' : task.order_status === 'PICKED_UP' ? 'DELIVERED' : null;
              return (
                <OrderCard
                  key={task.order_id}
                  order={task}
                  user={customer}
                  route={taskRoute}
                  payment={payment}
                  selected={active === task.order_id}
                  onSelect={() => setSelectedOrderId(task.order_id)}
                  actions={<>
                    {next && <button className="button-primary compact" onClick={() => onAdvanceOrder(task.order_id, next)}>{task.order_status === 'ASSIGNED' ? 'Konfirmasi jemput' : 'Tandai terkirim'}</button>}
                    {task.order_status === 'DELIVERED' && payment?.payment_status !== 'PAID' && <button className="button-secondary compact" onClick={() => onConfirmPayment(payment.payment_id)}><CheckCircle2 size={15} /> Konfirmasi pembayaran</button>}
                    <StatusBadge status={payment?.payment_status || 'PENDING'} kind="payment" />
                  </>}
                />
              );
            })}
            {!tasks.length && <div className="empty-note">Belum ada tugas yang ditugaskan kepada Anda.</div>}
          </div>
          {incoming.length > 0 && <div className="incoming-orders"><h3>Pesanan masuk di sekitar kampus</h3>{incoming.map((item) => <div className="incoming-row" key={item.order_id}><span><strong>{item.item_description}</strong><small>{item.pickup_address} → {item.destination_address}</small></span><button className="button-secondary compact" onClick={() => onAcceptOrder(item.order_id, courier.courier_id)}>Ambil tugas</button></div>)}</div>}
        </section>
        <section className="panel">
          <div className="section-heading"><span className="section-icon"><MapPin size={20} /></span><div><h2>Rute pengiriman</h2><p>{order ? `CG-${String(order.order_id).padStart(5, '0')}` : 'Pilih tugas untuk melihat peta.'}</p></div></div>
          {order ? <MapViewer pickup={order.pickup_location} destination={order.destination_location} routeGeometry={route?.route_geometry} couriers={assignedCourierData ? [assignedCourierData] : []} className="courier-map" /> : <div className="empty-map"><MapPin size={25} /><span>Rute akan muncul setelah memilih tugas.</span></div>}
          {order && <div className="map-route-summary"><span><MapPin size={15} /> {order.pickup_address}</span><span><MapPin size={15} /> {order.destination_address}</span><StatusBadge status={order.order_status} /></div>}
        </section>
      </div>
    </div>
  );
}
