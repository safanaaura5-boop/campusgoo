import { Bike, ClipboardList, MapPinned, PackagePlus, UserRound, Wrench } from 'lucide-react';
import { NavLink } from 'react-router-dom';

const navigation = {
  customer: [
    { to: '/customer/order', label: 'Buat pesanan', icon: PackagePlus },
    { to: '/customer/activity', label: 'Pesanan saya', icon: ClipboardList },
    { to: '/customer/profile', label: 'Profil & lokasi', icon: UserRound }
  ],
  courier: [
    { to: '/courier/dashboard', label: 'Dashboard kurir', icon: Bike },
    { to: '/partner/services', label: 'Lokasi & layanan', icon: Wrench },
    { to: '/partner/activity', label: 'Aktivitas saya', icon: ClipboardList },
    { to: '/partner/profile', label: 'Profil & lokasi', icon: UserRound }
  ],
  admin: [{ to: '/admin/dashboard', label: 'Monitoring & transaksi', icon: MapPinned }]
};

export default function Navbar({ role, variant = 'both' }) {
  const links = navigation[String(role || '').toLowerCase()] || [];
  const renderLinks = () => links.map(({ to, label, icon: Icon }) => (
    <NavLink key={to} to={to} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
      <Icon size={17} />{label}
    </NavLink>
  ));
  const desktopNav = <nav className="desktop-nav auth-nav" aria-label="Navigasi akun">{renderLinks()}</nav>;
  const mobileNav = <nav className="mobile-nav auth-mobile-nav" aria-label="Navigasi akun">{renderLinks()}</nav>;
  if (variant === 'desktop') return desktopNav;
  if (variant === 'mobile') return mobileNav;
  return <>{desktopNav}{mobileNav}</>;
}
