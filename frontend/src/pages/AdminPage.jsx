import { useMemo, useState } from 'react';
import { Bike, CircleDollarSign, Database, MapPinned, Route, Star, Users } from 'lucide-react';
import MapViewer from '../components/MapViewer.jsx';
import OrderCard from '../components/OrderCard.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { formatRupiah, roleLabels } from '../utils/formatters.js';

const inspectorTabs = ['users', 'couriers', 'orders', 'delivery_routes', 'payments', 'ratings'];
const tableLabels = {
  users: 'users',
  couriers: 'couriers',
  orders: 'orders',
  delivery_routes: 'delivery_routes',
  payments: 'payments',
  ratings: 'ratings'
};

function pointWkt(point) {
  return `POINT(${point.lat} ${point.lng})`;
}

function lineStringWkt(points) {
  return `LINESTRING(${points.map(([lat, lng]) => `${lat} ${lng}`).join(', ')})`;
}

function spatialValue(table, row, key) {
  if (table === 'couriers' && key === 'current_location') {
    return `ST_GeomFromText('${pointWkt(row.current_location)}')`;
  }
  if (table === 'orders' && key === 'pickup_location') {
    return `ST_GeomFromText('${pointWkt(row.pickup_location)}')`;
  }
  if (table === 'orders' && key === 'destination_location') {
    return `ST_GeomFromText('${pointWkt(row.destination_location)}')`;
  }
  if (table === 'delivery_routes' && key === 'route_geometry') {
    return `ST_GeomFromText('${lineStringWkt(row.route_geometry)}')`;
  }
  const value = row[key];
  return value === null || value === undefined ? 'NULL' : typeof value === 'object' ? JSON.stringify(value) : String(value);
}

export default function AdminPage({ database, onSelectRole }) {
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [activeTable, setActiveTable] = useState('users');
  const usersById = useMemo(() => new Map(database.users.map((user) => [user.user_id, user])), [database.users]);
  const couriers = database.couriers.map((courier) => ({
    ...courier,
    full_name: usersById.get(courier.user_id)?.full_name || 'Kurir'
  }));
  const activeOrders = database.orders.filter((order) => ['ASSIGNED', 'PICKED_UP'].includes(order.order_status));
  const selectedOrder = database.orders.find((order) => order.order_id === selectedOrderId) || activeOrders[0] || database.orders[0];
  const selectedRoute = selectedOrder && database.delivery_routes.find((route) => route.order_id === selectedOrder.order_id);
  const paidIncome = database.payments.filter((payment) => payment.payment_status === 'PAID').reduce((sum, payment) => sum + payment.delivery_fee, 0);
  const averageRating = database.ratings.length
    ? database.ratings.reduce((sum, rating) => sum + rating.score, 0) / database.ratings.length
    : 0;
  const stats = [
    { title: 'Total pesanan', value: database.orders.length, icon: Route, detail: `${activeOrders.length} sedang dikirim` },
    { title: 'Kurir tersedia', value: database.couriers.filter((courier) => courier.availability_status === 'AVAILABLE').length, icon: Bike, detail: `${database.couriers.length} armada mahasiswa` },
    { title: 'Pendapatan ongkir', value: formatRupiah(paidIncome), icon: CircleDollarSign, detail: 'Dari pembayaran lunas' },
    { title: 'Rata-rata rating', value: `${averageRating.toFixed(1)} / 5`, icon: Star, detail: `${database.ratings.length} ulasan pelanggan` }
  ];
  const rows = database[activeTable];
  const columns = rows[0] ? Object.keys(rows[0]) : [];

  return (
    <div className="page-stack">
      <div className="page-title-row"><div><span className="eyebrow">Admin Kampus</span><h1>Monitoring CampusGo</h1><p>Armada, pesanan dan data geospasial dalam satu layar.</p></div><button className="button-secondary" onClick={() => onSelectRole('CUSTOMER')}>Lihat sebagai Customer</button></div>
      <section className="admin-stats">
        {stats.map(({ title, value, icon: Icon, detail }) => <article className="admin-stat-card" key={title}><span className="admin-stat-icon"><Icon size={20} /></span><span className="admin-stat-title">{title}</span><strong>{value}</strong><small>{detail}</small></article>)}
      </section>

      <div className="admin-main-grid">
        <section className="panel admin-map-panel">
          <div className="section-heading"><span className="section-icon"><MapPinned size={20} /></span><div><h2>Monitoring geospasial</h2><p>{couriers.length} kurir · {activeOrders.length} rute aktif</p></div></div>
          <MapViewer
            pickup={selectedOrder?.pickup_location}
            destination={selectedOrder?.destination_location}
            routeGeometry={selectedRoute?.route_geometry}
            couriers={couriers}
            className="admin-map"
          />
          <div className="map-legend"><span><i className="legend-dot courier-dot" /> Posisi kurir</span><span><i className="legend-dot pickup-dot" /> Pickup</span><span><i className="legend-dot destination-dot" /> Tujuan</span><span><i className="legend-line" /> Rute</span></div>
          <div className="admin-active-orders">
            <div className="subsection-title"><h3>Pesanan yang dipantau</h3><span>{activeOrders.length} aktif</span></div>
            {activeOrders.map((order) => {
              const user = usersById.get(order.customer_id);
              const courier = couriers.find((item) => item.courier_id === order.courier_id);
              const route = database.delivery_routes.find((item) => item.order_id === order.order_id);
              const payment = database.payments.find((item) => item.order_id === order.order_id);
              return <OrderCard key={order.order_id} order={order} user={user} courier={courier} route={route} payment={payment} selected={selectedOrder?.order_id === order.order_id} onSelect={() => setSelectedOrderId(order.order_id)} />;
            })}
          </div>
        </section>

        <section className="panel fleet-panel">
          <div className="section-heading"><span className="section-icon"><Bike size={20} /></span><div><h2>Armada kurir</h2><p>Posisi terkini dan ketersediaan.</p></div></div>
          <div className="fleet-list">
            {couriers.map((courier) => <article className="fleet-card" key={courier.courier_id}><span className="fleet-avatar"><Bike size={18} /></span><span className="fleet-copy"><strong>{courier.full_name}</strong><small>{courier.vehicle_type === 'BICYCLE' ? 'Sepeda' : 'Sepeda motor'} · {courier.current_location.lat.toFixed(4)}, {courier.current_location.lng.toFixed(4)}</small></span><StatusBadge kind="availability" status={courier.availability_status} /></article>)}
          </div>
          <button className="inspector-shortcut" onClick={() => document.getElementById('database-inspector')?.scrollIntoView({ behavior: 'smooth' })}><Database size={16} /> Buka Database Inspector</button>
        </section>
      </div>

      <section className="panel inspector-panel" id="database-inspector">
        <div className="section-heading"><span className="section-icon"><Database size={20} /></span><div><h2>Database Inspector</h2><p>Mock database relasional dengan representasi spasial MySQL.</p></div><span className="mock-tag">LOCAL MOCK DATA</span></div>
        <div className="inspector-tabs" role="tablist">
          {inspectorTabs.map((table) => <button key={table} role="tab" aria-selected={activeTable === table} className={activeTable === table ? 'active' : ''} onClick={() => setActiveTable(table)}>{tableLabels[table]} <span>{database[table].length}</span></button>)}
        </div>
        <div className="inspector-table-wrap">
          <table className="inspector-table">
            <thead><tr>{columns.map((column) => <th key={column}>{column}</th>)}</tr></thead>
            <tbody>{rows.map((row) => <tr key={row[`${activeTable === 'delivery_routes' ? 'route' : activeTable.slice(0, -1)}_id`] || JSON.stringify(row)}>{columns.map((column) => <td key={column}><code>{spatialValue(activeTable, row, column)}</code></td>)}</tr>)}</tbody>
          </table>
        </div>
        {['couriers', 'orders', 'delivery_routes'].includes(activeTable) && <div className="sql-help"><Database size={15} /><span>POINT / LINESTRING ditampilkan sebagai sintaks MySQL: <code>ST_GeomFromText('POINT(lat lng)')</code> dan <code>ST_GeomFromText('LINESTRING(...)')</code>.</span></div>}
        <div className="inspector-footer"><Users size={15} /> Relasi users · couriers · orders · delivery_routes · payments · ratings</div>
      </section>
    </div>
  );
}
