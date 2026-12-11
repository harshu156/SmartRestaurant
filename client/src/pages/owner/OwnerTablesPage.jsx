import { useCallback, useEffect, useState } from 'react';
import { Copy, Download, ExternalLink, Plus, Printer, QrCode, RefreshCw, X } from 'lucide-react';
import { api, extractApiError } from '../../services/api.js';
import { getStatusBadgeClass } from '../../utils/format.js';

export default function OwnerTablesPage() {
  const [tables, setTables] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [form, setForm] = useState({ tableNumber: '', label: '', capacity: 4, section: '' });
  const [editingTable, setEditingTable] = useState(null);
  const [qrModal, setQrModal] = useState(null);

  const loadTables = useCallback(async () => {
    try {
      const res = await api.get('/tables');
      setTables(res.data.data || []);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTables();
  }, [loadTables]);

  const handleSaveTable = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      if (editingTable) {
        await api.patch(`/tables/${editingTable.id}`, form);
        setSuccess('Table updated.');
      } else {
        await api.post('/tables', form);
        setSuccess('Table created with a signed QR code.');
      }
      setEditingTable(null);
      setForm({ tableNumber: '', label: '', capacity: 4, section: '' });
      await loadTables();
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const toggleActive = async (table) => {
    try {
      await api.patch(`/tables/${table.id}`, { isActive: !table.isActive });
      await loadTables();
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const openQrModal = async (tableId) => {
    setError('');
    try {
      const res = await api.get(`/tables/${tableId}/qr`);
      setQrModal(res.data.data);
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const handleRegenerateQr = async (tableId) => {
    setError('');
    try {
      const res = await api.post(`/tables/${tableId}/qr/regenerate`);
      setQrModal(res.data.data);
      setSuccess('QR token regenerated. Previous QR codes for this table are permanently revoked.');
      await loadTables();
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const downloadPng = () => {
    if (!qrModal?.pngDataUrl) return;
    const link = document.createElement('a');
    link.href = qrModal.pngDataUrl;
    link.download = `table-${qrModal.tableNumber}-qr.png`;
    link.click();
  };

  const downloadSvg = () => {
    if (!qrModal?.svgMarkup) return;
    const blob = new Blob([qrModal.svgMarkup], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `table-${qrModal.tableNumber}-qr.svg`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <h1 style={{ fontSize: '2rem', marginBottom: '1.25rem' }}>Tables & QR Code Management</h1>

      {error && <div className="sr-alert sr-alert-error" style={{ marginBottom: '1rem' }}>{error}</div>}
      {success && <div className="sr-alert sr-alert-success" style={{ marginBottom: '1rem' }}>{success}</div>}

      <form onSubmit={handleSaveTable} className="sr-card" style={{ padding: '1.25rem', marginBottom: '1.25rem' }}>
        <h2 style={{ fontSize: '1.35rem', marginBottom: '0.85rem' }}>
          {editingTable ? `Edit Table ${editingTable.tableNumber}` : 'Add Restaurant Table'}
        </h2>
        <div className="sr-grid-4" style={{ marginBottom: '0.85rem' }}>
          <div>
            <label className="sr-label">Table Number *</label>
            <input
              className="sr-input"
              required
              placeholder="e.g., T-1"
              value={form.tableNumber}
              onChange={(e) => setForm({ ...form, tableNumber: e.target.value })}
            />
          </div>
          <div>
            <label className="sr-label">Label (Optional)</label>
            <input
              className="sr-input"
              placeholder="e.g., Window Corner"
              value={form.label}
              onChange={(e) => setForm({ ...form, label: e.target.value })}
            />
          </div>
          <div>
            <label className="sr-label">Section</label>
            <input
              className="sr-input"
              placeholder="e.g., Patio / AC Hall"
              value={form.section}
              onChange={(e) => setForm({ ...form, section: e.target.value })}
            />
          </div>
          <div>
            <label className="sr-label">Seats</label>
            <input
              type="number"
              min="1"
              max="40"
              className="sr-input"
              value={form.capacity}
              onChange={(e) => setForm({ ...form, capacity: e.target.value })}
            />
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button className="sr-btn sr-btn-primary" type="submit">
            <Plus size={15} /> {editingTable ? 'Update Table' : 'Create Table & Generate QR'}
          </button>
          {editingTable && (
            <button
              type="button"
              className="sr-btn sr-btn-secondary"
              onClick={() => {
                setEditingTable(null);
                setForm({ tableNumber: '', label: '', capacity: 4, section: '' });
              }}
            >
              Cancel
            </button>
          )}
        </div>
      </form>

      {loading ? (
        <div className="sr-card sr-empty">Loading tables...</div>
      ) : tables.length === 0 ? (
        <div className="sr-card sr-empty">No tables added yet. Create your first table above.</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '1rem' }}>
          {tables.map((t) => (
            <article key={t.id} className="sr-card" style={{ padding: '1.1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
                <div>
                  <h3 style={{ fontSize: '1.35rem' }}>Table {t.tableNumber}</h3>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    {[t.label, t.section, `${t.capacity} seats`].filter(Boolean).join(' • ')}
                  </div>
                </div>
                <span className={getStatusBadgeClass(t.isActive ? t.status : 'CANCELLED')}>
                  {t.isActive ? t.status : 'INACTIVE'}
                </span>
              </div>

              <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '0.85rem' }}>
                Active Orders: <strong>{t.activeOrders?.length || 0}</strong>
              </div>

              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                <button className="sr-btn sr-btn-primary sr-btn-sm" onClick={() => openQrModal(t.id)}>
                  <QrCode size={14} /> View QR
                </button>
                <button
                  className="sr-btn sr-btn-secondary sr-btn-sm"
                  onClick={() => {
                    setEditingTable(t);
                    setForm({
                      tableNumber: t.tableNumber,
                      label: t.label || '',
                      capacity: t.capacity,
                      section: t.section || '',
                    });
                  }}
                >
                  Edit
                </button>
                <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={() => toggleActive(t)}>
                  {t.isActive ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* QR Code Display, Download, Print & Regenerate Modal */}
      {qrModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 70, display: 'grid', placeItems: 'center', padding: '1rem' }}>
          <div className="sr-card" style={{ maxWidth: 440, width: '100%', padding: '1.5rem', textAlign: 'center', background: '#ffffff' }}>
            <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Cryptographically Signed Table QR</span>
              <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={() => setQrModal(null)}>
                <X size={15} />
              </button>
            </div>

            <h2 style={{ fontSize: '1.8rem', marginBottom: '0.2rem' }}>Table {qrModal.tableNumber}</h2>
            {qrModal.section && <div style={{ color: 'var(--text-secondary)', marginBottom: '0.75rem' }}>{qrModal.section}</div>}

            <img
              src={qrModal.pngDataUrl}
              alt={`Table ${qrModal.tableNumber} QR`}
              style={{ width: 240, height: 240, border: '1px solid var(--border)', borderRadius: 8, margin: '0 auto 0.75rem' }}
            />

            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>
              Scan to view menu, order, and call service
            </p>

            <div
              className="no-print"
              style={{
                fontSize: '0.72rem',
                color: 'var(--text-muted)',
                background: 'var(--bg-canvas)',
                border: '1px solid var(--border)',
                borderRadius: 6,
                padding: '0.4rem 0.55rem',
                marginBottom: '0.85rem',
                wordBreak: 'break-all',
              }}
            >
              {qrModal.qrUrl}
            </div>

            <div className="no-print" style={{ display: 'flex', justifyContent: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
              <a
                href={qrModal.qrUrl}
                target="_blank"
                rel="noreferrer"
                className="sr-btn sr-btn-primary sr-btn-sm"
              >
                <ExternalLink size={14} /> Open Menu
              </a>
              <button
                className="sr-btn sr-btn-secondary sr-btn-sm"
                onClick={() => {
                  navigator.clipboard?.writeText(qrModal.qrUrl);
                  setSuccess('Table QR URL copied to clipboard.');
                }}
              >
                <Copy size={14} /> Copy Link
              </button>
              <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={downloadPng}>
                <Download size={14} /> PNG
              </button>
              <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={downloadSvg}>
                <Download size={14} /> SVG
              </button>
              <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={() => window.print()}>
                <Printer size={14} /> Print
              </button>
              <button className="sr-btn sr-btn-danger sr-btn-sm" onClick={() => handleRegenerateQr(qrModal.tableId)}>
                <RefreshCw size={14} /> Regenerate Token
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
