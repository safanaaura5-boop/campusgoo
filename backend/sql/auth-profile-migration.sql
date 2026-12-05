-- Select the existing CampusGo database first, then run this migration once.

ALTER TABLE users
  ADD COLUMN location_point POINT NULL SRID 4326 AFTER phone;

ALTER TABLE couriers
  ADD COLUMN current_location POINT NULL SRID 4326 AFTER rating;

CREATE TABLE IF NOT EXISTS partner_services (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  service_name VARCHAR(120) NOT NULL,
  description VARCHAR(500) NOT NULL DEFAULT '',
  service_area VARCHAR(255) NOT NULL DEFAULT '',
  service_location POINT NULL SRID 4326,
  verification_status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_partner_services_user (user_id),
  CONSTRAINT fk_partner_services_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB;

INSERT IGNORE INTO partner_services (user_id, service_name, service_area)
SELECT user_id, 'Pengiriman lokal', 'Area kampus'
FROM couriers;
