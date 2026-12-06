export function formatRupiah(value) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(Number(value || 0));
}

export function formatDate(value) {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(value));
}

export const roleLabels = {
  CUSTOMER: 'Customer',
  COURIER: 'Kurir Mahasiswa',
  ADMIN: 'Admin Kampus'
};

export const orderStatusLabels = {
  pending: 'Menunggu kurir',
  accepted: 'Order diterima',
  assigned: 'Kurir ditugaskan',
  picked_up: 'Sudah dijemput',
  in_transit: 'Dalam perjalanan',
  completed: 'Pengantaran selesai',
  delivered: 'Terkirim',
  cancelled: 'Dibatalkan',
  PENDING: 'Menunggu kurir',
  ACCEPTED: 'Order diterima',
  ASSIGNED: 'Kurir ditugaskan',
  PICKED_UP: 'Sudah dijemput',
  COMPLETED: 'Pengantaran selesai',
  DELIVERED: 'Terkirim',
  CANCELLED: 'Dibatalkan'
};

export const availabilityLabels = {
  AVAILABLE: 'Tersedia',
  BUSY: 'Sedang bertugas',
  OFFLINE: 'Offline'
};

export const paymentStatusLabels = {
  PENDING: 'Menunggu',
  PAID: 'Lunas',
  CANCELLED: 'Dibatalkan'
};

export const paymentMethodLabels = {
  CASH: 'Tunai',
  TRANSFER: 'Transfer Bank',
  QRIS: 'QRIS',
  E_WALLET: 'E-wallet'
};
