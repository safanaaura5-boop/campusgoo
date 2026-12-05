import { useEffect, useState } from 'react';
import { MapPin, Save, ShieldCheck } from 'lucide-react';
import MapViewer from '../components/MapViewer.jsx';
import SpatialRouteExplorer from '../components/SpatialRouteExplorer.jsx';
import { apiRequest } from '../api.js';
import { useAuth } from '../auth/AuthContext.jsx';

const mapLocation = (service) => service?.location_lat == null || service?.location_lng == null
  ? null
  : { lat: Number(service.location_lat), lng: Number(service.location_lng) };
const verificationLabels = { pending: 'Menunggu verifikasi', approved: 'Terverifikasi', rejected: 'Perlu diperbaiki' };

export default function PartnerServicesPage() {
  const { user } = useAuth();
  const [service, setService] = useState(null);
  const [zones, setZones] = useState(null);
  const [form, setForm] = useState({ service_name: '', description: '', service_area: '' });
  const [location, setLocation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([apiRequest('/partner/services/me'), apiRequest('/spatial/zones')])
      .then(([{ service: result }, { zones: zoneFeatures }]) => {
        if (!active) return;
        setService(result);
        setZones(zoneFeatures);
        setForm({ service_name: result.service_name || '', description: result.description || '', service_area: result.service_area || '' });
        setLocation(mapLocation(result));
      })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const change = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const payload = {
        ...form,
        ...(location ? { location_lat: location.lat, location_lng: location.lng } : {})
      };
      const result = await apiRequest('/partner/services/me', { method: 'PATCH', body: JSON.stringify(payload) });
      setService(result.service);
      setMessage('Lokasi dan layanan mitra berhasil disimpan.');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="app-loading">Memuat layanan mitra…</div>;
  return (
    <div className="page-stack">
      <div className="page-title-row"><div><span className="eyebrow">Area mitra</span><h1>Kelola lokasi & layanan saya</h1><p>Data yang ditampilkan dan diubah hanya milik akun mitra Anda.</p></div></div>
      {error && <div className="notice error" role="alert">{error}</div>}
      {message && <div className="notice" role="status">{message}</div>}
      {service && <div className="verification-banner"><ShieldCheck size={19} /><span>Status verifikasi: <strong>{verificationLabels[service.verification_status] || service.verification_status}</strong></span></div>}
      <section className="panel account-page-grid">
        <form className="booking-form" onSubmit={save}>
          <div className="section-heading"><span className="section-icon"><ShieldCheck size={20} /></span><div><h2>Informasi layanan</h2><p>Perubahan status verifikasi hanya dapat dilakukan Admin.</p></div></div>
          <label className="field-label">Nama layanan<input name="service_name" value={form.service_name} onChange={change} maxLength={120} required /></label>
          <label className="field-label">Deskripsi layanan<textarea name="description" value={form.description} onChange={change} maxLength={500} rows={4} /></label>
          <label className="field-label">Area layanan<input name="service_area" value={form.service_area} onChange={change} maxLength={255} required /></label>
          <p className="location-coordinate">{location ? `Titik layanan: ${location.lat.toFixed(6)}, ${location.lng.toFixed(6)}` : 'Pilih titik layanan di peta.'}</p>
          <button type="submit" className="button-primary" disabled={busy}><Save size={16} />{busy ? 'Menyimpan…' : 'Simpan layanan'}</button>
        </form>
        <div>
          <div className="section-heading"><span className="section-icon"><MapPin size={20} /></span><div><h2>Lokasi layanan saya</h2><p>Klik peta untuk memperbarui titik layanan.</p></div></div>
          <MapViewer center={location || undefined} pickup={location || undefined} zones={zones} pointMode="pickup" onMapClick={setLocation} className="profile-map" />
        </div>
      </section>
      <SpatialRouteExplorer
        user={user}
        zones={zones}
        extraLocations={location ? [{
          courier_id: `own-service-${service?.id}`,
          full_name: `${service?.service_name || 'Layanan saya'} · lokasi`,
          current_location: location
        }] : []}
      />
    </div>
  );
}
