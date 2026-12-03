import { availabilityLabels, orderStatusLabels, paymentStatusLabels } from '../utils/formatters.js';

export default function StatusBadge({ status, kind = 'order' }) {
  const labels = kind === 'availability'
    ? availabilityLabels
    : kind === 'payment'
      ? paymentStatusLabels
      : orderStatusLabels;
  return <span className={`status-badge status-${String(status).toLowerCase()}`}>{labels[status] || status}</span>;
}
