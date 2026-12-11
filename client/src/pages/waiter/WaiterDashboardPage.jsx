import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, CheckCircle2, LogOut, RefreshCw, Utensils } from 'lucide-react';
import { api, extractApiError } from '../../services/api.js';
import { createSocketConnection } from '../../services/socket.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatCurrency, formatTime, getStatusBadgeClass } from '../../utils/format.js';

export default function WaiterDashboardPage() {
  const { user, logout, hasPermission } = useAuth();
  const [tables, setTables] = useState([]);
  const [calls, setCalls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const loadOverview = useCallback(async () => {
    try {
      const res = await api.get('/waiter/overview');
      setTables(res.data.data.tables || []);
      setCalls(res.data.data.calls || []);
      setError('');
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    const socket = createSocketConnection();
    socket.on('connect', loadOverview);
    socket.on('order:new', loadOverview);
    socket.on('order:updated', loadOverview);
    socket.on('waiter:call', (call) => {
      setCalls((prev) => [call, ...prev.filter((c) => c.id !== call.id)]);
    });
    socket.on('waiter:call_updated', (call) => {
      setCalls((prev) => prev.map((c) => (c.id === call.id ? call : c)));
    });
    return () => socket.disconnect();
  }, [loadOverview]);

  const handleCallStatus = async (callId, status) => {
    setBusyId(callId);
    try {
      const res = await api.patch(`/waiter/calls/${callId}`, { status });
      setCalls((prev) => prev.map((c) => (c.id === callId ? res.data.data : c)));
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkOrderServed = async (orderId, nextStatus) => {
    setBusyId(orderId);
    try {
      await api.patch(`/orders/${orderId}/status`, { status: nextStatus });
      await loadOverview();
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleVerifyCash = async (paymentId) => {
    setBusyId(paymentId);
    try {
      await api.post(`/payments/${paymentId}/verify-cash`);
      await loadOverview();
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setBusyId(null);
    }
  };

  const openCalls = calls.filter((c) => c.status !== 'COMPLETED');

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-canvas)', padding: '1rem 1.25rem' }}>
      <header
        className="sr-card"
        style={{
          maxWidth: 1280,
          margin: '0 auto 1.25rem',
          padding: '1rem 1.25rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
          <Utensils size={22} color="var(--accent)" />
          <div>
            <h1 style={{ fontSize: '1.65rem' }}>Waiter & Floor Service</h1>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              {user?.name} ({user?.role}) • {openCalls.length} active table request{openCalls.length === 1 ? '' : 's'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={loadOverview}>
            <RefreshCw size={15} /> Refresh
          </button>
          {hasPermission('dashboard:view') && (
            <Link to="/owner" className="sr-btn sr-btn-secondary sr-btn-sm">
              Owner Portal
            </Link>
          )}
          <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={logout}>
            <LogOut size={15} /> Sign Out
          </button>
        </div>
      </header>

      <main style={{ maxWidth: 1280, margin: '0 auto' }}>
        {error && (
          <div className="sr-alert sr-alert-error" style={{ marginBottom: '1rem' }}>
            {error}
          </div>
        )}

        {loading ? (
          <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
            Loading floor activity...
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(290px, 380px) 1fr', gap: '1.25rem', alignItems: 'start' }}>
            {/* Waiter Call Requests */}
            <section className="sr-card" style={{ padding: '1.1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.9rem' }}>
                <BellRing size={18} color="var(--accent)" />
                <h2 style={{ fontSize: '1.35rem' }}>Assistance & Call Requests</h2>
              </div>

              {openCalls.length === 0 ? (
                <div className="sr-empty" style={{ padding: '1.75rem 0.5rem' }}>
                  No pending waiter or assistance requests.
                </div>
              ) : (
                <div style={{ display: 'grid', gap: '0.75rem' }}>
                  {openCalls.map((call) => (
                    <div
                      key={call.id}
                      style={{
                        padding: '0.85rem',
                        borderRadius: 8,
                        border: '1px solid var(--border)',
                        background: call.status === 'PENDING' ? 'var(--warning-soft)' : 'var(--bg-canvas)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
                        <strong>Table {call.table?.tableNumber}</strong>
                        <span className={getStatusBadgeClass(call.status)}>{call.status}</span>
                      </div>
                      <div style={{ fontSize: '0.88rem', fontWeight: 600 }}>
                        {call.requestType.replace(/_/g, ' ')}
                      </div>
                      {call.note && (
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                          {call.note}
                        </div>
                      )}
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 4 }}>
                        Requested at {formatTime(call.createdAt)}
                      </div>

                      <div style={{ display: 'flex', gap: '0.45rem', marginTop: '0.65rem' }}>
                        {call.status === 'PENDING' && (
                          <button
                            className="sr-btn sr-btn-secondary sr-btn-sm"
                            disabled={busyId === call.id}
                            onClick={() => handleCallStatus(call.id, 'ACKNOWLEDGED')}
                          >
                            Acknowledge
                          </button>
                        )}
                        <button
                          className="sr-btn sr-btn-success sr-btn-sm"
                          disabled={busyId === call.id}
                          onClick={() => handleCallStatus(call.id, 'COMPLETED')}
                        >
                          <CheckCircle2 size={14} /> Complete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Table-Wise Orders */}
            <section>
              <h2 style={{ fontSize: '1.45rem', marginBottom: '0.75rem' }}>Table-Wise Active Orders</h2>
              {tables.length === 0 ? (
                <div className="sr-card sr-empty">No active restaurant tables configured yet.</div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '1rem' }}>
                  {tables.map((t) => (
                    <article key={t.id} className="sr-card" style={{ padding: '1rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem' }}>
                        <div>
                          <strong style={{ fontSize: '1.08rem' }}>Table {t.tableNumber}</strong>
                          {t.section && (
                            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginLeft: 6 }}>
                              {t.section}
                            </span>
                          )}
                        </div>
                        <span className={getStatusBadgeClass(t.status)}>{t.status}</span>
                      </div>

                      {t.orders.length === 0 ? (
                        <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', padding: '0.5rem 0' }}>
                          No active orders on this table.
                        </div>
                      ) : (
                        <div style={{ display: 'grid', gap: '0.65rem' }}>
                          {t.orders.map((order) => {
                            const cashPending = order.payments?.find(
                              (p) => p.status === 'PENDING' && p.method !== 'ONLINE'
                            );
                            return (
                              <div
                                key={order.id}
                                style={{
                                  padding: '0.75rem',
                                  background: 'var(--bg-canvas)',
                                  borderRadius: 8,
                                  border: '1px solid var(--border)',
                                }}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '0.35rem' }}>
                                  <strong>{order.orderNumber}</strong>
                                  <span className={getStatusBadgeClass(order.status)}>{order.status}</span>
                                </div>
                                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.45rem' }}>
                                  {order.items.map((i) => `${i.quantity}x ${i.itemNameSnapshot}`).join(', ')}
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem' }}>
                                  <span>{formatCurrency(order.totalAmount)}</span>
                                  <span className={getStatusBadgeClass(order.paymentStatus)}>
                                    {order.paymentMethod.replace(/_/g, ' ')} • {order.paymentStatus}
                                  </span>
                                </div>

                                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', marginTop: '0.6rem' }}>
                                  {order.status === 'READY' && (
                                    <button
                                      className="sr-btn sr-btn-primary sr-btn-sm"
                                      disabled={busyId === order.id}
                                      onClick={() => handleMarkOrderServed(order.id, 'SERVED')}
                                    >
                                      Mark Served
                                    </button>
                                  )}
                                  {order.status === 'SERVED' && (
                                    <button
                                      className="sr-btn sr-btn-success sr-btn-sm"
                                      disabled={busyId === order.id}
                                      onClick={() => handleMarkOrderServed(order.id, 'COMPLETED')}
                                    >
                                      Complete Order
                                    </button>
                                  )}
                                  {cashPending && hasPermission('payments:verify') && (
                                    <button
                                      className="sr-btn sr-btn-secondary sr-btn-sm"
                                      disabled={busyId === cashPending.id}
                                      onClick={() => handleVerifyCash(cashPending.id)}
                                    >
                                      Verify Cash Paid
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
