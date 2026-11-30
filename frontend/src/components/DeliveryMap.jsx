import { useEffect, useMemo, useState } from 'react';
import { DirectionsRenderer, GoogleMap, Marker, useJsApiLoader } from '@react-google-maps/api';
import { MapPin, TriangleAlert } from 'lucide-react';

const campusCenter = { lat: -6.914744, lng: 107.60981 };
const mapContainerStyle = { width: '100%', height: '100%' };
const mapOptions = {
  disableDefaultUI: true,
  zoomControl: true,
  clickableIcons: false,
  styles: [
    { featureType: 'poi', elementType: 'labels', stylers: [{ visibility: 'off' }] },
    { featureType: 'transit', stylers: [{ visibility: 'off' }] }
  ]
};

function MapNotice({ icon: Icon, title, detail }) {
  return (
    <div className="map-notice">
      <span className="map-notice-icon"><Icon size={22} /></span>
      <strong>{title}</strong>
      <span>{detail}</span>
    </div>
  );
}

export default function DeliveryMap({ order, pickup, dropoff, pointMode, onPointSelect }) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  if (!apiKey) {
    return <MapNotice icon={MapPin} title="Peta belum diaktifkan" detail="Tambahkan VITE_GOOGLE_MAPS_API_KEY di frontend/.env untuk menampilkan Google Maps." />;
  }
  return <LoadedDeliveryMap apiKey={apiKey} order={order} pickup={pickup} dropoff={dropoff} pointMode={pointMode} onPointSelect={onPointSelect} />;
}

function LoadedDeliveryMap({ apiKey, order, pickup, dropoff, pointMode, onPointSelect }) {
  const { isLoaded, loadError } = useJsApiLoader({
    id: 'campusgo-map',
    googleMapsApiKey: apiKey
  });
  const [directions, setDirections] = useState(null);
  const locations = useMemo(() => {
    if (order) {
      return {
        pickup: { lat: Number(order.pickup_lat), lng: Number(order.pickup_lng) },
        dropoff: { lat: Number(order.dropoff_lat), lng: Number(order.dropoff_lng) }
      };
    }
    return { pickup, dropoff };
  }, [order, pickup, dropoff]);

  useEffect(() => {
    setDirections(null);
    if (!isLoaded || !locations.pickup || !locations.dropoff) return undefined;
    const service = new window.google.maps.DirectionsService();
    service.route({
      origin: locations.pickup,
      destination: locations.dropoff,
      travelMode: window.google.maps.TravelMode.DRIVING
    }).then((result) => setDirections(result)).catch(() => setDirections(null));
    return undefined;
  }, [isLoaded, locations]);

  if (loadError) {
    return <MapNotice icon={TriangleAlert} title="Peta tidak dapat dimuat" detail="Periksa API key dan izin Google Maps JavaScript API." />;
  }
  if (!isLoaded) return <div className="map-loading">Menyiapkan peta…</div>;

  return (
    <GoogleMap
      mapContainerStyle={mapContainerStyle}
      center={locations.pickup || campusCenter}
      zoom={14}
      options={mapOptions}
      onClick={(event) => {
        if (pointMode && event.latLng) onPointSelect?.({ lat: event.latLng.lat(), lng: event.latLng.lng() });
      }}
    >
      {locations.pickup && <Marker position={locations.pickup} label="A" />}
      {locations.dropoff && <Marker position={locations.dropoff} label="B" />}
      {directions && <DirectionsOverlay directions={directions} />}
    </GoogleMap>
  );
}

function DirectionsOverlay({ directions }) {
  return <DirectionsRenderer directions={directions} options={{ suppressMarkers: true, polylineOptions: { strokeColor: '#f47721', strokeWeight: 5 } }} />;
}
