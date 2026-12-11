import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, RotateCcw } from 'lucide-react';
import { api, extractApiError } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatCurrency, formatDateTime, getStatusBadgeClass } from '../../utils/format.js';

export default function OwnerPaymentsPage() {
  const { hasPermission } = useAuth();
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [refundTarget, setRefundTarget] = useState(null);
  const [refundForm, setRefundForm] = useState({ amount: '', reason: '' });

  const loadPayments = useCallback(async () => {
    try {
      const res = await api.get('/payments', {
        params: {
          ...(statusFilter ? { status: statusFilter } : {}),
          ...(methodFilter ? { method: methodFilter } : {}),
        },
      });
      setPayments(res.data.data || []);
      setError('');
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, methodFilter]);

  useEffect(() => {
    loadPayments();
  }, [loadPayments]);

  const handleVerifyCash = async (paymentId) => {
    setError('');
    setSuccess('');
    try {
      await api.post(`/payments/${paymentId}/verify-cash`);
      setSuccess('Cash payment verified and marked PAID.');
      await loadPayments();
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const handleRefund = async (e) => {
    e.preventDefault();
    if (!refundTarget) return;
    setError('');
    setSuccess('');
    try {
      await api.post(`/payments/${refundTarget.id}/refund`, refundForm);
      setRefundTarget(null);
      setRefundForm({ amount: '', reason: '' });
      setSuccess('Refund recorded.');
      await loadPayments();
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.25rem' }}>
        <h1 style={{ fontSize: '2rem' }}>Payments & Verification</h1>
        <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={loadPayments}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {error && <div className="sr-alert sr-alert-error" style={{ marginBottom: '1rem' }}>{error}</div>}
      {success && <div className="sr-alert sr-alert-success" style={{ marginBottom: '1rem' }}>{success}</div>}

      <div className="sr-card" style={{ padding: '1rem', marginBottom: '1rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
        <select className="sr-select" style={{ width: 200 }} value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)}>
          <option value="">All Payment Methods</option>
          <option value="ONLINE">Online (Razorpay)</option>
          <option value="CASH_AT_TABLE">Cash at Table</option>
          <option value="CASH_AT_COUNTER">Cash at Counter</option>
        </select>
        <select className="sr-select" style={{ width: 200 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All Payment Statuses</option>
          <option value="PENDING">PENDING</option>
          <option value="PAID">PAID</option>
          <option value="PARTIALLY_REFUNDED">PARTIALLY_REFUNDED</option>
          <option value="REFUNDED">REFUNDED</option>
          <option value="FAILED">FAILED</option>
        </select>
      </div>

      <section className="sr-card">
        {loading ? (
          <div className="sr-empty">Loading payment transactions...</div>
        ) : payments.length === 0 ? (
          <div className="sr-empty">No payment records found.</div>
        ) : (
          <div className="sr-table-wrap">
            <table className="sr-table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Table</th>
                  <th>Method</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Gateway / Ref</th>
                  <th>Date</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td><strong>{p.order?.orderNumber}</strong></td>
                    <td>{p.order?.table?.tableNumber || '—'}</td>
                    <td>{p.method.replace(/_/g, ' ')}</td>
                    <td>
                      <strong>{formatCurrency(p.amount)}</strong>
                      {p.refundedAmount > 0 && (
                        <div style={{ fontSize: '0.75rem', color: 'var(--danger)' }}>
                          Refunded: {formatCurrency(p.refundedAmount)}
                        </div>
                      )}
                    </td>
                    <td><span className={getStatusBadgeClass(p.status)}>{p.status}</span></td>
                    <td style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      {p.gatewayPaymentId || p.gateway || '—'}
                      {p.verifiedBy && <div>By {p.verifiedBy.name}</div>}
                    </td>
                    <td style={{ fontSize: '0.8rem' }}>{formatDateTime(p.paidAt || p.createdAt)}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        {p.status === 'PENDING' && p.method !== 'ONLINE' && p.order?.status !== 'CANCELLED' && hasPermission('payments:verify') && (
                          <button className="sr-btn sr-btn-success sr-btn-sm" onClick={() => handleVerifyCash(p.id)}>
                            <CheckCircle2 size={14} /> Verify Cash
                          </button>
                        )}
                        {['PAID', 'PARTIALLY_REFUNDED'].includes(p.status) && hasPermission('payments:refund') && (
                          <button
                            className="sr-btn sr-btn-secondary sr-btn-sm"
                            onClick={() => {
                              setRefundTarget(p);
                              setRefundForm({
                                amount: (p.amount - p.refundedAmount).toFixed(2),
                                reason: '',
                              });
                            }}
                          >
                            <RotateCcw size={14} /> Refund
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {refundTarget && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 70, display: 'grid', placeItems: 'center', padding: '1rem' }}>
          <form onSubmit={handleRefund} className="sr-card" style={{ maxWidth: 420, width: '100%', padding: '1.5rem' }}>
            <h3 style={{ fontSize: '1.4rem', marginBottom: '0.5rem' }}>
              Record Refund ({refundTarget.order?.orderNumber})
            </h3>
            <div style={{ marginBottom: '0.75rem' }}>
              <label className="sr-label">Refund Amount (Max {formatCurrency(refundTarget.amount - refundTarget.refundedAmount)})</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={refundTarget.amount - refundTarget.refundedAmount}
                required
                className="sr-input"
                value={refundForm.amount}
                onChange={(e) => setRefundForm({ ...refundForm, amount: e.target.value })}
              />
            </div>
            <div style={{ marginBottom: '1rem' }}>
              <label className="sr-label">Reason *</label>
              <textarea
                className="sr-textarea"
                required
                minLength={3}
                rows={2}
                value={refundForm.reason}
                onChange={(e) => setRefundForm({ ...refundForm, reason: e.target.value })}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button type="button" className="sr-btn sr-btn-secondary" onClick={() => setRefundTarget(null)}>Cancel</button>
              <button type="submit" className="sr-btn sr-btn-danger">Confirm Refund</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
