import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardList, IndianRupee, Star, XCircle } from 'lucide-react';
import { api, extractApiError } from '../../services/api.js';
import { createSocketConnection } from '../../services/socket.js';
import { formatCurrency } from '../../utils/format.js';

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function daysAgoIso(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

export default function OwnerDashboardPage() {
  const [from, setFrom] = useState(todayIso());
  const [to, setTo] = useState(todayIso());
  const [metrics, setMetrics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadMetrics = useCallback(async () => {
    try {
      const res = await api.get('/reports/dashboard', { params: { from, to } });
      setMetrics(res.data.data);
      setError('');
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    loadMetrics();
  }, [loadMetrics]);

  useEffect(() => {
    const socket = createSocketConnection();
    socket.on('order:new', loadMetrics);
    socket.on('order:updated', loadMetrics);
    return () => socket.disconnect();
  }, [loadMetrics]);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
        <div>
          <h1 style={{ fontSize: '2rem' }}>Restaurant Overview</h1>
          <p style={{ color: 'var(--text-secondary)', margin: '0.25rem 0 0', fontSize: '0.9rem' }}>
            Live operational metrics computed directly from PostgreSQL records.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button
            className="sr-btn sr-btn-secondary sr-btn-sm"
            onClick={() => {
              setFrom(todayIso());
              setTo(todayIso());
            }}
          >
            Today
          </button>
          <button
            className="sr-btn sr-btn-secondary sr-btn-sm"
            onClick={() => {
              setFrom(daysAgoIso(6));
              setTo(todayIso());
            }}
          >
            Last 7 Days
          </button>
          <button
            className="sr-btn sr-btn-secondary sr-btn-sm"
            onClick={() => {
              setFrom(daysAgoIso(29));
              setTo(todayIso());
            }}
          >
            Last 30 Days
          </button>
          <input type="date" className="sr-input" style={{ width: 150 }} value={from} onChange={(e) => setFrom(e.target.value)} />
          <input type="date" className="sr-input" style={{ width: 150 }} value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>

      {error && <div className="sr-alert sr-alert-error" style={{ marginBottom: '1rem' }}>{error}</div>}

      {loading || !metrics ? (
        <div className="sr-card sr-empty">Loading live dashboard statistics...</div>
      ) : (
        <>
          {/* KPI Cards */}
          <div className="sr-grid-4" style={{ marginBottom: '1.25rem' }}>
            <div className="sr-card" style={{ padding: '1.15rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                <span>Confirmed Sales</span>
                <IndianRupee size={17} color="var(--accent)" />
              </div>
              <div style={{ fontSize: '1.65rem', fontWeight: 700, marginTop: '0.35rem' }}>
                {formatCurrency(metrics.salesTotal)}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                Gross order value: {formatCurrency(metrics.grossOrderValue)}
              </div>
            </div>

            <div className="sr-card" style={{ padding: '1.15rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                <span>Total Orders</span>
                <ClipboardList size={17} color="var(--info)" />
              </div>
              <div style={{ fontSize: '1.65rem', fontWeight: 700, marginTop: '0.35rem' }}>
                {metrics.totalOrders}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--warning)' }}>
                {metrics.pendingOrders} pending / active
              </div>
            </div>

            <div className="sr-card" style={{ padding: '1.15rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                <span>Completed Orders</span>
                <CheckCircle2 size={17} color="var(--success)" />
              </div>
              <div style={{ fontSize: '1.65rem', fontWeight: 700, marginTop: '0.35rem' }}>
                {metrics.completedOrders}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                {metrics.feedback?.totalReviews > 0
                  ? `${metrics.feedback.averageRating}/5 avg (${metrics.feedback.totalReviews} reviews)`
                  : 'No reviews in range'}
              </div>
            </div>

            <div className="sr-card" style={{ padding: '1.15rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                <span>Cancelled Orders</span>
                <XCircle size={17} color="var(--danger)" />
              </div>
              <div style={{ fontSize: '1.65rem', fontWeight: 700, marginTop: '0.35rem' }}>
                {metrics.cancelledOrders}
              </div>
              <div style={{ fontSize: '0.78rem', color: metrics.lowStockAlerts.length > 0 ? 'var(--danger)' : 'var(--text-muted)' }}>
                {metrics.lowStockAlerts.length} low-stock alert{metrics.lowStockAlerts.length === 1 ? '' : 's'}
              </div>
            </div>
          </div>

          <div className="sr-grid-2" style={{ marginBottom: '1.25rem' }}>
            {/* Payment Summary */}
            <section className="sr-card" style={{ padding: '1.25rem' }}>
              <h2 style={{ fontSize: '1.4rem', marginBottom: '0.85rem' }}>Payment Method Summary</h2>
              <div className="sr-table-wrap">
                <table className="sr-table">
                  <thead>
                    <tr>
                      <th>Method</th>
                      <th>Paid Txns</th>
                      <th>Collected</th>
                    </tr>
                  </thead>
                  <tbody>
                    {metrics.paymentSummary.map((row) => (
                      <tr key={row.method}>
                        <td>{row.method.replace(/_/g, ' ')}</td>
                        <td>{row.count}</td>
                        <td><strong>{formatCurrency(row.amount)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Low-Stock Alerts */}
            <section className="sr-card" style={{ padding: '1.25rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.85rem' }}>
                <AlertTriangle size={18} color="var(--warning)" />
                <h2 style={{ fontSize: '1.4rem' }}>Low-Stock Alerts</h2>
              </div>
              {metrics.lowStockAlerts.length === 0 ? (
                <div className="sr-empty" style={{ padding: '1.5rem 0.5rem' }}>
                  No ingredients are currently below their low-stock threshold.
                </div>
              ) : (
                <div className="sr-table-wrap">
                  <table className="sr-table">
                    <thead>
                      <tr>
                        <th>Ingredient</th>
                        <th>Current</th>
                        <th>Threshold</th>
                      </tr>
                    </thead>
                    <tbody>
                      {metrics.lowStockAlerts.map((item) => (
                        <tr key={item.id}>
                          <td><strong>{item.name}</strong></td>
                          <td style={{ color: 'var(--danger)', fontWeight: 700 }}>
                            {item.currentStock} {item.unit}
                          </td>
                          <td>{item.lowStockThreshold} {item.unit}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          {/* Popular Items */}
          <section className="sr-card" style={{ padding: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.85rem' }}>
              <Star size={18} color="var(--accent)" />
              <h2 style={{ fontSize: '1.4rem' }}>Popular Food Items (Actual Orders)</h2>
            </div>
            {metrics.popularItems.length === 0 ? (
              <div className="sr-empty" style={{ padding: '1.5rem 0.5rem' }}>
                No orders recorded for the selected date range yet.
              </div>
            ) : (
              <div className="sr-table-wrap">
                <table className="sr-table">
                  <thead>
                    <tr>
                      <th>Dish</th>
                      <th>Quantity Sold</th>
                      <th>Revenue</th>
                    </tr>
                  </thead>
                  <tbody>
                    {metrics.popularItems.map((item) => (
                      <tr key={item.name}>
                        <td><strong>{item.name}</strong></td>
                        <td>{item.quantity}</td>
                        <td>{formatCurrency(item.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
