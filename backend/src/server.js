require('dotenv').config();

const bcrypt = require('bcryptjs');
const cors = require('cors');
const express = require('express');
const jwt = require('jsonwebtoken');
const fs = require('fs');
const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const pool = require('./db');

const app = express();
const port = Number(process.env.PORT || 4000);
const campus = { lat: -2.0705, lng: 106.0772 };
const campusPointWkt = 'POINT(106.0772 -2.0705)';
const ubbCampusZoneWkt = 'POLYGON((106.0710 -2.0760, 106.0840 -2.0760, 106.0840 -2.0655, 106.0710 -2.0655, 106.0710 -2.0760))';
const wideServiceZoneWkt = 'POLYGON((105.9000 -2.2500, 106.2200 -2.2500, 106.2200 -1.9200, 105.9000 -1.9200, 105.9000 -2.2500))';
const paymentUploads = path.resolve(__dirname, '../uploads/payments');
const deliveryUploads = path.resolve(__dirname, '../uploads/deliveries');
fs.mkdirSync(paymentUploads, { recursive: true });
fs.mkdirSync(deliveryUploads, { recursive: true });
let lastGeocodeRequest = 0;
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
app.use('/uploads/payments', express.static(paymentUploads, { maxAge: '1h' }));
app.use('/uploads/deliveries', express.static(deliveryUploads, { maxAge: '1h' }));

const imageFileFilter = (label) => (req, file, callback) => {
  const extension = path.extname(file.originalname).toLowerCase();
  const validImage = ((extension === '.jpg' || extension === '.jpeg') && file.mimetype === 'image/jpeg')
    || (extension === '.png' && file.mimetype === 'image/png');
  callback(validImage ? null : new Error(`${label} harus berupa gambar JPG atau PNG.`), validImage);
};

const paymentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: imageFileFilter('Bukti pembayaran')
});

const deliveryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: imageFileFilter('Bukti pengantaran')
});

async function validateImageBuffer(req, res, next) {
  if (!req.file) return next();
  try {
    const signature = req.file.buffer.subarray(0, 8);
    const isPng = signature.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const isJpeg = signature[0] === 0xff && signature[1] === 0xd8 && signature[2] === 0xff;
    if (!isPng && !isJpeg) {
      return res.status(400).json({ message: 'File bukan gambar JPG atau PNG yang valid.' });
    }
    return next();
  } catch (error) {
    return next(error);
  }
}

async function migrateDatabase() {
  const columns = {
    orders: [
      ['total_amount', 'DECIMAL(10,2) NOT NULL DEFAULT 0.00'],
      ['admin_fee', 'DECIMAL(10,2) NOT NULL DEFAULT 0.00'],
      ['courier_earning', 'DECIMAL(10,2) NOT NULL DEFAULT 0.00'],
      ['delivery_proof_url', 'VARCHAR(512) NULL DEFAULT NULL']
    ],
    payments: [
      ['total_amount', 'DECIMAL(10,2) NOT NULL DEFAULT 0.00'],
      ['admin_fee', 'DECIMAL(10,2) NOT NULL DEFAULT 0.00'],
      ['courier_earning', 'DECIMAL(10,2) NOT NULL DEFAULT 0.00'],
      ['payment_proof_url', 'VARCHAR(512) NULL DEFAULT NULL']
    ]
  };
  for (const [table, tableColumns] of Object.entries(columns)) {
    for (const [column, definition] of tableColumns) {
      const [existing] = await pool.execute(
        'SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?',
        [table, column]
      );
      if (!existing.length) await pool.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    }
  }
  await pool.query(
    `CREATE TABLE IF NOT EXISTS \`order_messages\` (
      \`message_id\` int NOT NULL AUTO_INCREMENT,
      \`order_id\` int NOT NULL,
      \`sender_id\` int NOT NULL,
      \`message_text\` text NOT NULL,
      \`created_at\` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`message_id\`),
      KEY \`idx_order_id\` (\`order_id\`),
      KEY \`idx_sender_id\` (\`sender_id\`),
      CONSTRAINT \`fk_msg_order\` FOREIGN KEY (\`order_id\`) REFERENCES \`orders\` (\`order_id\`) ON DELETE CASCADE,
      CONSTRAINT \`fk_msg_sender\` FOREIGN KEY (\`sender_id\`) REFERENCES \`users\` (\`user_id\`) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
  );

  await pool.execute(
    `UPDATE couriers
     SET current_location = ST_GeomFromText(?, 4326, 'axis-order=long-lat')
     WHERE current_location IS NULL`,
    [campusPointWkt]
  );

  const [campusZones] = await pool.execute(
    "SELECT id FROM campus_zones WHERE LOWER(zone_name) LIKE '%kampus%' LIMIT 1"
  );
  if (campusZones[0]) {
    await pool.execute(
      `UPDATE campus_zones
       SET zone_name = 'Zona Kampus Terpadu UBB (Balunijuk)',
           description = 'Area seluruh gedung dan fasilitas Kampus Terpadu Universitas Bangka Belitung',
           boundary = ST_GeomFromText(?, 4326, 'axis-order=long-lat'),
           is_active = 1
       WHERE id = ?`,
      [ubbCampusZoneWkt, campusZones[0].id]
    );
  } else {
    await pool.execute(
      `INSERT INTO campus_zones (zone_name, description, is_active, boundary)
       VALUES ('Zona Kampus Terpadu UBB (Balunijuk)', 'Area seluruh gedung dan fasilitas Kampus Terpadu Universitas Bangka Belitung', 1, ST_GeomFromText(?, 4326, 'axis-order=long-lat'))`,
      [ubbCampusZoneWkt]
    );
  }

  const [wideZones] = await pool.execute(
    "SELECT id FROM campus_zones WHERE zone_name = 'Zona Layanan Balunijuk, Merawang, Pagarawan & Pangkalpinang' LIMIT 1"
  );
  if (wideZones[0]) {
    await pool.execute(
      `UPDATE campus_zones
       SET boundary = ST_GeomFromText(?, 4326, 'axis-order=long-lat'),
           is_active = 1
       WHERE id = ?`,
      [wideServiceZoneWkt, wideZones[0].id]
    );
  } else {
    await pool.execute(
      `INSERT INTO campus_zones (zone_name, description, is_active, boundary)
       VALUES ('Zona Layanan Balunijuk, Merawang, Pagarawan & Pangkalpinang', 'Cakupan penjemputan & pengantaran sekitar Balunijuk, Merawang, Pagarawan, Pangkalpinang, dan sekitarnya', 1, ST_GeomFromText(?, 4326, 'axis-order=long-lat'))`,
      [wideServiceZoneWkt]
    );
  }

  await pool.query(
    `UPDATE payments SET total_amount = delivery_fee,
       admin_fee = ROUND(delivery_fee * 0.10, 2),
       courier_earning = delivery_fee - ROUND(delivery_fee * 0.10, 2)
     WHERE total_amount = 0 AND delivery_fee > 0`
  );
  await pool.query(
    `UPDATE orders o JOIN payments p ON p.order_id = o.order_id
     SET o.total_amount = p.total_amount, o.admin_fee = p.admin_fee, o.courier_earning = p.courier_earning
     WHERE o.total_amount = 0 AND p.total_amount > 0`
  );
}

async function requireAuth(req, res, next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ message: 'Silakan masuk untuk melanjutkan.' });

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
  } catch (error) {
    return res.status(401).json({ message: 'Sesi tidak valid atau sudah berakhir.' });
  }
  try {
    const [users] = await pool.execute('SELECT role, is_active FROM users WHERE user_id = ?', [req.user.id]);
    if (!users[0] || !users[0].is_active) return res.status(401).json({ message: 'Akun ini tidak aktif.' });
    req.user.role = users[0].role.toLowerCase();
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

async function fetchRoadRoute(origin, destination) {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson`;
    const response = await fetch(url, {
      headers: { 'User-Agent': 'CampusGo/1.0 (campus delivery routing)' },
      signal: AbortSignal.timeout(6000)
    });
    if (!response.ok) return null;
    const data = await response.json();
    const route = data.routes?.[0];
    if (!route?.geometry?.coordinates || route.geometry.coordinates.length < 2) return null;
    const wktCoords = route.geometry.coordinates
      .map(([lng, lat]) => `${Number(lng)} ${Number(lat)}`)
      .join(', ');
    return {
      wkt: `LINESTRING(${wktCoords})`,
      geometry: route.geometry,
      distanceMeters: Number(route.distance),
      durationSeconds: Math.max(60, Math.ceil(Number(route.duration)))
    };
  } catch (error) {
    return null;
  }
}

async function validateServicePoints(executor, pickupWkt, destinationWkt) {
  const [[validation]] = await executor.execute(
    `WITH points AS (
       SELECT
         ST_GeomFromText(?, 4326, 'axis-order=long-lat') AS pickup_point,
         ST_GeomFromText(?, 4326, 'axis-order=long-lat') AS destination_point
     )
     SELECT
       EXISTS (
         SELECT 1 FROM campus_zones z CROSS JOIN points p
         WHERE z.is_active = 1 AND ST_Contains(z.boundary, p.pickup_point)
       ) AS pickup_inside,
       EXISTS (
         SELECT 1 FROM campus_zones z CROSS JOIN points p
         WHERE z.is_active = 1 AND ST_Within(p.destination_point, z.boundary)
       ) AS destination_inside,
       COALESCE((
         SELECT GROUP_CONCAT(z.zone_name ORDER BY ST_Area(z.boundary) ASC SEPARATOR ', ')
         FROM campus_zones z CROSS JOIN points p
         WHERE z.is_active = 1 AND ST_Contains(z.boundary, p.pickup_point)
       ), '') AS pickup_zones,
       COALESCE((
         SELECT GROUP_CONCAT(z.zone_name ORDER BY ST_Area(z.boundary) ASC SEPARATOR ', ')
         FROM campus_zones z CROSS JOIN points p
         WHERE z.is_active = 1 AND ST_Within(p.destination_point, z.boundary)
       ), '') AS destination_zones
     FROM points`,
    [pickupWkt, destinationWkt]
  );
  return {
    pickup: {
      inside: Boolean(validation.pickup_inside),
      zones: validation.pickup_zones ? validation.pickup_zones.split(', ') : [],
      predicate: 'ST_Contains'
    },
    destination: {
      inside: Boolean(validation.destination_inside),
      zones: validation.destination_zones ? validation.destination_zones.split(', ') : [],
      predicate: 'ST_Within'
    }
  };
}

app.get('/api/health', (req, res) => res.json({ status: 'ok', service: 'CampusGo API' }));

app.get('/api/geocoding/search', requireAuth, asyncRoute(async (req, res) => {
  const query = String(req.query.q || '').trim();
  if (query.length < 3 || query.length > 120) {
    return res.status(400).json({ message: 'Masukkan alamat atau nama tempat minimal 3 karakter.' });
  }
  const now = Date.now();
  if (now - lastGeocodeRequest < 1000) {
    return res.status(429).json({ message: 'Pencarian lokasi terlalu cepat. Coba lagi sebentar.' });
  }
  lastGeocodeRequest = now;
  const params = new URLSearchParams({
    format: 'jsonv2',
    q: `${query}, Bangka Belitung`,
    limit: '6',
    countrycodes: 'id',
    bounded: '1',
    viewbox: '105.90,-2.25,106.22,-1.92'
  });
  let response;
  try {
    response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
      headers: { 'User-Agent': 'CampusGo/1.0 (campus delivery location search)' },
      signal: AbortSignal.timeout(8000)
    });
  } catch (error) {
    return res.status(502).json({ message: 'Layanan pencarian alamat sedang tidak tersedia. Coba pilih wilayah atau klik titik di peta.' });
  }
  if (!response.ok) return res.status(502).json({ message: 'Penyedia pencarian alamat mengembalikan kesalahan.' });
  const results = await response.json();
  return res.json({
    results: results.map((item) => ({
      label: item.display_name,
      lat: Number(item.lat),
      lng: Number(item.lon)
    }))
  });
}));

app.post('/api/auth/register', asyncRoute(async (req, res) => {
  const { name, email, password, phone, role = 'customer' } = req.body;
  if (
    typeof name !== 'string' || !name.trim() || name.trim().length > 100 ||
    typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.trim().length > 100 ||
    typeof password !== 'string' || password.length < 6 ||
    (typeof phone !== 'string' && typeof phone !== 'number') || !String(phone).trim() || String(phone).trim().length > 15
  ) {
    return res.status(400).json({ message: 'Nama, email, nomor telepon, dan kata sandi minimal 6 karakter wajib diisi.' });
  }
  if (!['customer', 'courier'].includes(role)) {
    return res.status(400).json({ message: 'Pendaftaran hanya tersedia untuk Customer atau Courier.' });
  }

  const [existing] = await pool.execute('SELECT user_id FROM users WHERE email = ?', [email.trim().toLowerCase()]);
  if (existing.length) return res.status(409).json({ message: 'Email sudah terdaftar.' });

  const passwordHash = await bcrypt.hash(password, 10);
  const connection = await pool.getConnection();
  let userId;
  try {
    await connection.beginTransaction();
    const [userResult] = await connection.execute(
      `INSERT INTO users (full_name, email, password_hash, phone_number, role, location_point)
       VALUES (?, ?, ?, ?, ?, ST_GeomFromText(?, 4326, 'axis-order=long-lat'))`,
      [name.trim(), email.trim().toLowerCase(), passwordHash, String(phone).trim(), role.toUpperCase(), campusPointWkt]
    );
    userId = userResult.insertId;
    if (role === 'courier') {
      await connection.execute(
        `INSERT INTO couriers (user_id, vehicle_type, availability_status, current_location)
         VALUES (?, 'MOTORCYCLE', 'OFFLINE', ST_GeomFromText(?, 4326, 'axis-order=long-lat'))`,
        [userId, campusPointWkt]
      );
      await connection.execute(
        `INSERT INTO partner_services (user_id, service_name, service_area, service_location)
         VALUES (?, ?, ?, ST_GeomFromText(?, 4326, 'axis-order=long-lat'))`,
        [userId, `Kurir ${name.trim()}`, 'Balunijuk, Merawang, Pagarawan & Pangkalpinang', campusPointWkt]
      );
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  const normalizedRole = role.toLowerCase();
  const token = jwt.sign({ id: userId, name: name.trim(), role: normalizedRole }, process.env.JWT_SECRET, { expiresIn: '7d' });
  return res.status(201).json({
    token,
    user: {
      id: userId,
      name: name.trim(),
      email: email.trim().toLowerCase(),
      phone: String(phone).trim(),
      role: normalizedRole,
      location_lat: campus.lat,
      location_lng: campus.lng
    }
  });
}));

app.get('/api/admin/orders', requireAuth, allow('admin'), asyncRoute(async (req, res) => {
  const [orders] = await pool.query(
    `SELECT o.order_id AS id, CONCAT('CG-', LPAD(o.order_id, 6, '0')) AS order_code,
      o.item_description, o.pickup_address, o.destination_address AS dropoff_address,
      LOWER(o.order_status) AS status, o.created_at, o.delivery_proof_url,
      customer.full_name AS customer_name,
      courier.full_name AS courier_name,
      courier.phone_number AS courier_phone,
      cr.availability_status AS courier_status,
      cr.vehicle_type AS courier_vehicle_type,
      ST_Latitude(cr.current_location) AS courier_lat,
      ST_Longitude(cr.current_location) AS courier_lng,
      ps.service_name,
      p.payment_id, LOWER(p.payment_status) AS payment_status,
      LOWER(p.payment_method) AS payment_method, p.delivery_fee,
      p.total_amount, p.admin_fee, p.courier_earning, p.payment_proof_url,
      r.route_id, r.distance_km,
      COALESCE(r.duration_seconds, r.estimated_duration * 60) AS duration_seconds,
      ST_AsGeoJSON(r.route_geometry) AS route_geojson,
      ST_Latitude(o.pickup_location) AS pickup_lat,
      ST_Longitude(o.pickup_location) AS pickup_lng,
      ST_Latitude(o.destination_location) AS dropoff_lat,
      ST_Longitude(o.destination_location) AS dropoff_lng
     FROM orders o
     JOIN users customer ON customer.user_id = o.customer_id
     LEFT JOIN couriers cr ON cr.courier_id = o.courier_id
     LEFT JOIN users courier ON courier.user_id = cr.user_id
     LEFT JOIN partner_services ps ON ps.id = o.partner_service_id
     LEFT JOIN payments p ON p.order_id = o.order_id
     LEFT JOIN delivery_routes r ON r.order_id = o.order_id
     ORDER BY o.created_at DESC`
  );
  return res.json({
    orders: orders.map(({ route_geojson, ...order }) => ({
      ...order,
      route_geometry: route_geojson
        ? (typeof route_geojson === 'string' ? JSON.parse(route_geojson) : route_geojson)
        : null
    }))
  });
}));

app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const { email, password } = req.body;
  const [users] = await pool.execute(
    `SELECT user_id AS id, full_name AS name, email, phone_number AS phone, password_hash,
      LOWER(role) AS role,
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
      phone: user.phone,
      role: user.role,
      location_lat: user.location_lat,
      location_lng: user.location_lng
    }
  });
}));

app.get('/api/auth/me', requireAuth, asyncRoute(async (req, res) => {
  const [users] = await pool.execute(
    `SELECT user_id AS id, full_name AS name, email, phone_number AS phone, LOWER(role) AS role,
      ST_Latitude(location_point) AS location_lat, ST_Longitude(location_point) AS location_lng
     FROM users WHERE user_id = ? AND is_active = 1`,
    [req.user.id]
  );
  if (!users[0]) return res.status(404).json({ message: 'Pengguna tidak ditemukan.' });
  return res.json({ user: users[0] });
}));

app.patch('/api/profile/me', requireAuth, asyncRoute(async (req, res) => {
  const { name, email, phone, location_lat, location_lng } = req.body;
  if (
    typeof name !== 'string' || !name.trim() || name.trim().length > 100 ||
    typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.trim().length > 100 ||
    (typeof phone !== 'string' && typeof phone !== 'number') || !String(phone).trim() || String(phone).trim().length > 15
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
    `UPDATE users SET full_name = ?, email = ?, phone_number = ?,
      location_point = ${hasLocation
        ? "ST_GeomFromText(?, 4326, 'axis-order=long-lat')"
        : 'location_point'}
     WHERE user_id = ?`,
    hasLocation
      ? [name.trim(), email.trim().toLowerCase(), String(phone).trim(),
        `POINT(${Number(location_lng)} ${Number(location_lat)})`, req.user.id]
      : [name.trim(), email.trim().toLowerCase(), String(phone).trim(), req.user.id]
  );
  const [users] = await pool.execute(
    `SELECT user_id AS id, full_name AS name, email, phone_number AS phone, LOWER(role) AS role,
      ST_Latitude(location_point) AS location_lat, ST_Longitude(location_point) AS location_lng
     FROM users WHERE user_id = ? AND is_active = 1`,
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
    where = 'WHERE o.courier_id = (SELECT courier_id FROM couriers WHERE user_id = ?)';
    params = [req.user.id];
  }
  const [orders] = await pool.execute(
    `SELECT o.order_id AS id, CONCAT('CG-', LPAD(o.order_id, 6, '0')) AS order_code,
      o.pickup_address, o.destination_address AS dropoff_address, o.item_description,
      LOWER(o.order_status) AS status, COALESCE(p.delivery_fee, 0) AS total_price,
      COALESCE(p.total_amount, p.delivery_fee, 0) AS total_amount,
      COALESCE(p.admin_fee, 0) AS admin_fee,
      COALESCE(p.courier_earning, 0) AS courier_earning, p.payment_proof_url,
      o.delivery_proof_url,
      o.created_at, o.customer_id, o.courier_id, o.partner_service_id,
      c.full_name AS customer_name, c.phone_number AS customer_phone,
      crUser.full_name AS courier_name,
      crUser.phone_number AS courier_phone,
      cr.availability_status AS courier_status,
      cr.vehicle_type AS courier_vehicle_type,
      ST_Latitude(cr.current_location) AS courier_lat,
      ST_Longitude(cr.current_location) AS courier_lng,
      ps.service_name,
      LOWER(p.payment_status) AS payment_status,
      LOWER(p.payment_method) AS payment_method,
      r.distance_km, COALESCE(r.duration_seconds, r.estimated_duration * 60) AS duration_seconds,
      EXISTS (SELECT 1 FROM ratings rating WHERE rating.order_id = o.order_id) AS has_rating,
      rt.score AS rating_score,
      rt.review AS rating_review,
      rt.created_at AS rating_created_at,
      (SELECT COUNT(*) FROM order_messages m WHERE m.order_id = o.order_id) AS total_messages,
      (SELECT COUNT(*) FROM order_messages m WHERE m.order_id = o.order_id AND m.sender_id <> ?) AS other_messages_count,
      (SELECT MAX(m.message_id) FROM order_messages m WHERE m.order_id = o.order_id) AS last_message_id,
      (SELECT m.sender_id FROM order_messages m WHERE m.order_id = o.order_id ORDER BY m.message_id DESC LIMIT 1) AS last_message_sender_id,
      (SELECT m.message_text FROM order_messages m WHERE m.order_id = o.order_id ORDER BY m.message_id DESC LIMIT 1) AS last_message_text,
      ST_AsGeoJSON(r.route_geometry) AS route_geojson,
      ST_Latitude(o.pickup_location) AS pickup_lat, ST_Longitude(o.pickup_location) AS pickup_lng,
      ST_Latitude(o.destination_location) AS dropoff_lat, ST_Longitude(o.destination_location) AS dropoff_lng
     FROM orders o
     JOIN users c ON c.user_id = o.customer_id
     LEFT JOIN couriers cr ON cr.courier_id = o.courier_id
     LEFT JOIN users crUser ON crUser.user_id = cr.user_id
     LEFT JOIN payments p ON p.order_id = o.order_id
     LEFT JOIN partner_services ps ON ps.id = o.partner_service_id
     LEFT JOIN delivery_routes r ON r.order_id = o.order_id
     LEFT JOIN ratings rt ON rt.order_id = o.order_id AND rt.is_visible = 1
     ${where}
     ORDER BY o.created_at DESC`,
    [req.user.id, ...params]
  );
  return res.json({
    orders: orders.map(({ route_geojson, ...order }) => ({
      ...order,
      total_messages: Number(order.total_messages || 0),
      other_messages_count: Number(order.other_messages_count || 0),
      route_geometry: route_geojson
        ? (typeof route_geojson === 'string' ? JSON.parse(route_geojson) : route_geojson)
        : null
    }))
  });
}));

app.get('/api/partner/services', requireAuth, asyncRoute(async (req, res) => {
  const [services] = await pool.execute(
    `SELECT ps.id, ps.user_id, ps.service_name, ps.description, ps.service_area,
      c.courier_id, c.availability_status, c.vehicle_type,
      u.full_name AS partner_name, u.phone_number AS partner_phone,
      ST_Latitude(ps.service_location) AS location_lat,
      ST_Longitude(ps.service_location) AS location_lng,
      (SELECT AVG(r.score)
       FROM ratings r
       WHERE r.courier_id = c.courier_id AND r.is_visible = 1) AS rating,
      (SELECT COUNT(*)
       FROM ratings r
       WHERE r.courier_id = c.courier_id AND r.is_visible = 1) AS rating_count,
      (SELECT COUNT(*)
       FROM orders o
       WHERE o.courier_id = c.courier_id AND o.order_status IN ('COMPLETED', 'DELIVERED')) AS completed_deliveries
     FROM partner_services ps
     JOIN users u ON u.user_id = ps.user_id AND u.is_active = 1
     LEFT JOIN couriers c ON c.user_id = ps.user_id
     WHERE ps.verification_status = 'approved'
     ORDER BY
       CASE c.availability_status
         WHEN 'AVAILABLE' THEN 1
         WHEN 'BUSY' THEN 2
         ELSE 3
       END,
       rating DESC,
       ps.service_name ASC`
  );

  const courierIds = services
    .map((service) => service.courier_id)
    .filter((id) => id !== null && id !== undefined);

  const reviewsByCourier = new Map();
  if (courierIds.length > 0) {
    const placeholders = courierIds.map(() => '?').join(', ');
    const [reviews] = await pool.execute(
      `SELECT r.rating_id AS id, r.courier_id, r.score, r.review AS comment, r.created_at,
        customer.full_name AS customer_name
       FROM ratings r
       JOIN users customer ON customer.user_id = r.customer_id
       WHERE r.courier_id IN (${placeholders}) AND r.is_visible = 1
       ORDER BY r.created_at DESC`,
      courierIds
    );
    for (const review of reviews) {
      const list = reviewsByCourier.get(review.courier_id) || [];
      if (list.length < 3) {
        list.push(review);
        reviewsByCourier.set(review.courier_id, list);
      }
    }
  }

  return res.json({
    services: services.map((service) => ({
      ...service,
      rating: service.rating !== null ? Number(service.rating) : null,
      rating_count: Number(service.rating_count || 0),
      completed_deliveries: Number(service.completed_deliveries || 0),
      recent_reviews: service.courier_id ? (reviewsByCourier.get(service.courier_id) || []) : []
    }))
  });
}));

app.get('/api/spatial/nearby', requireAuth, asyncRoute(async (req, res) => {
  const { lat, lng } = req.query;
  const latitude = Number(lat);
  const longitude = Number(lng);
  const radiusKm = Number(req.query.radius_km || 25);
  if (
    !validCoordinate(lat, -90, 90) ||
    !validCoordinate(lng, -180, 180) ||
    !Number.isFinite(radiusKm) || radiusKm < 0.1 || radiusKm > 50
  ) {
    return res.status(400).json({ message: 'Tentukan koordinat valid dan radius antara 0,1 sampai 50 km.' });
  }
  const searchBounds = radiusBoundsWkt(latitude, longitude, radiusKm);
  const targetWkt = `POINT(${longitude} ${latitude})`;
  const isCourierRole = req.user.role === 'courier';

  const [results] = await pool.execute(
    `WITH target AS (
       SELECT ST_GeomFromText(?, 4326, 'axis-order=long-lat') AS location
     )
     SELECT nearby.entity_type, nearby.id, nearby.user_id, nearby.name, nearby.availability, nearby.vehicle_type,
       nearby.location_lat, nearby.location_lng, nearby.distance_meters
     FROM (
       SELECT 'courier' AS entity_type, c.courier_id AS id, u.user_id, u.full_name AS name,
         LOWER(c.availability_status) AS availability, c.vehicle_type,
         ST_Latitude(c.current_location) AS location_lat,
         ST_Longitude(c.current_location) AS location_lng,
         ST_Distance_Sphere(c.current_location, target.location) AS distance_meters
       FROM couriers c
       JOIN users u ON u.user_id = c.user_id AND u.is_active = 1
       CROSS JOIN target
       WHERE ? = 0
         AND u.user_id <> ?
         AND MBRContains(
           ST_GeomFromText(?, 4326, 'axis-order=long-lat'),
           c.current_location
         )
       UNION ALL
       SELECT 'partner' AS entity_type, ps.id, u.user_id, COALESCE(NULLIF(ps.service_name, ''), u.full_name) AS name,
         ps.verification_status AS availability,
         NULL AS vehicle_type,
         ST_Latitude(ps.service_location) AS location_lat,
         ST_Longitude(ps.service_location) AS location_lng,
         ST_Distance_Sphere(ps.service_location, target.location) AS distance_meters
       FROM partner_services ps
       JOIN users u ON u.user_id = ps.user_id AND u.is_active = 1
       CROSS JOIN target
       WHERE ps.verification_status = 'approved'
         AND u.user_id <> ?
         AND MBRContains(
           ST_GeomFromText(?, 4326, 'axis-order=long-lat'),
           ps.service_location
         )
     ) AS nearby
     WHERE nearby.distance_meters <= ?
     ORDER BY nearby.distance_meters ASC, nearby.name ASC`,
    [
      targetWkt,
      isCourierRole ? 1 : 0,
      req.user.id,
      searchBounds,
      req.user.id,
      searchBounds,
      radiusKm * 1000
    ]
  );

  const deduplicated = [];
  const seenUsers = new Set();
  for (const item of results) {
    if (seenUsers.has(item.user_id)) continue;
    seenUsers.add(item.user_id);
    deduplicated.push({
      ...item,
      distance_meters: Number(item.distance_meters)
    });
  }

  return res.json({
    origin: { lat: latitude, lng: longitude },
    radius_km: radiusKm,
    results: deduplicated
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
  const road = await fetchRoadRoute(origin, destination);

  const originWkt = `POINT(${origin.lng} ${origin.lat})`;
  const destinationWkt = `POINT(${destination.lng} ${destination.lat})`;
  const fallbackWkt = `LINESTRING(${origin.lng} ${origin.lat}, ${destination.lng} ${destination.lat})`;
  const routeWkt = road ? road.wkt : fallbackWkt;

  const [[measurement]] = await pool.execute(
    `SELECT ST_Distance_Sphere(
       ST_GeomFromText(?, 4326, 'axis-order=long-lat'),
       ST_GeomFromText(?, 4326, 'axis-order=long-lat')
     ) AS distance_meters,
     ST_AsGeoJSON(ST_GeomFromText(?, 4326, 'axis-order=long-lat')) AS geojson`,
    [originWkt, destinationWkt, routeWkt]
  );

  const distanceMeters = road ? road.distanceMeters : Number(measurement.distance_meters);
  const distanceKm = distanceMeters / 1000;
  const durationSeconds = road
    ? road.durationSeconds + 120
    : Math.max(60, Math.ceil((distanceKm / 15) * 3600) + 180);
  const pricing = {
    base_fee: 5000,
    per_km_fee: 1000,
    billable_km: Math.ceil(distanceKm)
  };
  return res.json({
    origin,
    destination,
    distance_meters: distanceMeters,
    distance_km: distanceKm,
    duration_seconds: durationSeconds,
    delivery_fee: pricing.base_fee + pricing.per_km_fee * pricing.billable_km,
    pricing,
    route: {
      type: 'Feature',
      geometry: typeof measurement.geojson === 'string' ? JSON.parse(measurement.geojson) : measurement.geojson,
      properties: { distance_meters: distanceMeters, distance_km: distanceKm, routing_source: road ? 'OSRM' : 'STRAIGHT_LINE' }
    }
  });
}));

app.get('/api/spatial/zones', requireAuth, asyncRoute(async (req, res) => {
  const [zones] = await pool.execute(
    `SELECT id, zone_name, description, is_active, ST_AsGeoJSON(boundary) AS geojson
     FROM campus_zones WHERE is_active = 1 ORDER BY ST_Area(boundary) ASC`
  );
  return res.json({ zones: featureCollection(zones) });
}));

app.post('/api/spatial/validate-order-points', requireAuth, allow('customer'), asyncRoute(async (req, res) => {
  const { pickup_lat, pickup_lng, destination_lat, destination_lng } = req.body;
  if (
    !validCoordinate(pickup_lat, -90, 90) ||
    !validCoordinate(pickup_lng, -180, 180) ||
    !validCoordinate(destination_lat, -90, 90) ||
    !validCoordinate(destination_lng, -180, 180)
  ) {
    return res.status(400).json({ message: 'Titik jemput dan tujuan harus memiliki koordinat yang valid.' });
  }
  const validation = await validateServicePoints(
    pool,
    `POINT(${Number(pickup_lng)} ${Number(pickup_lat)})`,
    `POINT(${Number(destination_lng)} ${Number(destination_lat)})`
  );
  return res.json({ valid: validation.pickup.inside && validation.destination.inside, ...validation });
}));

app.get('/api/spatial/zones/:id/contains', requireAuth, asyncRoute(async (req, res) => {
  const { lat, lng } = req.query;
  if (!validCoordinate(lat, -90, 90) || !validCoordinate(lng, -180, 180)) {
    return res.status(400).json({ message: 'Tentukan koordinat latitude dan longitude yang valid.' });
  }
  const [matchingZones] = await pool.execute(
    `SELECT id, zone_name, description, is_active,
      1 AS contains_point,
      ST_AsGeoJSON(boundary) AS geojson
     FROM campus_zones
     WHERE is_active = 1
       AND ST_Contains(boundary, ST_SRID(POINT(?, ?), 4326))
     ORDER BY ST_Area(boundary) ASC
     LIMIT 1`,
    [Number(lng), Number(lat)]
  );
  if (matchingZones[0]) {
    const { geojson, contains_point, ...zone } = matchingZones[0];
    return res.json({
      zone: { ...zone, geometry: typeof geojson === 'string' ? JSON.parse(geojson) : geojson },
      contains: Boolean(contains_point),
      predicate: 'ST_Contains'
    });
  }
  const [zones] = await pool.execute(
    `SELECT id, zone_name, description, is_active,
      0 AS contains_point,
      ST_AsGeoJSON(boundary) AS geojson
     FROM campus_zones
     WHERE id = ? AND is_active = 1`,
    [req.params.id]
  );
  if (!zones[0]) return res.status(404).json({ message: 'Zona layanan tidak ditemukan.' });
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
    scope = 'AND o.courier_id = (SELECT courier_id FROM couriers WHERE user_id = ?)';
    params.push(req.user.id);
  }
  const [routes] = await pool.execute(
    `SELECT r.route_id AS id, r.order_id,
      CONCAT('CG-', LPAD(o.order_id, 6, '0')) AS order_code,
      LOWER(o.order_status) AS order_status,
      ST_AsGeoJSON(r.route_geometry) AS geojson,
      r.distance_km, r.estimated_duration,
      COALESCE(r.duration_seconds, r.estimated_duration * 60) AS duration_seconds
     FROM delivery_routes r
     JOIN orders o ON o.order_id = r.order_id
     WHERE r.order_id = ? ${scope}`,
    params
  );
  if (!routes[0]) return res.status(404).json({ message: 'Rute tidak ditemukan atau bukan pesanan Anda.' });
  return res.json({ route: featureCollection(routes).features[0] });
}));

app.post('/api/orders', requireAuth, allow('customer'), paymentUpload.single('payment_proof'), validateImageBuffer, asyncRoute(async (req, res) => {
  const {
    pickup_address,
    destination_address,
    dropoff_address = destination_address,
    item_description,
    pickup_lat,
    pickup_lng,
    destination_lat,
    destination_lng,
    dropoff_lat = destination_lat,
    dropoff_lng = destination_lng,
    partner_service_id,
    payment_method = 'E_WALLET'
  } = req.body;
  if (!pickup_address?.trim() || !dropoff_address?.trim() || !item_description?.trim()) {
    return res.status(400).json({ message: 'Alamat penjemputan, tujuan, dan detail barang wajib diisi.' });
  }
  if (
    !validCoordinate(pickup_lat, -90, 90) || !validCoordinate(dropoff_lat, -90, 90) ||
    !validCoordinate(pickup_lng, -180, 180) || !validCoordinate(dropoff_lng, -180, 180)
  ) {
    return res.status(400).json({ message: 'Tentukan titik penjemputan dan tujuan yang valid pada peta.' });
  }
  const paymentMethod = String(payment_method).toUpperCase();
  if (!['CASH', 'TRANSFER', 'E_WALLET'].includes(paymentMethod)) {
    return res.status(400).json({ message: 'Metode pembayaran tidak valid.' });
  }
  if (paymentMethod !== 'CASH' && !req.file) {
    return res.status(400).json({ message: 'Unggah bukti pembayaran untuk Transfer Bank atau E-Wallet.' });
  }
  const selectedServiceId = partner_service_id == null || partner_service_id === ''
    ? null
    : Number(partner_service_id);
  if (selectedServiceId !== null && (!Number.isInteger(selectedServiceId) || selectedServiceId < 1)) {
    return res.status(400).json({ message: 'Mitra yang dipilih tidak valid.' });
  }
  const pickupWkt = `POINT(${Number(pickup_lng)} ${Number(pickup_lat)})`;
  const destinationWkt = `POINT(${Number(dropoff_lng)} ${Number(dropoff_lat)})`;
  const connection = await pool.getConnection();
  let orderId;
  let deliveryFee = 5000;
  let adminFee = 500;
  let courierEarning = 4500;
  let distanceKm = 0;
  let durationSeconds = 180;
  let paymentProofPath = null;
  let paymentProofUrl = null;
  try {
    await connection.beginTransaction();
    if (selectedServiceId !== null) {
      const [services] = await connection.execute(
        `SELECT id FROM partner_services
         WHERE id = ? AND verification_status = 'approved' FOR UPDATE`,
        [selectedServiceId]
      );
      if (!services[0]) {
        await connection.rollback();
        return res.status(409).json({ message: 'Layanan yang dipilih tidak tersedia atau belum terverifikasi.' });
      }
    }
    const zoneValidation = await validateServicePoints(connection, pickupWkt, destinationWkt);
    if (!zoneValidation.pickup.inside) {
      await connection.rollback();
      return res.status(400).json({ message: 'Titik pengambilan barang berada di luar area layanan (Balunijuk, Merawang, Pagarawan, Pangkalpinang & sekitarnya).' });
    }
    if (!zoneValidation.destination.inside) {
      await connection.rollback();
      return res.status(400).json({ message: 'Titik tujuan berada di luar area layanan (Kampus Terpadu UBB, Balunijuk, Merawang, Pagarawan, Pangkalpinang & sekitarnya).' });
    }
    const road = await fetchRoadRoute(
      { lat: Number(pickup_lat), lng: Number(pickup_lng) },
      { lat: Number(dropoff_lat), lng: Number(dropoff_lng) }
    );
    const [[distance]] = await connection.execute(
      `SELECT ST_Distance_Sphere(
         ST_GeomFromText(?, 4326, 'axis-order=long-lat'),
         ST_GeomFromText(?, 4326, 'axis-order=long-lat')
       ) AS distance_meters`,
      [pickupWkt, destinationWkt]
    );
    const finalMeters = road ? road.distanceMeters : Number(distance.distance_meters);
    distanceKm = finalMeters / 1000;
    deliveryFee = 5000 + Math.ceil(distanceKm) * 1000;
    adminFee = Math.round(deliveryFee * 0.1 * 100) / 100;
    courierEarning = deliveryFee - adminFee;
    durationSeconds = road
      ? road.durationSeconds + 120
      : Math.max(60, Math.ceil((distanceKm / 15) * 3600) + 180);
    const routeLineWkt = road
      ? road.wkt
      : `LINESTRING(${Number(pickup_lng)} ${Number(pickup_lat)}, ${Number(dropoff_lng)} ${Number(dropoff_lat)})`;
    if (req.file) {
      const extension = req.file.mimetype === 'image/png' ? '.png' : '.jpg';
      const filename = `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${extension}`;
      paymentProofPath = path.join(paymentUploads, filename);
      paymentProofUrl = `/uploads/payments/${filename}`;
      await fs.promises.writeFile(paymentProofPath, req.file.buffer, { flag: 'wx' });
    }
    const [result] = await connection.execute(
      `INSERT INTO orders
       (customer_id, partner_service_id, pickup_address, destination_address, pickup_location,
        destination_location, item_description, order_status, total_amount, admin_fee, courier_earning)
       VALUES (?, ?, ?, ?, ST_GeomFromText(?, 4326, 'axis-order=long-lat'),
        ST_GeomFromText(?, 4326, 'axis-order=long-lat'), ?, 'PENDING', ?, ?, ?)`,
      [
        req.user.id, selectedServiceId, pickup_address.trim(), dropoff_address.trim(),
        pickupWkt, destinationWkt, item_description.trim(), deliveryFee, adminFee, courierEarning
      ]
    );
    orderId = result.insertId;
    await connection.execute(
      `INSERT INTO delivery_routes (order_id, route_geometry, distance_km, estimated_duration)
       VALUES (?, ST_GeomFromText(?, 4326, 'axis-order=long-lat'), ?, ?)`,
      [
        orderId,
        routeLineWkt,
        distanceKm,
        Math.ceil(durationSeconds / 60)
      ]
    );
    await connection.execute(
      'UPDATE delivery_routes SET duration_seconds = ? WHERE order_id = ?',
      [durationSeconds, orderId]
    );
    await connection.execute(
      `INSERT INTO payments
       (order_id, payment_method, delivery_fee, total_amount, admin_fee, courier_earning, payment_proof_url, payment_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING')`,
      [
        orderId, paymentMethod, deliveryFee, deliveryFee, adminFee, courierEarning,
        paymentProofUrl
      ]
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    if (paymentProofPath) {
      try {
        await fs.promises.unlink(paymentProofPath);
      } catch (cleanupError) {
        console.error('Gagal membersihkan bukti pembayaran yang tidak tersimpan:', cleanupError);
      }
    }
    throw error;
  } finally {
    connection.release();
  }
  return res.status(201).json({
    order: {
      id: orderId,
      order_code: `CG-${String(orderId).padStart(6, '0')}`,
      partner_service_id: selectedServiceId,
      courier_id: null,
      status: 'pending',
      total_price: deliveryFee,
      total_amount: deliveryFee,
      admin_fee: adminFee,
      courier_earning: courierEarning,
      distance_km: distanceKm,
      duration_seconds: durationSeconds,
      pricing: {
        base_fee: 5000,
        per_km_fee: 1000,
        billable_km: Math.ceil(distanceKm)
      }
    }
  });
}));

app.get('/api/couriers/orders/nearby', requireAuth, allow('courier'), asyncRoute(async (req, res) => {
  const radiusKm = Number(req.query.radius_km || 25);
  if (!Number.isFinite(radiusKm) || radiusKm < 0.1 || radiusKm > 50) {
    return res.status(400).json({ message: 'Radius pencarian harus antara 0,1 sampai 50 km.' });
  }
  const [couriers] = await pool.execute(
    `SELECT courier_id, availability_status,
      ST_Latitude(current_location) AS location_lat,
      ST_Longitude(current_location) AS location_lng
     FROM couriers WHERE user_id = ?`,
    [req.user.id]
  );
  if (!couriers[0]) return res.status(404).json({ message: 'Profil kurir tidak ditemukan.' });
  const [orders] = await pool.execute(
    `SELECT o.order_id AS id, CONCAT('CG-', LPAD(o.order_id, 6, '0')) AS order_code,
      o.pickup_address, o.destination_address AS dropoff_address, o.item_description,
      o.partner_service_id, ps.service_name, o.created_at,
      ST_Latitude(o.pickup_location) AS pickup_lat,
      ST_Longitude(o.pickup_location) AS pickup_lng,
      ST_Latitude(o.destination_location) AS dropoff_lat,
      ST_Longitude(o.destination_location) AS dropoff_lng,
      ST_Distance_Sphere(o.pickup_location, c.current_location) AS distance_meters,
      COALESCE(p.delivery_fee, 0) AS delivery_fee,
      COALESCE(p.total_amount, p.delivery_fee, 0) AS total_amount,
      COALESCE(p.admin_fee, 0) AS admin_fee,
      COALESCE(p.courier_earning, 0) AS courier_earning,
      p.payment_proof_url,
      LOWER(p.payment_method) AS payment_method
     FROM orders o
     JOIN couriers c ON c.user_id = ?
     LEFT JOIN partner_services ps ON ps.id = o.partner_service_id
     LEFT JOIN payments p ON p.order_id = o.order_id
     WHERE o.order_status = 'PENDING'
       AND (o.partner_service_id IS NULL OR ps.user_id = ?)
       AND MBRContains(
         ST_GeomFromText(?, 4326, 'axis-order=long-lat'),
         o.pickup_location
       )
       AND ST_Distance_Sphere(o.pickup_location, c.current_location) <= ?
     ORDER BY distance_meters ASC, o.created_at ASC`,
    [
      req.user.id,
      req.user.id,
      radiusBoundsWkt(Number(couriers[0].location_lat), Number(couriers[0].location_lng), radiusKm),
      radiusKm * 1000
    ]
  );
  return res.json({
    availability_status: couriers[0].availability_status,
    radius_km: radiusKm,
    orders: orders.map((order) => ({ ...order, distance_meters: Number(order.distance_meters) }))
  });
}));

app.get('/api/couriers/ratings', requireAuth, allow('courier'), asyncRoute(async (req, res) => {
  const [couriers] = await pool.execute(
    'SELECT courier_id FROM couriers WHERE user_id = ?',
    [req.user.id]
  );
  if (!couriers[0]) return res.status(404).json({ message: 'Profil kurir tidak ditemukan.' });
  const [ratings] = await pool.execute(
    `SELECT r.rating_id AS id, r.order_id, r.score, r.review AS comment, r.created_at,
      CONCAT('CG-', LPAD(o.order_id, 6, '0')) AS order_code,
      o.item_description,
      customer.full_name AS customer_name
     FROM ratings r
     JOIN orders o ON o.order_id = r.order_id
     JOIN users customer ON customer.user_id = r.customer_id
     WHERE r.courier_id = ? AND r.is_visible = 1
     ORDER BY r.created_at DESC`,
    [couriers[0].courier_id]
  );
  return res.json({ ratings });
}));

app.patch('/api/couriers/location', requireAuth, allow('courier'), asyncRoute(async (req, res) => {
  const { lat, lng } = req.body;
  if (!validCoordinate(lat, -90, 90) || !validCoordinate(lng, -180, 180)) {
    return res.status(400).json({ message: 'Koordinat lokasi kurir tidak valid.' });
  }
  const point = `POINT(${Number(lng)} ${Number(lat)})`;
  const [result] = await pool.execute(
    `UPDATE couriers SET current_location = ST_GeomFromText(?, 4326, 'axis-order=long-lat')
     WHERE user_id = ?`,
    [point, req.user.id]
  );
  if (!result.affectedRows) return res.status(404).json({ message: 'Profil kurir tidak ditemukan.' });
  await pool.execute(
    `UPDATE users SET location_point = ST_GeomFromText(?, 4326, 'axis-order=long-lat')
     WHERE user_id = ?`,
    [point, req.user.id]
  );
  return res.json({ message: 'Lokasi kurir diperbarui.', location: { lat: Number(lat), lng: Number(lng) } });
}));

app.post('/api/orders/:id/accept', requireAuth, allow('courier'), asyncRoute(async (req, res) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [couriers] = await connection.execute(
      `SELECT c.courier_id, c.availability_status
       FROM couriers c WHERE c.user_id = ? FOR UPDATE`,
      [req.user.id]
    );
    if (!couriers[0]) {
      await connection.rollback();
      return res.status(404).json({ message: 'Profil kurir tidak ditemukan.' });
    }
    if (couriers[0].availability_status !== 'AVAILABLE') {
      await connection.rollback();
      return res.status(409).json({ message: 'Ubah status menjadi tersedia sebelum menerima pesanan.' });
    }
    const [orders] = await connection.execute(
      `SELECT order_id, partner_service_id FROM orders
       WHERE order_id = ? AND order_status = 'PENDING' FOR UPDATE`,
      [req.params.id]
    );
    if (!orders[0]) {
      await connection.rollback();
      return res.status(409).json({ message: 'Pesanan sudah diambil atau tidak lagi tersedia.' });
    }
    if (orders[0].partner_service_id) {
      const [services] = await connection.execute(
        `SELECT id FROM partner_services
         WHERE id = ? AND user_id = ? AND verification_status = 'approved'`,
        [orders[0].partner_service_id, req.user.id]
      );
      if (!services[0]) {
        await connection.rollback();
        return res.status(403).json({ message: 'Pesanan ini ditujukan untuk mitra lain.' });
      }
    }
    await connection.execute(
      `UPDATE orders SET courier_id = ?, order_status = 'ACCEPTED' WHERE order_id = ?`,
      [couriers[0].courier_id, req.params.id]
    );
    await connection.execute(
      `UPDATE couriers SET availability_status = 'BUSY' WHERE courier_id = ?`,
      [couriers[0].courier_id]
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
  return res.json({ message: 'Pesanan berhasil diterima.' });
}));

app.patch('/api/orders/:id/cancel', requireAuth, allow('customer'), asyncRoute(async (req, res) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [orders] = await connection.execute(
      `SELECT order_id FROM orders
       WHERE order_id = ? AND customer_id = ? AND order_status = 'PENDING'
       FOR UPDATE`,
      [req.params.id, req.user.id]
    );
    if (!orders[0]) {
      await connection.rollback();
      return res.status(409).json({ message: 'Pesanan hanya dapat dibatalkan oleh pemilik saat masih menunggu kurir.' });
    }
    await connection.execute(
      `UPDATE orders SET order_status = 'CANCELLED'
       WHERE order_id = ? AND customer_id = ?`,
      [req.params.id, req.user.id]
    );
    await connection.execute(
      `UPDATE payments SET payment_status = 'CANCELLED', paid_at = NULL
       WHERE order_id = ? AND payment_status = 'PENDING'`,
      [req.params.id]
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
  return res.json({ message: 'Pesanan dibatalkan.' });
}));

app.patch('/api/orders/:id/assign', requireAuth, allow('admin'), asyncRoute(async (req, res) => {
  const courierId = Number(req.body.courier_id);
  if (!Number.isInteger(courierId) || courierId < 1) return res.status(400).json({ message: 'Kurir tidak valid.' });
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [couriers] = await connection.execute(
      "SELECT courier_id FROM couriers WHERE courier_id = ? AND availability_status = 'AVAILABLE' FOR UPDATE",
      [courierId]
    );
    if (!couriers[0]) {
      await connection.rollback();
      return res.status(409).json({ message: 'Kurir tidak tersedia.' });
    }
    const [orders] = await connection.execute(
      "SELECT order_id FROM orders WHERE order_id = ? AND order_status = 'PENDING' FOR UPDATE",
      [req.params.id]
    );
    if (!orders[0]) {
      await connection.rollback();
      return res.status(404).json({ message: 'Pesanan menunggu tidak ditemukan.' });
    }
    await connection.execute(
      "UPDATE orders SET courier_id = ?, order_status = 'ASSIGNED' WHERE order_id = ?",
      [courierId, req.params.id]
    );
    await connection.execute(
      "UPDATE couriers SET availability_status = 'BUSY' WHERE courier_id = ?",
      [courierId]
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
  return res.json({ message: 'Kurir berhasil ditugaskan.' });
}));

app.patch('/api/orders/:id/status', requireAuth, allow('courier', 'admin'), deliveryUpload.single('delivery_proof'), validateImageBuffer, asyncRoute(async (req, res) => {
  const statusMap = {
    picked_up: 'PICKED_UP',
    delivered: 'DELIVERED',
    completed: 'COMPLETED',
    cancelled: 'CANCELLED'
  };
  const normalizedStatus = String(req.body.status || '').toLowerCase();
  const status = statusMap[normalizedStatus];
  if (!status) return res.status(400).json({ message: 'Status pesanan tidak valid.' });
  const connection = await pool.getConnection();
  let deliveryProofPath = null;
  let deliveryProofUrl = null;
  try {
    await connection.beginTransaction();
    const scope = req.user.role === 'courier' ? 'AND courier_id = (SELECT courier_id FROM couriers WHERE user_id = ?)' : '';
    const params = req.user.role === 'courier' ? [req.params.id, req.user.id] : [req.params.id];
    const [orders] = await connection.execute(
      `SELECT courier_id, order_status, delivery_proof_url FROM orders WHERE order_id = ? ${scope} FOR UPDATE`,
      params
    );
    if (!orders[0]) {
      await connection.rollback();
      return res.status(404).json({ message: 'Pesanan tidak ditemukan atau bukan tugas Anda.' });
    }
    const currentStatus = orders[0].order_status;
    const validTransition = status === 'PICKED_UP'
      ? ['ACCEPTED', 'ASSIGNED'].includes(currentStatus)
      : ['DELIVERED', 'COMPLETED'].includes(status)
        ? currentStatus === 'PICKED_UP'
        : ['PENDING', 'ACCEPTED', 'ASSIGNED', 'PICKED_UP'].includes(currentStatus);
    if (!validTransition) {
      await connection.rollback();
      return res.status(409).json({ message: 'Perubahan status pesanan tidak sesuai urutan.' });
    }
    const requiresDeliveryProof = req.user.role === 'courier' && ['DELIVERED', 'COMPLETED'].includes(status);
    if (requiresDeliveryProof && !req.file && !orders[0].delivery_proof_url) {
      await connection.rollback();
      return res.status(400).json({ message: 'Unggah foto bukti barang sudah diantar (JPG/PNG) terlebih dahulu.' });
    }
    if (req.file) {
      const extension = req.file.mimetype === 'image/png' ? '.png' : '.jpg';
      const filename = `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${extension}`;
      deliveryProofPath = path.join(deliveryUploads, filename);
      deliveryProofUrl = `/uploads/deliveries/${filename}`;
      await fs.promises.writeFile(deliveryProofPath, req.file.buffer, { flag: 'wx' });
    }
    if (orders[0].courier_id) {
      await connection.execute(
        'SELECT courier_id FROM couriers WHERE courier_id = ? FOR UPDATE',
        [orders[0].courier_id]
      );
    }
    if (deliveryProofUrl) {
      await connection.execute(
        'UPDATE orders SET order_status = ?, delivery_proof_url = ? WHERE order_id = ?',
        [status, deliveryProofUrl, req.params.id]
      );
    } else {
      await connection.execute(
        'UPDATE orders SET order_status = ? WHERE order_id = ?',
        [status, req.params.id]
      );
    }
    if (orders[0].courier_id && ['DELIVERED', 'COMPLETED', 'CANCELLED'].includes(status)) {
      const [[active]] = await connection.execute(
        "SELECT COUNT(*) AS count FROM orders WHERE courier_id = ? AND order_status IN ('ACCEPTED', 'ASSIGNED', 'PICKED_UP')",
        [orders[0].courier_id]
      );
      await connection.execute(
        'UPDATE couriers SET availability_status = ? WHERE courier_id = ?',
        [Number(active.count) > 0 ? 'BUSY' : 'AVAILABLE', orders[0].courier_id]
      );
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    if (deliveryProofPath) {
      try {
        await fs.promises.unlink(deliveryProofPath);
      } catch (cleanupError) {
        console.error('Gagal membersihkan bukti pengantaran yang tidak tersimpan:', cleanupError);
      }
    }
    throw error;
  } finally {
    connection.release();
  }
  return res.json({ message: 'Status pengiriman diperbarui.' });
}));

app.get('/api/admin/routes', requireAuth, allow('admin'), asyncRoute(async (req, res) => {
  const [routes] = await pool.execute(
    `SELECT r.route_id AS id, r.order_id, r.distance_km,
      r.estimated_duration,
      COALESCE(r.duration_seconds, r.estimated_duration * 60) AS duration_seconds,
      ST_AsGeoJSON(r.route_geometry) AS route_geometry,
      ST_AsText(r.route_geometry) AS route_path_wkt,
      CONCAT('CG-', LPAD(o.order_id, 6, '0')) AS order_code,
      LOWER(o.order_status) AS order_status, o.pickup_address,
      o.destination_address AS dropoff_address,
      customer.full_name AS customer_name
     FROM delivery_routes r
     JOIN orders o ON o.order_id = r.order_id
     JOIN users customer ON customer.user_id = o.customer_id
     ORDER BY r.route_id DESC`
  );
  return res.json({
    routes: routes.map(({ route_geometry: geometry, ...route }) => ({
      ...route,
      route_geometry: typeof geometry === 'string' ? JSON.parse(geometry) : geometry
    }))
  });
}));

app.patch('/api/admin/routes/:id', requireAuth, allow('admin'), asyncRoute(async (req, res) => {
  const { distance_meters, duration_seconds } = req.body;
  const validMetric = (value) => value === null || (
    value !== '' && Number.isSafeInteger(Number(value)) && Number(value) >= 0
  );
  if (!validMetric(distance_meters) || !validMetric(duration_seconds)) {
    return res.status(400).json({ message: 'Jarak dan durasi harus berupa bilangan bulat nol atau lebih.' });
  }
  const [routes] = await pool.execute('SELECT route_id FROM delivery_routes WHERE route_id = ?', [req.params.id]);
  if (!routes[0]) return res.status(404).json({ message: 'Rute tidak ditemukan.' });
  await pool.execute(
    `UPDATE delivery_routes
     SET distance_km = ?, estimated_duration = ?, duration_seconds = ?
     WHERE route_id = ?`,
    [
      distance_meters === null ? null : Number(distance_meters) / 1000,
      duration_seconds === null ? null : Math.ceil(Number(duration_seconds) / 60),
      duration_seconds,
      req.params.id
    ]
  );
  return res.json({ message: 'Data rute diperbarui.' });
}));

app.get('/api/couriers', requireAuth, allow('admin'), asyncRoute(async (req, res) => {
  const [couriers] = await pool.execute(
    `SELECT c.courier_id AS id, c.user_id, u.full_name AS name, u.email, u.phone_number AS phone,
      c.availability_status, c.vehicle_type,
      (SELECT AVG(r.score) FROM ratings r WHERE r.courier_id = c.courier_id) AS rating
     FROM couriers c JOIN users u ON u.user_id = c.user_id ORDER BY u.full_name`
  );
  return res.json({ couriers });
}));

app.get('/api/couriers/me', requireAuth, allow('courier'), asyncRoute(async (req, res) => {
  const [couriers] = await pool.execute(
    `SELECT courier_id AS id, availability_status,
       ST_Latitude(current_location) AS location_lat,
       ST_Longitude(current_location) AS location_lng,
       (SELECT COUNT(*) FROM orders o
        WHERE o.courier_id = couriers.courier_id
          AND o.order_status IN ('ACCEPTED', 'ASSIGNED', 'PICKED_UP')) AS active_orders,
       (SELECT COUNT(*) FROM orders o
        WHERE o.courier_id = couriers.courier_id
          AND o.order_status IN ('COMPLETED', 'DELIVERED')) AS completed_deliveries,
       (SELECT COALESCE(SUM(p.courier_earning), 0)
        FROM orders o JOIN payments p ON p.order_id = o.order_id
        WHERE o.courier_id = couriers.courier_id
          AND o.order_status IN ('COMPLETED', 'DELIVERED')
          AND p.payment_status = 'PAID') AS total_earnings,
       (SELECT AVG(r.score) FROM ratings r WHERE r.courier_id = couriers.courier_id AND r.is_visible = 1) AS rating
     FROM couriers WHERE user_id = ?`,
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
  const status = req.body.availability_status
    || (typeof req.body.is_available === 'boolean' ? (req.body.is_available ? 'AVAILABLE' : 'OFFLINE') : '');
  if (!['AVAILABLE', 'OFFLINE'].includes(status)) {
    return res.status(400).json({ message: 'Kurir hanya dapat mengubah status ke tersedia atau offline.' });
  }
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [couriers] = await connection.execute(
      'SELECT courier_id FROM couriers WHERE user_id = ? FOR UPDATE',
      [req.user.id]
    );
    if (!couriers[0]) {
      await connection.rollback();
      return res.status(404).json({ message: 'Profil kurir tidak ditemukan.' });
    }
    const [[active]] = await connection.execute(
      `SELECT COUNT(*) AS count FROM orders
       WHERE courier_id = ? AND order_status IN ('ACCEPTED', 'ASSIGNED', 'PICKED_UP')`,
      [couriers[0].courier_id]
    );
    if (Number(active.count) > 0) {
      await connection.rollback();
      return res.status(409).json({ message: 'Selesaikan pesanan aktif sebelum mengubah ketersediaan.' });
    }
    await connection.execute(
      'UPDATE couriers SET availability_status = ? WHERE courier_id = ?',
      [status, couriers[0].courier_id]
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
  return res.json({ message: 'Status ketersediaan diperbarui.' });
}));

app.patch('/api/admin/couriers/:id/availability', requireAuth, allow('admin'), asyncRoute(async (req, res) => {
  const status = req.body.availability_status
    || (typeof req.body.is_available === 'boolean' ? (req.body.is_available ? 'AVAILABLE' : 'OFFLINE') : '');
  if (!['AVAILABLE', 'BUSY', 'OFFLINE'].includes(status)) {
    return res.status(400).json({ message: 'Status ketersediaan tidak valid.' });
  }
  const [result] = await pool.execute('UPDATE couriers SET availability_status = ? WHERE courier_id = ?', [status, req.params.id]);
  if (!result.affectedRows) return res.status(404).json({ message: 'Kurir tidak ditemukan.' });
  return res.json({ message: 'Status ketersediaan kurir diperbarui.' });
}));

app.get('/api/admin/users', requireAuth, allow('admin'), asyncRoute(async (req, res) => {
  const [users] = await pool.execute(
    'SELECT user_id AS id, full_name AS name, email, phone_number AS phone, LOWER(role) AS role, is_active, created_at FROM users ORDER BY created_at DESC'
  );
  return res.json({ users });
}));

app.get('/api/admin/overview', requireAuth, allow('admin'), asyncRoute(async (req, res) => {
  const [[counts]] = await pool.query(
    `SELECT
      (SELECT COUNT(*) FROM users WHERE role = 'CUSTOMER' AND is_active = 1) AS customers,
      (SELECT COUNT(*) FROM partner_services) AS partners,
      (SELECT COUNT(*) FROM partner_services WHERE verification_status = 'pending') AS pending_partners,
      (SELECT COUNT(*) FROM orders) AS orders,
      (SELECT COUNT(*) FROM orders WHERE order_status IN ('PENDING', 'ACCEPTED', 'ASSIGNED', 'PICKED_UP')) AS active_orders,
      (SELECT COALESCE(SUM(total_amount), 0) FROM payments WHERE payment_status = 'PAID') AS paid_total,
      (SELECT COALESCE(SUM(admin_fee), 0) FROM payments WHERE payment_status = 'PAID') AS total_admin_fees,
      (SELECT COALESCE(SUM(courier_earning), 0) FROM payments WHERE payment_status = 'PAID') AS total_courier_earnings,
      (SELECT COALESCE(SUM(total_amount), 0) FROM payments WHERE payment_status = 'PENDING') AS pending_payment_total`
  );
  const [locations] = await pool.query(
    `SELECT 'profile' AS spatial_type, u.user_id AS feature_id, u.full_name AS label,
      ST_Latitude(u.location_point) AS location_lat, ST_Longitude(u.location_point) AS location_lng
     FROM users u WHERE u.location_point IS NOT NULL
     UNION ALL
     SELECT 'service', ps.id, CONCAT(u.full_name, ' · ', ps.service_name),
      ST_Latitude(ps.service_location), ST_Longitude(ps.service_location)
     FROM partner_services ps JOIN users u ON u.user_id = ps.user_id
     WHERE ps.service_location IS NOT NULL
     UNION ALL
     SELECT 'courier', c.courier_id, CONCAT(u.full_name, ' · posisi kurir'),
      ST_Latitude(c.current_location), ST_Longitude(c.current_location)
     FROM couriers c JOIN users u ON u.user_id = c.user_id
     WHERE c.current_location IS NOT NULL
     UNION ALL
     SELECT 'pickup', o.order_id, CONCAT('CG-', LPAD(o.order_id, 6, '0'), ' · pickup'),
     ST_Latitude(o.pickup_location), ST_Longitude(o.pickup_location)
     FROM orders o
     WHERE o.order_status IN ('PENDING', 'ACCEPTED', 'ASSIGNED', 'PICKED_UP')
     UNION ALL
     SELECT 'destination', o.order_id, CONCAT('CG-', LPAD(o.order_id, 6, '0'), ' · tujuan'),
     ST_Latitude(o.destination_location), ST_Longitude(o.destination_location)
     FROM orders o
     WHERE o.order_status IN ('PENDING', 'ACCEPTED', 'ASSIGNED', 'PICKED_UP')
     ORDER BY label`
  );
  const [zoneRows] = await pool.query(
    `SELECT id, zone_name, description, ST_AsGeoJSON(boundary) AS geojson
     FROM campus_zones WHERE is_active = 1 ORDER BY ST_Area(boundary) ASC`
  );
  const [routeRows] = await pool.query(
    `SELECT r.route_id AS id, r.order_id,
      CONCAT('CG-', LPAD(o.order_id, 6, '0')) AS order_code,
      LOWER(o.order_status) AS order_status,
      ST_AsGeoJSON(r.route_geometry) AS geojson, r.distance_km, r.estimated_duration,
      COALESCE(r.duration_seconds, r.estimated_duration * 60) AS duration_seconds
     FROM delivery_routes r JOIN orders o ON o.order_id = r.order_id
     ORDER BY r.route_id DESC`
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
    `SELECT ps.id, ps.user_id, u.full_name AS name, u.email, u.phone_number AS phone, ps.service_name, ps.description, ps.service_area,
      ps.verification_status, ST_Latitude(ps.service_location) AS location_lat,
      ST_Longitude(ps.service_location) AS location_lng, ps.created_at
     FROM partner_services ps JOIN users u ON u.user_id = ps.user_id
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
  const [result] = await pool.execute('UPDATE users SET is_active = ? WHERE user_id = ?', [req.body.is_active, req.params.id]);
  if (!result.affectedRows) return res.status(404).json({ message: 'Pengguna tidak ditemukan.' });
  return res.json({ message: 'Status akun diperbarui.' });
}));

app.get('/api/admin/payments', requireAuth, allow('admin'), asyncRoute(async (req, res) => {
  const [payments] = await pool.execute(
    `SELECT p.payment_id AS id, p.order_id, p.delivery_fee AS amount,
      p.total_amount, p.admin_fee, p.courier_earning, p.payment_proof_url,
      LOWER(p.payment_method) AS method, LOWER(p.payment_status) AS status,
      p.paid_at, o.created_at,
      CONCAT('CG-', LPAD(o.order_id, 6, '0')) AS order_code, u.full_name AS customer_name
     FROM payments p JOIN orders o ON o.order_id = p.order_id
     JOIN users u ON u.user_id = o.customer_id
     ORDER BY o.created_at DESC`
  );
  return res.json({ payments });
}));

app.patch('/api/admin/payments/:id/status', requireAuth, allow('admin'), asyncRoute(async (req, res) => {
  const status = String(req.body.status || '').toUpperCase();
  if (!['PENDING', 'PAID', 'CANCELLED'].includes(status)) {
    return res.status(400).json({ message: 'Status pembayaran tidak valid.' });
  }
  const [result] = await pool.execute(
    'UPDATE payments SET payment_status = ?, paid_at = IF(? = ?, CURRENT_TIMESTAMP, NULL) WHERE payment_id = ?',
    [status, status, 'PAID', req.params.id]
  );
  if (!result.affectedRows) return res.status(404).json({ message: 'Pembayaran tidak ditemukan.' });
  return res.json({ message: 'Status pembayaran diperbarui.' });
}));

app.get('/api/admin/ratings', requireAuth, allow('admin'), asyncRoute(async (req, res) => {
  const [ratings] = await pool.execute(
    `SELECT r.rating_id AS id, r.order_id, r.score, r.review AS comment, r.is_visible, r.created_at,
      CONCAT('CG-', LPAD(o.order_id, 6, '0')) AS order_code,
      customer.full_name AS customer_name, courier.full_name AS courier_name
     FROM ratings r JOIN orders o ON o.order_id = r.order_id
     JOIN users customer ON customer.user_id = r.customer_id
     LEFT JOIN couriers cr ON cr.courier_id = r.courier_id
     LEFT JOIN users courier ON courier.user_id = cr.user_id
     ORDER BY r.created_at DESC`
  );
  return res.json({ ratings });
}));

app.patch('/api/admin/ratings/:id/visibility', requireAuth, allow('admin'), asyncRoute(async (req, res) => {
  if (typeof req.body.is_visible !== 'boolean') return res.status(400).json({ message: 'Status ulasan tidak valid.' });
  const [result] = await pool.execute('UPDATE ratings SET is_visible = ? WHERE rating_id = ?', [req.body.is_visible, req.params.id]);
  if (!result.affectedRows) return res.status(404).json({ message: 'Ulasan tidak ditemukan.' });
  return res.json({ message: 'Visibilitas ulasan diperbarui.' });
}));

app.post('/api/ratings', requireAuth, allow('customer'), asyncRoute(async (req, res) => {
  const orderId = Number(req.body.order_id);
  const score = Number(req.body.score);
  if (!Number.isInteger(score) || score < 1 || score > 5) return res.status(400).json({ message: 'Nilai ulasan harus 1 sampai 5.' });
  const [orders] = await pool.execute(
    "SELECT order_id, courier_id FROM orders WHERE order_id = ? AND customer_id = ? AND order_status IN ('DELIVERED', 'COMPLETED')",
    [orderId, req.user.id]
  );
  if (!orders[0]) return res.status(404).json({ message: 'Pesanan selesai tidak ditemukan.' });
  await pool.execute(
    'INSERT INTO ratings (order_id, customer_id, courier_id, score, review) VALUES (?, ?, ?, ?, ?)',
    [orderId, req.user.id, orders[0].courier_id, score, String(req.body.comment || '').trim()]
  );
  return res.status(201).json({ message: 'Terima kasih atas ulasan Anda.' });
}));

app.get('/api/orders/:id/messages', requireAuth, asyncRoute(async (req, res) => {
  const orderId = Number(req.params.id);
  if (!Number.isInteger(orderId) || orderId < 1) {
    return res.status(400).json({ message: 'ID pesanan tidak valid.' });
  }

  let scope = '';
  const params = [orderId];
  if (req.user.role === 'customer') {
    scope = 'AND o.customer_id = ?';
    params.push(req.user.id);
  } else if (req.user.role === 'courier') {
    scope = 'AND o.courier_id = (SELECT courier_id FROM couriers WHERE user_id = ?)';
    params.push(req.user.id);
  }

  const [orders] = await pool.execute(
    `SELECT o.order_id, CONCAT('CG-', LPAD(o.order_id, 6, '0')) AS order_code,
      LOWER(o.order_status) AS order_status,
      c.full_name AS customer_name,
      crUser.full_name AS courier_name
     FROM orders o
     JOIN users c ON c.user_id = o.customer_id
     LEFT JOIN couriers cr ON cr.courier_id = o.courier_id
     LEFT JOIN users crUser ON crUser.user_id = cr.user_id
     WHERE o.order_id = ? ${scope}`,
    params
  );

  if (!orders[0]) {
    return res.status(404).json({ message: 'Pesanan tidak ditemukan atau Anda tidak memiliki akses ke obrolan ini.' });
  }

  const [messages] = await pool.execute(
    `SELECT m.message_id AS id, m.order_id, m.sender_id, m.message_text, m.created_at,
      u.full_name AS sender_name, LOWER(u.role) AS sender_role
     FROM order_messages m
     JOIN users u ON u.user_id = m.sender_id
     WHERE m.order_id = ?
     ORDER BY m.created_at ASC, m.message_id ASC`,
    [orderId]
  );

  return res.json({
    order: orders[0],
    messages
  });
}));

app.post('/api/orders/:id/messages', requireAuth, asyncRoute(async (req, res) => {
  const orderId = Number(req.params.id);
  const messageText = String(req.body.message_text || req.body.message || '').trim();
  if (!Number.isInteger(orderId) || orderId < 1) {
    return res.status(400).json({ message: 'ID pesanan tidak valid.' });
  }
  if (!messageText || messageText.length > 1000) {
    return res.status(400).json({ message: 'Pesan wajib diisi (maksimal 1000 karakter).' });
  }

  let scope = '';
  const params = [orderId];
  if (req.user.role === 'customer') {
    scope = 'AND o.customer_id = ?';
    params.push(req.user.id);
  } else if (req.user.role === 'courier') {
    scope = 'AND o.courier_id = (SELECT courier_id FROM couriers WHERE user_id = ?)';
    params.push(req.user.id);
  }

  const [orders] = await pool.execute(
    `SELECT o.order_id, o.order_status FROM orders o WHERE o.order_id = ? ${scope}`,
    params
  );
  if (!orders[0]) {
    return res.status(404).json({ message: 'Pesanan tidak ditemukan atau Anda tidak memiliki akses ke obrolan ini.' });
  }
  if (String(orders[0].order_status).toUpperCase() === 'CANCELLED') {
    return res.status(409).json({ message: 'Tidak dapat mengirim pesan pada pesanan yang sudah dibatalkan.' });
  }

  const [result] = await pool.execute(
    'INSERT INTO order_messages (order_id, sender_id, message_text) VALUES (?, ?, ?)',
    [orderId, req.user.id, messageText]
  );

  const [rows] = await pool.execute(
    `SELECT m.message_id AS id, m.order_id, m.sender_id, m.message_text, m.created_at,
      u.full_name AS sender_name, LOWER(u.role) AS sender_role
     FROM order_messages m
     JOIN users u ON u.user_id = m.sender_id
     WHERE m.message_id = ?`,
    [result.insertId]
  );

  return res.status(201).json({ message: rows[0] });
}));

const frontendDist = path.resolve(__dirname, '../../frontend/dist');
app.use('/api', (req, res) => res.status(404).json({ message: 'Endpoint tidak ditemukan.' }));
app.use(express.static(frontendDist));
app.get(/^\/(?!api(?:\/|$)).*/, (req, res, next) => {
  res.sendFile(path.join(frontendDist, 'index.html'), (error) => {
    if (error) next(error);
  });
});
app.use((error, req, res, next) => {
  console.error(error);
  if (error instanceof multer.MulterError) {
    const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    return res.status(status).json({ message: status === 413 ? 'Ukuran file gambar maksimal 5 MB.' : 'File gambar tidak valid.' });
  }
  if (
    error.message === 'Bukti pembayaran harus berupa gambar JPG atau PNG.' ||
    error.message === 'Bukti pengantaran harus berupa gambar JPG atau PNG.'
  ) {
    return res.status(400).json({ message: error.message });
  }
  if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'Data sudah terdaftar.' });
  return res.status(500).json({ message: 'Terjadi kesalahan pada server.' });
});

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET wajib diatur di backend/.env sebelum server dijalankan.');
  process.exit(1);
}

migrateDatabase()
  .then(() => app.listen(port, () => {
    console.log(`CampusGo API berjalan di http://localhost:${port} (pusat kampus ${campus.lat},${campus.lng}).`);
  }))
  .catch((error) => {
    console.error('Migrasi database CampusGo gagal:', error);
    process.exit(1);
  });