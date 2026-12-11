import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Plus } from 'lucide-react';
import { api, extractApiError } from '../../services/api.js';
import { formatDateTime } from '../../utils/format.js';

export default function OwnerInventoryPage() {
  const [items, setItems] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [menuItems, setMenuItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [newItem, setNewItem] = useState({
    name: '',
    sku: '',
    unit: 'KG',
    currentStock: 0,
    lowStockThreshold: 5,
    unitCost: '',
  });

  const [txTarget, setTxTarget] = useState(null);
  const [txForm, setTxForm] = useState({ type: 'ADDITION', quantity: '', reason: '' });

  const [recipeMenuId, setRecipeMenuId] = useState('');
  const [recipeRows, setRecipeRows] = useState([]);

  const loadAll = useCallback(async () => {
    try {
      const [invRes, txRes, menuRes] = await Promise.all([
        api.get('/inventory'),
        api.get('/inventory/transactions'),
        api.get('/menu/items'),
      ]);
      setItems(invRes.data.data || []);
      setTransactions(txRes.data.data || []);
      const m = menuRes.data.data || [];
      setMenuItems(m);
      if (!recipeMenuId && m.length > 0) {
        setRecipeMenuId(m[0].id);
      }
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  }, [recipeMenuId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!recipeMenuId) return;
    api
      .get(`/inventory/recipes/${recipeMenuId}`)
      .then((res) =>
        setRecipeRows(
          (res.data.data || []).map((r) => ({
            inventoryItemId: r.inventoryItemId,
            quantityRequired: r.quantityRequired,
          }))
        )
      )
      .catch(() => setRecipeRows([]));
  }, [recipeMenuId]);

  const handleCreateIngredient = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      await api.post('/inventory', {
        ...newItem,
        unitCost: newItem.unitCost === '' ? null : Number(newItem.unitCost),
      });
      setNewItem({ name: '', sku: '', unit: 'KG', currentStock: 0, lowStockThreshold: 5, unitCost: '' });
      setSuccess('Ingredient added.');
      await loadAll();
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const handleStockTx = async (e) => {
    e.preventDefault();
    if (!txTarget) return;
    setError('');
    setSuccess('');
    try {
      await api.post(`/inventory/${txTarget.id}/transactions`, txForm);
      setTxTarget(null);
      setTxForm({ type: 'ADDITION', quantity: '', reason: '' });
      setSuccess('Stock transaction recorded.');
      await loadAll();
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const handleSaveRecipe = async () => {
    if (!recipeMenuId) return;
    setError('');
    setSuccess('');
    try {
      await api.put(`/inventory/recipes/${recipeMenuId}`, {
        ingredients: recipeRows.filter((r) => r.inventoryItemId && Number(r.quantityRequired) > 0),
      });
      setSuccess('Recipe usage saved. Future orders will automatically deduct these ingredients.');
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  return (
    <div>
      <h1 style={{ fontSize: '2rem', marginBottom: '1.25rem' }}>Inventory & Recipe Stock Control</h1>

      {error && <div className="sr-alert sr-alert-error" style={{ marginBottom: '1rem' }}>{error}</div>}
      {success && <div className="sr-alert sr-alert-success" style={{ marginBottom: '1rem' }}>{success}</div>}

      <form onSubmit={handleCreateIngredient} className="sr-card" style={{ padding: '1.25rem', marginBottom: '1.25rem' }}>
        <h2 style={{ fontSize: '1.35rem', marginBottom: '0.85rem' }}>Add Ingredient</h2>
        <div className="sr-grid-3" style={{ marginBottom: '0.75rem' }}>
          <div>
            <label className="sr-label">Ingredient Name *</label>
            <input
              className="sr-input"
              required
              value={newItem.name}
              onChange={(e) => setNewItem({ ...newItem, name: e.target.value })}
            />
          </div>
          <div>
            <label className="sr-label">Unit *</label>
            <select className="sr-select" value={newItem.unit} onChange={(e) => setNewItem({ ...newItem, unit: e.target.value })}>
              {['KG', 'G', 'L', 'ML', 'PCS', 'PACK', 'BOX'].map((u) => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="sr-label">Opening Stock</label>
            <input
              type="number"
              step="0.001"
              min="0"
              className="sr-input"
              value={newItem.currentStock}
              onChange={(e) => setNewItem({ ...newItem, currentStock: e.target.value })}
            />
          </div>
        </div>
        <div className="sr-grid-3" style={{ marginBottom: '0.85rem' }}>
          <div>
            <label className="sr-label">Low-Stock Alert Threshold</label>
            <input
              type="number"
              step="0.001"
              min="0"
              className="sr-input"
              value={newItem.lowStockThreshold}
              onChange={(e) => setNewItem({ ...newItem, lowStockThreshold: e.target.value })}
            />
          </div>
          <div>
            <label className="sr-label">SKU (Optional)</label>
            <input className="sr-input" value={newItem.sku} onChange={(e) => setNewItem({ ...newItem, sku: e.target.value })} />
          </div>
          <div>
            <label className="sr-label">Unit Cost (Optional)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              className="sr-input"
              value={newItem.unitCost}
              onChange={(e) => setNewItem({ ...newItem, unitCost: e.target.value })}
            />
          </div>
        </div>
        <button className="sr-btn sr-btn-primary" type="submit">
          <Plus size={15} /> Add Ingredient
        </button>
      </form>

      {/* Ingredients Table */}
      <section className="sr-card" style={{ marginBottom: '1.25rem' }}>
        {loading ? (
          <div className="sr-empty">Loading inventory...</div>
        ) : items.length === 0 ? (
          <div className="sr-empty">No ingredients tracked yet.</div>
        ) : (
          <div className="sr-table-wrap">
            <table className="sr-table">
              <thead>
                <tr>
                  <th>Ingredient</th>
                  <th>Stock</th>
                  <th>Low Threshold</th>
                  <th>Status</th>
                  <th>Adjust</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td><strong>{item.name}</strong></td>
                    <td><strong>{item.currentStock} {item.unit}</strong></td>
                    <td>{item.lowStockThreshold} {item.unit}</td>
                    <td>
                      {item.isLowStock ? (
                        <span className="sr-badge sr-badge-danger"><AlertTriangle size={12} /> Low Stock</span>
                      ) : (
                        <span className="sr-badge sr-badge-success">In Stock</span>
                      )}
                    </td>
                    <td>
                      <button
                        className="sr-btn sr-btn-secondary sr-btn-sm"
                        onClick={() => {
                          setTxTarget(item);
                          setTxForm({ type: 'ADDITION', quantity: '', reason: '' });
                        }}
                      >
                        Add / Deduct Stock
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Recipe Mapping */}
      {menuItems.length > 0 && items.length > 0 && (
        <section className="sr-card" style={{ padding: '1.25rem', marginBottom: '1.25rem' }}>
          <h2 style={{ fontSize: '1.35rem', marginBottom: '0.75rem' }}>Menu Recipe Ingredient Deduction</h2>
          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', marginBottom: '0.85rem', flexWrap: 'wrap' }}>
            <select className="sr-select" style={{ maxWidth: 300 }} value={recipeMenuId} onChange={(e) => setRecipeMenuId(e.target.value)}>
              {menuItems.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
            <button
              type="button"
              className="sr-btn sr-btn-secondary sr-btn-sm"
              onClick={() => setRecipeRows([...recipeRows, { inventoryItemId: items[0].id, quantityRequired: 1 }])}
            >
              + Add Ingredient to Dish
            </button>
          </div>

          {recipeRows.map((row, idx) => (
            <div key={idx} style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
              <select
                className="sr-select"
                style={{ maxWidth: 260 }}
                value={row.inventoryItemId}
                onChange={(e) =>
                  setRecipeRows(recipeRows.map((r, i) => (i === idx ? { ...r, inventoryItemId: e.target.value } : r)))
                }
              >
                {items.map((ing) => (
                  <option key={ing.id} value={ing.id}>{ing.name} ({ing.unit})</option>
                ))}
              </select>
              <input
                type="number"
                step="0.001"
                min="0.001"
                className="sr-input"
                style={{ width: 140 }}
                value={row.quantityRequired}
                onChange={(e) =>
                  setRecipeRows(recipeRows.map((r, i) => (i === idx ? { ...r, quantityRequired: e.target.value } : r)))
                }
              />
              <button
                type="button"
                className="sr-btn sr-btn-danger sr-btn-sm"
                onClick={() => setRecipeRows(recipeRows.filter((_, i) => i !== idx))}
              >
                Remove
              </button>
            </div>
          ))}

          <button className="sr-btn sr-btn-primary sr-btn-sm" onClick={handleSaveRecipe} style={{ marginTop: '0.5rem' }}>
            Save Recipe Mapping
          </button>
        </section>
      )}

      {/* Stock Adjustment History */}
      <section className="sr-card" style={{ padding: '1.25rem' }}>
        <h2 style={{ fontSize: '1.35rem', marginBottom: '0.85rem' }}>Stock Transaction History</h2>
        {transactions.length === 0 ? (
          <div className="sr-empty">No stock adjustments recorded yet.</div>
        ) : (
          <div className="sr-table-wrap">
            <table className="sr-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Ingredient</th>
                  <th>Type</th>
                  <th>Change</th>
                  <th>Balance</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((t) => (
                  <tr key={t.id}>
                    <td style={{ fontSize: '0.8rem' }}>{formatDateTime(t.createdAt)}</td>
                    <td>{t.inventoryItem?.name}</td>
                    <td><span className="sr-badge sr-badge-neutral">{t.type}</span></td>
                    <td style={{ fontWeight: 700, color: t.quantityChange >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                      {t.quantityChange >= 0 ? `+${t.quantityChange}` : t.quantityChange} {t.inventoryItem?.unit}
                    </td>
                    <td>{t.newStock} {t.inventoryItem?.unit}</td>
                    <td style={{ fontSize: '0.82rem' }}>{t.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Stock Transaction Modal */}
      {txTarget && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 70, display: 'grid', placeItems: 'center', padding: '1rem' }}>
          <form onSubmit={handleStockTx} className="sr-card" style={{ maxWidth: 420, width: '100%', padding: '1.5rem' }}>
            <h3 style={{ fontSize: '1.4rem', marginBottom: '0.5rem' }}>Adjust Stock: {txTarget.name}</h3>
            <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
              Current Stock: {txTarget.currentStock} {txTarget.unit}
            </div>
            <div style={{ marginBottom: '0.75rem' }}>
              <label className="sr-label">Operation</label>
              <select className="sr-select" value={txForm.type} onChange={(e) => setTxForm({ ...txForm, type: e.target.value })}>
                <option value="ADDITION">Stock Addition (+)</option>
                <option value="DEDUCTION">Stock Deduction (-)</option>
                <option value="WASTAGE">Wastage (-)</option>
                <option value="ADJUSTMENT">Exact Stock Override (=)</option>
              </select>
            </div>
            <div style={{ marginBottom: '0.75rem' }}>
              <label className="sr-label">Quantity ({txTarget.unit}) *</label>
              <input
                type="number"
                step="0.001"
                min="0.001"
                required
                className="sr-input"
                value={txForm.quantity}
                onChange={(e) => setTxForm({ ...txForm, quantity: e.target.value })}
              />
            </div>
            <div style={{ marginBottom: '1rem' }}>
              <label className="sr-label">Reason *</label>
              <input
                className="sr-input"
                required
                placeholder="e.g., Morning supplier delivery"
                value={txForm.reason}
                onChange={(e) => setTxForm({ ...txForm, reason: e.target.value })}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button type="button" className="sr-btn sr-btn-secondary" onClick={() => setTxTarget(null)}>Cancel</button>
              <button type="submit" className="sr-btn sr-btn-primary">Save Transaction</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
