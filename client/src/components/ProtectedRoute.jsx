import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export function ProtectedRoute({ permissions = [], children }) {
  const { user, loading, hasAnyPermission } = useAuth();

  if (loading) {
    return (
      <div style={{ padding: '4rem', textAlign: 'center', color: 'var(--text-muted)' }}>
        Verifying session...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/staff/login" replace />;
  }

  if (permissions.length > 0 && !hasAnyPermission(permissions)) {
    return (
      <div style={{ maxWidth: 480, margin: '4rem auto', padding: '2rem' }} className="sr-card">
        <h2 style={{ fontSize: '1.6rem', marginBottom: '0.5rem' }}>Access Restricted</h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '1rem' }}>
          Your role ({user.role}) does not have permission to view this area.
        </p>
      </div>
    );
  }

  return children;
}
