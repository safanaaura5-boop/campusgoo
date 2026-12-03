import { Bike, ClipboardList, LayoutDashboard, MapPinned, UserRound } from 'lucide-react';
import CampusGoLogo from './CampusGoLogo.jsx';
import { roleLabels } from '../utils/formatters.js';

const navigation = {
  CUSTOMER: [
    { id: 'home', label: 'Pesan kurir', icon: Bike },
    { id: 'tracking', label: 'Pesanan saya', icon: ClipboardList }
  ],
  COURIER: [{ id: 'courier', label: 'Dashboard kurir', icon: Bike }],
  ADMIN: [
    { id: 'admin', label: 'Monitoring armada', icon: MapPinned },
    { id: 'database', label: 'Database inspector', icon: LayoutDashboard }
  ]
};

const personas = {
  CUSTOMER: [
    { id: 1, label: 'Nadia · Mahasiswa' },
    { id: 2, label: 'Dimas · UMKM kampus' },
    { id: 7, label: 'Sari · Dosen' }
  ],
  COURIER: [
    { id: 3, label: 'Raka · Sepeda motor' },
    { id: 4, label: 'Ayu · Sepeda' },
    { id: 5, label: 'Fajar · Sepeda motor' }
  ],
  ADMIN: [{ id: 6, label: 'Admin CampusGo' }]
};

export default function Navbar({ role, user, page, onRoleChange, onUserChange, onPageChange }) {
  const links = navigation[role];
  return (
    <header className="site-header">
      <div className="header-main">
        <CampusGoLogo />
        <nav className="desktop-nav" aria-label="Navigasi utama">
          {links.map(({ id, label, icon: Icon }) => (
            <button key={id} className={`nav-link ${page === id ? 'active' : ''}`} onClick={() => onPageChange(id)}>
              <Icon size={17} /> {label}
            </button>
          ))}
        </nav>
        <div className="persona-control">
          <label htmlFor="persona-select"><UserRound size={16} /><span className="sr-only">Pilih pengguna demo</span></label>
          <select id="persona-select" value={user.user_id} onChange={(event) => onUserChange(Number(event.target.value))}>
            {personas[role].map((persona) => <option key={persona.id} value={persona.id}>{persona.label}</option>)}
          </select>
        </div>
      </div>
      <div className="role-switcher" role="tablist" aria-label="Simulasi peran">
        {Object.entries(roleLabels).map(([roleId, label]) => (
          <button key={roleId} role="tab" aria-selected={role === roleId} className={role === roleId ? 'active' : ''} onClick={() => onRoleChange(roleId)}>
            {label}
          </button>
        ))}
      </div>
      <nav className="mobile-nav" aria-label="Navigasi mobile">
        {links.map(({ id, label, icon: Icon }) => (
          <button key={id} className={`nav-link ${page === id ? 'active' : ''}`} onClick={() => onPageChange(id)}>
            <Icon size={17} /> {label}
          </button>
        ))}
      </nav>
    </header>
  );
}
