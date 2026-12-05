import { useEffect, useState } from 'react';
import { ClipboardList, MapPin, PackageCheck } from 'lucide-react';
import { apiRequest } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import StatusBadge from '../components/StatusBadge.jsx';

export default function ActivityPage() {
  const { user } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiRequest('/orders')
      .then(({ orders: result }) => { if (active) setOrders(result); })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const title = user.role === 'courier' ? 'Aktivitas tugas saya' : 'Aktivitas / transaksi saya';
  return (
    <div className="page-stack">
      <div className="page-title-row"><div><span className="eyebrow">Data akun #{user.id}</span><h1>{title}</h1><p>Riwayat ini dibatasi oleh server untuk akun yang sedang masuk.</p></div></div>
      {error && <div className="notice error" role="alert">{error}</div>}
      {loading ? <div className="panel app-loading">Memuat aktivitas…</div> : orders.length
        ? <section className="activity-list">{orders.map((order) => (
          <article className="panel activity-card" key={order.id}>
            <div className="activity-card-head"><div><span className="activity-code">{order.order_code}</span><small>{new Date(order.created_at).toLocaleString('id-ID')}</small></div><StatusBadge status={order.status} /></div>
            <h2>{order.item_description}</h2>
            <div className="activity-route"><span><MapPin size={15} />{order.pickup_address}</span><span><MapPin size={15} />{order.dropoff_address}</span></div>
            <div className="activity-meta"><span><PackageCheck size={15} />{user.role === 'courier' ? `Pelanggan: ${order.customer_name}` : `Kurir: ${order.courier_name || 'Belum ditugaskan'}`}</span><strong>Rp {Number(order.total_price).toLocaleString('id-ID')}</strong></div>
          </article>
        ))}</section>
        : !error && <div className="panel empty-note"><ClipboardList size={23} /><strong>Belum ada aktivitas</strong><span>Pesanan yang terkait dengan akun ini akan tampil di sini.</span></div>}
    </div>
  );
}
