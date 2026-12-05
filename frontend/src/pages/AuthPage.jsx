import { useState } from 'react';
import { ArrowRight, LockKeyhole, Mail, UserRound } from 'lucide-react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import CampusGoLogo from '../components/CampusGoLogo.jsx';
import { homeForRole } from '../auth/routes.js';
import { useAuth } from '../auth/AuthContext.jsx';

export default function AuthPage({ mode }) {
  const isRegister = mode === 'register';
  const { user, login, register } = useAuth();
  const navigate = useNavigate();
  const [values, setValues] = useState({ name: '', email: '', phone: '', password: '', role: 'customer' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={homeForRole(user.role)} replace />;

  const change = (event) => setValues((current) => ({ ...current, [event.target.name]: event.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const currentUser = isRegister
        ? await register(values)
        : await login({ email: values.email, password: values.password });
      navigate(homeForRole(currentUser.role), { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <section className="auth-hero">
        <CampusGoLogo className="campusgo-logo-hero" />
        <div className="auth-copy">
          <span className="eyebrow">CampusGo · Area kampus</span>
          <h1>{isRegister ? 'Mulai jadi bagian dari CampusGo.' : 'Kirim dekat, beres cepat.'}</h1>
          <p>{isRegister ? 'Buat akun pribadi untuk mengelola profil, lokasi, dan aktivitas Anda.' : 'Masuk untuk mengakses halaman pribadi yang aman sesuai peran Anda.'}</p>
        </div>
        <span className="footer-note">Lokasi dan aktivitas hanya ditampilkan untuk akun yang berwenang.</span>
      </section>
      <section className="auth-card-wrap">
        <div className="auth-card">
          <span className="eyebrow">{isRegister ? 'Pendaftaran akun' : 'Selamat datang kembali'}</span>
          <h2>{isRegister ? 'Buat akun' : 'Masuk ke akun'}</h2>
          <p className="muted">{isRegister ? 'Pilih peran yang sesuai. Admin dibuat oleh pengelola.' : 'Gunakan email dan kata sandi yang terdaftar.'}</p>
          {error && <div className="notice error" role="alert">{error}</div>}
          <form onSubmit={submit}>
            {isRegister && <>
              <label className="field"><span>Nama lengkap</span><span className="input-with-icon"><UserRound size={17} /><input name="name" value={values.name} onChange={change} autoComplete="name" required maxLength={120} /></span></label>
              <label className="field"><span>Nomor telepon</span><input name="phone" value={values.phone} onChange={change} autoComplete="tel" maxLength={30} /></label>
              <label className="field"><span>Daftar sebagai</span><select name="role" value={values.role} onChange={change}><option value="customer">Mahasiswa / Pengguna</option><option value="courier">Mitra / Penyedia layanan</option></select></label>
            </>}
            <label className="field"><span>Email</span><span className="input-with-icon"><Mail size={17} /><input name="email" type="email" value={values.email} onChange={change} autoComplete="email" required maxLength={190} /></span></label>
            <label className="field"><span>Kata sandi</span><span className="input-with-icon"><LockKeyhole size={17} /><input name="password" type="password" value={values.password} onChange={change} autoComplete={isRegister ? 'new-password' : 'current-password'} required minLength={isRegister ? 8 : undefined} /></span></label>
            <button className="button-primary full-width" type="submit" disabled={busy}>{busy ? 'Memproses…' : isRegister ? 'Buat akun' : 'Masuk'} {!busy && <ArrowRight size={17} />}</button>
          </form>
          <p className="auth-switch">{isRegister ? 'Sudah punya akun?' : 'Belum memiliki akun?'}{' '}
            <Link className="text-button" to={isRegister ? '/login' : '/register'}>{isRegister ? 'Masuk' : 'Daftar'}</Link>
          </p>
        </div>
      </section>
    </div>
  );
}
