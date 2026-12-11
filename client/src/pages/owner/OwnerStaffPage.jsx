import { useCallback, useEffect, useState } from 'react';
import { KeyRound, Shield, UserPlus, X } from 'lucide-react';
import { api, extractApiError } from '../../services/api.js';

export default function OwnerStaffPage() {
  const [staff, setStaff] = useState([]);
  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [form, setForm] = useState({ name: '', email: '', phone: '', roleId: '', password: '' });
  const [permModalUser, setPermModalUser] = useState(null);
  const [overrideMap, setOverrideMap] = useState({});
  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [staffRes, metaRes] = await Promise.all([api.get('/staff'), api.get('/staff/meta')]);
      setStaff(staffRes.data.data || []);
      const r = metaRes.data.data.roles || [];
      setRoles(r);
      setPermissions(metaRes.data.data.permissions || []);
      setForm((prev) => ({
        ...prev,
        roleId: prev.roleId || r.find((x) => x.name === 'WAITER')?.id || r[0]?.id || '',
      }));
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateStaff = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      await api.post('/staff', form);
      setForm({ name: '', email: '', phone: '', roleId: roles[0]?.id || '', password: '' });
      setSuccess('Staff member account created.');
      await loadData();
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const handleToggleActive = async (member) => {
    setError('');
    try {
      await api.patch(`/staff/${member.id}`, { isActive: !member.isActive });
      await loadData();
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const handleChangeRole = async (memberId, roleId) => {
    setError('');
    try {
      await api.patch(`/staff/${memberId}`, { roleId });
      await loadData();
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const openPermModal = (member) => {
    setPermModalUser(member);
    const map = {};
    for (const ov of member.overrides || []) {
      map[ov.permissionCode] = ov.granted ? 'GRANT' : 'DENY';
    }
    setOverrideMap(map);
  };

  const handleSavePermissions = async () => {
    if (!permModalUser) return;
    setError('');
    const overrides = Object.entries(overrideMap)
      .filter(([, mode]) => mode === 'GRANT' || mode === 'DENY')
      .map(([permissionCode, mode]) => ({
        permissionCode,
        granted: mode === 'GRANT',
      }));

    try {
      await api.put(`/staff/${permModalUser.id}/permissions`, { overrides });
      setPermModalUser(null);
      setSuccess('Staff permissions updated.');
      await loadData();
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!resetTarget) return;
    setError('');
    try {
      await api.post(`/staff/${resetTarget.id}/reset-password`, { newPassword });
      setResetTarget(null);
      setNewPassword('');
      setSuccess('Password reset and existing sessions invalidated.');
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  return (
    <div>
      <h1 style={{ fontSize: '2rem', marginBottom: '1.25rem' }}>Staff & Role Permissions</h1>

      {error && <div className="sr-alert sr-alert-error" style={{ marginBottom: '1rem' }}>{error}</div>}
      {success && <div className="sr-alert sr-alert-success" style={{ marginBottom: '1rem' }}>{success}</div>}

      <form onSubmit={handleCreateStaff} className="sr-card" style={{ padding: '1.25rem', marginBottom: '1.25rem' }}>
        <h2 style={{ fontSize: '1.35rem', marginBottom: '0.85rem', display: 'flex', alignItems: 'center', gap: 8 }}>
          <UserPlus size={18} color="var(--accent)" /> Add Staff Member
        </h2>
        <div className="sr-grid-3" style={{ marginBottom: '0.75rem' }}>
          <div>
            <label className="sr-label">Full Name *</label>
            <input className="sr-input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <label className="sr-label">Email *</label>
            <input type="email" className="sr-input" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div>
            <label className="sr-label">Phone</label>
            <input className="sr-input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
        </div>
        <div className="sr-grid-2" style={{ marginBottom: '0.9rem' }}>
          <div>
            <label className="sr-label">Role *</label>
            <select className="sr-select" value={form.roleId} onChange={(e) => setForm({ ...form, roleId: e.target.value })}>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>{r.name} — {r.description}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="sr-label">Initial Password * (8+ chars, upper, lower, number)</label>
            <input
              type="password"
              className="sr-input"
              required
              minLength={8}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </div>
        </div>
        <button className="sr-btn sr-btn-primary" type="submit">Create Staff Account</button>
      </form>

      <section className="sr-card">
        {loading ? (
          <div className="sr-empty">Loading staff accounts...</div>
        ) : (
          <div className="sr-table-wrap">
            <table className="sr-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {staff.map((m) => (
                  <tr key={m.id}>
                    <td><strong>{m.name}</strong></td>
                    <td>{m.email}</td>
                    <td>
                      <select
                        className="sr-select"
                        style={{ width: 140, padding: '0.35rem 0.5rem' }}
                        value={m.roleId}
                        onChange={(e) => handleChangeRole(m.id, e.target.value)}
                      >
                        {roles.map((r) => (
                          <option key={r.id} value={r.id}>{r.name}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <span className={`sr-badge ${m.isActive ? 'sr-badge-success' : 'sr-badge-danger'}`}>
                        {m.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={() => openPermModal(m)}>
                          <Shield size={14} /> Permissions
                        </button>
                        <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={() => setResetTarget(m)}>
                          <KeyRound size={14} /> Reset Password
                        </button>
                        <button
                          className={`sr-btn sr-btn-sm ${m.isActive ? 'sr-btn-danger' : 'sr-btn-success'}`}
                          onClick={() => handleToggleActive(m)}
                        >
                          {m.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Permission Override Modal */}
      {permModalUser && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 70, display: 'grid', placeItems: 'center', padding: '1rem' }}>
          <div className="sr-card" style={{ maxWidth: 620, width: '100%', padding: '1.5rem', maxHeight: '85vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ fontSize: '1.4rem' }}>Custom Permissions: {permModalUser.name}</h3>
              <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={() => setPermModalUser(null)}>
                <X size={15} />
              </button>
            </div>
            <div style={{ display: 'grid', gap: '0.45rem', marginBottom: '1rem' }}>
              {permissions.map((perm) => (
                <div
                  key={perm.code}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '0.45rem 0.65rem',
                    border: '1px solid var(--border)',
                    borderRadius: 6,
                    fontSize: '0.84rem',
                  }}
                >
                  <div>
                    <strong>{perm.code}</strong>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{perm.description}</div>
                  </div>
                  <select
                    className="sr-select"
                    style={{ width: 135, padding: '0.3rem 0.45rem' }}
                    value={overrideMap[perm.code] || 'DEFAULT'}
                    onChange={(e) => setOverrideMap({ ...overrideMap, [perm.code]: e.target.value })}
                  >
                    <option value="DEFAULT">Role Default</option>
                    <option value="GRANT">Force Grant</option>
                    <option value="DENY">Force Deny</option>
                  </select>
                </div>
              ))}
            </div>
            <button className="sr-btn sr-btn-primary" onClick={handleSavePermissions}>Save Permission Overrides</button>
          </div>
        </div>
      )}

      {/* Password Reset Modal */}
      {resetTarget && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 70, display: 'grid', placeItems: 'center', padding: '1rem' }}>
          <form onSubmit={handleResetPassword} className="sr-card" style={{ maxWidth: 400, width: '100%', padding: '1.5rem' }}>
            <h3 style={{ fontSize: '1.4rem', marginBottom: '0.75rem' }}>Reset Password: {resetTarget.name}</h3>
            <label className="sr-label">New Password * (8+ chars, upper, lower, number)</label>
            <input
              type="password"
              className="sr-input"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
              <button type="button" className="sr-btn sr-btn-secondary" onClick={() => setResetTarget(null)}>Cancel</button>
              <button type="submit" className="sr-btn sr-btn-primary">Reset Password</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
