import { useCallback, useEffect, useState } from 'react';
import { Printer, RefreshCw, Search, X } from 'lucide-react';
import { api, extractApiError } from '../../services/api.js';
import { createSocketConnection } from '../../services/socket.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatCurrency, formatDateTime, getStatusBadgeClass } from '../../utils/format.js';

const NEXT_STATUS_OPTIONS = {
  PLACED: ['ACCEPTED', 'PREPARING'],
  ACCEPTED: ['PREPARING', 'READY'],
  PREPARING: ['READY'],
  READY: ['SERVED', 'COMPLETED'],
  SERVED: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
};

export default function OwnerOrdersPage() {
  const { hasPermission } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [error, setError] = useState('');

  const [selectedOrder, setSelectedOrder] = useState(null);
  const [billData, setBillData] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');

  const loadOrders = useCallback(async () => {
    try {
      const res = await api.get('/orders', {
        params: {
          ...(statusFilter ? { status: statusFilter } : {}),
          ...(search.trim() ? { search: search.trim() } : {}),
        },
      });
      setOrders(res.data.data || []);
      setError('');
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    const socket = createSocketConnection();
    socket.on('order:new', loadOrders);
    socket.on('order:updated', loadOrders);
    return () => socket.disconnect();
  }, [loadOrders]);

  const handleStatusChange = async (orderId, status) => {
    try {
      await api.patch(`/orders/${orderId}/status`, { status });
      await loadOrders();
      if (selectedOrder?.id === orderId) {
        const res = await api.get(`/orders/${orderId}`);
        setSelectedOrder(res.data.data);
      }
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const handleCancelOrder = async (e) => {
    e.preventDefault();
    if (!cancelTarget) return;
    try {
      await api.post(`/orders/${cancelTarget.id}/cancel`, { reason: cancelReason });
      setCancelTarget(null);
      setCancelReason('');
      await loadOrders();
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const openBill = async (orderId) => {
    try {
      const res = await api.get(`/orders/${orderId}/bill`);
      setBillData(res.data.data);
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.25rem' }}>
        <h1 style={{ fontSize: '2rem' }}>Order Management</h1>
        <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={loadOrders}>
          <RefreshCw size={15} /> Refresh
        </button>
      </div>

      <div className="sr-card" style={{ padding: '1rem', marginBottom: '1rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: '1 1 240px' }}>
          <Search size={16} color="var(--text-muted)" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }} />
          <input
            className="sr-input"
            style={{ paddingLeft: '2.1rem' }}
            placeholder="Search by order number or table..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select className="sr-select" style={{ width: 190 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All Statuses</option>
          {['PLACED', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED', 'COMPLETED', 'CANCELLED'].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      {error && <div className="sr-alert sr-alert-error" style={{ marginBottom: '1rem' }}>{error}</div>}

      <div className="sr-card">
        {loading ? (
          <div className="sr-empty">Loading orders...</div>
        ) : orders.length === 0 ? (
          <div className="sr-empty">No orders found matching your filters.</div>
        ) : (
          <div className="sr-table-wrap">
            <table className="sr-table">
              <thead>
                <tr>
                  <th>Order #</th>
                  <th>Table</th>
                  <th>Status</th>
                  <th>Payment</th>
                  <th>Total</th>
                  <th>Time</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td><strong>{order.orderNumber}</strong></td>
                    <td>{order.table?.tableNumber}</td>
                    <td><span className={getStatusBadgeClass(order.status)}>{order.status}</span></td>
                    <td>
                      <span className={getStatusBadgeClass(order.paymentStatus)}>
                        {order.paymentMethod.replace(/_/g, ' ')} ({order.paymentStatus})
                      </span>
                    </td>
                    <td><strong>{formatCurrency(order.totalAmount)}</strong></td>
                    <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{formatDateTime(order.createdAt)}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={() => setSelectedOrder(order)}>
                          Details
                        </button>
                        <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={() => openBill(order.id)}>
                          <Printer size={14} /> Bill
                        </button>
                        {NEXT_STATUS_OPTIONS[order.status]?.[0] && hasPermission('orders:update') && (
                          <button
                            className="sr-btn sr-btn-primary sr-btn-sm"
                            onClick={() => handleStatusChange(order.id, NEXT_STATUS_OPTIONS[order.status][0])}
                          >
                            Mark {NEXT_STATUS_OPTIONS[order.status][0]}
                          </button>
                        )}
                        {!['COMPLETED', 'CANCELLED'].includes(order.status) && hasPermission('orders:cancel') && (
                          <button
                            className="sr-btn sr-btn-danger sr-btn-sm"
                            onClick={() => setCancelTarget(order)}
                          >
                            Cancel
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
      </div>

      {/* Order Detail Modal */}
      {selectedOrder && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 60, display: 'grid', placeItems: 'center', padding: '1rem' }}>
          <div className="sr-card" style={{ maxWidth: 560, width: '100%', padding: '1.5rem', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h2 style={{ fontSize: '1.5rem' }}>{selectedOrder.orderNumber}</h2>
              <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={() => setSelectedOrder(null)}>
                <X size={16} />
              </button>
            </div>
            <div style={{ fontSize: '0.88rem', marginBottom: '1rem' }}>
              <div><strong>Table:</strong> {selectedOrder.table?.tableNumber}</div>
              <div><strong>Status:</strong> {selectedOrder.status}</div>
              <div><strong>Payment:</strong> {selectedOrder.paymentMethod} ({selectedOrder.paymentStatus})</div>
              {selectedOrder.customerNote && <div><strong>Customer Note:</strong> {selectedOrder.customerNote}</div>}
              {selectedOrder.cancellationReason && (
                <div style={{ color: 'var(--danger)' }}><strong>Cancellation Reason:</strong> {selectedOrder.cancellationReason}</div>
              )}
            </div>
            <table className="sr-table" style={{ marginBottom: '1rem' }}>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Qty</th>
                  <th>Unit</th>
                  <th>Line Total</th>
                </tr>
              </thead>
              <tbody>
                {selectedOrder.items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      {item.itemNameSnapshot}
                      {item.specialInstructions && (
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                          Note: {item.specialInstructions}
                        </div>
                      )}
                    </td>
                    <td>{item.quantity}</td>
                    <td>{formatCurrency(item.unitPriceSnapshot)}</td>
                    <td>{formatCurrency(item.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ textAlign: 'right', fontSize: '0.9rem' }}>
              <div>Subtotal: {formatCurrency(selectedOrder.subtotal)}</div>
              <div>Tax ({selectedOrder.taxRatePercent}%): {formatCurrency(selectedOrder.taxAmount)}</div>
              <div style={{ fontSize: '1.1rem', fontWeight: 700, marginTop: 4 }}>
                Total: {formatCurrency(selectedOrder.totalAmount)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Order Modal */}
      {cancelTarget && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 65, display: 'grid', placeItems: 'center', padding: '1rem' }}>
          <form onSubmit={handleCancelOrder} className="sr-card" style={{ maxWidth: 420, width: '100%', padding: '1.5rem' }}>
            <h3 style={{ fontSize: '1.4rem', marginBottom: '0.5rem' }}>Cancel {cancelTarget.orderNumber}</h3>
            <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
              Enter a reason for cancelling this order. Any recipe-deducted inventory will be restored.
            </p>
            <textarea
              className="sr-textarea"
              required
              minLength={3}
              rows={3}
              placeholder="Cancellation reason..."
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem' }}>
              <button type="button" className="sr-btn sr-btn-secondary" onClick={() => setCancelTarget(null)}>
                Close
              </button>
              <button type="submit" className="sr-btn sr-btn-danger">
                Confirm Cancellation
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printable Bill Modal */}
      {billData && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 70, display: 'grid', placeItems: 'center', padding: '1rem' }}>
          <div className="sr-card" style={{ maxWidth: 420, width: '100%', padding: '1.5rem', background: '#ffffff' }}>
            <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '1rem' }}>
              <button className="sr-btn sr-btn-primary sr-btn-sm" onClick={() => window.print()}>
                <Printer size={14} /> Print Bill
              </button>
              <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={() => setBillData(null)}>
                <X size={15} />
              </button>
            </div>

            <div style={{ textAlign: 'center', borderBottom: '1px dashed #ccc', paddingBottom: '0.75rem', marginBottom: '0.75rem' }}>
              <h2 style={{ fontSize: '1.5rem' }}>{billData.restaurant?.name || 'Restaurant Bill'}</h2>
              <div style={{ fontSize: '0.78rem', color: '#555' }}>
                {[billData.restaurant?.addressLine1, billData.restaurant?.city, billData.restaurant?.postalCode]
                  .filter(Boolean)
                  .join(', ')}
              </div>
              {billData.restaurant?.phone && <div style={{ fontSize: '0.78rem' }}>Tel: {billData.restaurant.phone}</div>}
              {billData.restaurant?.gstin && <div style={{ fontSize: '0.78rem' }}>GSTIN: {billData.restaurant.gstin}</div>}
            </div>

            <div style={{ fontSize: '0.82rem', marginBottom: '0.75rem' }}>
              <div><strong>Bill / Order:</strong> {billData.order.orderNumber}</div>
              <div><strong>Table:</strong> {billData.order.table?.tableNumber}</div>
              <div><strong>Date:</strong> {formatDateTime(billData.order.createdAt)}</div>
              <div><strong>Payment:</strong> {billData.order.paymentMethod} ({billData.order.paymentStatus})</div>
            </div>

            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', marginBottom: '0.75rem' }}>
              <thead>
                <tr style={{ borderTop: '1px dashed #ccc', borderBottom: '1px dashed #ccc' }}>
                  <th style={{ textAlign: 'left', padding: '4px 0' }}>Item</th>
                  <th style={{ textAlign: 'right' }}>Qty</th>
                  <th style={{ textAlign: 'right' }}>Amt</th>
                </tr>
              </thead>
              <tbody>
                {billData.order.items.map((item) => (
                  <tr key={item.id}>
                    <td style={{ padding: '4px 0' }}>{item.itemNameSnapshot}</td>
                    <td style={{ textAlign: 'right' }}>{item.quantity}</td>
                    <td style={{ textAlign: 'right' }}>{formatCurrency(item.lineTotal, billData.restaurant?.currencySymbol || '₹')}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div style={{ borderTop: '1px dashed #ccc', paddingTop: '0.5rem', fontSize: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Subtotal</span>
                <span>{formatCurrency(billData.order.subtotal, billData.restaurant?.currencySymbol || '₹')}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{billData.restaurant?.taxLabel || 'GST'} ({billData.order.taxRatePercent}%)</span>
                <span>{formatCurrency(billData.order.taxAmount, billData.restaurant?.currencySymbol || '₹')}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: '1rem', marginTop: 4 }}>
                <span>Grand Total</span>
                <span>{formatCurrency(billData.order.totalAmount, billData.restaurant?.currencySymbol || '₹')}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
