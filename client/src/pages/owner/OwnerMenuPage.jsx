import { useCallback, useEffect, useState } from 'react';
import { Archive, Edit2, FolderPlus, Plus, Trash2, Upload } from 'lucide-react';
import { api, extractApiError } from '../../services/api.js';
import { formatCurrency, getDietaryBadgeClass, getDietaryLabel } from '../../utils/format.js';

export default function OwnerMenuPage() {
  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [catForm, setCatForm] = useState({ name: '', description: '', sortOrder: 0 });
  const [editingItemId, setEditingItemId] = useState(null);
  const [itemForm, setItemForm] = useState({
    categoryId: '',
    name: '',
    description: '',
    price: '',
    dietaryType: 'VEG',
    prepTimeMinutes: 15,
    isAvailable: true,
  });
  const [itemImageFile, setItemImageFile] = useState(null);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [catRes, itemRes] = await Promise.all([
        api.get('/menu/categories', { params: { includeInactive: 'true' } }),
        api.get('/menu/items'),
      ]);
      const cats = catRes.data.data || [];
      setCategories(cats);
      setItems(itemRes.data.data || []);
      setItemForm((prev) => ({
        ...prev,
        categoryId: prev.categoryId || cats[0]?.id || '',
      }));
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateCategory = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      await api.post('/menu/categories', catForm);
      setCatForm({ name: '', description: '', sortOrder: 0 });
      setSuccess('Category added.');
      await loadData();
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const handleDeleteCategory = async (catId) => {
    setError('');
    try {
      await api.delete(`/menu/categories/${catId}`);
      await loadData();
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const handleSaveItem = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSaving(true);
    try {
      let savedId = editingItemId;
      if (editingItemId) {
        await api.patch(`/menu/items/${editingItemId}`, itemForm);
      } else {
        const res = await api.post('/menu/items', itemForm);
        savedId = res.data.data.id;
      }

      if (itemImageFile && savedId) {
        const fd = new FormData();
        fd.append('image', itemImageFile);
        const upRes = await api.post(`/menu/items/${savedId}/image`, fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        const storageNote = upRes.data.data.cloudinaryConfigured
          ? 'Uploaded to Cloudinary.'
          : 'Saved locally (Cloudinary is not configured).';
        setSuccess(`Menu item saved. ${storageNote}`);
      } else {
        setSuccess(editingItemId ? 'Menu item updated.' : 'Menu item added.');
      }

      setEditingItemId(null);
      setItemImageFile(null);
      setItemForm({
        categoryId: categories[0]?.id || '',
        name: '',
        description: '',
        price: '',
        dietaryType: 'VEG',
        prepTimeMinutes: 15,
        isAvailable: true,
      });
      await loadData();
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAvailability = async (item) => {
    try {
      await api.patch(`/menu/items/${item.id}`, { isAvailable: !item.isAvailable });
      await loadData();
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const handleArchiveOrDelete = async (item) => {
    try {
      const res = await api.delete(`/menu/items/${item.id}`);
      setSuccess(res.data.message);
      await loadData();
    } catch (err) {
      setError(extractApiError(err));
    }
  };

  const startEdit = (item) => {
    setEditingItemId(item.id);
    setItemForm({
      categoryId: item.categoryId,
      name: item.name,
      description: item.description || '',
      price: item.price,
      dietaryType: item.dietaryType,
      prepTimeMinutes: item.prepTimeMinutes,
      isAvailable: item.isAvailable,
    });
  };

  return (
    <div>
      <h1 style={{ fontSize: '2rem', marginBottom: '1.25rem' }}>Menu & Category Management</h1>

      {error && <div className="sr-alert sr-alert-error" style={{ marginBottom: '1rem' }}>{error}</div>}
      {success && <div className="sr-alert sr-alert-success" style={{ marginBottom: '1rem' }}>{success}</div>}

      <div className="sr-grid-2" style={{ marginBottom: '1.5rem', alignItems: 'start' }}>
        {/* Category Creator */}
        <section className="sr-card" style={{ padding: '1.25rem' }}>
          <h2 style={{ fontSize: '1.4rem', marginBottom: '0.85rem', display: 'flex', alignItems: 'center', gap: 8 }}>
            <FolderPlus size={18} color="var(--accent)" /> Food Categories
          </h2>
          <form onSubmit={handleCreateCategory} style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
            <input
              className="sr-input"
              style={{ flex: '1 1 180px' }}
              required
              placeholder="New category name (e.g., Starters)"
              value={catForm.name}
              onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
            />
            <button className="sr-btn sr-btn-primary" type="submit">
              <Plus size={15} /> Add
            </button>
          </form>

          {categories.length === 0 ? (
            <div className="sr-empty" style={{ padding: '1.25rem' }}>No categories created yet.</div>
          ) : (
            <div style={{ display: 'grid', gap: '0.5rem' }}>
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '0.55rem 0.75rem',
                    border: '1px solid var(--border)',
                    borderRadius: 6,
                  }}
                >
                  <div>
                    <strong>{cat.name}</strong>
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginLeft: 8 }}>
                      ({cat._count?.items || 0} items)
                    </span>
                  </div>
                  <button
                    className="sr-btn sr-btn-secondary sr-btn-sm"
                    onClick={() => handleDeleteCategory(cat.id)}
                    title="Delete empty category"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Dish Editor */}
        <section className="sr-card" style={{ padding: '1.25rem' }}>
          <h2 style={{ fontSize: '1.4rem', marginBottom: '0.85rem' }}>
            {editingItemId ? 'Edit Menu Item' : 'Add New Menu Item'}
          </h2>
          <form onSubmit={handleSaveItem}>
            <div className="sr-grid-2" style={{ marginBottom: '0.75rem' }}>
              <div>
                <label className="sr-label">Category *</label>
                <select
                  className="sr-select"
                  required
                  value={itemForm.categoryId}
                  onChange={(e) => setItemForm({ ...itemForm, categoryId: e.target.value })}
                >
                  <option value="">Select category</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="sr-label">Dietary Classification *</label>
                <select
                  className="sr-select"
                  value={itemForm.dietaryType}
                  onChange={(e) => setItemForm({ ...itemForm, dietaryType: e.target.value })}
                >
                  <option value="VEG">Vegetarian</option>
                  <option value="NON_VEG">Non-Vegetarian</option>
                  <option value="VEGAN">Vegan</option>
                  <option value="EGG">Egg</option>
                </select>
              </div>
            </div>

            <div className="sr-grid-2" style={{ marginBottom: '0.75rem' }}>
              <div>
                <label className="sr-label">Dish Name *</label>
                <input
                  className="sr-input"
                  required
                  value={itemForm.name}
                  onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
                />
              </div>
              <div>
                <label className="sr-label">Actual Price *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  className="sr-input"
                  value={itemForm.price}
                  onChange={(e) => setItemForm({ ...itemForm, price: e.target.value })}
                />
              </div>
            </div>

            <div style={{ marginBottom: '0.75rem' }}>
              <label className="sr-label">Description</label>
              <textarea
                className="sr-textarea"
                rows={2}
                value={itemForm.description}
                onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })}
              />
            </div>

            <div className="sr-grid-2" style={{ marginBottom: '0.85rem' }}>
              <div>
                <label className="sr-label">Prep Time (Minutes)</label>
                <input
                  type="number"
                  min="1"
                  className="sr-input"
                  value={itemForm.prepTimeMinutes}
                  onChange={(e) => setItemForm({ ...itemForm, prepTimeMinutes: e.target.value })}
                />
              </div>
              <div>
                <label className="sr-label">Food Image (JPEG/PNG/WEBP)</label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => setItemImageFile(e.target.files?.[0] || null)}
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.88rem' }}>
                <input
                  type="checkbox"
                  checked={itemForm.isAvailable}
                  onChange={(e) => setItemForm({ ...itemForm, isAvailable: e.target.checked })}
                />
                Available for Ordering
              </label>

              <div style={{ display: 'flex', gap: '0.5rem' }}>
                {editingItemId && (
                  <button
                    type="button"
                    className="sr-btn sr-btn-secondary"
                    onClick={() => {
                      setEditingItemId(null);
                      setItemImageFile(null);
                    }}
                  >
                    Cancel Edit
                  </button>
                )}
                <button className="sr-btn sr-btn-primary" type="submit" disabled={saving || categories.length === 0}>
                  <Upload size={15} /> {saving ? 'Saving...' : editingItemId ? 'Update Item' : 'Add Menu Item'}
                </button>
              </div>
            </div>
          </form>
        </section>
      </div>

      {/* Menu List */}
      <section className="sr-card">
        {loading ? (
          <div className="sr-empty">Loading menu...</div>
        ) : items.length === 0 ? (
          <div className="sr-empty">No menu items yet. Create a category and add your dishes above.</div>
        ) : (
          <div className="sr-table-wrap">
            <table className="sr-table">
              <thead>
                <tr>
                  <th>Dish</th>
                  <th>Category</th>
                  <th>Price</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                        {item.imageUrl && (
                          <img
                            src={item.imageUrl}
                            alt={item.name}
                            style={{ width: 44, height: 44, borderRadius: 6, objectFit: 'cover' }}
                          />
                        )}
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span className={getDietaryBadgeClass(item.dietaryType)} title={getDietaryLabel(item.dietaryType)} />
                            <strong>{item.name}</strong>
                          </div>
                          {item.description && (
                            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                              {item.description}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td>{item.category?.name}</td>
                    <td><strong>{formatCurrency(item.price)}</strong></td>
                    <td>
                      <button
                        className={`sr-btn sr-btn-sm ${item.isAvailable ? 'sr-btn-success' : 'sr-btn-secondary'}`}
                        onClick={() => handleToggleAvailability(item)}
                      >
                        {item.isAvailable ? 'Available' : 'Unavailable'}
                      </button>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.4rem' }}>
                        <button className="sr-btn sr-btn-secondary sr-btn-sm" onClick={() => startEdit(item)}>
                          <Edit2 size={14} /> Edit
                        </button>
                        <button className="sr-btn sr-btn-danger sr-btn-sm" onClick={() => handleArchiveOrDelete(item)}>
                          <Archive size={14} /> Remove
                        </button>
                      </div>
                    </td>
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
