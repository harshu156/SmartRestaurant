export function formatCurrency(amount, symbol = '₹') {
  const num = Number(amount || 0);
  return `${symbol}${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function formatTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function elapsedMinutes(iso) {
  if (!iso) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
}

export function getDietaryBadgeClass(type) {
  if (type === 'NON_VEG') return 'diet-mark non-veg';
  if (type === 'EGG') return 'diet-mark egg';
  if (type === 'VEGAN') return 'diet-mark vegan';
  return 'diet-mark';
}

export function getDietaryLabel(type) {
  if (type === 'NON_VEG') return 'Non-Veg';
  if (type === 'EGG') return 'Egg';
  if (type === 'VEGAN') return 'Vegan';
  return 'Veg';
}

export function getStatusBadgeClass(status) {
  switch (status) {
    case 'COMPLETED':
    case 'PAID':
      return 'sr-badge sr-badge-success';
    case 'READY':
    case 'SERVED':
    case 'ACKNOWLEDGED':
      return 'sr-badge sr-badge-info';
    case 'PLACED':
    case 'ACCEPTED':
    case 'PREPARING':
    case 'PENDING':
    case 'PARTIALLY_REFUNDED':
      return 'sr-badge sr-badge-warning';
    case 'CANCELLED':
    case 'FAILED':
    case 'REFUNDED':
      return 'sr-badge sr-badge-danger';
    default:
      return 'sr-badge sr-badge-neutral';
  }
}
