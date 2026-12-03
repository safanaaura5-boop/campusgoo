import { haversineDistanceKm } from './geo.js';

export function findNearestAvailableCourier(couriers, pickupLocation, excludedIds = []) {
  return couriers
    .filter((courier) => courier.availability_status === 'AVAILABLE' && !excludedIds.includes(courier.courier_id))
    .map((courier) => ({
      ...courier,
      distance_to_pickup_km: haversineDistanceKm(courier.current_location, pickupLocation)
    }))
    .sort((a, b) => a.distance_to_pickup_km - b.distance_to_pickup_km)[0] || null;
}
