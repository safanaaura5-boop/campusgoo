CREATE DATABASE IF NOT EXISTS campusgo
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
USE campusgo;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  phone VARCHAR(30) NOT NULL DEFAULT '',
  role ENUM('customer', 'courier', 'admin') NOT NULL DEFAULT 'customer',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS couriers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  is_available BOOLEAN NOT NULL DEFAULT FALSE,
  rating DECIMAL(3,2) NOT NULL DEFAULT 5.00,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_couriers_user (user_id),
  CONSTRAINT fk_couriers_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS orders (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_code VARCHAR(24) NOT NULL,
  customer_id BIGINT UNSIGNED NOT NULL,
  courier_id BIGINT UNSIGNED NULL,
  pickup_address VARCHAR(255) NOT NULL,
  dropoff_address VARCHAR(255) NOT NULL,
  item_description VARCHAR(255) NOT NULL,
  pickup_point POINT NOT NULL SRID 4326,
  dropoff_point POINT NOT NULL SRID 4326,
  status ENUM('pending', 'picked_up', 'in_transit', 'delivered', 'cancelled') NOT NULL DEFAULT 'pending',
  total_price DECIMAL(12,2) NOT NULL DEFAULT 10000.00,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_orders_code (order_code),
  KEY idx_orders_customer (customer_id),
  KEY idx_orders_courier (courier_id),
  SPATIAL INDEX idx_orders_pickup (pickup_point),
  SPATIAL INDEX idx_orders_dropoff (dropoff_point),
  CONSTRAINT fk_orders_customer FOREIGN KEY (customer_id) REFERENCES users (id),
  CONSTRAINT fk_orders_courier FOREIGN KEY (courier_id) REFERENCES couriers (id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS delivery_routes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id BIGINT UNSIGNED NOT NULL,
  route_path LINESTRING NULL SRID 4326,
  distance_meters INT UNSIGNED NULL,
  duration_seconds INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_delivery_routes_order (order_id),
  CONSTRAINT fk_delivery_routes_order FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS payments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id BIGINT UNSIGNED NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  method ENUM('cash', 'transfer', 'ewallet') NOT NULL DEFAULT 'cash',
  status ENUM('pending', 'paid', 'failed', 'refunded') NOT NULL DEFAULT 'pending',
  paid_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_payments_order (order_id),
  CONSTRAINT fk_payments_order FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ratings (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id BIGINT UNSIGNED NOT NULL,
  customer_id BIGINT UNSIGNED NOT NULL,
  courier_id BIGINT UNSIGNED NULL,
  score TINYINT UNSIGNED NOT NULL,
  comment VARCHAR(500) NOT NULL DEFAULT '',
  is_visible BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ratings_order (order_id),
  CONSTRAINT chk_ratings_score CHECK (score BETWEEN 1 AND 5),
  CONSTRAINT fk_ratings_order FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE,
  CONSTRAINT fk_ratings_customer FOREIGN KEY (customer_id) REFERENCES users (id),
  CONSTRAINT fk_ratings_courier FOREIGN KEY (courier_id) REFERENCES couriers (id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- Demo account password for all three users: password
-- Change these credentials before using the app beyond local development.
INSERT IGNORE INTO users (id, name, email, password_hash, phone, role) VALUES
  (1, 'Admin CampusGo', 'admin@campusgo.test', '$2a$10$lihVyoanRgxqdEjfjpbkSuv5MSAfP9zW7uMLf08K9Oj54tZzceclK', '081200000001', 'admin'),
  (2, 'Nadia Putri', 'customer@campusgo.test', '$2a$10$lihVyoanRgxqdEjfjpbkSuv5MSAfP9zW7uMLf08K9Oj54tZzceclK', '081200000002', 'customer'),
  (3, 'Raka Pratama', 'courier@campusgo.test', '$2a$10$lihVyoanRgxqdEjfjpbkSuv5MSAfP9zW7uMLf08K9Oj54tZzceclK', '081200000003', 'courier');

INSERT IGNORE INTO couriers (id, user_id, is_available, rating) VALUES (1, 3, TRUE, 4.90);

INSERT IGNORE INTO orders
  (id, order_code, customer_id, courier_id, pickup_address, dropoff_address, item_description, pickup_point, dropoff_point, status, total_price)
VALUES
  (1, 'CG-240001', 2, 1, 'Gerbang Utama Kampus', 'Kantin Fakultas Teknik', 'Paket dokumen', ST_GeomFromText('POINT(107.60981 -6.914744)', 4326, 'axis-order=long-lat'), ST_GeomFromText('POINT(107.6121 -6.9118)', 4326, 'axis-order=long-lat'), 'in_transit', 10000.00),
  (2, 'CG-240002', 2, NULL, 'Perpustakaan Kampus', 'Kos Melati, Jalan Dipatiukur', 'Paket makanan', ST_GeomFromText('POINT(107.6105 -6.9132)', 4326, 'axis-order=long-lat'), ST_GeomFromText('POINT(107.6142 -6.9094)', 4326, 'axis-order=long-lat'), 'pending', 10000.00),
  (3, 'CG-240003', 2, 1, 'Koperasi Mahasiswa', 'Gedung Kuliah A', 'Alat tulis', ST_GeomFromText('POINT(107.611 -6.9128)', 4326, 'axis-order=long-lat'), ST_GeomFromText('POINT(107.6089 -6.9152)', 4326, 'axis-order=long-lat'), 'delivered', 10000.00);

INSERT IGNORE INTO delivery_routes (order_id, route_path, distance_meters, duration_seconds) VALUES
  (1, ST_GeomFromText('LINESTRING(107.60981 -6.914744, 107.6108 -6.9135, 107.6121 -6.9118)', 4326, 'axis-order=long-lat'), 520, 360),
  (3, ST_GeomFromText('LINESTRING(107.611 -6.9128, 107.6098 -6.914, 107.6089 -6.9152)', 4326, 'axis-order=long-lat'), 410, 290);

INSERT IGNORE INTO payments (order_id, amount, method, status, paid_at) VALUES
  (1, 10000.00, 'ewallet', 'paid', CURRENT_TIMESTAMP),
  (2, 10000.00, 'cash', 'pending', NULL),
  (3, 10000.00, 'transfer', 'paid', CURRENT_TIMESTAMP);

INSERT IGNORE INTO ratings (order_id, customer_id, courier_id, score, comment) VALUES
  (3, 2, 1, 5, 'Kurir ramah dan paket sampai dengan cepat.');
