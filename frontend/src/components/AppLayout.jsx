import { Bike, ClipboardList, LogOut, MapPinned, PackagePlus, UserRound, Wrench } from 'lucide-react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import CampusGoLogo from './CampusGoLogo.jsx';
import { useAuth } from '../auth/AuthContext.jsx';

const navigation = {
  customer: [
    { to: '/customer/order', label: 'Buat pesanan', icon: PackagePlus },
    { to: '/customer/profile', label: 'Profil & lokasi', icon: UserRound },
    { to: '/customer/activity', label: 'Aktivitas saya', icon: ClipboardList }
  ],
  courier: [
    { to: '/courier/dashboard', label: 'Dashboard kurir', icon: Bike },
    { to: '/partner/services', label: 'Lokasi & layanan', icon: Wrench }
  ],
  admin: [{ to: '/admin/dashboard', label: 'Dashboard admin', icon: MapPinned }]
};

const roleName = { customer: 'Mahasiswa / Pengguna', courier: 'Mitra / Penyedia layanan', admin: 'Administrator' };

export default function AppLayout() {
  const { user, logout } = useAuth();
  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="header-main auth-header-main">
          <Link to="/" className="brand-link" aria-label="CampusGo beranda"><CampusGoLogo /></Link>
          <nav className="desktop-nav auth-nav" aria-label="Navigasi akun">
            {navigation[user.role].map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                <Icon size={17} />{label}
              </NavLink>
            ))}
          </nav>
          <div className="account-actions">
            <span className="account-chip"><span className="account-avatar">{user.name?.slice(0, 1)?.toUpperCase()}</span><span><strong>{user.name}</strong><small>{roleName[user.role]}</small></span></span>
            <button type="button" className="button-secondary logout-button" onClick={logout}><LogOut size={16} /><span>Keluar</span></button>
          </div>
        </div>
        <nav className="mobile-nav auth-mobile-nav" aria-label="Navigasi akun">
          {navigation[user.role].map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <Icon size={16} />{label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="main-container auth-main"><Outlet /></main>
      <footer className="auth-footer">CampusGo · Pengiriman lokal yang dekat, cepat, dan transparan.</footer>
    </div>
  );
}
