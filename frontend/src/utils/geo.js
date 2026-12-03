const EARTH_RADIUS_KM = 6371;

export function haversineDistanceKm(from, to) {
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const deltaLat = radians(to.lat - from.lat);
  const deltaLng = radians(to.lng - from.lng);
  const startLat = radians(from.lat);
  const endLat = radians(to.lat);
  const value = Math.sin(deltaLat / 2) ** 2
    + Math.cos(startLat) * Math.cos(endLat) * Math.sin(deltaLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(value));
}

export function estimateDurationMinutes(distanceKm, vehicleType = 'MOTORCYCLE') {
  const averageSpeedKmh = vehicleType === 'BICYCLE' ? 13 : 22;
  return Math.max(5, Math.ceil((distanceKm / averageSpeedKmh) * 60 + 4));
}

export function estimateDeliveryFee(distanceKm, vehicleType = 'MOTORCYCLE') {
  const vehicleSurcharge = vehicleType === 'BICYCLE' ? 1000 : 0;
  return Math.max(7000, 5000 + Math.ceil(distanceKm * 2.5) * 1000 + vehicleSurcharge);
}

export function generateRouteGeometry(start, end) {
  const distance = haversineDistanceKm(start, end);
  const midpoint = {
    lat: (start.lat + end.lat) / 2 + Math.min(distance * 0.045, 0.002),
    lng: (start.lng + end.lng) / 2 - Math.min(distance * 0.035, 0.0015)
  };
  return [
    [start.lat, start.lng],
    [midpoint.lat, midpoint.lng],
    [end.lat, end.lng]
  ];
}
