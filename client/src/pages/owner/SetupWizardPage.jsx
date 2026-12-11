import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CheckCircle2, Eye, EyeOff, Lock, ShieldCheck, Store, Upload } from 'lucide-react';
import { api, extractApiError, setCsrfToken } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

export default function SetupWizardPage() {
  const navigate = useNavigate();
  const { user, setupStatus, refreshAuth } = useAuth();

  const [step, setStep] = useState(1);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [ownerForm, setOwnerForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
  });

  const [logoFile, setLogoFile] = useState(null);
  const [logoPreview, setLogoPreview] = useState('');
  const [restaurantForm, setRestaurantForm] = useState({
    name: '',
    addressLine1: '',
    addressLine2: '',
    city: '',
    state: '',
    postalCode: '',
    country: 'India',
    phone: '',
    email: '',
    currency: 'INR',
    currencySymbol: '₹',
    gstin: '',
    taxEnabled: true,
    taxLabel: 'GST',
    taxRatePercent: 5,
    taxInclusive: false,
    openingTime: '10:00',
    closingTime: '23:00',
    wifiSsid: '',
    wifiPassword: '',
    googleReviewUrl: '',
    defaultPrepTimeMinutes: 15,
    perItemPrepMinutes: 3,
  });

  useEffect(() => {
    if (setupStatus.ownerExists) {
      if (user?.role === 'OWNER' && !setupStatus.restaurantConfigured) {
        setStep(2);
      } else if (setupStatus.setupCompleted) {
        navigate('/staff/login', { replace: true });
      }
    }
  }, [setupStatus, user, navigate]);

  const handleCreateOwner = async (e) => {
    e.preventDefault();
    setError('');
    if (ownerForm.password !== ownerForm.confirmPassword) {
      setError('Password and Confirm Password do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/setup/owner', ownerForm);
      setCsrfToken(res.data.data.csrfToken);
      await refreshAuth();
      setStep(2);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveRestaurant = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (logoFile) {
        const fd = new FormData();
        fd.append('image', logoFile);
        await api.post('/settings/logo', fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      }

      await api.put('/settings/restaurant', restaurantForm);
      await refreshAuth();
      navigate('/owner', { replace: true });
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (setupStatus.ownerExists && !user && !setupStatus.restaurantConfigured) {
    return (
      <div style={{ maxWidth: 460, margin: '5rem auto', padding: '2rem' }} className="sr-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.75rem' }}>
          <Lock size={20} color="var(--accent)" />
          <h1 style={{ fontSize: '1.65rem' }}>Owner Account Locked</h1>
        </div>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', marginBottom: '1.25rem' }}>
          The initial owner account has already been created. Sign in as the restaurant owner to finish
          configuring your restaurant profile.
        </p>
        <button className="sr-btn sr-btn-primary" onClick={() => navigate('/staff/login')}>
          Go to Staff Sign In
        </button>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', padding: '2.5rem 1rem', background: 'var(--bg-canvas)' }}>
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        style={{ maxWidth: 760, margin: '0 auto' }}
      >
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <span className="sr-badge sr-badge-warning" style={{ marginBottom: '0.65rem' }}>
            First-Run System Setup
          </span>
          <h1 style={{ fontSize: '2.35rem', fontWeight: 700 }}>Configure Your Restaurant</h1>
          <p style={{ color: 'var(--text-secondary)', maxWidth: 520, margin: '0.45rem auto 0' }}>
            Create the primary owner account and enter your restaurant&apos;s real details. No sample or
            placeholder business records are pre-loaded.
          </p>
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', gap: '1.5rem', marginBottom: '1.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', opacity: step === 1 ? 1 : 0.65 }}>
            {step > 1 ? <CheckCircle2 size={18} color="var(--success)" /> : <ShieldCheck size={18} color="var(--accent)" />}
            <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>1. Owner Account</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', opacity: step === 2 ? 1 : 0.55 }}>
            <Store size={18} color={step === 2 ? 'var(--accent)' : 'var(--text-muted)'} />
            <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>2. Restaurant Details</span>
          </div>
        </div>

        {error && (
          <div className="sr-alert sr-alert-error" style={{ marginBottom: '1.25rem' }}>
            {error}
          </div>
        )}

        {step === 1 && !setupStatus.ownerExists && (
          <form onSubmit={handleCreateOwner} className="sr-card" style={{ padding: '2rem' }}>
            <h2 style={{ fontSize: '1.6rem', marginBottom: '0.35rem' }}>Create Initial Owner Account</h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', marginBottom: '1.5rem' }}>
              This setup route automatically locks permanently as soon as the owner account is created.
            </p>

            <div className="sr-grid-2" style={{ marginBottom: '1rem' }}>
              <div>
                <label className="sr-label">Full Name *</label>
                <input
                  className="sr-input"
                  required
                  value={ownerForm.name}
                  onChange={(e) => setOwnerForm({ ...ownerForm, name: e.target.value })}
                  placeholder="Enter owner's full name"
                />
              </div>
              <div>
                <label className="sr-label">Phone Number</label>
                <input
                  className="sr-input"
                  value={ownerForm.phone}
                  onChange={(e) => setOwnerForm({ ...ownerForm, phone: e.target.value })}
                  placeholder="+91 ..."
                />
              </div>
            </div>

            <div style={{ marginBottom: '1rem' }}>
              <label className="sr-label">Owner Email *</label>
              <input
                type="email"
                className="sr-input"
                required
                value={ownerForm.email}
                onChange={(e) => setOwnerForm({ ...ownerForm, email: e.target.value })}
                placeholder="owner@yourrestaurant.com"
              />
            </div>

            <div className="sr-grid-2" style={{ marginBottom: '1.5rem' }}>
              <div>
                <label className="sr-label">Password * (min 8 chars, upper, lower, number)</label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    className="sr-input"
                    style={{ paddingRight: '2.5rem' }}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={ownerForm.password}
                    onChange={(e) => setOwnerForm({ ...ownerForm, password: e.target.value })}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    style={{
                      position: 'absolute',
                      right: 8,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: 'var(--text-muted)',
                      display: 'inline-flex',
                    }}
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>
              <div>
                <label className="sr-label">Confirm Password *</label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  className="sr-input"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={ownerForm.confirmPassword}
                  onChange={(e) => setOwnerForm({ ...ownerForm, confirmPassword: e.target.value })}
                />
              </div>
            </div>

            <button className="sr-btn sr-btn-primary" type="submit" disabled={submitting}>
              {submitting ? 'Creating Owner Account...' : 'Create Owner & Continue'}
            </button>
          </form>
        )}

        {step === 2 && (
          <form onSubmit={handleSaveRestaurant} className="sr-card" style={{ padding: '2rem' }}>
            <h2 style={{ fontSize: '1.65rem', marginBottom: '0.35rem' }}>Restaurant Profile & Tax Rules</h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', marginBottom: '1.5rem' }}>
              All values entered here are stored in PostgreSQL and displayed on customer QR menus and bills.
            </p>

            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.25rem' }}>
              {logoPreview ? (
                <img
                  src={logoPreview}
                  alt="Logo preview"
                  style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border)' }}
                />
              ) : (
                <div
                  style={{
                    width: 64,
                    height: 64,
                    borderRadius: 8,
                    border: '1px dashed var(--border-strong)',
                    display: 'grid',
                    placeItems: 'center',
                    color: 'var(--text-muted)',
                  }}
                >
                  <Upload size={20} />
                </div>
              )}
              <div>
                <label className="sr-label">Restaurant Logo (PNG/JPG/WEBP)</label>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      setLogoFile(f);
                      setLogoPreview(URL.createObjectURL(f));
                    }
                  }}
                />
              </div>
            </div>

            <div className="sr-grid-2" style={{ marginBottom: '1rem' }}>
              <div>
                <label className="sr-label">Restaurant Name *</label>
                <input
                  className="sr-input"
                  required
                  value={restaurantForm.name}
                  onChange={(e) => setRestaurantForm({ ...restaurantForm, name: e.target.value })}
                />
              </div>
              <div>
                <label className="sr-label">Contact Phone *</label>
                <input
                  className="sr-input"
                  required
                  value={restaurantForm.phone}
                  onChange={(e) => setRestaurantForm({ ...restaurantForm, phone: e.target.value })}
                />
              </div>
            </div>

            <div className="sr-grid-2" style={{ marginBottom: '1rem' }}>
              <div>
                <label className="sr-label">Contact Email *</label>
                <input
                  type="email"
                  className="sr-input"
                  required
                  value={restaurantForm.email}
                  onChange={(e) => setRestaurantForm({ ...restaurantForm, email: e.target.value })}
                />
              </div>
              <div>
                <label className="sr-label">GSTIN (Optional)</label>
                <input
                  className="sr-input"
                  value={restaurantForm.gstin}
                  onChange={(e) => setRestaurantForm({ ...restaurantForm, gstin: e.target.value })}
                  placeholder="15-character GSTIN if applicable"
                />
              </div>
            </div>

            <div style={{ marginBottom: '1rem' }}>
              <label className="sr-label">Street Address Line 1 *</label>
              <input
                className="sr-input"
                required
                value={restaurantForm.addressLine1}
                onChange={(e) => setRestaurantForm({ ...restaurantForm, addressLine1: e.target.value })}
              />
            </div>

            <div className="sr-grid-3" style={{ marginBottom: '1rem' }}>
              <div>
                <label className="sr-label">City *</label>
                <input
                  className="sr-input"
                  required
                  value={restaurantForm.city}
                  onChange={(e) => setRestaurantForm({ ...restaurantForm, city: e.target.value })}
                />
              </div>
              <div>
                <label className="sr-label">State *</label>
                <input
                  className="sr-input"
                  required
                  value={restaurantForm.state}
                  onChange={(e) => setRestaurantForm({ ...restaurantForm, state: e.target.value })}
                />
              </div>
              <div>
                <label className="sr-label">Postal Code *</label>
                <input
                  className="sr-input"
                  required
                  value={restaurantForm.postalCode}
                  onChange={(e) => setRestaurantForm({ ...restaurantForm, postalCode: e.target.value })}
                />
              </div>
            </div>

            <div className="sr-grid-4" style={{ marginBottom: '1rem' }}>
              <div>
                <label className="sr-label">Currency</label>
                <input
                  className="sr-input"
                  value={restaurantForm.currency}
                  onChange={(e) => setRestaurantForm({ ...restaurantForm, currency: e.target.value })}
                />
              </div>
              <div>
                <label className="sr-label">Tax Rate (%)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="50"
                  className="sr-input"
                  value={restaurantForm.taxRatePercent}
                  onChange={(e) => setRestaurantForm({ ...restaurantForm, taxRatePercent: e.target.value })}
                />
              </div>
              <div>
                <label className="sr-label">Opening Time *</label>
                <input
                  type="time"
                  className="sr-input"
                  required
                  value={restaurantForm.openingTime}
                  onChange={(e) => setRestaurantForm({ ...restaurantForm, openingTime: e.target.value })}
                />
              </div>
              <div>
                <label className="sr-label">Closing Time *</label>
                <input
                  type="time"
                  className="sr-input"
                  required
                  value={restaurantForm.closingTime}
                  onChange={(e) => setRestaurantForm({ ...restaurantForm, closingTime: e.target.value })}
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: '1.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.88rem' }}>
                <input
                  type="checkbox"
                  checked={restaurantForm.taxEnabled}
                  onChange={(e) => setRestaurantForm({ ...restaurantForm, taxEnabled: e.target.checked })}
                />
                Enable Tax Calculation
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.88rem' }}>
                <input
                  type="checkbox"
                  checked={restaurantForm.taxInclusive}
                  onChange={(e) => setRestaurantForm({ ...restaurantForm, taxInclusive: e.target.checked })}
                />
                Menu Prices Are Tax-Inclusive
              </label>
            </div>

            <div className="sr-grid-2" style={{ marginBottom: '1rem' }}>
              <div>
                <label className="sr-label">Guest Wi-Fi SSID</label>
                <input
                  className="sr-input"
                  value={restaurantForm.wifiSsid}
                  onChange={(e) => setRestaurantForm({ ...restaurantForm, wifiSsid: e.target.value })}
                />
              </div>
              <div>
                <label className="sr-label">Guest Wi-Fi Password</label>
                <input
                  className="sr-input"
                  value={restaurantForm.wifiPassword}
                  onChange={(e) => setRestaurantForm({ ...restaurantForm, wifiPassword: e.target.value })}
                />
              </div>
            </div>

            <div style={{ marginBottom: '1.5rem' }}>
              <label className="sr-label">Google Review URL</label>
              <input
                type="url"
                className="sr-input"
                value={restaurantForm.googleReviewUrl}
                onChange={(e) => setRestaurantForm({ ...restaurantForm, googleReviewUrl: e.target.value })}
                placeholder="https://g.page/r/..."
              />
            </div>

            <div className="sr-alert sr-alert-warning" style={{ marginBottom: '1.25rem', fontSize: '0.84rem' }}>
              External integrations (<strong>Razorpay</strong>, <strong>WhatsApp Business Cloud API</strong>, and{' '}
              <strong>Cloudinary</strong>) start as <strong>Not Configured</strong>. You can add credentials later in{' '}
              Owner Settings.
            </div>

            <button className="sr-btn sr-btn-primary" type="submit" disabled={submitting}>
              {submitting ? 'Saving Restaurant Profile...' : 'Complete Setup & Open Owner Portal'}
            </button>
          </form>
        )}
      </motion.div>
    </div>
  );
}
