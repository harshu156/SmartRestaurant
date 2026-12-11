import { useCallback, useEffect, useState } from 'react';
import { Database, MessageSquare, Save, ShieldCheck, Upload } from 'lucide-react';
import { api, extractApiError } from '../../services/api.js';
import { formatDateTime } from '../../utils/format.js';

export default function OwnerSettingsPage() {
  const [restaurant, setRestaurant] = useState(null);
  const [integrations, setIntegrations] = useState(null);
  const [backups, setBackups] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [logoFile, setLogoFile] = useState(null);
  const [rzpForm, setRzpForm] = useState({ keyId: '', keySecret: '', webhookSecret: '' });
  const [waForm, setWaForm] = useState({ phoneNumberId: '', accessToken: '', apiVersion: 'v21.0', ownerPhone: '' });
  const [cldForm, setCldForm] = useState({ cloudName: '', apiKey: '', apiSecret: '' });

  const loadAll = useCallback(async () => {
    try {
      const [setRes, bkpRes, notifRes, auditRes] = await Promise.all([
        api.get('/settings/admin'),
        api.get('/backups').catch(() => ({ data: { data: [] } })),
        api.get('/reports/notifications').catch(() => ({ data: { data: [] } })),
        api.get('/reports/audit-logs').catch(() => ({ data: { data: [] } })),
      ]);

      const r = setRes.data.data.restaurant;
      const ints = setRes.data.data.integrations;
      setRestaurant(r);
      setIntegrations(ints);
      setRzpForm((prev) => ({ ...prev, keyId: ints.RAZORPAY.config.keyId || '' }));
      setWaForm((prev) => ({
        ...prev,
        phoneNumberId: ints.WHATSAPP.config.phoneNumberId || '',
        apiVersion: ints.WHATSAPP.config.apiVersion || 'v21.0',
        ownerPhone: ints.WHATSAPP.config.ownerPhone || '',
      }));
      setCldForm((prev) => ({
        ...prev,
        cloudName: ints.CLOUDINARY.config.cloudName || '',
        apiKey: ints.CLOUDINARY.config.apiKey || '',
      }));

      setBackups(bkpRes.data.data || []);
      setNotifications(notifRes.data.data || []);
      setAuditLogs(auditRes.data.data || []);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveRestaurant = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      if (logoFile) {
        const fd = new FormData();
        fd.append('image', logoFile);
        await api.post('/settings/logo', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
        setLogoFile(null);
      }
      await api.put('/settings/restaurant', restaurant);
      setSuccess('Restaurant settings saved.');
      await loadAll();
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const handleSaveIntegration = async (provider, payload) => {
    setError('');
    setSuccess('');
    try {
      await api.put(`/settings/integrations/${provider}`, payload);
      setSuccess(`${provider} credentials encrypted and saved.`);
      await loadAll();
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const handleClearIntegration = async (provider) => {
    setError('');
    setSuccess('');
    try {
      await api.delete(`/settings/integrations/${provider}`);
      setSuccess(`${provider} marked Not Configured.`);
      await loadAll();
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const handleRunBackup = async () => {
    setError('');
    setSuccess('');
    try {
      const res = await api.post('/backups/run');
      setSuccess(`PostgreSQL backup created: ${res.data.data.fileName}`);
      await loadAll();
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const handleSendDailySummary = async () => {
    setError('');
    setSuccess('');
    try {
      const res = await api.post('/reports/notifications/daily-summary');
      const status = res.data.data.status;
      setSuccess(`Daily summary dispatch status: ${status}`);
      await loadAll();
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  if (loading || !restaurant) {
    return <div className="sr-card sr-empty">Loading restaurant settings...</div>;
  }

  return (
    <div style={{ display: 'grid', gap: '1.5rem' }}>
      <h1 style={{ fontSize: '2rem' }}>Settings, Integrations & Backups</h1>

      {error && <div className="sr-alert sr-alert-error">{error}</div>}
      {success && <div className="sr-alert sr-alert-success">{success}</div>}

      {/* Restaurant Profile Form */}
      <form onSubmit={handleSaveRestaurant} className="sr-card" style={{ padding: '1.5rem' }}>
        <h2 style={{ fontSize: '1.45rem', marginBottom: '1rem' }}>Restaurant Profile, Taxes & Wi-Fi</h2>

        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1rem' }}>
          {restaurant.logoUrl && (
            <img src={restaurant.logoUrl} alt="Logo" style={{ width: 56, height: 56, borderRadius: 8, objectFit: 'cover' }} />
          )}
          <div>
            <label className="sr-label">Update Logo</label>
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setLogoFile(e.target.files?.[0] || null)} />
          </div>
        </div>

        <div className="sr-grid-2" style={{ marginBottom: '0.85rem' }}>
          <div>
            <label className="sr-label">Restaurant Name *</label>
            <input className="sr-input" required value={restaurant.name || ''} onChange={(e) => setRestaurant({ ...restaurant, name: e.target.value })} />
          </div>
          <div>
            <label className="sr-label">Contact Phone *</label>
            <input className="sr-input" required value={restaurant.phone || ''} onChange={(e) => setRestaurant({ ...restaurant, phone: e.target.value })} />
          </div>
        </div>

        <div className="sr-grid-2" style={{ marginBottom: '0.85rem' }}>
          <div>
            <label className="sr-label">Email *</label>
            <input type="email" className="sr-input" required value={restaurant.email || ''} onChange={(e) => setRestaurant({ ...restaurant, email: e.target.value })} />
          </div>
          <div>
            <label className="sr-label">GSTIN</label>
            <input className="sr-input" value={restaurant.gstin || ''} onChange={(e) => setRestaurant({ ...restaurant, gstin: e.target.value })} />
          </div>
        </div>

        <div className="sr-grid-4" style={{ marginBottom: '0.85rem' }}>
          <div>
            <label className="sr-label">Address Line 1 *</label>
            <input className="sr-input" required value={restaurant.addressLine1 || ''} onChange={(e) => setRestaurant({ ...restaurant, addressLine1: e.target.value })} />
          </div>
          <div>
            <label className="sr-label">City *</label>
            <input className="sr-input" required value={restaurant.city || ''} onChange={(e) => setRestaurant({ ...restaurant, city: e.target.value })} />
          </div>
          <div>
            <label className="sr-label">State *</label>
            <input className="sr-input" required value={restaurant.state || ''} onChange={(e) => setRestaurant({ ...restaurant, state: e.target.value })} />
          </div>
          <div>
            <label className="sr-label">Postal Code *</label>
            <input className="sr-input" required value={restaurant.postalCode || ''} onChange={(e) => setRestaurant({ ...restaurant, postalCode: e.target.value })} />
          </div>
        </div>

        <div className="sr-grid-4" style={{ marginBottom: '0.85rem' }}>
          <div>
            <label className="sr-label">Tax Rate (%)</label>
            <input type="number" step="0.01" className="sr-input" value={restaurant.taxRatePercent ?? 5} onChange={(e) => setRestaurant({ ...restaurant, taxRatePercent: e.target.value })} />
          </div>
          <div>
            <label className="sr-label">Opening Time *</label>
            <input type="time" className="sr-input" required value={restaurant.openingTime || ''} onChange={(e) => setRestaurant({ ...restaurant, openingTime: e.target.value })} />
          </div>
          <div>
            <label className="sr-label">Closing Time *</label>
            <input type="time" className="sr-input" required value={restaurant.closingTime || ''} onChange={(e) => setRestaurant({ ...restaurant, closingTime: e.target.value })} />
          </div>
          <div>
            <label className="sr-label">Base Prep Mins</label>
            <input type="number" className="sr-input" value={restaurant.defaultPrepTimeMinutes ?? 15} onChange={(e) => setRestaurant({ ...restaurant, defaultPrepTimeMinutes: e.target.value })} />
          </div>
        </div>

        <div style={{ display: 'flex', gap: '1.5rem', marginBottom: '0.85rem', flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.88rem' }}>
            <input type="checkbox" checked={Boolean(restaurant.taxEnabled)} onChange={(e) => setRestaurant({ ...restaurant, taxEnabled: e.target.checked })} />
            Enable Tax
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.88rem' }}>
            <input type="checkbox" checked={Boolean(restaurant.taxInclusive)} onChange={(e) => setRestaurant({ ...restaurant, taxInclusive: e.target.checked })} />
            Prices Tax-Inclusive
          </label>
        </div>

        <div className="sr-grid-3" style={{ marginBottom: '1rem' }}>
          <div>
            <label className="sr-label">Guest Wi-Fi SSID</label>
            <input className="sr-input" value={restaurant.wifiSsid || ''} onChange={(e) => setRestaurant({ ...restaurant, wifiSsid: e.target.value })} />
          </div>
          <div>
            <label className="sr-label">Guest Wi-Fi Password</label>
            <input className="sr-input" value={restaurant.wifiPassword || ''} onChange={(e) => setRestaurant({ ...restaurant, wifiPassword: e.target.value })} />
          </div>
          <div>
            <label className="sr-label">Google Review URL</label>
            <input type="url" className="sr-input" value={restaurant.googleReviewUrl || ''} onChange={(e) => setRestaurant({ ...restaurant, googleReviewUrl: e.target.value })} />
          </div>
        </div>

        <button className="sr-btn sr-btn-primary" type="submit">
          <Save size={15} /> Save Restaurant Settings
        </button>
      </form>

      {/* External Integrations */}
      <section className="sr-card" style={{ padding: '1.5rem' }}>
        <h2 style={{ fontSize: '1.45rem', marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: 8 }}>
          <ShieldCheck size={19} color="var(--accent)" /> External Integrations (Encrypted Storage)
        </h2>
        <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', marginBottom: '1.25rem' }}>
          Unconfigured services are explicitly marked <strong>Not Configured</strong> and never simulated.
        </p>

        <div className="sr-grid-3">
          {/* Razorpay */}
          <div className="sr-card" style={{ padding: '1rem', background: 'var(--bg-canvas)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem' }}>
              <strong>Razorpay Payments</strong>
              <span className={`sr-badge ${integrations.RAZORPAY.configured ? 'sr-badge-success' : 'sr-badge-neutral'}`}>
                {integrations.RAZORPAY.statusLabel}
              </span>
            </div>
            <input className="sr-input" style={{ marginBottom: '0.5rem' }} placeholder="Key ID" value={rzpForm.keyId} onChange={(e) => setRzpForm({ ...rzpForm, keyId: e.target.value })} />
            <input type="password" className="sr-input" style={{ marginBottom: '0.5rem' }} placeholder={integrations.RAZORPAY.config.hasKeySecret ? 'Key Secret (saved — enter to replace)' : 'Key Secret'} value={rzpForm.keySecret} onChange={(e) => setRzpForm({ ...rzpForm, keySecret: e.target.value })} />
            <input type="password" className="sr-input" style={{ marginBottom: '0.75rem' }} placeholder="Webhook Secret (optional)" value={rzpForm.webhookSecret} onChange={(e) => setRzpForm({ ...rzpForm, webhookSecret: e.target.value })} />
            <div style={{ display: 'flex', gap: '0.4rem' }}>
              <button className="sr-btn sr-btn-primary sr-btn-sm" onClick={() => handleSaveIntegration('RAZORPAY', rzpForm)}>Save</button>
              <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={() => handleClearIntegration('RAZORPAY')}>Clear</button>
            </div>
          </div>

          {/* WhatsApp */}
          <div className="sr-card" style={{ padding: '1rem', background: 'var(--bg-canvas)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem' }}>
              <strong>WhatsApp Cloud API</strong>
              <span className={`sr-badge ${integrations.WHATSAPP.configured ? 'sr-badge-success' : 'sr-badge-neutral'}`}>
                {integrations.WHATSAPP.statusLabel}
              </span>
            </div>
            <input className="sr-input" style={{ marginBottom: '0.5rem' }} placeholder="Phone Number ID" value={waForm.phoneNumberId} onChange={(e) => setWaForm({ ...waForm, phoneNumberId: e.target.value })} />
            <input type="password" className="sr-input" style={{ marginBottom: '0.5rem' }} placeholder={integrations.WHATSAPP.config.hasAccessToken ? 'Access Token (saved — enter to replace)' : 'Access Token'} value={waForm.accessToken} onChange={(e) => setWaForm({ ...waForm, accessToken: e.target.value })} />
            <input className="sr-input" style={{ marginBottom: '0.75rem' }} placeholder="Owner Phone (with country code, e.g. 91...)" value={waForm.ownerPhone} onChange={(e) => setWaForm({ ...waForm, ownerPhone: e.target.value })} />
            <div style={{ display: 'flex', gap: '0.4rem' }}>
              <button className="sr-btn sr-btn-primary sr-btn-sm" onClick={() => handleSaveIntegration('WHATSAPP', waForm)}>Save</button>
              <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={() => handleClearIntegration('WHATSAPP')}>Clear</button>
            </div>
          </div>

          {/* Cloudinary */}
          <div className="sr-card" style={{ padding: '1rem', background: 'var(--bg-canvas)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem' }}>
              <strong>Cloudinary Storage</strong>
              <span className={`sr-badge ${integrations.CLOUDINARY.configured ? 'sr-badge-success' : 'sr-badge-neutral'}`}>
                {integrations.CLOUDINARY.statusLabel}
              </span>
            </div>
            <input className="sr-input" style={{ marginBottom: '0.5rem' }} placeholder="Cloud Name" value={cldForm.cloudName} onChange={(e) => setCldForm({ ...cldForm, cloudName: e.target.value })} />
            <input className="sr-input" style={{ marginBottom: '0.5rem' }} placeholder="API Key" value={cldForm.apiKey} onChange={(e) => setCldForm({ ...cldForm, apiKey: e.target.value })} />
            <input type="password" className="sr-input" style={{ marginBottom: '0.75rem' }} placeholder={integrations.CLOUDINARY.config.hasApiSecret ? 'API Secret (saved — enter to replace)' : 'API Secret'} value={cldForm.apiSecret} onChange={(e) => setCldForm({ ...cldForm, apiSecret: e.target.value })} />
            <div style={{ display: 'flex', gap: '0.4rem' }}>
              <button className="sr-btn sr-btn-primary sr-btn-sm" onClick={() => handleSaveIntegration('CLOUDINARY', cldForm)}>Save</button>
              <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={() => handleClearIntegration('CLOUDINARY')}>Clear</button>
            </div>
          </div>
        </div>
      </section>

      {/* Backups & WhatsApp Notification Logs */}
      <div className="sr-grid-2">
        <section className="sr-card" style={{ padding: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
            <h2 style={{ fontSize: '1.35rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Database size={18} color="var(--accent)" /> PostgreSQL Backups
            </h2>
            <button className="sr-btn sr-btn-primary sr-btn-sm" onClick={handleRunBackup}>
              <Upload size={14} /> Run Backup Now
            </button>
          </div>
          {backups.length === 0 ? (
            <div className="sr-empty" style={{ padding: '1rem' }}>No backup files created yet.</div>
          ) : (
            <div className="sr-table-wrap">
              <table className="sr-table">
                <thead>
                  <tr>
                    <th>Backup File</th>
                    <th>Size</th>
                    <th>Created</th>
                  </tr>
                </thead>
                <tbody>
                  {backups.map((b) => (
                    <tr key={b.fileName}>
                      <td style={{ fontSize: '0.8rem' }}>{b.fileName}</td>
                      <td>{(b.sizeBytes / 1024).toFixed(1)} KB</td>
                      <td style={{ fontSize: '0.8rem' }}>{formatDateTime(b.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="sr-card" style={{ padding: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
            <h2 style={{ fontSize: '1.35rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <MessageSquare size={18} color="var(--accent)" /> WhatsApp Notifications
            </h2>
            <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={handleSendDailySummary}>
              Trigger Daily Summary
            </button>
          </div>
          {notifications.length === 0 ? (
            <div className="sr-empty" style={{ padding: '1rem' }}>No notification events recorded yet.</div>
          ) : (
            <div className="sr-table-wrap">
              <table className="sr-table">
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Status</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {notifications.slice(0, 10).map((n) => (
                    <tr key={n.id}>
                      <td>{n.eventType}</td>
                      <td><span className="sr-badge sr-badge-neutral">{n.status}</span></td>
                      <td style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                        {n.errorMessage || n.externalMessageId || formatDateTime(n.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Audit Logs */}
      <section className="sr-card" style={{ padding: '1.25rem' }}>
        <h2 style={{ fontSize: '1.35rem', marginBottom: '0.85rem' }}>Security Audit Log</h2>
        {auditLogs.length === 0 ? (
          <div className="sr-empty" style={{ padding: '1rem' }}>No audit entries recorded yet.</div>
        ) : (
          <div className="sr-table-wrap">
            <table className="sr-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Entity</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.slice(0, 25).map((log) => (
                  <tr key={log.id}>
                    <td style={{ fontSize: '0.78rem' }}>{formatDateTime(log.createdAt)}</td>
                    <td style={{ fontSize: '0.82rem' }}>{log.actorEmail || 'System'} ({log.actorRole || 'N/A'})</td>
                    <td><strong>{log.action}</strong></td>
                    <td style={{ fontSize: '0.8rem' }}>{log.entityType} {log.entityId ? `#${log.entityId.slice(0, 8)}` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
