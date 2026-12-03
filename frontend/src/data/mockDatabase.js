const now = Date.now();
const minutesAgo = (minutes) => new Date(now - minutes * 60_000).toISOString();

export const CAMPUS_CENTER = { lat: -6.914744, lng: 107.60981 };

export const campusLocations = [
  { name: 'Gerbang Utama', address: 'Gerbang Utama Kampus', location: { lat: -6.914744, lng: 107.60981 } },
  { name: 'Gedung Rektorat', address: 'Gedung Rektorat', location: { lat: -6.9132, lng: 107.6084 } },
  { name: 'Fakultas Teknik', address: 'Fakultas Teknik', location: { lat: -6.9118, lng: 107.6121 } },
  { name: 'Perpustakaan', address: 'Perpustakaan Kampus', location: { lat: -6.9136, lng: 107.6106 } },
  { name: 'Kos Mahasiswa', address: 'Kos Melati, Jalan Dipatiukur', location: { lat: -6.9094, lng: 107.6142 } },
  { name: 'Lapak UMKM', address: 'Lapak UMKM Kampus', location: { lat: -6.9152, lng: 107.6115 } }
];

export const mockDatabase = {
  users: [
    { user_id: 1, full_name: 'Nadia Putri', phone_number: '081200000002', email: 'nadia@campusgo.test', role: 'CUSTOMER', created_at: minutesAgo(1600) },
    { user_id: 2, full_name: 'Dimas Pratama', phone_number: '081200000004', email: 'dimas@campusgo.test', role: 'CUSTOMER', created_at: minutesAgo(1200) },
    { user_id: 3, full_name: 'Raka Pratama', phone_number: '081200000003', email: 'raka@campusgo.test', role: 'COURIER', created_at: minutesAgo(1400) },
    { user_id: 4, full_name: 'Ayu Lestari', phone_number: '081200000005', email: 'ayu@campusgo.test', role: 'COURIER', created_at: minutesAgo(1300) },
    { user_id: 5, full_name: 'Fajar Ramadhan', phone_number: '081200000006', email: 'fajar@campusgo.test', role: 'COURIER', created_at: minutesAgo(1100) },
    { user_id: 6, full_name: 'Admin CampusGo', phone_number: '081200000001', email: 'admin@campusgo.test', role: 'ADMIN', created_at: minutesAgo(2000) },
    { user_id: 7, full_name: 'Sari Wulandari', phone_number: '081200000007', email: 'sari@campusgo.test', role: 'CUSTOMER', created_at: minutesAgo(900) }
  ],
  couriers: [
    { courier_id: 1, user_id: 3, vehicle_type: 'MOTORCYCLE', availability_status: 'BUSY', current_location: { lat: -6.9141, lng: 107.6107 } },
    { courier_id: 2, user_id: 4, vehicle_type: 'BICYCLE', availability_status: 'BUSY', current_location: { lat: -6.9127, lng: 107.6089 } },
    { courier_id: 3, user_id: 5, vehicle_type: 'MOTORCYCLE', availability_status: 'AVAILABLE', current_location: { lat: -6.916, lng: 107.6128 } }
  ],
  orders: [
    { order_id: 1, customer_id: 1, courier_id: 1, pickup_address: 'Gerbang Utama Kampus', destination_address: 'Fakultas Teknik', pickup_location: { lat: -6.914744, lng: 107.60981 }, destination_location: { lat: -6.9118, lng: 107.6121 }, item_description: 'Flashdisk & hardcopy tugas', order_status: 'PICKED_UP', created_at: minutesAgo(31) },
    { order_id: 2, customer_id: 1, courier_id: 2, pickup_address: 'Lapak UMKM Kampus', destination_address: 'Perpustakaan Kampus', pickup_location: { lat: -6.9152, lng: 107.6115 }, destination_location: { lat: -6.9136, lng: 107.6106 }, item_description: 'Pesanan roti dan kopi', order_status: 'ASSIGNED', created_at: minutesAgo(18) },
    { order_id: 3, customer_id: 2, courier_id: 3, pickup_address: 'Gedung Rektorat', destination_address: 'Kos Mahasiswa', pickup_location: { lat: -6.9132, lng: 107.6084 }, destination_location: { lat: -6.9094, lng: 107.6142 }, item_description: 'Dokumen administrasi kampus', order_status: 'DELIVERED', created_at: minutesAgo(96) },
    { order_id: 4, customer_id: 2, courier_id: null, pickup_address: 'Fakultas Teknik', destination_address: 'Gerbang Utama Kampus', pickup_location: { lat: -6.9118, lng: 107.6121 }, destination_location: { lat: -6.914744, lng: 107.60981 }, item_description: 'Charger laptop', order_status: 'PENDING', created_at: minutesAgo(5) }
  ],
  delivery_routes: [
    { route_id: 1, order_id: 1, route_geometry: [[-6.914744, 107.60981], [-6.9133, 107.6107], [-6.9118, 107.6121]], distance_km: 0.45, estimated_duration: 7 },
    { route_id: 2, order_id: 2, route_geometry: [[-6.9152, 107.6115], [-6.9141, 107.6109], [-6.9136, 107.6106]], distance_km: 0.21, estimated_duration: 6 },
    { route_id: 3, order_id: 3, route_geometry: [[-6.9132, 107.6084], [-6.9114, 107.6112], [-6.9094, 107.6142]], distance_km: 0.9, estimated_duration: 8 },
    { route_id: 4, order_id: 4, route_geometry: [[-6.9118, 107.6121], [-6.9134, 107.611], [-6.914744, 107.60981]], distance_km: 0.46, estimated_duration: 7 }
  ],
  payments: [
    { payment_id: 1, order_id: 1, payment_method: 'E_WALLET', delivery_fee: 8000, payment_status: 'PENDING', paid_at: null },
    { payment_id: 2, order_id: 2, payment_method: 'QRIS', delivery_fee: 7000, payment_status: 'PENDING', paid_at: null },
    { payment_id: 3, order_id: 3, payment_method: 'TRANSFER', delivery_fee: 8000, payment_status: 'PAID', paid_at: minutesAgo(72) },
    { payment_id: 4, order_id: 4, payment_method: 'CASH', delivery_fee: 7000, payment_status: 'PENDING', paid_at: null }
  ],
  ratings: [
    { rating_id: 1, order_id: 3, customer_id: 2, courier_id: 3, score: 5, review: 'Ramah, aman, dan cepat sampai. Terima kasih!', created_at: minutesAgo(65) }
  ]
};

export function cloneMockDatabase() {
  return structuredClone(mockDatabase);
}
