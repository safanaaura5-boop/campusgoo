require('dotenv').config();

const bcrypt = require('bcryptjs');
const cors = require('cors');
const express = require('express');
const jwt = require('jsonwebtoken');
const pool = require('./db');

const app = express();
const port = Number(process.env.PORT || 4000);
const campus = { lat: -6.914744, lng: 107.60981 };
const campusPointWkt = 'POINT(107.60981 -6.914744)';
const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
const featureCollection = (rows) => ({
  type: 'FeatureCollection',
  features: rows.map(({ geojson, ...properties }) => ({
    type: 'Feature',
    geometry: typeof geojson === 'string' ? JSON.parse(geojson) : geojson,
    properties
  }))
});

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
    const [users] = await pool.execute('SELECT role, is_active FROM users WHERE id = ?', [req.user.id]);
    if (!users[0] || !users[0].is_active) return res.status(401).json({ message: 'Akun ini tidak aktif.' });
    req.user.role = users[0].role;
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
  if (value === null || value === undefined || value === '') return false;
  const coordinate = Number(value);
  return Number.isFinite(coordinate) && coordinate >= minimum && coordinate <= maximum;
}

function radiusBoundsWkt(latitude, longitude, radiusKm) {
  const latitudeDelta = radiusKm / 110.5;
  const longitudeDelta = Math.min(
    180,
    radiusKm / (110.5 * Math.max(Math.cos(latitude * Math.PI / 180), 0.000001))
  );
  const south = Math.max(-90, latitude - latitudeDelta);
  const north = Math.min(90, latitude + latitudeDelta);
  let west = longitude - longitudeDelta;
  let east = longitude + longitudeDelta;
  if (west < -180 || east > 180) {
    west = -180;
    east = 180;
  }
  const coordinates = [
    [west, south],
    [east, south],
    [east, north],
    [west, north],
    [west, south]
  ].map(([lng, lat]) => `${lng.toFixed(8)} ${lat.toFixed(8)}`).join(', ');
  return `POLYGON((${coordinates}))`;
}

app.get('/api/health', (req, res) => res.json({ status: 'ok', service: 'CampusGo API' }));

app.post('/api/auth/register', asyncRoute(async (req, res) => {
  const { name, email, password, phone = '', role = 'customer' } = req.body;
  if (
    typeof name !== 'string' || !name.trim() ||
    typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
    typeof password !== 'string' || password.length < 8 ||
    (typeof phone !== 'string' && typeof phone !== 'number')
  ) {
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
      `INSERT INTO users (name, email, password_hash, phone, role, location_point)
       VALUES (?, ?, ?, ?, ?, ST_GeomFromText(?, 4326, 'axis-order=long-lat'))`,
      [name.trim(), email.trim().toLowerCase(), passwordHash, String(phone).trim(), role, campusPointWkt]
    );
    userId = userResult.insertId;
    if (role === 'courier') {
      await connection.execute(
        `INSERT INTO couriers (user_id, current_location)
         VALUES (?, ST_GeomFromText(?, 4326, 'axis-order=long-lat'))`,
        [userId, campusPointWkt]
      );
      await connection.execute(
        `INSERT INTO partner_services (user_id, service_name, service_area, service_location)
         VALUES (?, ?, ?, ST_GeomFromText(?, 4326, 'axis-order=long-lat'))`,
        [userId, 'Pengiriman lokal', 'Area kampus', campusPointWkt]
      );
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  const token = jwt.sign({ id: userId, name: name.trim(), role }, process.env.JWT_SECRET, { expiresIn: '7d' });
  return res.status(201).json({
    token,
    user: {
      id: userId,
      name: name.trim(),
      email: email.trim().toLowerCase(),
      role,
      location_lat: campus.lat,
      location_lng: campus.lng
    }
  });
}));

app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const { email, password } = req.body;
  const [users] = await pool.execute(
    `SELECT id, name, email, password_hash, role,
      ST_Latitude(location_point) AS location_lat, ST_Longitude(location_point) AS location_lng
     FROM users WHERE email = ? AND is_active = 1`,
    [String(email || '').trim().toLowerCase()]
  );
  const user = users[0];
  if (!user || !(await bcrypt.compare(String(password || ''), user.password_hash))) {
    return res.status(401).json({ message: 'Email atau kata sandi salah.' });
  }
  const token = jwt.sign({ id: user.id, name: user.name, role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' });
  return res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      location_lat: user.location_lat,
      location_lng: user.location_lng
    }
  });
}));

app.get('/api/auth/me', requireAuth, asyncRoute(async (req, res) => {
  const [users] = await pool.execute(
    `SELECT id, name, email, phone, role,
      ST_Latitude(location_point) AS location_lat, ST_Longitude(location_point) AS location_lng
     FROM users WHERE id = ? AND is_active = 1`,
    [req.user.id]
  );
  if (!users[0]) return res.status(404).json({ message: 'Pengguna tidak ditemukan.' });
  return res.json({ user: users[0] });
}));

app.patch('/api/profile/me', requireAuth, asyncRoute(async (req, res) => {
  const { name, email, phone = '', location_lat, location_lng } = req.body;
  if (
    typeof name !== 'string' || !name.trim() ||
    typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
    (typeof phone !== 'string' && typeof phone !== 'number')
  ) {
    return res.status(400).json({ message: 'Nama dan email wajib diisi.' });
  }
  const hasLocation = location_lat !== undefined || location_lng !== undefined;
  if (hasLocation && (
    !validCoordinate(location_lat, -90, 90) ||
    !validCoordinate(location_lng, -180, 180)
  )) {
    return res.status(400).json({ message: 'Titik lokasi tidak valid.' });
  }
  await pool.execute(
    `UPDATE users SET name = ?, email = ?, phone = ?,
      location_point = ${hasLocation
        ? "ST_GeomFromText(?, 4326, 'axis-order=long-lat')"
        : 'location_point'}
     WHERE id = ?`,
    hasLocation
      ? [name.trim(), email.trim().toLowerCase(), String(phone).trim(),
        `POINT(${Number(location_lng)} ${Number(location_lat)})`, req.user.id]
      : [name.trim(), email.trim().toLowerCase(), String(phone).trim(), req.user.id]
  );
  const [users] = await pool.execute(
    `SELECT id, name, email, phone, role,
      ST_Latitude(location_point) AS location_lat, ST_Longitude(location_point) AS location_lng
     FROM users WHERE id = ? AND is_active = 1`,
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

app.get('/api/spatial/nearby', requireAuth, asyncRoute(async (req, res) => {
  const { lat, lng } = req.query;
  const latitude = Number(lat);
  const longitude = Number(lng);
  const radiusKm = Number(req.query.radius_km || 3);
  if (
    !validCoordinate(lat, -90, 90) ||
    !validCoordinate(lng, -180, 180) ||
    !Number.isFinite(radiusKm) || radiusKm < 0.1 || radiusKm > 50
  ) {
    return res.status(400).json({ message: 'Tentukan koordinat valid dan radius antara 0,1 sampai 50 km.' });
  }
  const searchBounds = radiusBoundsWkt(latitude, longitude, radiusKm);
  const targetWkt = `POINT(${longitude} ${latitude})`;
  const [results] = await pool.execute(
    `WITH target AS (
       SELECT ST_GeomFromText(?, 4326, 'axis-order=long-lat') AS location
     )
     SELECT nearby.entity_type, nearby.id, nearby.name, nearby.availability,
       nearby.location_lat, nearby.location_lng, nearby.distance_meters
     FROM (
       SELECT 'courier' AS entity_type, c.id, u.name,
         IF(c.is_available, 'available', 'busy') AS availability,
         ST_Latitude(c.current_location) AS location_lat,
         ST_Longitude(c.current_location) AS location_lng,
         ST_Distance_Sphere(c.current_location, target.location) AS distance_meters
       FROM couriers c
       JOIN users u ON u.id = c.user_id AND u.is_active = 1
       CROSS JOIN target
       WHERE MBRContains(
         ST_GeomFromText(?, 4326, 'axis-order=long-lat'),
         c.current_location
       )
       UNION ALL
       SELECT 'partner' AS entity_type, ps.id, u.name,
         ps.verification_status AS availability,
         ST_Latitude(ps.service_location) AS location_lat,
         ST_Longitude(ps.service_location) AS location_lng,
         ST_Distance_Sphere(ps.service_location, target.location) AS distance_meters
       FROM partner_services ps
       JOIN users u ON u.id = ps.user_id AND u.is_active = 1
       CROSS JOIN target
       WHERE ps.verification_status = 'approved'
         AND MBRContains(
           ST_GeomFromText(?, 4326, 'axis-order=long-lat'),
           ps.service_location
         )
     ) AS nearby
     WHERE nearby.distance_meters <= ?
     ORDER BY nearby.distance_meters ASC, nearby.name ASC`,
    [targetWkt, searchBounds, searchBounds, radiusKm * 1000]
  );
  return res.json({
    origin: { lat: latitude, lng: longitude },
    radius_km: radiusKm,
    results: results.map((item) => ({ ...item, distance_meters: Number(item.distance_meters) }))
  });
}));

app.get('/api/spatial/distance', requireAuth, asyncRoute(async (req, res) => {
  const { from_lat, from_lng, to_lat, to_lng } = req.query;
  if (
    !validCoordinate(from_lat, -90, 90) ||
    !validCoordinate(from_lng, -180, 180) ||
    !validCoordinate(to_lat, -90, 90) ||
    !validCoordinate(to_lng, -180, 180)
  ) {
    return res.status(400).json({ message: 'Titik asal dan tujuan harus memiliki koordinat yang valid.' });
  }
  const origin = { lat: Number(from_lat), lng: Number(from_lng) };
  const destination = { lat: Number(to_lat), lng: Number(to_lng) };
  const originWkt = `POINT(${origin.lng} ${origin.lat})`;
  const destinationWkt = `POINT(${destination.lng} ${destination.lat})`;
  const routeWkt = `LINESTRING(${origin.lng} ${origin.lat}, ${destination.lng} ${destination.lat})`;
  const [[measurement]] = await pool.execute(
    `SELECT ST_Distance_Sphere(
       ST_GeomFromText(?, 4326, 'axis-order=long-lat'),
       ST_GeomFromText(?, 4326, 'axis-order=long-lat')
     ) AS distance_meters,
     ST_AsGeoJSON(ST_GeomFromText(?, 4326, 'axis-order=long-lat')) AS geojson`,
    [originWkt, destinationWkt, routeWkt]
  );
  const distanceMeters = Number(measurement.distance_meters);
  return res.json({
    origin,
    destination,
    distance_meters: distanceMeters,
    distance_km: distanceMeters / 1000,
    route: {
      type: 'Feature',
      geometry: typeof measurement.geojson === 'string' ? JSON.parse(measurement.geojson) : measurement.geojson,
      properties: { distance_meters: distanceMeters, distance_km: distanceMeters / 1000 }
    }
  });
}));

app.get('/api/spatial/zones', requireAuth, asyncRoute(async (req, res) => {
  const [zones] = await pool.execute(
    `SELECT id, zone_name, description, is_active, ST_AsGeoJSON(boundary) AS geojson
     FROM campus_zones WHERE is_active = 1 ORDER BY zone_name`
  );
  return res.json({ zones: featureCollection(zones) });
}));

app.get('/api/spatial/zones/:id/contains', requireAuth, asyncRoute(async (req, res) => {
  const { lat, lng } = req.query;
  if (!validCoordinate(lat, -90, 90) || !validCoordinate(lng, -180, 180)) {
    return res.status(400).json({ message: 'Tentukan koordinat latitude dan longitude yang valid.' });
  }
  const [zones] = await pool.execute(
    `SELECT id, zone_name, description, is_active,
      ST_Contains(boundary, ST_SRID(POINT(?, ?), 4326)) AS contains_point,
      ST_AsGeoJSON(boundary) AS geojson
     FROM campus_zones
     WHERE id = ? AND is_active = 1`,
    [Number(lng), Number(lat), req.params.id]
  );
  if (!zones[0]) return res.status(404).json({ message: 'Zona kampus tidak ditemukan.' });
  const { geojson, contains_point, ...zone } = zones[0];
  return res.json({
    zone: { ...zone, geometry: typeof geojson === 'string' ? JSON.parse(geojson) : geojson },
    contains: Boolean(contains_point),
    predicate: 'ST_Contains'
  });
}));

app.get('/api/orders/:id/route', requireAuth, asyncRoute(async (req, res) => {
  let scope = '';
  const params = [req.params.id];
  if (req.user.role === 'customer') {
    scope = 'AND o.customer_id = ?';
    params.push(req.user.id);
  } else if (req.user.role === 'courier') {
    scope = 'AND o.courier_id = (SELECT id FROM couriers WHERE user_id = ?)';
    params.push(req.user.id);
  }
  const [routes] = await pool.execute(
    `SELECT r.id, r.order_id, o.order_code, o.status AS order_status,
      ST_AsGeoJSON(r.route_path) AS geojson, r.distance_meters, r.duration_seconds
     FROM delivery_routes r
     JOIN orders o ON o.id = r.order_id
     WHERE r.order_id = ? ${scope}`,
    params
  );
  if (!routes[0]) return res.status(404).json({ message: 'Rute tidak ditemukan atau bukan pesanan Anda.' });
  return res.json({ route: featureCollection(routes).features[0] });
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
    await connection.execute(
      `INSERT INTO delivery_routes (order_id, route_path)
       VALUES (?, ST_GeomFromText(?, 4326, 'axis-order=long-lat'))`,
      [orderId, `LINESTRING(${Number(pickup_lng)} ${Number(pickup_lat)}, ${Number(dropoff_lng)} ${Number(dropoff_lat)})`]
    );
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

app.get('/api/partner/services/me', requireAuth, allow('courier'), asyncRoute(async (req, res) => {
  const [services] = await pool.execute(
    `SELECT id, user_id, service_name, description, service_area, verification_status,
      ST_Latitude(service_location) AS location_lat, ST_Longitude(service_location) AS location_lng,
      created_at, updated_at
     FROM partner_services WHERE user_id = ?`,
    [req.user.id]
  );
  if (!services[0]) return res.status(404).json({ message: 'Data layanan mitra tidak ditemukan.' });
  return res.json({ service: services[0] });
}));

app.patch('/api/partner/services/me', requireAuth, allow('courier'), asyncRoute(async (req, res) => {
  const { service_name, description = '', service_area, location_lat, location_lng } = req.body;
  if (
    typeof service_name !== 'string' || !service_name.trim() ||
    typeof service_area !== 'string' || !service_area.trim() ||
    typeof description !== 'string'
  ) {
    return res.status(400).json({ message: 'Nama layanan dan area layanan wajib diisi.' });
  }
  const hasLocation = location_lat !== undefined || location_lng !== undefined;
  if (hasLocation && (
    !validCoordinate(location_lat, -90, 90) ||
    !validCoordinate(location_lng, -180, 180)
  )) {
    return res.status(400).json({ message: 'Titik lokasi layanan tidak valid.' });
  }
  const [existing] = await pool.execute('SELECT id FROM partner_services WHERE user_id = ?', [req.user.id]);
  if (!existing[0]) return res.status(404).json({ message: 'Data layanan mitra tidak ditemukan.' });
  await pool.execute(
    `UPDATE partner_services SET service_name = ?, description = ?, service_area = ?,
      service_location = ${hasLocation
        ? "ST_GeomFromText(?, 4326, 'axis-order=long-lat')"
        : 'service_location'}
     WHERE user_id = ?`,
    hasLocation
      ? [service_name.trim(), String(description).trim(), service_area.trim(),
        `POINT(${Number(location_lng)} ${Number(location_lat)})`, req.user.id]
      : [service_name.trim(), String(description).trim(), service_area.trim(), req.user.id]
  );
  const [services] = await pool.execute(
    `SELECT id, user_id, service_name, description, service_area, verification_status,
      ST_Latitude(service_location) AS location_lat, ST_Longitude(service_location) AS location_lng,
      created_at, updated_at
     FROM partner_services WHERE user_id = ?`,
    [req.user.id]
  );
  return res.json({ service: services[0] });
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

app.get('/api/admin/overview', requireAuth, allow('admin'), asyncRoute(async (req, res) => {
  const [[counts]] = await pool.query(
    `SELECT
      (SELECT COUNT(*) FROM users WHERE role = 'customer' AND is_active = 1) AS customers,
      (SELECT COUNT(*) FROM partner_services) AS partners,
      (SELECT COUNT(*) FROM partner_services WHERE verification_status = 'pending') AS pending_partners,
      (SELECT COUNT(*) FROM orders) AS orders,
      (SELECT COUNT(*) FROM orders WHERE status IN ('picked_up', 'in_transit')) AS active_orders,
      (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE status = 'paid') AS paid_total`
  );
  const [locations] = await pool.query(
    `SELECT 'profile' AS spatial_type, u.id AS feature_id, u.name AS label,
      ST_Latitude(u.location_point) AS location_lat, ST_Longitude(u.location_point) AS location_lng
     FROM users u WHERE u.location_point IS NOT NULL
     UNION ALL
     SELECT 'service', ps.id, CONCAT(u.name, ' · ', ps.service_name),
      ST_Latitude(ps.service_location), ST_Longitude(ps.service_location)
     FROM partner_services ps JOIN users u ON u.id = ps.user_id
     WHERE ps.service_location IS NOT NULL
     UNION ALL
     SELECT 'courier', c.id, CONCAT(u.name, ' · posisi kurir'),
      ST_Latitude(c.current_location), ST_Longitude(c.current_location)
     FROM couriers c JOIN users u ON u.id = c.user_id
     WHERE c.current_location IS NOT NULL
     UNION ALL
     SELECT 'pickup', o.id, CONCAT(o.order_code, ' · pickup'),
      ST_Latitude(o.pickup_point), ST_Longitude(o.pickup_point)
     FROM orders o
     UNION ALL
     SELECT 'destination', o.id, CONCAT(o.order_code, ' · tujuan'),
      ST_Latitude(o.dropoff_point), ST_Longitude(o.dropoff_point)
     FROM orders o
     ORDER BY label`
  );
  const [zoneRows] = await pool.query(
    `SELECT id, zone_name, description, ST_AsGeoJSON(boundary) AS geojson
     FROM campus_zones WHERE is_active = 1 ORDER BY zone_name`
  );
  const [routeRows] = await pool.query(
    `SELECT r.id, r.order_id, o.order_code, o.status AS order_status,
      ST_AsGeoJSON(r.route_path) AS geojson, r.distance_meters, r.duration_seconds
     FROM delivery_routes r JOIN orders o ON o.id = r.order_id
     ORDER BY r.updated_at DESC`
  );
  return res.json({
    overview: counts,
    locations,
    zones: featureCollection(zoneRows),
    routes: featureCollection(routeRows)
  });
}));

app.get('/api/admin/partners', requireAuth, allow('admin'), asyncRoute(async (req, res) => {
  const [partners] = await pool.query(
    `SELECT ps.id, ps.user_id, u.name, u.email, u.phone, ps.service_name, ps.description, ps.service_area,
      ps.verification_status, ST_Latitude(ps.service_location) AS location_lat,
      ST_Longitude(ps.service_location) AS location_lng, ps.created_at
     FROM partner_services ps JOIN users u ON u.id = ps.user_id
     ORDER BY ps.created_at DESC`
  );
  return res.json({ partners });
}));

app.patch('/api/admin/partners/:userId/verification', requireAuth, allow('admin'), asyncRoute(async (req, res) => {
  const { verification_status } = req.body;
  if (!['pending', 'approved', 'rejected'].includes(verification_status)) {
    return res.status(400).json({ message: 'Status verifikasi mitra tidak valid.' });
  }
  const [result] = await pool.execute(
    'UPDATE partner_services SET verification_status = ? WHERE user_id = ?',
    [verification_status, req.params.userId]
  );
  if (!result.affectedRows) {
    const [existing] = await pool.execute('SELECT id FROM partner_services WHERE user_id = ?', [req.params.userId]);
    if (!existing[0]) return res.status(404).json({ message: 'Mitra tidak ditemukan.' });
  }
  return res.json({ message: 'Status verifikasi mitra diperbarui.' });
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
