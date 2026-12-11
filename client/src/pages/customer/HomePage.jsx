import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, MapPin, Phone, QrCode, Shield, UtensilsCrossed, Wifi } from 'lucide-react';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatCurrency, getDietaryBadgeClass, getDietaryLabel } from '../../utils/format.js';

export default function HomePage() {
  const { setupStatus } = useAuth();
  const [restaurant, setRestaurant] = useState(null);
  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.get('/settings/public'),
      api.get('/menu/categories').catch(() => ({ data: { data: [] } })),
      api.get('/menu/items').catch(() => ({ data: { data: [] } })),
    ])
      .then(([settingsRes, catRes, itemRes]) => {
        setRestaurant(settingsRes.data.data.restaurant);
        setCategories(catRes.data.data || []);
        setItems(itemRes.data.data || []);
      })
      .catch(() => setRestaurant(null))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div style={{ padding: '4rem 1rem', textAlign: 'center', color: 'var(--text-muted)' }}>
        Loading restaurant information...
      </div>
    );
  }

  if (!setupStatus.ownerExists || !restaurant?.isConfigured) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '1.5rem' }}>
        <div className="sr-card" style={{ maxWidth: 520, padding: '2.25rem', textAlign: 'center' }}>
          <h1 style={{ fontSize: '2.1rem', marginBottom: '0.5rem' }}>System Ready for Setup</h1>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem' }}>
            This restaurant ordering system has not been configured yet. Complete the first-run setup
            to enter your restaurant&apos;s real profile, menu, and table QR codes.
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            {!setupStatus.ownerExists ? (
              <Link to="/setup" className="sr-btn sr-btn-primary">
                Start First-Run Owner Setup
              </Link>
            ) : (
              <Link to="/staff/login" className="sr-btn sr-btn-primary">
                Owner Sign In to Complete Setup
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  const currencySymbol = restaurant.currencySymbol || '₹';
  const visibleItems = items.filter(
    (item) => selectedCategory === 'ALL' || item.categoryId === selectedCategory
  );

  return (
    <div style={{ minHeight: '100vh', padding: '2rem 1rem' }}>
      <div style={{ maxWidth: 860, margin: '0 auto' }}>
        <header className="sr-card" style={{ padding: '2rem', marginBottom: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1.1rem', flexWrap: 'wrap' }}>
              {restaurant.logoUrl && (
                <img
                  src={restaurant.logoUrl}
                  alt={restaurant.name}
                  style={{ width: 72, height: 72, borderRadius: 10, objectFit: 'cover', border: '1px solid var(--border)' }}
                />
              )}
              <div>
                <h1 style={{ fontSize: '2.35rem', lineHeight: 1.1 }}>{restaurant.name}</h1>
                <p style={{ color: 'var(--text-secondary)', margin: '0.35rem 0 0', fontSize: '0.92rem' }}>
                  <MapPin size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  {[restaurant.addressLine1, restaurant.addressLine2, restaurant.city, restaurant.state, restaurant.postalCode]
                    .filter(Boolean)
                    .join(', ')}
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              {restaurant.googleReviewUrl && (
                <a
                  href={restaurant.googleReviewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="sr-btn sr-btn-secondary sr-btn-sm"
                >
                  Google Review
                </a>
              )}
              <Link to="/staff/login" className="sr-btn sr-btn-secondary sr-btn-sm">
                <Shield size={14} /> Staff Portal
              </Link>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
              gap: '0.85rem',
              marginTop: '1.5rem',
              paddingTop: '1.25rem',
              borderTop: '1px solid var(--border)',
              fontSize: '0.88rem',
            }}
          >
            <div>
              <strong style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <Phone size={14} color="var(--accent)" /> Contact
              </strong>
              <span style={{ color: 'var(--text-secondary)' }}>{restaurant.phone}</span>
            </div>
            <div>
              <strong style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <Clock size={14} color="var(--accent)" /> Hours
              </strong>
              <span style={{ color: 'var(--text-secondary)' }}>
                {restaurant.openingTime} – {restaurant.closingTime}
              </span>
            </div>
            {restaurant.wifiSsid && (
              <div>
                <strong style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Wifi size={14} color="var(--accent)" /> Guest Wi-Fi
                </strong>
                <span style={{ color: 'var(--text-secondary)' }}>
                  {restaurant.wifiSsid}
                  {restaurant.wifiPassword ? ` / ${restaurant.wifiPassword}` : ''}
                </span>
              </div>
            )}
          </div>
        </header>

        <div className="sr-alert sr-alert-warning" style={{ marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <QrCode size={18} style={{ flexShrink: 0 }} />
          <span>
            Viewing menu preview. To place a dine-in order or call a waiter, scan the QR code on your dining table.
          </span>
        </div>

        {/* Live Digital Menu Card */}
        <section>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.9rem' }}>
            <h2 style={{ fontSize: '1.75rem' }}>Menu Card</h2>
            {categories.length > 0 && (
              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                <button
                  className={`sr-btn sr-btn-sm ${selectedCategory === 'ALL' ? 'sr-btn-primary' : 'sr-btn-secondary'}`}
                  onClick={() => setSelectedCategory('ALL')}
                >
                  All
                </button>
                {categories.map((c) => (
                  <button
                    key={c.id}
                    className={`sr-btn sr-btn-sm ${selectedCategory === c.id ? 'sr-btn-primary' : 'sr-btn-secondary'}`}
                    onClick={() => setSelectedCategory(c.id)}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {visibleItems.length === 0 ? (
            <div className="sr-card sr-empty">
              <UtensilsCrossed size={32} style={{ opacity: 0.45, marginBottom: '0.5rem' }} />
              <p style={{ margin: 0 }}>No menu items published yet.</p>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '0.9rem' }}>
              {visibleItems.map((item) => (
                <article key={item.id} className="sr-card" style={{ overflow: 'hidden', opacity: item.isAvailable ? 1 : 0.7 }}>
                  {item.imageUrl && (
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      style={{ width: '100%', height: 165, objectFit: 'cover', display: 'block' }}
                    />
                  )}
                  <div style={{ padding: '1rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                        <span className={getDietaryBadgeClass(item.dietaryType)} title={getDietaryLabel(item.dietaryType)} />
                        {item.category?.name}
                      </span>
                      {!item.isAvailable && <span className="sr-badge sr-badge-danger">Unavailable</span>}
                    </div>
                    <h3 style={{ fontSize: '1.25rem', marginBottom: '0.25rem' }}>{item.name}</h3>
                    {item.description && (
                      <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', margin: '0 0 0.65rem' }}>
                        {item.description}
                      </p>
                    )}
                    <div style={{ fontWeight: 700, fontSize: '1rem' }}>
                      {formatCurrency(item.price, currencySymbol)}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
