import { useEffect, useState } from 'react';
import { LocateFixed, MapPin, Save } from 'lucide-react';
import MapViewer from '../components/MapViewer.jsx';
import SpatialRouteExplorer from '../components/SpatialRouteExplorer.jsx';
import { apiRequest } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';

const asCoordinate = (value) => value === null || value === undefined ? null : Number(value);

export default function ProfilePage() {
  const { user, updateUser } = useAuth();
  const [form, setForm] = useState({ name: user.name || '', email: user.email || '', phone: user.phone || '' });
  const [location, setLocation] = useState(user.location_lat == null || user.location_lng == null
    ? null
    : { lat: asCoordinate(user.location_lat), lng: asCoordinate(user.location_lng) });
  const [zones, setZones] = useState(null);
  const [zoneCheck, setZoneCheck] = useState(null);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setForm({ name: user.name || '', email: user.email || '', phone: user.phone || '' });
    setLocation(user.location_lat == null || user.location_lng == null
      ? null
      : { lat: asCoordinate(user.location_lat), lng: asCoordinate(user.location_lng) });
  }, [user]);

  useEffect(() => {
    let active = true;
    apiRequest('/spatial/zones')
      .then(({ zones: result }) => { if (active) setZones(result); })
      .catch((requestError) => { if (active) setZoneCheck({ error: requestError.message }); });
    return () => { active = false; };
  }, []);

  const zoneId = zones?.features?.[0]?.properties?.id;
  useEffect(() => {
    if (!location || !zoneId) return undefined;
    let active = true;
    setZoneCheck({ loading: true });
    apiRequest(`/spatial/zones/${zoneId}/contains?lat=${location.lat}&lng=${location.lng}`)
      .then((result) => { if (active) setZoneCheck(result); })
      .catch((requestError) => { if (active) setZoneCheck({ error: requestError.message }); });
    return () => { active = false; };
  }, [location, zoneId]);

  const updateField = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  const useGps = () => {
    setError('');
    if (!navigator.geolocation) {
      setError('Browser ini tidak mendukung akses GPS.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocation({ lat: coords.latitude, lng: coords.longitude });
        setLocating(false);
      },
      (geoError) => {
        const reason = geoError.code === geoError.PERMISSION_DENIED
          ? 'Izin lokasi ditolak. Izinkan akses lokasi di pengaturan browser atau pilih titik langsung pada peta.'
          : geoError.code === geoError.TIMEOUT
            ? 'Permintaan lokasi melewati batas waktu. Coba lagi atau pilih titik langsung pada peta.'
            : `Lokasi tidak dapat diambil: ${geoError.message}`;
        setError(reason);
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const payload = {
        ...form,
        ...(location ? { location_lat: location.lat, location_lng: location.lng } : {})
      };
      const result = await apiRequest('/profile/me', { method: 'PATCH', body: JSON.stringify(payload) });
      updateUser(result.user);
      setMessage('Profil dan titik lokasi berhasil disimpan.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-stack">
      <div className="page-title-row"><div><span className="eyebrow">Area pribadi</span><h1>Profil & lokasi saya</h1><p>Perbarui data yang hanya terikat pada akun Anda.</p></div></div>
      <section className="panel account-page-grid">
        <form className="booking-form" onSubmit={save}>
          <div className="section-heading"><span className="section-icon"><MapPin size={20} /></span><div><h2>Data diri</h2><p>ID akun: {user.id} · {user.role}</p></div></div>
          {message && <div className="notice" role="status">{message}</div>}
          {error && <div className="notice error" role="alert">{error}</div>}
          <label className="field-label">Nama lengkap<input name="name" value={form.name} onChange={updateField} required maxLength={120} /></label>
          <label className="field-label">Email<input name="email" type="email" value={form.email} onChange={updateField} required maxLength={190} /></label>
          <label className="field-label">Nomor telepon<input name="phone" value={form.phone} onChange={updateField} maxLength={30} /></label>
          <div className="location-coordinate">
            <span>{location ? `${location.lat.toFixed(6)}, ${location.lng.toFixed(6)}` : 'Belum memilih titik lokasi'}</span>
            <button className="button-secondary compact" type="button" onClick={useGps} disabled={locating}><LocateFixed size={15} />{locating ? 'Mencari lokasi…' : 'Gunakan GPS'}</button>
          </div>
          {zoneCheck?.loading && <div className="zone-membership pending" role="status">Memeriksa titik lokasi di dalam zona kampus…</div>}
          {zoneCheck?.contains !== undefined && <div className={`zone-membership ${zoneCheck.contains ? 'inside' : 'outside'}`} role="status">
            {zoneCheck.contains ? 'Titik berada di dalam' : 'Titik berada di luar'} {zoneCheck.zone.zone_name} · diperiksa dengan MySQL ST_Contains.
          </div>}
          {zoneCheck?.error && <div className="notice error" role="alert">Status zona tidak dapat diperiksa: {zoneCheck.error}</div>}
          <button type="submit" className="button-primary" disabled={busy}><Save size={16} />{busy ? 'Menyimpan…' : 'Simpan profil & lokasi'}</button>
        </form>
        <div>
          <div className="section-heading"><span className="section-icon"><MapPin size={20} /></span><div><h2>Titik lokasi saya</h2><p>Klik peta untuk memilih atau memindahkan penanda.</p></div></div>
          <MapViewer center={location || undefined} pickup={location || undefined} zones={zones} pointMode="pickup" onMapClick={setLocation} className="profile-map" />
          <p className="muted map-hint">Titik ini disimpan pada profil Anda, bukan ke profil pengguna lain.</p>
        </div>
      </section>
      <SpatialRouteExplorer user={user} zones={zones} />
    </div>
  );
}
