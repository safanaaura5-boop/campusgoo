import { LogOut } from 'lucide-react';
import { Link, Outlet } from 'react-router-dom';
import CampusGoLogo from './CampusGoLogo.jsx';
import Navbar from './Navbar.jsx';
import { useAuth } from '../auth/AuthContext.jsx';

const roleName = { customer: 'Mahasiswa / Pengguna', courier: 'Mitra / Penyedia layanan', admin: 'Administrator' };

export default function AppLayout() {
  const { user, logout } = useAuth();
  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="header-main auth-header-main">
          <Link to="/" className="brand-link" aria-label="CampusGo beranda"><CampusGoLogo /></Link>
          <Navbar role={user.role} variant="desktop" />
          <div className="account-actions">
            <span className="account-chip"><span className="account-avatar">{user.name?.slice(0, 1)?.toUpperCase()}</span><span><strong>{user.name}</strong><small>{roleName[user.role]}</small></span></span>
            <button type="button" className="button-secondary logout-button" onClick={logout}><LogOut size={16} /><span>Keluar</span></button>
          </div>
        </div>
        <Navbar role={user.role} variant="mobile" />
      </header>
      <main className="main-container auth-main"><Outlet /></main>
      <footer className="auth-footer">CampusGo · Pengiriman lokal yang dekat, cepat, dan transparan.</footer>
    </div>
  );
}
