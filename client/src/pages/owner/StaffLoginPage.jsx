import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, KeyRound, ShieldAlert } from 'lucide-react';
import { extractApiError } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';

export default function StaffLoginPage() {
  const navigate = useNavigate();
  const { user, setupStatus, login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!setupStatus.ownerExists) {
      navigate('/setup', { replace: true });
      return;
    }
    if (user) {
      if (user.role === 'KITCHEN') navigate('/kitchen', { replace: true });
      else if (user.role === 'WAITER') navigate('/waiter', { replace: true });
      else navigate('/owner', { replace: true });
    }
  }, [user, setupStatus, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const loggedIn = await login(email.trim(), password);
      if (!setupStatus.restaurantConfigured && loggedIn.role === 'OWNER') {
        navigate('/setup', { replace: true });
      } else if (loggedIn.role === 'KITCHEN') {
        navigate('/kitchen', { replace: true });
      } else if (loggedIn.role === 'WAITER') {
        navigate('/waiter', { replace: true });
      } else {
        navigate('/owner', { replace: true });
      }
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '1.5rem' }}>
      <div className="sr-card" style={{ width: '100%', maxWidth: 420, padding: '2.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.45rem' }}>
          <KeyRound size={20} color="var(--accent)" />
          <h1 style={{ fontSize: '1.85rem' }}>Staff Portal Sign In</h1>
        </div>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', marginBottom: '1.5rem' }}>
          Authorized access for Restaurant Owner, Managers, Kitchen, Waitstaff, and Cashiers.
        </p>

        {error && (
          <div className="sr-alert sr-alert-error" style={{ marginBottom: '1rem', display: 'flex', gap: '0.5rem' }}>
            <ShieldAlert size={18} style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: '1rem' }}>
            <label className="sr-label">Staff Email</label>
            <input
              type="email"
              className="sr-input"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div style={{ marginBottom: '1.5rem' }}>
            <label className="sr-label">Password</label>
            <div style={{ position: 'relative' }}>
              <input
                type={showPassword ? 'text' : 'password'}
                className="sr-input"
                style={{ paddingRight: '2.5rem' }}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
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

          <button
            className="sr-btn sr-btn-primary"
            style={{ width: '100%' }}
            type="submit"
            disabled={submitting}
          >
            {submitting ? 'Signing In...' : 'Sign In'}
          </button>
        </form>

        <div style={{ marginTop: '1.25rem', textAlign: 'center', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
          <Link to="/">Back to Restaurant Home</Link>
        </div>
      </div>
    </div>
  );
}
