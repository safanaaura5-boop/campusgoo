require('dotenv').config();

const bcrypt = require('bcryptjs');
const cors = require('cors');
const express = require('express');
const jwt = require('jsonwebtoken');
const pool = require('./db');

const app = express();
const port = Number(process.env.PORT || 4000);
const campus = { lat: -6.914744, lng: 107.60981 };
const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
app.use(express.json({ limit: '1mb' }));

async function requireAuth(req, res, next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ message: 'Silakan masuk untuk melanjutkan.' });

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
  } catch (error) {
    return res.status(401).json({ message: 'Sesi tidak valid atau sudah berakhir.' });
  }
  try {
    const [users] = await pool.execute('SELECT is_active FROM users WHERE id = ?', [req.user.id]);
    if (!users[0] || !users[0].is_active) return res.status(401).json({ message: 'Akun ini tidak aktif.' });
    return next();
  } catch (error) {
    return next(error);
  }
}

function allow(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) return res.status(403).json({ message: 'Anda tidak memiliki akses.' });
    return next();
  };
}

function validCoordinate(value, minimum, maximum) {
  const coordinate = Number(value);
  return Number.isFinite(coordinate) && coordinate >= minimum && coordinate <= maximum;
}

app.get('/api/health', (req, res) => res.json({ status: 'ok', service: 'CampusGo API' }));

app.post('/api/auth/register', asyncRoute(async (req, res) => {
  const { name, email, password, phone = '', role = 'customer' } = req.body;
  if (!name?.trim() || !email?.trim() || typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ message: 'Nama, email, dan kata sandi minimal 8 karakter wajib diisi.' });
  }
  if (!['customer', 'courier'].includes(role)) {
    return res.status(400).json({ message: 'Pendaftaran hanya tersedia untuk Customer atau Courier.' });
  }

  const [existing] = await pool.execute('SELECT id FROM users WHERE email = ?', [email.trim().toLowerCase()]);
  if (existing.length) return res.status(409).json({ message: 'Email sudah terdaftar.' });

  const passwordHash = await bcrypt.hash(password, 10);
  const connection = await pool.getConnection();
  let userId;
  try {
    await connection.beginTransaction();
    const [userResult] = await connection.execute(
      'INSERT INTO users (name, email, password_hash, phone, role) VALUES (?, ?, ?, ?, ?)',
      [name.trim(), email.trim().toLowerCase(), passwordHash, phone.trim(), role]
    );
    userId = userResult.insertId;
    if (role === 'courier') {
      await connection.execute('INSERT INTO couriers (user_id) VALUES (?)', [userId]);
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  const token = jwt.sign({ id: userId, name: name.trim(), role }, process.env.JWT_SECRET, { expiresIn: '7d' });
  return res.status(201).json({ token, user: { id: userId, name: name.trim(), email: email.trim().toLowerCase(), role } });
}));

app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const { email, password } = req.body;
  const [users] = await pool.execute(
    'SELECT id, name, email, password_hash, role FROM users WHERE email = ? AND is_active = 1',
    [String(email || '').trim().toLowerCase()]
  );
  const user = users[0];
  if (!user || !(await bcrypt.compare(String(password || ''), user.password_hash))) {
    return res.status(401).json({ message: 'Email atau kata sandi salah.' });
  }
  const token = jwt.sign({ id: user.id, name: user.name, role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' });
  return res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
}));

app.get('/api/auth/me', requireAuth, asyncRoute(async (req, res) => {
  const [users] = await pool.execute(
    'SELECT id, name, email, phone, role FROM users WHERE id = ? AND is_active = 1',
    [req.user.id]
  );
  if (!users[0]) return res.status(404).json({ message: 'Pengguna tidak ditemukan.' });
  return res.json({ user: users[0] });
}));

app.get('/api/orders', requireAuth, asyncRoute(async (req, res) => {
  let where = '';
  let params = [];
  if (req.user.role === 'customer') {
    where = 'WHERE o.customer_id = ?';
    params = [req.user.id];
  } else if (req.user.role === 'courier') {
    where = 'WHERE o.courier_id = (SELECT id FROM couriers WHERE user_id = ?)';
    params = [req.user.id];
  }
  const [orders] = await pool.execute(
    `SELECT o.id, o.order_code, o.pickup_address, o.dropoff_address, o.item_description,
      o.status, o.total_price, o.created_at, o.customer_id, o.courier_id,
      c.name AS customer_name, crUser.name AS courier_name,
      ST_Latitude(o.pickup_point) AS pickup_lat, ST_Longitude(o.pickup_point) AS pickup_lng,
      ST_Latitude(o.dropoff_point) AS dropoff_lat, ST_Longitude(o.dropoff_point) AS dropoff_lng
     FROM orders o
     JOIN users c ON c.id = o.customer_id
     LEFT JOIN couriers cr ON cr.id = o.courier_id
     LEFT JOIN users crUser ON crUser.id = cr.user_id
     ${where}
     ORDER BY o.created_at DESC`,
    params
  );
  return res.json({ orders });
}));

app.post('/api/orders', requireAuth, allow('customer'), asyncRoute(async (req, res) => {
  const { pickup_address, dropoff_address, item_description, pickup_lat, pickup_lng, dropoff_lat, dropoff_lng, payment_method = 'cash' } = req.body;
  if (!pickup_address?.trim() || !dropoff_address?.trim() || !item_description?.trim()) {
    return res.status(400).json({ message: 'Alamat penjemputan, tujuan, dan detail barang wajib diisi.' });
  }
  if (
    !validCoordinate(pickup_lat, -90, 90) || !validCoordinate(dropoff_lat, -90, 90) ||
    !validCoordinate(pickup_lng, -180, 180) || !validCoordinate(dropoff_lng, -180, 180)
  ) {
    return res.status(400).json({ message: 'Tentukan titik penjemputan dan tujuan yang valid pada peta.' });
  }
  if (!['cash', 'transfer', 'ewallet'].includes(payment_method)) {
    return res.status(400).json({ message: 'Metode pembayaran tidak valid.' });
  }
  const orderCode = `CG-${Date.now().toString().slice(-8)}`;
  const price = 10000;
  const connection = await pool.getConnection();
  let orderId;
  try {
    await connection.beginTransaction();
    const [result] = await connection.execute(
      `INSERT INTO orders
       (order_code, customer_id, pickup_address, dropoff_address, item_description, pickup_point, dropoff_point, total_price)
       VALUES (?, ?, ?, ?, ?, ST_GeomFromText(?, 4326, 'axis-order=long-lat'), ST_GeomFromText(?, 4326, 'axis-order=long-lat'), ?)`,
      [
        orderCode, req.user.id, pickup_address.trim(), dropoff_address.trim(), item_description.trim(),
        `POINT(${Number(pickup_lng)} ${Number(pickup_lat)})`,
        `POINT(${Number(dropoff_lng)} ${Number(dropoff_lat)})`, price
      ]
    );
    orderId = result.insertId;
    await connection.execute('INSERT INTO delivery_routes (order_id) VALUES (?)', [orderId]);
    await connection.execute(
      'INSERT INTO payments (order_id, amount, method, status) VALUES (?, ?, ?, ?)',
      [orderId, price, payment_method, 'pending']
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
  return res.status(201).json({ order: { id: orderId, order_code: orderCode, status: 'pending', total_price: price } });
}));

app.patch('/api/orders/:id/assign', requireAuth, allow('admin'), asyncRoute(async (req, res) => {
  const courierId = Number(req.body.courier_id);
  if (!Number.isInteger(courierId) || courierId < 1) return res.status(400).json({ message: 'Kurir tidak valid.' });
  const [couriers] = await pool.execute('SELECT id FROM couriers WHERE id = ?', [courierId]);
  if (!couriers[0]) return res.status(404).json({ message: 'Kurir tidak ditemukan.' });
  const [result] = await pool.execute('UPDATE orders SET courier_id = ? WHERE id = ?', [courierId, req.params.id]);
  if (!result.affectedRows) return res.status(404).json({ message: 'Pesanan tidak ditemukan.' });
  return res.json({ message: 'Kurir berhasil ditugaskan.' });
}));

app.patch('/api/orders/:id/status', requireAuth, allow('courier', 'admin'), asyncRoute(async (req, res) => {
  const allowedStatuses = ['picked_up', 'in_transit', 'delivered', 'cancelled'];
  const { status } = req.body;
  if (!allowedStatuses.includes(status)) return res.status(400).json({ message: 'Status pesanan tidak valid.' });
  let query = 'UPDATE orders SET status = ? WHERE id = ?';
  let params = [status, req.params.id];
  if (req.user.role === 'courier') {
    query += ' AND courier_id = (SELECT id FROM couriers WHERE user_id = ?)';
    params.push(req.user.id);
  }
  const [result] = await pool.execute(query, params);
  if (!result.affectedRows) return res.status(404).json({ message: 'Pesanan tidak ditemukan atau bukan tugas Anda.' });
  return res.json({ message: 'Status pengiriman diperbarui.' });
}));

app.get('/api/admin/routes', requireAuth, allow('admin'), asyncRoute(async (req, res) => {
  const [routes] = await pool.execute(
    `SELECT r.id, r.order_id, r.distance_meters, r.duration_seconds,
      ST_AsText(r.route_path) AS route_path_wkt, r.created_at, r.updated_at,
      o.order_code, o.status AS order_status, o.pickup_address, o.dropoff_address,
      customer.name AS customer_name
     FROM delivery_routes r
     JOIN orders o ON o.id = r.order_id
     JOIN users customer ON customer.id = o.customer_id
     ORDER BY r.updated_at DESC`
  );
  return res.json({ routes });
}));

app.patch('/api/admin/routes/:id', requireAuth, allow('admin'), asyncRoute(async (req, res) => {
  const { distance_meters, duration_seconds } = req.body;
  const validMetric = (value) => value === null || (
    value !== '' && Number.isSafeInteger(Number(value)) && Number(value) >= 0
  );
  if (!validMetric(distance_meters) || !validMetric(duration_seconds)) {
    return res.status(400).json({ message: 'Jarak dan durasi harus berupa bilangan bulat nol atau lebih.' });
  }
  const [routes] = await pool.execute('SELECT id FROM delivery_routes WHERE id = ?', [req.params.id]);
  if (!routes[0]) return res.status(404).json({ message: 'Rute tidak ditemukan.' });
  await pool.execute(
    'UPDATE delivery_routes SET distance_meters = ?, duration_seconds = ? WHERE id = ?',
    [distance_meters === null ? null : Number(distance_meters), duration_seconds === null ? null : Number(duration_seconds), req.params.id]
  );
  return res.json({ message: 'Data rute diperbarui.' });
}));

app.get('/api/couriers', requireAuth, allow('admin'), asyncRoute(async (req, res) => {
  const [couriers] = await pool.execute(
    `SELECT c.id, c.user_id, u.name, u.email, u.phone, c.is_available, c.rating
     FROM couriers c JOIN users u ON u.id = c.user_id ORDER BY u.name`
  );
  return res.json({ couriers });
}));

app.get('/api/couriers/me', requireAuth, allow('courier'), asyncRoute(async (req, res) => {
  const [couriers] = await pool.execute(
    'SELECT id, is_available, rating FROM couriers WHERE user_id = ?',
    [req.user.id]
  );
  if (!couriers[0]) return res.status(404).json({ message: 'Profil kurir tidak ditemukan.' });
  return res.json({ courier: couriers[0] });
}));

app.patch('/api/couriers/availability', requireAuth, allow('courier'), asyncRoute(async (req, res) => {
  if (typeof req.body.is_available !== 'boolean') return res.status(400).json({ message: 'Status ketersediaan tidak valid.' });
  const [result] = await pool.execute(
    'UPDATE couriers SET is_available = ? WHERE user_id = ?',
    [req.body.is_available, req.user.id]
  );
  if (!result.affectedRows) return res.status(404).json({ message: 'Profil kurir tidak ditemukan.' });
  return res.json({ message: 'Status ketersediaan diperbarui.' });
}));

app.patch('/api/admin/couriers/:id/availability', requireAuth, allow('admin'), asyncRoute(async (req, res) => {
  if (typeof req.body.is_available !== 'boolean') return res.status(400).json({ message: 'Status ketersediaan tidak valid.' });
  const [result] = await pool.execute('UPDATE couriers SET is_available = ? WHERE id = ?', [req.body.is_available, req.params.id]);
  if (!result.affectedRows) return res.status(404).json({ message: 'Kurir tidak ditemukan.' });
  return res.json({ message: 'Status ketersediaan kurir diperbarui.' });
}));

app.get('/api/admin/users', requireAuth, allow('admin'), asyncRoute(async (req, res) => {
  const [users] = await pool.execute(
    'SELECT id, name, email, phone, role, is_active, created_at FROM users ORDER BY created_at DESC'
  );
  return res.json({ users });
}));

app.patch('/api/admin/users/:id/active', requireAuth, allow('admin'), asyncRoute(async (req, res) => {
  if (typeof req.body.is_active !== 'boolean') return res.status(400).json({ message: 'Status akun tidak valid.' });
  const [result] = await pool.execute('UPDATE users SET is_active = ? WHERE id = ?', [req.body.is_active, req.params.id]);
  if (!result.affectedRows) return res.status(404).json({ message: 'Pengguna tidak ditemukan.' });
  return res.json({ message: 'Status akun diperbarui.' });
}));

app.get('/api/admin/payments', requireAuth, allow('admin'), asyncRoute(async (req, res) => {
  const [payments] = await pool.execute(
    `SELECT p.id, p.order_id, p.amount, p.method, p.status, p.paid_at, p.created_at, o.order_code, u.name AS customer_name
     FROM payments p JOIN orders o ON o.id = p.order_id JOIN users u ON u.id = o.customer_id
     ORDER BY p.created_at DESC`
  );
  return res.json({ payments });
}));

app.patch('/api/admin/payments/:id/status', requireAuth, allow('admin'), asyncRoute(async (req, res) => {
  if (!['pending', 'paid', 'failed', 'refunded'].includes(req.body.status)) {
    return res.status(400).json({ message: 'Status pembayaran tidak valid.' });
  }
  const [result] = await pool.execute(
    'UPDATE payments SET status = ?, paid_at = IF(? = ?, CURRENT_TIMESTAMP, NULL) WHERE id = ?',
    [req.body.status, req.body.status, 'paid', req.params.id]
  );
  if (!result.affectedRows) return res.status(404).json({ message: 'Pembayaran tidak ditemukan.' });
  return res.json({ message: 'Status pembayaran diperbarui.' });
}));

app.get('/api/admin/ratings', requireAuth, allow('admin'), asyncRoute(async (req, res) => {
  const [ratings] = await pool.execute(
    `SELECT r.id, r.order_id, r.score, r.comment, r.is_visible, r.created_at, o.order_code,
      customer.name AS customer_name, courier.name AS courier_name
     FROM ratings r JOIN orders o ON o.id = r.order_id
     JOIN users customer ON customer.id = r.customer_id
     LEFT JOIN couriers cr ON cr.id = r.courier_id
     LEFT JOIN users courier ON courier.id = cr.user_id
     ORDER BY r.created_at DESC`
  );
  return res.json({ ratings });
}));

app.patch('/api/admin/ratings/:id/visibility', requireAuth, allow('admin'), asyncRoute(async (req, res) => {
  if (typeof req.body.is_visible !== 'boolean') return res.status(400).json({ message: 'Status ulasan tidak valid.' });
  const [result] = await pool.execute('UPDATE ratings SET is_visible = ? WHERE id = ?', [req.body.is_visible, req.params.id]);
  if (!result.affectedRows) return res.status(404).json({ message: 'Ulasan tidak ditemukan.' });
  return res.json({ message: 'Visibilitas ulasan diperbarui.' });
}));

app.post('/api/ratings', requireAuth, allow('customer'), asyncRoute(async (req, res) => {
  const orderId = Number(req.body.order_id);
  const score = Number(req.body.score);
  if (!Number.isInteger(score) || score < 1 || score > 5) return res.status(400).json({ message: 'Nilai ulasan harus 1 sampai 5.' });
  const [orders] = await pool.execute(
    'SELECT id, courier_id FROM orders WHERE id = ? AND customer_id = ? AND status = ?',
    [orderId, req.user.id, 'delivered']
  );
  if (!orders[0]) return res.status(404).json({ message: 'Pesanan selesai tidak ditemukan.' });
  await pool.execute(
    'INSERT INTO ratings (order_id, customer_id, courier_id, score, comment) VALUES (?, ?, ?, ?, ?)',
    [orderId, req.user.id, orders[0].courier_id, score, String(req.body.comment || '').trim()]
  );
  return res.status(201).json({ message: 'Terima kasih atas ulasan Anda.' });
}));

app.use((req, res) => res.status(404).json({ message: 'Endpoint tidak ditemukan.' }));
app.use((error, req, res, next) => {
  console.error(error);
  if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'Data sudah terdaftar.' });
  return res.status(500).json({ message: 'Terjadi kesalahan pada server.' });
});

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET wajib diatur di backend/.env sebelum server dijalankan.');
  process.exit(1);
}

app.listen(port, () => {
  console.log(`CampusGo API berjalan di http://localhost:${port} (pusat kampus ${campus.lat}, ${campus.lng}).`);
});
