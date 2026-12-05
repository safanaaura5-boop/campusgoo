-- Run once against an existing CampusGo database after backing it up.
-- The canonical campusgo.sql already includes these changes.
ALTER TABLE `orders`
  MODIFY `order_status` enum(
    'PENDING',
    'ACCEPTED',
    'ASSIGNED',
    'PICKED_UP',
    'COMPLETED',
    'DELIVERED',
    'CANCELLED'
  ) DEFAULT 'PENDING',
  ADD COLUMN `partner_service_id` int DEFAULT NULL AFTER `courier_id`,
  ADD KEY `partner_service_id` (`partner_service_id`),
  ADD CONSTRAINT `orders_ibfk_3` FOREIGN KEY (`partner_service_id`)
    REFERENCES `partner_services` (`id`) ON DELETE SET NULL;
