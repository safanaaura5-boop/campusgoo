import { useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import { Circle, GeoJSON, MapContainer, Marker, Polyline, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { MapPin, WifiOff } from 'lucide-react';
import { CAMPUS_CENTER } from '../data/campus.js';
import 'leaflet/dist/leaflet.css';

const campusBounds = L.latLngBounds(
  [CAMPUS_CENTER.lat - 0.07, CAMPUS_CENTER.lng - 0.07],
  [CAMPUS_CENTER.lat + 0.07, CAMPUS_CENTER.lng + 0.07]
);
const zoneStyle = {
  color: '#b8740b',
  weight: 2,
  dashArray: '7 5',
  fillColor: '#ffc629',
  fillOpacity: 0.13
};
const routeStyle = {
  color: '#f47721',
  weight: 4,
  opacity: 0.78,
  dashArray: '8 6'
};
const radiusStyle = {
  color: '#3276b1',
  weight: 2,
  dashArray: '6 5',
  fillColor: '#4b9be0',
  fillOpacity: 0.08
};

function geoJsonPoints(...collections) {
  const points = [];
  const visit = (coordinates) => {
    if (!Array.isArray(coordinates)) return;
    if (typeof coordinates[0] === 'number' && typeof coordinates[1] === 'number') {
      points.push({ lat: coordinates[1], lng: coordinates[0] });
      return;
    }
    coordinates.forEach(visit);
  };
  collections.forEach((collection) => collection?.features?.forEach((feature) => visit(feature.geometry?.coordinates)));
  return points;
}

function bindFeaturePopup(feature, layer) {
  const name = feature.properties?.zone_name || feature.properties?.order_code || 'Geometri CampusGo';
  const details = feature.properties?.description || feature.properties?.order_status || '';
  const content = document.createElement('div');
  const title = document.createElement('strong');
  title.textContent = name;
  content.append(title);
  if (details) {
    content.append(document.createElement('br'), document.createTextNode(details));
  }
  layer.bindPopup(content);
}

function pinIcon(type, label, vehicleType) {
  const colors = { pickup: '#db8a13', destination: '#25835a', courier: '#f47721', partner: '#6f59a5' };
  const glyph = type === 'courier'
    ? vehicleType === 'MOTORCYCLE' ? '🛵' : vehicleType === 'BICYCLE' ? '🚲' : 'K'
    : type === 'partner' ? 'M' : type === 'pickup' ? 'A' : 'B';
  return L.divIcon({
    className: 'campus-map-marker-shell',
    html: `<span class="campus-map-marker marker-${type}" style="--marker-color:${colors[type] || '#f47721'}"><i>${glyph}</i></span>${label ? `<span class="campus-map-marker-label">${label}</span>` : ''}`,
    iconSize: [42, 48],
    iconAnchor: [21, 43],
    popupAnchor: [0, -40]
  });
}

function MapClickHandler({ onMapClick }) {
  useMapEvents({
    click(event) {
      onMapClick?.({ lat: event.latlng.lat, lng: event.latlng.lng });
    }
  });
  return null;
}

function MapViewport({ points, center, pickup, destination, radiusCenter, radiusMeters }) {
  const map = useMap();
  const pointKey = points.map((point) => `${point.lat},${point.lng}`).join(';');
  const routeKey = pickup && destination
    ? `${pickup.lat},${pickup.lng};${destination.lat},${destination.lng}`
    : '';

  useEffect(() => {
    map.invalidateSize();
    if (pickup && destination) {
      const bounds = L.latLngBounds([[pickup.lat, pickup.lng], [destination.lat, destination.lng]]);
      if (radiusCenter && radiusMeters > 0) {
        const latitudeDelta = radiusMeters / 111320;
        const longitudeDelta = radiusMeters / (111320 * Math.max(Math.cos(radiusCenter.lat * Math.PI / 180), 0.01));
        bounds.extend([
          [radiusCenter.lat - latitudeDelta, radiusCenter.lng - longitudeDelta],
          [radiusCenter.lat + latitudeDelta, radiusCenter.lng + longitudeDelta]
        ]);
      }
      map.fitBounds(bounds.pad(0.08), { maxZoom: 16, animate: false });
      return;
    }
    if (center) {
      map.setView([center.lat, center.lng], 16, { animate: false });
      return;
    }
    const bounds = points.length ? L.latLngBounds(points.map((point) => [point.lat, point.lng])) : campusBounds;
    map.fitBounds(bounds.pad(points.length > 1 ? 0.24 : 0.5), { maxZoom: 16, animate: false });
  }, [map, pointKey, routeKey, center?.lat, center?.lng, pickup?.lat, pickup?.lng, destination?.lat, destination?.lng, radiusCenter?.lat, radiusCenter?.lng, radiusMeters]);

  return null;
}

export default function MapViewer({
  pickup,
  destination,
  center,
  routeGeometry = [],
  couriers = [],
  zones,
  routes,
  radiusCenter,
  radiusMeters = 0,
  pointMode,
  onMapClick,
  className = ''
}) {
  const [tileUnavailable, setTileUnavailable] = useState(!navigator.onLine);
  const points = useMemo(() => [
    pickup,
    destination,
    ...routeGeometry.map(([lat, lng]) => ({ lat, lng })),
    ...couriers.map((courier) => courier.current_location),
    ...geoJsonPoints(zones, routes)
  ].filter(Boolean), [pickup, destination, routeGeometry, couriers, zones, routes]);

  useEffect(() => {
    const markOnline = () => setTileUnavailable(false);
    const markOffline = () => setTileUnavailable(true);
    window.addEventListener('online', markOnline);
    window.addEventListener('offline', markOffline);
    return () => {
      window.removeEventListener('online', markOnline);
      window.removeEventListener('offline', markOffline);
    };
  }, []);

  return (
    <div className={`map-viewer ${className}`}>
      {pointMode && <div className="map-instruction"><MapPin size={15} /> Klik peta untuk memilih titik {pointMode === 'pickup' ? 'penjemputan' : 'tujuan'}.</div>}
      {tileUnavailable && <div className="map-offline"><WifiOff size={15} /> Offline · peta tetap fokus di area kampus</div>}
      <MapContainer
        className="leaflet-map"
        center={[center?.lat ?? CAMPUS_CENTER.lat, center?.lng ?? CAMPUS_CENTER.lng]}
        zoom={16}
        minZoom={12}
        maxZoom={19}
        maxBounds={campusBounds.pad(1)}
        scrollWheelZoom
        preferCanvas
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          eventHandlers={{ tileerror: () => setTileUnavailable(true), tileload: () => setTileUnavailable(!navigator.onLine) }}
        />
        <MapClickHandler onMapClick={onMapClick} />
        <MapViewport points={points} center={center} pickup={pickup} destination={destination} radiusCenter={radiusCenter} radiusMeters={radiusMeters} />
        {zones?.features?.length > 0 && <GeoJSON data={zones} style={zoneStyle} onEachFeature={bindFeaturePopup} />}
        {routes?.features?.length > 0 && <GeoJSON data={routes} style={routeStyle} onEachFeature={bindFeaturePopup} />}
        {radiusCenter && radiusMeters > 0 && <Circle center={[radiusCenter.lat, radiusCenter.lng]} radius={radiusMeters} pathOptions={radiusStyle} />}
        {pickup && <Marker position={[pickup.lat, pickup.lng]} icon={pinIcon('pickup')}><Popup>Titik penjemputan</Popup></Marker>}
        {destination && <Marker position={[destination.lat, destination.lng]} icon={pinIcon('destination')}><Popup>Titik tujuan</Popup></Marker>}
        {routeGeometry.length > 1 && <Polyline positions={routeGeometry} pathOptions={{ color: '#f47721', weight: 5, opacity: 0.9, dashArray: '9 7' }} />}
        {couriers.map((courier) => (
          <Marker key={courier.courier_id} position={[courier.current_location.lat, courier.current_location.lng]} icon={pinIcon(courier.marker_type || 'courier', '', courier.vehicle_type)}>
            <Popup>{courier.full_name} · {courier.vehicle_type === 'BICYCLE' ? 'Sepeda' : 'Sepeda motor'}</Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}
