import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  BellRing,
  CheckCircle2,
  Clock,
  Droplets,
  ExternalLink,
  MapPin,
  Minus,
  Phone,
  Plus,
  Receipt,
  Search,
  ShoppingBag,
  Star,
  UtensilsCrossed,
  Wifi,
  X,
} from 'lucide-react';
import { api, extractApiError } from '../../services/api.js';
import { createSocketConnection } from '../../services/socket.js';
import {
  formatCurrency,
  getDietaryBadgeClass,
  getDietaryLabel,
  getStatusBadgeClass,
} from '../../utils/format.js';

function generateIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `ord-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

const ORDER_STEPS = ['PLACED', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED', 'COMPLETED'];

export default function CustomerOrderPage() {
  const [searchParams] = useSearchParams();
  const qrToken = searchParams.get('t') || '';
  const qrSignature = searchParams.get('s') || '';

  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState('');
  const [session, setSession] = useState(null);

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [dietFilter, setDietFilter] = useState('ALL');

  const [cart, setCart] = useState([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [customerNote, setCustomerNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH_AT_TABLE');
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateIdempotencyKey());
  const [placingOrder, setPlacingOrder] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  const [activeOrders, setActiveOrders] = useState([]);
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [waiterCalls, setWaiterCalls] = useState([]);
  const [wifiModalOpen, setWifiModalOpen] = useState(false);
  const [serviceMenuOpen, setServiceMenuOpen] = useState(false);

  const [feedbackForm, setFeedbackForm] = useState({
    rating: 5,
    foodRating: 5,
    serviceRating: 5,
    comment: '',
  });
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  const fetchSession = useCallback(async () => {
    if (!qrToken || !qrSignature) {
      setSessionError('Invalid QR link. Please scan the QR code printed on your dining table.');
      setLoading(false);
      return;
    }

    try {
      const res = await api.get('/public/table-session', {
        params: { t: qrToken, s: qrSignature },
      });
      const data = res.data.data;
      setSession(data);
      setActiveOrders(data.activeOrders || []);
      setWaiterCalls(data.openWaiterCalls || []);
      if (data.activeOrders?.length > 0 && !selectedOrderId) {
        setSelectedOrderId(data.activeOrders[0].id);
      }
      setSessionError('');
    } catch (err) {
      setSessionError(extractApiError(err, 'Unable to verify table QR code.'));
    } finally {
      setLoading(false);
    }
  }, [qrToken, qrSignature, selectedOrderId]);

  useEffect(() => {
    fetchSession();
  }, [fetchSession]);

  // Real-time Socket.IO subscription for table orders & waiter acknowledgements
  useEffect(() => {
    if (!session?.table?.id) return;
    const socket = createSocketConnection();

    socket.on('connect', () => {
      socket.emit('customer:join-table', { token: qrToken, signature: qrSignature });
      if (selectedOrderId) {
        socket.emit('customer:track-order', {
          orderId: selectedOrderId,
          token: qrToken,
          signature: qrSignature,
        });
      }
    });

    socket.on('order:updated', (updatedOrder) => {
      setActiveOrders((prev) => {
        const exists = prev.some((o) => o.id === updatedOrder.id);
        return exists
          ? prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o))
          : [updatedOrder, ...prev];
      });
    });

    socket.on('waiter:call_updated', (updatedCall) => {
      setWaiterCalls((prev) => prev.map((c) => (c.id === updatedCall.id ? updatedCall : c)));
    });

    return () => {
      socket.disconnect();
    };
  }, [session?.table?.id, selectedOrderId, qrToken, qrSignature]);

  const restaurant = session?.restaurant;
  const currencySymbol = restaurant?.currencySymbol || '₹';

  const filteredItems = useMemo(() => {
    if (!session?.items) return [];
    return session.items.filter((item) => {
      if (selectedCategory !== 'ALL' && item.categoryId !== selectedCategory) return false;
      if (dietFilter !== 'ALL' && item.dietaryType !== dietFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const matchesName = item.name.toLowerCase().includes(q);
        const matchesDesc = (item.description || '').toLowerCase().includes(q);
        if (!matchesName && !matchesDesc) return false;
      }
      return true;
    });
  }, [session?.items, selectedCategory, dietFilter, search]);

  const cartSummary = useMemo(() => {
    const subtotal = cart.reduce((sum, c) => sum + c.price * c.quantity, 0);
    const taxRate = restaurant?.taxEnabled ? Number(restaurant.taxRatePercent || 0) : 0;
    const taxInclusive = Boolean(restaurant?.taxInclusive);
    let taxAmount = 0;
    let total = subtotal;
    if (taxRate > 0) {
      if (taxInclusive) {
        taxAmount = subtotal - subtotal / (1 + taxRate / 100);
        total = subtotal;
      } else {
        taxAmount = (subtotal * taxRate) / 100;
        total = subtotal + taxAmount;
      }
    }
    return {
      itemCount: cart.reduce((sum, c) => sum + c.quantity, 0),
      subtotal,
      taxRate,
      taxInclusive,
      taxAmount,
      total,
    };
  }, [cart, restaurant]);

  const addToCart = (item) => {
    if (!item.isAvailable) return;
    setCart((prev) => {
      const existing = prev.find((c) => c.menuItemId === item.id);
      if (existing) {
        return prev.map((c) =>
          c.menuItemId === item.id ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [
        ...prev,
        {
          menuItemId: item.id,
          name: item.name,
          price: item.price,
          dietaryType: item.dietaryType,
          quantity: 1,
          specialInstructions: '',
        },
      ];
    });
  };

  const updateCartQty = (menuItemId, delta) => {
    setCart((prev) =>
      prev
        .map((c) => (c.menuItemId === menuItemId ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0)
    );
  };

  const updateCartInstructions = (menuItemId, text) => {
    setCart((prev) =>
      prev.map((c) => (c.menuItemId === menuItemId ? { ...c, specialInstructions: text } : c))
    );
  };

  const handlePlaceOrder = async () => {
    if (cart.length === 0) return;
    setActionError('');
    setActionSuccess('');
    setPlacingOrder(true);

    try {
      const res = await api.post('/public/orders', {
        token: qrToken,
        signature: qrSignature,
        idempotencyKey,
        paymentMethod,
        customerNote,
        items: cart.map((c) => ({
          menuItemId: c.menuItemId,
          quantity: c.quantity,
          specialInstructions: c.specialInstructions,
        })),
      });

      const order = res.data.data;

      if (paymentMethod === 'ONLINE') {
        const rzpLoaded = await loadRazorpayScript();
        if (!rzpLoaded) {
          throw new Error('Unable to load Razorpay checkout script. Please pay via cash or retry.');
        }

        const rzpOrderRes = await api.post('/payments/razorpay/create-order', {
          token: qrToken,
          signature: qrSignature,
          orderId: order.id,
        });
        const rzpData = rzpOrderRes.data.data;

        await new Promise((resolve, reject) => {
          const rzp = new window.Razorpay({
            key: rzpData.keyId,
            amount: rzpData.amount,
            currency: rzpData.currency,
            name: restaurant?.name || 'Restaurant Payment',
            description: `Order ${order.orderNumber} (${session.table.tableNumber})`,
            order_id: rzpData.razorpayOrderId,
            handler: async (response) => {
              try {
                const verifyRes = await api.post('/payments/razorpay/verify', {
                  token: qrToken,
                  signature: qrSignature,
                  orderId: order.id,
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_signature: response.razorpay_signature,
                });
                const verifiedOrder = verifyRes.data.data.order;
                setActiveOrders((prev) => [verifiedOrder, ...prev.filter((o) => o.id !== verifiedOrder.id)]);
                setSelectedOrderId(verifiedOrder.id);
                resolve();
              } catch (err) {
                reject(err);
              }
            },
            modal: {
              ondismiss: () => {
                setActiveOrders((prev) => [order, ...prev.filter((o) => o.id !== order.id)]);
                setSelectedOrderId(order.id);
                resolve();
              },
            },
          });
          rzp.open();
        });
      } else {
        setActiveOrders((prev) => [order, ...prev.filter((o) => o.id !== order.id)]);
        setSelectedOrderId(order.id);
      }

      setCart([]);
      setCustomerNote('');
      setCartOpen(false);
      setIdempotencyKey(generateIdempotencyKey());
      setActionSuccess(`Order ${order.orderNumber} confirmed!`);
    } catch (err) {
      setActionError(extractApiError(err));
    } finally {
      setPlacingOrder(false);
    }
  };

  const handleRequestAssistance = async (requestType, note = '') => {
    setActionError('');
    try {
      const res = await api.post('/public/waiter-calls', {
        token: qrToken,
        signature: qrSignature,
        orderId: selectedOrderId || null,
        requestType,
        note,
      });
      setWaiterCalls((prev) => [res.data.data, ...prev]);
      setServiceMenuOpen(false);
      setActionSuccess('Staff notified! Someone will attend your table shortly.');
    } catch (err) {
      setActionError(extractApiError(err));
    }
  };

  const handleSubmitFeedback = async (e) => {
    e.preventDefault();
    if (!selectedOrderId) return;
    setSubmittingFeedback(true);
    setActionError('');
    try {
      const res = await api.post('/public/feedback', {
        token: qrToken,
        signature: qrSignature,
        orderId: selectedOrderId,
        ...feedbackForm,
      });
      setActiveOrders((prev) =>
        prev.map((o) => (o.id === selectedOrderId ? { ...o, feedback: res.data.data } : o))
      );
      setActionSuccess('Thank you for your feedback!');
    } catch (err) {
      setActionError(extractApiError(err));
    } finally {
      setSubmittingFeedback(false);
    }
  };

  if (loading) {
    return (
      <div style={{ padding: '4rem 1rem', textAlign: 'center', color: 'var(--text-muted)' }}>
        Verifying table QR code...
      </div>
    );
  }

  if (sessionError) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '1.5rem' }}>
        <div className="sr-card" style={{ maxWidth: 440, padding: '2rem', textAlign: 'center' }}>
          <AlertCircle size={40} color="var(--danger)" style={{ marginBottom: '0.75rem' }} />
          <h1 style={{ fontSize: '1.75rem', marginBottom: '0.5rem' }}>Table QR Verification Failed</h1>
          <p style={{ color: 'var(--text-secondary)', margin: 0 }}>{sessionError}</p>
        </div>
      </div>
    );
  }

  const trackedOrder = activeOrders.find((o) => o.id === selectedOrderId) || activeOrders[0] || null;

  return (
    <div style={{ minHeight: '100vh', paddingBottom: '6rem', background: 'var(--bg-canvas)' }}>
      {/* Top Restaurant Header */}
      <header
        style={{
          background: 'var(--bg-surface)',
          borderBottom: '1px solid var(--border)',
          padding: '0.9rem 1rem',
          position: 'sticky',
          top: 0,
          zIndex: 30,
        }}
      >
        <div style={{ maxWidth: 840, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem', minWidth: 0 }}>
            {restaurant?.logoUrl && (
              <img
                src={restaurant.logoUrl}
                alt={restaurant.name}
                style={{ width: 42, height: 42, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
              />
            )}
            <div style={{ minWidth: 0 }}>
              <h1 style={{ fontSize: '1.45rem', lineHeight: 1.1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {restaurant?.isConfigured ? restaurant.name : 'Restaurant Menu'}
              </h1>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                <span className="sr-badge sr-badge-neutral">
                  Table {session.table.tableNumber}
                  {session.table.section ? ` • ${session.table.section}` : ''}
                </span>
                {restaurant?.openingTime && (
                  <span>
                    {restaurant.openingTime}–{restaurant.closingTime}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {restaurant?.wifiSsid && (
              <button
                className="sr-btn sr-btn-secondary sr-btn-sm"
                onClick={() => setWifiModalOpen(true)}
                title="Guest Wi-Fi Details"
              >
                <Wifi size={15} /> Wi-Fi
              </button>
            )}
            <button
              className="sr-btn sr-btn-secondary sr-btn-sm"
              onClick={() => setServiceMenuOpen(true)}
            >
              <BellRing size={15} /> Assist
            </button>
          </div>
        </div>
      </header>

      <main style={{ maxWidth: 840, margin: '0 auto', padding: '1rem' }}>
        {!restaurant?.isConfigured && (
          <div className="sr-alert sr-alert-warning" style={{ marginBottom: '1rem' }}>
            The restaurant owner has not completed restaurant settings yet.
          </div>
        )}

        {actionError && (
          <div className="sr-alert sr-alert-error" style={{ marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>{actionError}</span>
            <button onClick={() => setActionError('')} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
              <X size={16} />
            </button>
          </div>
        )}

        {actionSuccess && (
          <div className="sr-alert sr-alert-success" style={{ marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>{actionSuccess}</span>
            <button onClick={() => setActionSuccess('')} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
              <X size={16} />
            </button>
          </div>
        )}

        {/* Live Order Tracking Card */}
        {trackedOrder && (
          <section className="sr-card" style={{ padding: '1.1rem', marginBottom: '1.25rem', borderColor: 'var(--accent)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
              <div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                  LIVE ORDER TRACKING
                </div>
                <h2 style={{ fontSize: '1.45rem' }}>{trackedOrder.orderNumber}</h2>
              </div>
              <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                <span className={getStatusBadgeClass(trackedOrder.status)}>{trackedOrder.status}</span>
                <span className={getStatusBadgeClass(trackedOrder.paymentStatus)}>
                  Payment: {trackedOrder.paymentStatus}
                </span>
              </div>
            </div>

            {activeOrders.length > 1 && (
              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
                {activeOrders.map((o) => (
                  <button
                    key={o.id}
                    onClick={() => setSelectedOrderId(o.id)}
                    className={`sr-btn sr-btn-sm ${o.id === trackedOrder.id ? 'sr-btn-primary' : 'sr-btn-secondary'}`}
                  >
                    {o.orderNumber}
                  </button>
                ))}
              </div>
            )}

            {/* Progress Stepper */}
            {trackedOrder.status !== 'CANCELLED' ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '0.25rem', marginBottom: '0.85rem' }}>
                {ORDER_STEPS.map((st, idx) => {
                  const currentIdx = ORDER_STEPS.indexOf(trackedOrder.status);
                  const reached = idx <= currentIdx;
                  return (
                    <div key={st} style={{ textAlign: 'center' }}>
                      <div
                        style={{
                          height: 6,
                          borderRadius: 99,
                          background: reached ? 'var(--accent)' : 'var(--border)',
                          marginBottom: 4,
                        }}
                      />
                      <span style={{ fontSize: '0.68rem', fontWeight: reached ? 700 : 500, color: reached ? 'var(--accent)' : 'var(--text-muted)' }}>
                        {st}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="sr-alert sr-alert-error" style={{ marginBottom: '0.75rem' }}>
                Order Cancelled: {trackedOrder.cancellationReason || 'Cancelled by restaurant'}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '0.65rem' }}>
              <span>
                <Clock size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                Est. Prep Time: ~{trackedOrder.estimatedPrepMinutes} mins
              </span>
              <strong>Total: {formatCurrency(trackedOrder.totalAmount, currencySymbol)}</strong>
            </div>

            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', borderTop: '1px solid var(--border)', paddingTop: '0.6rem' }}>
              {trackedOrder.items.map((item) => (
                <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}>
                  <span>
                    {item.quantity}x {item.itemNameSnapshot}
                    {item.specialInstructions ? ` (${item.specialInstructions})` : ''}
                  </span>
                  <span>{formatCurrency(item.lineTotal, currencySymbol)}</span>
                </div>
              ))}
            </div>

            {/* Feedback & Google Review */}
            {!trackedOrder.feedback ? (
              <form
                onSubmit={handleSubmitFeedback}
                style={{ marginTop: '0.9rem', paddingTop: '0.9rem', borderTop: '1px solid var(--border)' }}
              >
                <div style={{ fontWeight: 600, fontSize: '0.88rem', marginBottom: '0.45rem' }}>
                  Rate Your Dining Experience
                </div>
                <div style={{ display: 'flex', gap: '0.35rem', marginBottom: '0.6rem' }}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      type="button"
                      key={star}
                      onClick={() => setFeedbackForm({ ...feedbackForm, rating: star })}
                      style={{
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        padding: 2,
                      }}
                    >
                      <Star
                        size={22}
                        fill={star <= feedbackForm.rating ? '#D97706' : 'none'}
                        color={star <= feedbackForm.rating ? '#D97706' : '#A8A29E'}
                      />
                    </button>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <input
                    className="sr-input"
                    placeholder="Share optional feedback about food or service..."
                    value={feedbackForm.comment}
                    onChange={(e) => setFeedbackForm({ ...feedbackForm, comment: e.target.value })}
                  />
                  <button className="sr-btn sr-btn-primary sr-btn-sm" type="submit" disabled={submittingFeedback}>
                    Submit
                  </button>
                </div>
              </form>
            ) : (
              <div style={{ marginTop: '0.75rem', fontSize: '0.84rem', color: 'var(--success)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <CheckCircle2 size={16} /> Feedback submitted ({trackedOrder.feedback.rating}/5 stars). Thank you!
              </div>
            )}

            {restaurant?.googleReviewUrl && (
              <div style={{ marginTop: '0.65rem' }}>
                <a
                  href={restaurant.googleReviewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="sr-btn sr-btn-secondary sr-btn-sm"
                >
                  <ExternalLink size={14} /> Review Us on Google
                </a>
              </div>
            )}
          </section>
        )}

        {/* Active Waiter Calls Banner */}
        {waiterCalls.filter((c) => c.status !== 'COMPLETED').length > 0 && (
          <div className="sr-card" style={{ padding: '0.75rem 1rem', marginBottom: '1rem', fontSize: '0.84rem' }}>
            <strong>Active Table Requests:</strong>{' '}
            {waiterCalls
              .filter((c) => c.status !== 'COMPLETED')
              .map((c) => `${c.requestType.replace(/_/g, ' ')} (${c.status})`)
              .join(' • ')}
          </div>
        )}

        {/* Search & Dietary Filters */}
        <div style={{ marginBottom: '1rem' }}>
          <div style={{ position: 'relative', marginBottom: '0.75rem' }}>
            <Search
              size={17}
              color="var(--text-muted)"
              style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }}
            />
            <input
              className="sr-input"
              style={{ paddingLeft: '2.3rem' }}
              placeholder="Search dishes or ingredients..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', gap: '0.45rem', overflowX: 'auto', paddingBottom: '0.35rem' }}>
            <button
              onClick={() => setSelectedCategory('ALL')}
              className={`sr-btn sr-btn-sm ${selectedCategory === 'ALL' ? 'sr-btn-primary' : 'sr-btn-secondary'}`}
            >
              All Categories
            </button>
            {session.categories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`sr-btn sr-btn-sm ${selectedCategory === cat.id ? 'sr-btn-primary' : 'sr-btn-secondary'}`}
                style={{ whiteSpace: 'nowrap' }}
              >
                {cat.name}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
            {[
              { key: 'ALL', label: 'All' },
              { key: 'VEG', label: 'Veg' },
              { key: 'NON_VEG', label: 'Non-Veg' },
              { key: 'VEGAN', label: 'Vegan' },
              { key: 'EGG', label: 'Egg' },
            ].map((d) => (
              <button
                key={d.key}
                onClick={() => setDietFilter(d.key)}
                className={`sr-btn sr-btn-sm ${dietFilter === d.key ? 'sr-btn-primary' : 'sr-btn-secondary'}`}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>

        {/* Menu Items */}
        {filteredItems.length === 0 ? (
          <div className="sr-card sr-empty">
            <UtensilsCrossed size={32} style={{ marginBottom: '0.5rem', opacity: 0.5 }} />
            <p style={{ margin: 0 }}>
              {session.items.length === 0
                ? 'No menu items have been published yet.'
                : 'No dishes match your search or dietary filter.'}
            </p>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '0.9rem' }}>
            {filteredItems.map((item) => {
              const inCart = cart.find((c) => c.menuItemId === item.id);
              return (
                <motion.article
                  key={item.id}
                  layout
                  className="sr-card"
                  style={{
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                    opacity: item.isAvailable ? 1 : 0.68,
                  }}
                >
                  {item.imageUrl && (
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      style={{ width: '100%', height: 170, objectFit: 'cover', display: 'block' }}
                    />
                  )}
                  <div style={{ padding: '1rem', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.35rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                          <span className={getDietaryBadgeClass(item.dietaryType)} title={getDietaryLabel(item.dietaryType)} />
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            {item.category?.name}
                          </span>
                        </div>
                        {!item.isAvailable && (
                          <span className="sr-badge sr-badge-danger">Unavailable</span>
                        )}
                      </div>

                      <h3 style={{ fontSize: '1.3rem', marginBottom: '0.25rem' }}>{item.name}</h3>
                      {item.description && (
                        <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', margin: '0 0 0.75rem' }}>
                          {item.description}
                        </p>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: '0.5rem', borderTop: '1px solid var(--border)' }}>
                      <div>
                        <strong style={{ fontSize: '1.05rem' }}>
                          {formatCurrency(item.price, currencySymbol)}
                        </strong>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                          ~{item.prepTimeMinutes} min prep
                        </div>
                      </div>

                      {!item.isAvailable ? (
                        <button className="sr-btn sr-btn-secondary sr-btn-sm" disabled>
                          Sold Out
                        </button>
                      ) : inCart ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                          <button
                            className="sr-btn sr-btn-secondary sr-btn-sm"
                            onClick={() => updateCartQty(item.id, -1)}
                          >
                            <Minus size={14} />
                          </button>
                          <strong style={{ minWidth: 20, textAlign: 'center' }}>{inCart.quantity}</strong>
                          <button
                            className="sr-btn sr-btn-primary sr-btn-sm"
                            onClick={() => updateCartQty(item.id, 1)}
                          >
                            <Plus size={14} />
                          </button>
                        </div>
                      ) : (
                        <button className="sr-btn sr-btn-primary sr-btn-sm" onClick={() => addToCart(item)}>
                          <Plus size={14} /> Add
                        </button>
                      )}
                    </div>
                  </div>
                </motion.article>
              );
            })}
          </div>
        )}

        {/* Restaurant Footer Contact Info */}
        {restaurant?.isConfigured && (
          <footer style={{ marginTop: '2.5rem', paddingTop: '1.25rem', borderTop: '1px solid var(--border)', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
            <div>
              <strong>{restaurant.name}</strong>
              {restaurant.gstin ? ` • GSTIN: ${restaurant.gstin}` : ''}
            </div>
            <div>
              <MapPin size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              {[restaurant.addressLine1, restaurant.city, restaurant.state, restaurant.postalCode]
                .filter(Boolean)
                .join(', ')}
            </div>
            <div>
              <Phone size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              {restaurant.phone} • {restaurant.email}
            </div>
          </footer>
        )}
      </main>

      {/* Sticky Bottom Cart Bar */}
      {cartSummary.itemCount > 0 && (
        <div
          style={{
            position: 'fixed',
            bottom: 14,
            left: '50%',
            transform: 'translateX(-50%)',
            width: 'calc(100% - 24px)',
            maxWidth: 640,
            zIndex: 40,
          }}
        >
          <button
            onClick={() => setCartOpen(true)}
            className="sr-btn sr-btn-primary"
            style={{
              width: '100%',
              justifyContent: 'space-between',
              padding: '0.9rem 1.2rem',
              borderRadius: '12px',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <ShoppingBag size={18} />
              {cartSummary.itemCount} item{cartSummary.itemCount > 1 ? 's' : ''}
            </span>
            <span>View Cart • {formatCurrency(cartSummary.total, currencySymbol)}</span>
          </button>
        </div>
      )}

      {/* Cart & Checkout Drawer */}
      <AnimatePresence>
        {cartOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(24, 21, 18, 0.55)',
              zIndex: 60,
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'flex-end',
            }}
          >
            <motion.div
              initial={{ y: 80 }}
              animate={{ y: 0 }}
              exit={{ y: 80 }}
              className="sr-card"
              style={{
                width: '100%',
                maxWidth: 640,
                maxHeight: '90vh',
                overflowY: 'auto',
                borderBottomLeftRadius: 0,
                borderBottomRightRadius: 0,
                padding: '1.5rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                <h2 style={{ fontSize: '1.6rem' }}>Your Table Cart ({session.table.tableNumber})</h2>
                <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={() => setCartOpen(false)}>
                  <X size={16} />
                </button>
              </div>

              {cart.map((c) => (
                <div key={c.menuItemId} style={{ padding: '0.75rem 0', borderBottom: '1px solid var(--border)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                    <div>
                      <strong>{c.name}</strong>
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                        {formatCurrency(c.price, currencySymbol)} each
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={() => updateCartQty(c.menuItemId, -1)}>
                        <Minus size={14} />
                      </button>
                      <strong>{c.quantity}</strong>
                      <button className="sr-btn sr-btn-primary sr-btn-sm" onClick={() => updateCartQty(c.menuItemId, 1)}>
                        <Plus size={14} />
                      </button>
                    </div>
                  </div>
                  <input
                    className="sr-input"
                    style={{ marginTop: '0.5rem', fontSize: '0.82rem', padding: '0.42rem 0.65rem' }}
                    placeholder="Special cooking instructions (e.g., less spicy, no onions)..."
                    value={c.specialInstructions}
                    onChange={(e) => updateCartInstructions(c.menuItemId, e.target.value)}
                  />
                </div>
              ))}

              <div style={{ marginTop: '1rem' }}>
                <label className="sr-label">Overall Order Note</label>
                <input
                  className="sr-input"
                  placeholder="Optional note for kitchen or server..."
                  value={customerNote}
                  onChange={(e) => setCustomerNote(e.target.value)}
                />
              </div>

              <div style={{ marginTop: '1rem', padding: '0.9rem', background: 'var(--bg-canvas)', borderRadius: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem', marginBottom: '0.25rem' }}>
                  <span>Subtotal</span>
                  <span>{formatCurrency(cartSummary.subtotal, currencySymbol)}</span>
                </div>
                {cartSummary.taxRate > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem', marginBottom: '0.25rem' }}>
                    <span>
                      {restaurant?.taxLabel || 'GST'} ({cartSummary.taxRate}%
                      {cartSummary.taxInclusive ? ' incl.' : ''})
                    </span>
                    <span>{formatCurrency(cartSummary.taxAmount, currencySymbol)}</span>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1.05rem', fontWeight: 700, paddingTop: '0.4rem', borderTop: '1px solid var(--border)' }}>
                  <span>Estimated Total</span>
                  <span>{formatCurrency(cartSummary.total, currencySymbol)}</span>
                </div>
              </div>

              <div style={{ marginTop: '1rem' }}>
                <label className="sr-label">Payment Method</label>
                <div style={{ display: 'grid', gap: '0.5rem' }}>
                  <label
                    className="sr-card"
                    style={{
                      padding: '0.7rem 0.9rem',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      opacity: session.integrations.razorpayConfigured ? 1 : 0.65,
                      cursor: session.integrations.razorpayConfigured ? 'pointer' : 'not-allowed',
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <input
                        type="radio"
                        name="payMethod"
                        disabled={!session.integrations.razorpayConfigured}
                        checked={paymentMethod === 'ONLINE'}
                        onChange={() => setPaymentMethod('ONLINE')}
                      />
                      Pay Online (Razorpay / UPI / Card)
                    </span>
                    {!session.integrations.razorpayConfigured && (
                      <span className="sr-badge sr-badge-neutral">Not Configured</span>
                    )}
                  </label>

                  <label className="sr-card" style={{ padding: '0.7rem 0.9rem', display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="payMethod"
                      checked={paymentMethod === 'CASH_AT_TABLE'}
                      onChange={() => setPaymentMethod('CASH_AT_TABLE')}
                    />
                    Cash at Table
                  </label>

                  <label className="sr-card" style={{ padding: '0.7rem 0.9rem', display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="payMethod"
                      checked={paymentMethod === 'CASH_AT_COUNTER'}
                      onChange={() => setPaymentMethod('CASH_AT_COUNTER')}
                    />
                    Cash at Counter
                  </label>
                </div>
              </div>

              <button
                className="sr-btn sr-btn-primary"
                style={{ width: '100%', marginTop: '1.25rem', padding: '0.85rem' }}
                disabled={placingOrder}
                onClick={handlePlaceOrder}
              >
                {placingOrder ? 'Confirming Order...' : `Place Order • ${formatCurrency(cartSummary.total, currencySymbol)}`}
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Wi-Fi Modal */}
      {wifiModalOpen && restaurant?.wifiSsid && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 70, display: 'grid', placeItems: 'center', padding: '1rem' }}>
          <div className="sr-card" style={{ maxWidth: 380, width: '100%', padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
              <h3 style={{ fontSize: '1.4rem' }}>Guest Wi-Fi Access</h3>
              <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={() => setWifiModalOpen(false)}>
                <X size={15} />
              </button>
            </div>
            <div style={{ marginBottom: '0.5rem' }}>
              <strong>Network (SSID):</strong> {restaurant.wifiSsid}
            </div>
            <div>
              <strong>Password:</strong> {restaurant.wifiPassword || 'Open Network (No Password)'}
            </div>
          </div>
        </div>
      )}

      {/* Service Assistance Modal */}
      {serviceMenuOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 70, display: 'grid', placeItems: 'center', padding: '1rem' }}>
          <div className="sr-card" style={{ maxWidth: 400, width: '100%', padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ fontSize: '1.45rem' }}>Table Service ({session.table.tableNumber})</h3>
              <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={() => setServiceMenuOpen(false)}>
                <X size={15} />
              </button>
            </div>
            <div style={{ display: 'grid', gap: '0.6rem' }}>
              <button className="sr-btn sr-btn-secondary" onClick={() => handleRequestAssistance('CALL_WAITER')}>
                <BellRing size={16} /> Call Waiter
              </button>
              <button className="sr-btn sr-btn-secondary" onClick={() => handleRequestAssistance('REQUEST_WATER')}>
                <Droplets size={16} /> Request Drinking Water
              </button>
              <button className="sr-btn sr-btn-secondary" onClick={() => handleRequestAssistance('BILL_REQUEST')}>
                <Receipt size={16} /> Request Physical Bill
              </button>
              <button className="sr-btn sr-btn-secondary" onClick={() => handleRequestAssistance('ASSISTANCE', 'General table assistance')}>
                <AlertCircle size={16} /> Need Assistance
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
