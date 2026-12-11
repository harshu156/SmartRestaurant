import { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { api, extractApiError } from '../../services/api.js';

function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

export default function OwnerReportsPage() {
  const [type, setType] = useState('sales');
  const [from, setFrom] = useState(daysAgo(29));
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/reports/data', { params: { type, from, to } });
      setRows(res.data.data.rows || []);
      setError('');
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  }, [type, from, to]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const exportUrl = (format) => {
    const base = import.meta.env.VITE_API_BASE_URL || '/api';
    return `${base}/reports/export?type=${encodeURIComponent(type)}&format=${encodeURIComponent(format)}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  };

  const headers = rows.length > 0 ? Object.keys(rows[0]) : [];

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
        <div>
          <h1 style={{ fontSize: '2rem' }}>Reports & Exports</h1>
          <p style={{ color: 'var(--text-secondary)', margin: '0.2rem 0 0', fontSize: '0.9rem' }}>
            Generate verified sales, order, dish performance, and inventory reports from PostgreSQL.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <a href={exportUrl('csv')} className="sr-btn sr-btn-secondary sr-btn-sm">
            <Download size={14} /> Download CSV
          </a>
          <a href={exportUrl('pdf')} className="sr-btn sr-btn-primary sr-btn-sm">
            <Download size={14} /> Download PDF
          </a>
        </div>
      </div>

      <div className="sr-card" style={{ padding: '1rem', marginBottom: '1rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
        {[
          { key: 'sales', label: 'Daily Sales' },
          { key: 'orders', label: 'Order Report' },
          { key: 'food', label: 'Food Performance' },
          { key: 'inventory', label: 'Inventory Report' },
        ].map((tab) => (
          <button
            key={tab.key}
            className={`sr-btn sr-btn-sm ${type === tab.key ? 'sr-btn-primary' : 'sr-btn-secondary'}`}
            onClick={() => setType(tab.key)}
          >
            {tab.label}
          </button>
        ))}
        <div style={{ marginLeft: 'auto', display: 'flex', gap: '0.5rem' }}>
          <input type="date" className="sr-input" style={{ width: 150 }} value={from} onChange={(e) => setFrom(e.target.value)} />
          <input type="date" className="sr-input" style={{ width: 150 }} value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>

      {error && <div className="sr-alert sr-alert-error" style={{ marginBottom: '1rem' }}>{error}</div>}

      <section className="sr-card">
        {loading ? (
          <div className="sr-empty">Generating report...</div>
        ) : rows.length === 0 ? (
          <div className="sr-empty">No records found for this report and date range.</div>
        ) : (
          <div className="sr-table-wrap">
            <table className="sr-table">
              <thead>
                <tr>
                  {headers.map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => (
                  <tr key={idx}>
                    {headers.map((h) => (
                      <td key={h}>{String(row[h] ?? '—')}</td>
                    ))}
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
