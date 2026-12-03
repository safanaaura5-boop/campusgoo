import { useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { MapPin, WifiOff } from 'lucide-react';
import { CAMPUS_CENTER } from '../data/mockDatabase.js';
import 'leaflet/dist/leaflet.css';

const campusBounds = L.latLngBounds(
  [CAMPUS_CENTER.lat - 0.012, CAMPUS_CENTER.lng - 0.012],
  [CAMPUS_CENTER.lat + 0.012, CAMPUS_CENTER.lng + 0.012]
);

function pinIcon(type, label, vehicleType) {
  const colors = { pickup: '#db8a13', destination: '#25835a', courier: '#f47721' };
  const glyph = type === 'courier' ? vehicleType === 'MOTORCYCLE' ? '🛵' : '🚲' : type === 'pickup' ? 'A' : 'B';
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

function MapViewport({ points }) {
  const map = useMap();
  const pointKey = points.map((point) => `${point.lat},${point.lng}`).join(';');

  useEffect(() => {
    map.invalidateSize();
    const bounds = points.length ? L.latLngBounds(points.map((point) => [point.lat, point.lng])) : campusBounds;
    map.fitBounds(bounds.pad(points.length > 1 ? 0.24 : 0.5), { maxZoom: 16, animate: false });
  }, [map, pointKey]);

  return null;
}

export default function MapViewer({
  pickup,
  destination,
  routeGeometry = [],
  couriers = [],
  pointMode,
  onMapClick,
  className = ''
}) {
  const [tileUnavailable, setTileUnavailable] = useState(!navigator.onLine);
  const points = useMemo(() => [
    pickup,
    destination,
    ...routeGeometry.map(([lat, lng]) => ({ lat, lng })),
    ...couriers.map((courier) => courier.current_location)
  ].filter(Boolean), [pickup, destination, routeGeometry, couriers]);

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
        center={[CAMPUS_CENTER.lat, CAMPUS_CENTER.lng]}
        zoom={15}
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
        <MapViewport points={points} />
        {pickup && <Marker position={[pickup.lat, pickup.lng]} icon={pinIcon('pickup')}><Popup>Titik penjemputan</Popup></Marker>}
        {destination && <Marker position={[destination.lat, destination.lng]} icon={pinIcon('destination')}><Popup>Titik tujuan</Popup></Marker>}
        {routeGeometry.length > 1 && <Polyline positions={routeGeometry} pathOptions={{ color: '#f47721', weight: 5, opacity: 0.9, dashArray: '9 7' }} />}
        {couriers.map((courier) => (
          <Marker key={courier.courier_id} position={[courier.current_location.lat, courier.current_location.lng]} icon={pinIcon('courier', '', courier.vehicle_type)}>
            <Popup>{courier.full_name} · {courier.vehicle_type === 'BICYCLE' ? 'Sepeda' : 'Sepeda motor'}</Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}
