import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, setCsrfToken } from '../services/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [setupStatus, setSetupStatus] = useState({
    ownerExists: true,
    restaurantConfigured: false,
    setupCompleted: false,
  });
  const [loading, setLoading] = useState(true);

  const refreshAuth = useCallback(async () => {
    setLoading(true);
    try {
      const statusRes = await api.get('/setup/status');
      setSetupStatus(statusRes.data.data);

      try {
        const meRes = await api.get('/auth/me');
        setUser(meRes.data.data.user);
        setCsrfToken(meRes.data.data.csrfToken);
      } catch {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  const login = async (email, password) => {
    const res = await api.post('/auth/login', { email, password });
    setUser(res.data.data.user);
    setCsrfToken(res.data.data.csrfToken);
    return res.data.data.user;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      setUser(null);
    }
  };

  const hasPermission = useCallback(
    (perm) => Boolean(user?.permissions?.includes(perm)),
    [user]
  );

  const hasAnyPermission = useCallback(
    (perms) => perms.some((p) => user?.permissions?.includes(p)),
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        setupStatus,
        setSetupStatus,
        loading,
        refreshAuth,
        login,
        logout,
        hasPermission,
        hasAnyPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
