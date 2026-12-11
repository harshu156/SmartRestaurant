import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChefHat,
  Clock,
  LogOut,
  RefreshCw,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { api, extractApiError } from '../../services/api.js';
import { createSocketConnection } from '../../services/socket.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { elapsedMinutes, formatTime, getDietaryBadgeClass } from '../../utils/format.js';

function playKitchenChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1174, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.18, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
  } catch {
    // Ignore autoplay restriction until user interacts
  }
}

const ACTIVE_KDS_STATUSES = new Set(['PLACED', 'ACCEPTED', 'PREPARING', 'READY']);

export default function KitchenDisplayPage() {
  const { user, logout, hasPermission } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [, setTick] = useState(0);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  const loadOrders = useCallback(async () => {
    try {
      const res = await api.get('/orders/kitchen');
      setOrders(res.data.data || []);
      setError('');
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOrders();
    const timer = setInterval(() => setTick((t) => t + 1), 30000);
    return () => clearInterval(timer);
  }, [loadOrders]);

  useEffect(() => {
    const socket = createSocketConnection();

    socket.on('connect', () => {
      setConnected(true);
      // Reload pending orders from PostgreSQL on every connect/reconnect so zero orders are lost
      loadOrders();
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('order:new', (order) => {
      if (!ACTIVE_KDS_STATUSES.has(order.status)) return;
      setOrders((prev) => {
        if (prev.some((o) => o.id === order.id)) return prev;
        return [...prev, order];
      });
      if (!mutedRef.current) {
        playKitchenChime();
      }
    });

    socket.on('order:updated', (order) => {
      setOrders((prev) => {
        if (!ACTIVE_KDS_STATUSES.has(order.status)) {
          return prev.filter((o) => o.id !== order.id);
        }
        const exists = prev.some((o) => o.id === order.id);
        return exists
          ? prev.map((o) => (o.id === order.id ? order : o))
          : [...prev, order];
      });
    });

    return () => {
      socket.disconnect();
    };
  }, [loadOrders]);

  const handleTransition = async (orderId, nextStatus) => {
    setBusyId(orderId);
    setError('');
    try {
      const res = await api.patch(`/orders/${orderId}/status`, { status: nextStatus });
      const updated = res.data.data;
      setOrders((prev) =>
        ACTIVE_KDS_STATUSES.has(updated.status)
          ? prev.map((o) => (o.id === updated.id ? updated : o))
          : prev.filter((o) => o.id !== updated.id)
      );
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setBusyId(null);
    }
  };

  const statusColor = (status) => {
    if (status === 'PLACED') return '#dc2626';
    if (status === 'ACCEPTED') return '#d97706';
    if (status === 'PREPARING') return '#2563eb';
    if (status === 'READY') return '#15803d';
    return '#57534e';
  };

  return (
    <div style={{ minHeight: '100vh', background: '#141210', color: '#f5f2ed', padding: '1rem 1.25rem' }}>
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.75rem',
          paddingBottom: '1rem',
          marginBottom: '1.25rem',
          borderBottom: '1px solid #2e2924',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <ChefHat size={26} color="#f59e0b" />
          <div>
            <h1 style={{ fontSize: '1.65rem', color: '#ffffff' }}>Kitchen Display System</h1>
            <div style={{ fontSize: '0.8rem', color: '#a8a29e' }}>
              Signed in as {user?.name} ({user?.role}) • {orders.length} active ticket{orders.length === 1 ? '' : 's'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span
            className="sr-badge"
            style={{
              background: connected ? '#14532d' : '#7f1d1d',
              color: '#ffffff',
            }}
          >
            {connected ? <Wifi size={14} /> : <WifiOff size={14} />}
            {connected ? 'Live Sync' : 'Reconnecting'}
          </span>

          <button
            className="sr-btn sr-btn-sm"
            style={{ background: '#26221e', color: '#f5f2ed', border: '1px solid #3f3832' }}
            onClick={() => setMuted((m) => !m)}
          >
            {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
            {muted ? 'Sound Muted' : 'Sound On'}
          </button>

          <button
            className="sr-btn sr-btn-sm"
            style={{ background: '#26221e', color: '#f5f2ed', border: '1px solid #3f3832' }}
            onClick={loadOrders}
          >
            <RefreshCw size={15} /> Reload
          </button>

          {hasPermission('dashboard:view') && (
            <Link
              to="/owner"
              className="sr-btn sr-btn-sm"
              style={{ background: '#26221e', color: '#f5f2ed', border: '1px solid #3f3832' }}
            >
              Owner Portal
            </Link>
          )}

          <button
            className="sr-btn sr-btn-sm"
            style={{ background: '#26221e', color: '#fca5a5', border: '1px solid #3f3832' }}
            onClick={logout}
          >
            <LogOut size={15} /> Sign Out
          </button>
        </div>
      </header>

      {error && (
        <div className="sr-alert sr-alert-error" style={{ marginBottom: '1rem' }}>
          {error}
        </div>
      )}

      {loading ? (
        <div style={{ padding: '4rem', textAlign: 'center', color: '#a8a29e' }}>
          Loading kitchen queue...
        </div>
      ) : orders.length === 0 ? (
        <div
          style={{
            padding: '4rem 1.5rem',
            textAlign: 'center',
            border: '1px dashed #3f3832',
            borderRadius: 12,
            color: '#a8a29e',
          }}
        >
          <ChefHat size={40} style={{ opacity: 0.45, marginBottom: '0.5rem' }} />
          <h2 style={{ fontSize: '1.5rem', color: '#e7e5e4', marginBottom: '0.35rem' }}>
            Kitchen Queue Clear
          </h2>
          <p style={{ margin: 0 }}>New incoming customer orders will appear here automatically.</p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1rem' }}>
          {orders.map((order) => {
            const mins = elapsedMinutes(order.createdAt);
            return (
              <article
                key={order.id}
                style={{
                  background: '#1e1b18',
                  border: '1px solid #352f29',
                  borderTop: `4px solid ${statusColor(order.status)}`,
                  borderRadius: 10,
                  padding: '1rem',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.65rem' }}>
                    <div>
                      <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#ffffff' }}>
                        Table {order.table?.tableNumber || '—'}
                      </div>
                      <div style={{ fontSize: '0.8rem', color: '#a8a29e' }}>
                        {order.orderNumber}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <span
                        className="sr-badge"
                        style={{ background: statusColor(order.status), color: '#ffffff' }}
                      >
                        {order.status}
                      </span>
                      <div style={{ fontSize: '0.76rem', color: mins >= 20 ? '#fca5a5' : '#a8a29e', marginTop: 4 }}>
                        <Clock size={12} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                        {formatTime(order.createdAt)} ({mins}m ago)
                      </div>
                    </div>
                  </div>

                  {order.customerNote && (
                    <div
                      style={{
                        background: '#451a03',
                        border: '1px solid #92400e',
                        color: '#fde68a',
                        padding: '0.45rem 0.65rem',
                        borderRadius: 6,
                        fontSize: '0.82rem',
                        marginBottom: '0.75rem',
                      }}
                    >
                      Note: {order.customerNote}
                    </div>
                  )}

                  <ul style={{ listStyle: 'none', margin: 0, padding: 0, borderTop: '1px solid #2e2924' }}>
                    {order.items.map((item) => (
                      <li
                        key={item.id}
                        style={{
                          padding: '0.55rem 0',
                          borderBottom: '1px solid #2e2924',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.96rem', fontWeight: 600 }}>
                          <span className={getDietaryBadgeClass(item.itemDietarySnapshot)} />
                          <span style={{ color: '#f59e0b', minWidth: 26 }}>{item.quantity}×</span>
                          <span>{item.itemNameSnapshot}</span>
                        </div>
                        {item.specialInstructions && (
                          <div style={{ fontSize: '0.8rem', color: '#fcd34d', marginTop: 2, paddingLeft: 26 }}>
                            * {item.specialInstructions}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>

                <div style={{ marginTop: '0.9rem', display: 'grid', gap: '0.45rem' }}>
                  {order.status === 'PLACED' && (
                    <button
                      className="sr-btn"
                      style={{ background: '#d97706', color: '#ffffff' }}
                      disabled={busyId === order.id}
                      onClick={() => handleTransition(order.id, 'ACCEPTED')}
                    >
                      Accept Order
                    </button>
                  )}
                  {order.status === 'ACCEPTED' && (
                    <button
                      className="sr-btn"
                      style={{ background: '#2563eb', color: '#ffffff' }}
                      disabled={busyId === order.id}
                      onClick={() => handleTransition(order.id, 'PREPARING')}
                    >
                      Start Preparing
                    </button>
                  )}
                  {order.status === 'PREPARING' && (
                    <button
                      className="sr-btn sr-btn-success"
                      disabled={busyId === order.id}
                      onClick={() => handleTransition(order.id, 'READY')}
                    >
                      Mark Ready
                    </button>
                  )}
                  {order.status === 'READY' && (
                    <button
                      className="sr-btn sr-btn-secondary"
                      disabled={busyId === order.id}
                      onClick={() => handleTransition(order.id, 'COMPLETED')}
                    >
                      Mark Completed (Handed Over)
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
