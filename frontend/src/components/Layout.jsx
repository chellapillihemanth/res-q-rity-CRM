import { NavLink, Outlet } from 'react-router-dom';
import {
  Activity,
  Building2,
  CalendarCheck,
  Columns3,
  LayoutDashboard,
  LogOut,
  Package,
  Phone,
  RefreshCw,
  Target,
  Upload,
  UserCheck,
  UserCog,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { CallProvider } from '../context/CallContext.jsx';
import ThemeToggle from './ThemeToggle.jsx';

const ICON = { size: 16, strokeWidth: 1.5 };

const NAV = [
  { to: '/my-day', label: 'My Day', icon: CalendarCheck },
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { section: 'Sales' },
  { to: '/prospects', label: 'Prospects', icon: Target },
  { to: '/leads', label: 'Leads', icon: UserCheck },
  { to: '/calls', label: 'Calls', icon: Phone },
  { to: '/pipeline', label: 'Pipeline', icon: Columns3 },
  { to: '/customers', label: 'Customers', icon: Building2 },
  { to: '/renewals', label: 'Renewals', icon: RefreshCw },
  { section: 'Data' },
  { to: '/oems', label: 'OEMs & products', icon: Package },
  { to: '/import', label: 'Import from Apollo', icon: Upload },
  { section: 'Admin', adminOnly: true },
  { to: '/users', label: 'Users', icon: UserCog, adminOnly: true },
  { to: '/team-activity', label: 'Team activity', icon: Activity, adminOnly: true },
];

const initials = (name = '') =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');

export default function Layout() {
  const { user, isAdmin, logout } = useAuth();

  return (
    <CallProvider>
      <div className="app">
        <aside className="sidebar">
          <div className="brand">
            <img src="/logo.png" alt="Res-Q-Rity" className="brand-logo" />
            <span className="brand-product">Sales CRM</span>
          </div>

          <nav className="nav">
            {NAV.filter((item) => !item.adminOnly || isAdmin).map((item) =>
              item.section ? (
                <div key={item.section} className="nav-section">
                  {item.section}
                </div>
              ) : (
                <NavLink key={item.to} to={item.to} end={item.end} className="nav-link">
                  <item.icon {...ICON} className="nav-icon" aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              )
            )}
          </nav>

          <div className="sidebar-user">
            <span className="avatar" aria-hidden="true">
              {initials(user.name)}
            </span>
            <span className="sidebar-user-text">
              <span className="sidebar-user-name">{user.name}</span>
              <span className="sidebar-user-role">{user.role === 'admin' ? 'Admin' : 'Sales'}</span>
            </span>
            <button className="icon-btn" onClick={logout} title="Log out" aria-label="Log out">
              <LogOut {...ICON} />
            </button>
          </div>
        </aside>
        <main className="content">
          <div className="topbar">
            <ThemeToggle />
          </div>
          <Outlet />
        </main>
      </div>
    </CallProvider>
  );
}
