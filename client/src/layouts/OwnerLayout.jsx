import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  BarChart3,
  ChefHat,
  ClipboardList,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu as MenuIcon,
  Package,
  QrCode,
  Settings,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';

export default function OwnerLayout() {
  const { user, logout, hasPermission } = useAuth();
  const [restaurant, setRestaurant] = useState(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    api
      .get('/settings/public')
      .then((res) => setRestaurant(res.data.data.restaurant))
      .catch(() => {});
  }, []);

  const navItems = [
    { to: '/owner', label: 'Dashboard', icon: LayoutDashboard, end: true, perm: 'dashboard:view' },
    { to: '/owner/orders', label: 'Orders', icon: ClipboardList, perm: 'orders:read' },
    { to: '/owner/menu', label: 'Menu', icon: UtensilsCrossed, perm: 'menu:read' },
    { to: '/owner/tables', label: 'Tables & QR', icon: QrCode, perm: 'tables:manage' },
    { to: '/owner/inventory', label: 'Inventory', icon: Package, perm: 'inventory:read' },
    { to: '/owner/payments', label: 'Payments', icon: CreditCard, perm: 'payments:read' },
    { to: '/owner/reports', label: 'Reports', icon: BarChart3, perm: 'reports:view' },
    { to: '/owner/staff', label: 'Staff & Roles', icon: Users, perm: 'staff:manage' },
    { to: '/owner/settings', label: 'Settings & Backups', icon: Settings, perm: 'settings:manage' },
  ].filter((item) => !item.perm || hasPermission(item.perm));

  const linkStyle = ({ isActive }) => ({
    display: 'flex',
    alignItems: 'center',
    gap: '0.65rem',
    padding: '0.62rem 0.85rem',
    borderRadius: 8,
    fontSize: '0.88rem',
    fontWeight: isActive ? 700 : 500,
    background: isActive ? 'var(--accent-soft)' : 'transparent',
    color: isActive ? 'var(--accent)' : 'var(--text-secondary)',
  });

  return (
    <div style={{ minHeight: '100vh', display: 'flex', background: 'var(--bg-canvas)' }}>
      {/* Desktop Sidebar */}
      <aside
        className="no-print owner-sidebar"
        style={{
          width: 248,
          background: 'var(--bg-surface)',
          borderRight: '1px solid var(--border)',
          padding: '1.25rem 0.9rem',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          flexShrink: 0,
        }}
      >
        <div>
          <div style={{ padding: '0 0.5rem 1.25rem', borderBottom: '1px solid var(--border)', marginBottom: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              {restaurant?.logoUrl && (
                <img
                  src={restaurant.logoUrl}
                  alt={restaurant.name}
                  style={{ width: 34, height: 34, borderRadius: 6, objectFit: 'cover' }}
                />
              )}
              <div>
                <div className="font-display" style={{ fontSize: '1.25rem', fontWeight: 700, lineHeight: 1.1 }}>
                  {restaurant?.isConfigured ? restaurant.name : 'Owner Portal'}
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Management Console</div>
              </div>
            </div>
          </div>

          <nav style={{ display: 'grid', gap: '0.2rem' }}>
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink key={item.to} to={item.to} end={item.end} style={linkStyle}>
                  <Icon size={17} />
                  {item.label}
                </NavLink>
              );
            })}
          </nav>

          <div style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid var(--border)', display: 'grid', gap: '0.35rem' }}>
            {hasPermission('kitchen:view') && (
              <NavLink to="/kitchen" style={linkStyle}>
                <ChefHat size={17} /> Kitchen Display
              </NavLink>
            )}
            {hasPermission('waiter:view') && (
              <NavLink to="/waiter" style={linkStyle}>
                <UtensilsCrossed size={17} /> Waiter Dashboard
              </NavLink>
            )}
          </div>
        </div>

        <div style={{ paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
          <div style={{ fontSize: '0.82rem', fontWeight: 600 }}>{user?.name}</div>
          <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.65rem' }}>
            {user?.role} • {user?.email}
          </div>
          <button className="sr-btn sr-btn-secondary sr-btn-sm" style={{ width: '100%' }} onClick={logout}>
            <LogOut size={14} /> Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <header
          className="no-print mobile-topbar"
          style={{
            display: 'none',
            background: 'var(--bg-surface)',
            borderBottom: '1px solid var(--border)',
            padding: '0.75rem 1rem',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <strong className="font-display" style={{ fontSize: '1.25rem' }}>
            {restaurant?.isConfigured ? restaurant.name : 'Owner Portal'}
          </strong>
          <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={() => setMobileNavOpen(!mobileNavOpen)}>
            {mobileNavOpen ? <X size={16} /> : <MenuIcon size={16} />} Menu
          </button>
        </header>

        {mobileNavOpen && (
          <div className="no-print sr-card" style={{ margin: '0.75rem', padding: '0.75rem', display: 'grid', gap: '0.25rem' }}>
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  style={linkStyle}
                  onClick={() => setMobileNavOpen(false)}
                >
                  <Icon size={16} /> {item.label}
                </NavLink>
              );
            })}
            <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={logout}>
              <LogOut size={14} /> Sign Out
            </button>
          </div>
        )}

        <main style={{ padding: '1.5rem', maxWidth: 1360, width: '100%', margin: '0 auto' }}>
          <Outlet />
        </main>
      </div>

      <style>{`
        @media (max-width: 900px) {
          .owner-sidebar { display: none !important; }
          .mobile-topbar { display: flex !important; }
        }
      `}</style>
    </div>
  );
}
