import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

const NAV = [
  { to: '/my-day', label: 'My Day' },
  { to: '/', label: 'Dashboard', end: true },
  { section: 'Sales' },
  { to: '/prospects', label: 'Prospects' },
  { to: '/leads', label: 'Leads' },
  { to: '/calls', label: 'Calls' },
  { to: '/pipeline', label: 'Pipeline' },
  { to: '/customers', label: 'Customers' },
  { to: '/renewals', label: 'Renewals' },
  { section: 'Data' },
  { to: '/oems', label: 'OEMs & Products' },
  { to: '/import', label: 'Import from Apollo' },
  { section: 'Admin', adminOnly: true },
  { to: '/users', label: 'Users', adminOnly: true },
  { to: '/team-activity', label: 'Team activity', adminOnly: true },
];

export default function Layout() {
  const { user, isAdmin, logout } = useAuth();

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          Res-Q-Rity <span>CRM</span>
        </div>
        <nav>
          {NAV.filter((item) => !item.adminOnly || isAdmin).map((item) =>
            item.section ? (
              <div key={item.section} className="nav-section">
                {item.section}
              </div>
            ) : (
              <NavLink key={item.to} to={item.to} end={item.end} className="nav-link">
                {item.label}
              </NavLink>
            )
          )}
        </nav>
        <div className="sidebar-user">
          <div className="sidebar-user-name">{user.name}</div>
          <div className="muted small">{user.role === 'admin' ? 'Admin' : 'Sales'}</div>
          <button className="btn btn-ghost btn-sm" onClick={logout}>
            Log out
          </button>
        </div>
      </aside>
      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
