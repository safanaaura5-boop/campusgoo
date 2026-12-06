import { useEffect, useMemo, useRef, useState } from 'react';
import { LocateFixed, MapPin, Route, Search } from 'lucide-react';
import { apiRequest } from '../api.js';
import { CAMPUS_CENTER } from '../data/campus.js';
import MapViewer from './MapViewer.jsx';

const radiusOptions = [1, 3, 5];
const entityLabels = { courier: 'Kurir', partner: 'Mitra' };

function formatDistance(meters) {
  const formattedMeters = `${Number(meters).toLocaleString('id-ID', { maximumFractionDigits: 1 })} m`;
  if (meters < 1000) return formattedMeters;
  return `${(meters / 1000).toLocaleString('id-ID', { maximumFractionDigits: 3 })} km (${formattedMeters})`;
}

function coordinatesFromUser(user) {
  if (user.location_lat == null || user.location_lng == null) return CAMPUS_CENTER;
  const lat = Number(user.location_lat);
  const lng = Number(user.location_lng);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : CAMPUS_CENTER;
}

export default function SpatialRouteExplorer({ user, zones: suppliedZones, routes: suppliedRoutes, extraLocations = [] }) {
  const origin = useMemo(() => coordinatesFromUser(user), [user.location_lat, user.location_lng]);
  const hasSavedLocation = user.location_lat != null && user.location_lng != null;
  const isCourier = user?.role === 'courier';
  const [radiusKm, setRadiusKm] = useState(3);
  const [nearby, setNearby] = useState([]);
  const [nearbyLoading, setNearbyLoading] = useState(true);
  const [nearbyError, setNearbyError] = useState('');
  const [nearbyRequest, setNearbyRequest] = useState(0);
  const [zonesError, setZonesError] = useState('');
  const [zones, setZones] = useState(suppliedZones || null);
  const [destination, setDestination] = useState(null);
  const [measurement, setMeasurement] = useState(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState('');
  const routeRequestId = useRef(0);

  useEffect(() => () => { routeRequestId.current += 1; }, []);

  useEffect(() => {
    setZones(suppliedZones || null);
  }, [suppliedZones]);

  useEffect(() => {
    if (suppliedZones) return undefined;
    let active = true;
    apiRequest('/spatial/zones')
      .then(({ zones: result }) => { if (active) setZones(result); })
      .catch((requestError) => { if (active) setZonesError(requestError.message); });
    return () => { active = false; };
  }, [suppliedZones]);

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({
      lat: String(origin.lat),
      lng: String(origin.lng),
      radius_km: String(radiusKm)
    });
    setNearbyLoading(true);
    setNearbyError('');
    apiRequest(`/spatial/nearby?${query}`)
      .then(({ results }) => {
        if (!active) return;
        const filtered = isCourier
          ? results.filter((item) => item.entity_type === 'partner')
          : results;
        const uniqueByName = [];
        const seenNames = new Set();
        for (const item of filtered) {
          const key = `${item.user_id ?? ''}::${String(item.name || '').trim().toLowerCase()}`;
          if (seenNames.has(key)) continue;
          seenNames.add(key);
          uniqueByName.push(item);
        }
        setNearby(uniqueByName);
      })
      .catch((requestError) => { if (active) setNearbyError(requestError.message); })
      .finally(() => { if (active) setNearbyLoading(false); });
    return () => { active = false; };
  }, [origin.lat, origin.lng, radiusKm, nearbyRequest, isCourier]);

  const loadRoute = async (target) => {
    const requestId = routeRequestId.current + 1;
    routeRequestId.current = requestId;
    setDestination(target);
    setMeasurement(null);
    setRouteError('');
    setRouteLoading(true);
    const query = new URLSearchParams({
      from_lat: String(origin.lat),
      from_lng: String(origin.lng),
      to_lat: String(target.lat),
      to_lng: String(target.lng)
    });
    try {
      const result = await apiRequest(`/spatial/distance?${query}`);
      if (routeRequestId.current === requestId) setMeasurement(result);
    } catch (requestError) {
      if (routeRequestId.current === requestId) setRouteError(requestError.message);
    } finally {
      if (routeRequestId.current === requestId) setRouteLoading(false);
    }
  };

  const nearbyMarkers = useMemo(() => nearby.map((item) => ({
    courier_id: `nearby-${item.entity_type}-${item.id}`,
    full_name: `${item.name} · ${entityLabels[item.entity_type] || item.entity_type}`,
    current_location: { lat: Number(item.location_lat), lng: Number(item.location_lng) },
    marker_type: item.entity_type
  })), [nearby]);
  const combinedRoutes = useMemo(() => {
    const features = [...(suppliedRoutes?.features || [])];
    if (measurement?.route) features.push(measurement.route);
    return { type: 'FeatureCollection', features };
  }, [suppliedRoutes, measurement]);
  const markers = [...nearbyMarkers, ...extraLocations];

  const selectNearby = (item) => loadRoute({
    lat: Number(item.location_lat),
    lng: Number(item.location_lng),
    label: item.name,
    id: item.id,
    entityType: item.entity_type
  });

  const selectMapPoint = (point) => loadRoute({ ...point, label: 'Titik pilihan pada peta' });

  return (
    <section className="panel spatial-explorer">
      <div className="section-heading">
        <span className="section-icon"><Route size={20} /></span>
        <div>
          <h2>Jelajahi lokasi & rute</h2>
          <p>{isCourier ? 'Menghitung jarak rute menuju lokasi mitra di sekitar Anda.' : 'Peta dimulai dari titik tersimpan akun Anda; jarak rute dihitung oleh database.'}</p>
        </div>
      </div>
      {!hasSavedLocation && <div className="notice error" role="status">Koordinat akun belum tersedia. Peta sementara memakai titik pusat kampus.</div>}
      {zonesError && <div className="notice error" role="alert">Zona kampus tidak dapat dimuat: {zonesError}</div>}
      <div className="nearby-toolbar">
        <span className="nearby-origin"><LocateFixed size={14} /> Titik awal · {origin.lat.toFixed(6)}, {origin.lng.toFixed(6)}</span>
        <div className="radius-picker" role="group" aria-label="Radius tujuan sekitar">
          {radiusOptions.map((radius) => (
            <button key={radius} className={radiusKm === radius ? 'active' : ''} type="button" aria-pressed={radiusKm === radius} onClick={() => setRadiusKm(radius)}>
              {radius} km
            </button>
          ))}
        </div>
      </div>
      {nearbyError && <div className="notice error" role="alert">{nearbyError}</div>}
      {nearbyError && <button className="button-secondary compact" type="button" onClick={() => setNearbyRequest((request) => request + 1)}>Coba lagi memuat tujuan</button>}
      <MapViewer
        center={origin}
        pickup={origin}
        destination={destination || undefined}
        couriers={markers}
        zones={zones}
        routes={combinedRoutes}
        pointMode="destination"
        onMapClick={selectMapPoint}
        className="route-explorer-map"
      />
      <div className="spatial-explorer-content">
        <div className="spatial-destination-list">
          <div className="subsection-title">
            <h3><Search size={15} /> {isCourier ? 'Mitra di sekitar Anda' : 'Tujuan di sekitar Anda'}</h3>
            <span>{nearbyLoading ? 'Memuat…' : `${nearby.length} titik · radius ${radiusKm} km`}</span>
          </div>
          {nearbyLoading
            ? <div className="empty-note spatial-loading" role="status">Mencari titik dengan jarak spasial dari database…</div>
            : nearby.length
              ? <div className="nearby-results">{nearby.map((item) => (
                <button
                  type="button"
                  className={`nearby-result nearby-result-button ${destination?.entityType === item.entity_type && destination?.id === item.id ? 'selected' : ''}`}
                  key={`${item.entity_type}-${item.id}`}
                  onClick={() => selectNearby(item)}
                >
                  <span className="nearby-result-type">{entityLabels[item.entity_type] || item.entity_type}</span>
                  <strong>{item.name}</strong>
                  <span>{item.availability === 'available' ? 'Tersedia' : item.availability === 'busy' ? 'Sedang bertugas' : item.availability}</span>
                  <b>{formatDistance(item.distance_meters)}</b>
                </button>
              ))}</div>
              : !nearbyError && <div className="empty-note spatial-empty" role="status">
                <MapPin size={20} /><strong>Belum ada {isCourier ? 'mitra' : 'tujuan'} dalam radius {radiusKm} km.</strong><span>Ubah radius pencarian atau pilih titik tujuan langsung di peta.</span>
              </div>}
        </div>
        <div className="spatial-route-result" aria-live="polite">
          <h3><Route size={15} /> Rute yang dipilih</h3>
          {!destination && <p>Klik peta atau pilih salah satu hasil untuk melihat rute.</p>}
          {destination && <p><strong>{destination.label}</strong><br />Dari lokasi akun ke tujuan.</p>}
          {routeLoading && <div className="zone-membership pending" role="status">Menghitung rute dan jarak…</div>}
          {routeError && <div className="notice error" role="alert">{routeError}</div>}
          {measurement && <div className="database-distance">
            <span>Jarak rute dari database</span>
            <strong>{formatDistance(measurement.distance_meters)}</strong>
            <small>±{Math.max(1, Math.ceil(Number(measurement.duration_seconds || 0) / 60))} menit · Rute GeoJSON LINESTRING · SRID 4326</small>
          </div>}
        </div>
      </div>
    </section>
  );
}