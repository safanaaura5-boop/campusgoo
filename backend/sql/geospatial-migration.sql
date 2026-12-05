-- Run once after auth-profile-migration.sql, with the existing CampusGo database selected.

UPDATE users
SET location_point = ST_GeomFromText(
  'POINT(107.60981 -6.914744)', 4326, 'axis-order=long-lat'
)
WHERE location_point IS NULL;

UPDATE couriers c
JOIN users u ON u.id = c.user_id
SET c.current_location = COALESCE(
  c.current_location,
  u.location_point,
  ST_GeomFromText('POINT(107.60981 -6.914744)', 4326, 'axis-order=long-lat')
);

UPDATE partner_services ps
JOIN users u ON u.id = ps.user_id
SET ps.service_location = COALESCE(
  ps.service_location,
  u.location_point,
  ST_GeomFromText('POINT(107.60981 -6.914744)', 4326, 'axis-order=long-lat')
);

UPDATE delivery_routes r
JOIN orders o ON o.id = r.order_id
SET r.route_path = ST_GeomFromText(
  CONCAT(
    'LINESTRING(',
    ST_Longitude(o.pickup_point), ' ', ST_Latitude(o.pickup_point), ', ',
    ST_Longitude(o.dropoff_point), ' ', ST_Latitude(o.dropoff_point),
    ')'
  ),
  4326,
  'axis-order=long-lat'
)
WHERE r.route_path IS NULL;

ALTER TABLE users
  MODIFY location_point POINT NOT NULL SRID 4326,
  ADD SPATIAL INDEX idx_users_location (location_point);

ALTER TABLE couriers
  MODIFY current_location POINT NOT NULL SRID 4326,
  ADD SPATIAL INDEX idx_couriers_location (current_location);

ALTER TABLE partner_services
  MODIFY service_location POINT NOT NULL SRID 4326,
  ADD SPATIAL INDEX idx_partner_services_location (service_location);

ALTER TABLE delivery_routes
  MODIFY route_path LINESTRING NOT NULL SRID 4326,
  ADD SPATIAL INDEX idx_delivery_routes_path (route_path);

CREATE TABLE IF NOT EXISTS campus_zones (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  zone_name VARCHAR(120) NOT NULL,
  description VARCHAR(500) NOT NULL DEFAULT '',
  boundary POLYGON NOT NULL SRID 4326,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  SPATIAL INDEX idx_campus_zones_boundary (boundary)
) ENGINE=InnoDB;

INSERT INTO campus_zones (id, zone_name, description, boundary, is_active)
SELECT 1, 'Zona Kampus Utama', 'Batas area layanan dan pemeriksaan lokasi kampus.',
  ST_GeomFromText(
    'POLYGON((107.603 -6.921, 107.618 -6.921, 107.618 -6.906, 107.603 -6.906, 107.603 -6.921))',
    4326, 'axis-order=long-lat'
  ), TRUE
WHERE NOT EXISTS (SELECT 1 FROM campus_zones WHERE id = 1);
