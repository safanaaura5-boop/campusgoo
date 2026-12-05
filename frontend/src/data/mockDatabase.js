export const CAMPUS_CENTER = { lat: -2.0705, lng: 106.078 };

export const campusLocations = [
  { name: 'Gerbang Utama', address: 'Gerbang Utama Kampus Terpadu UBB', location: { lat: -2.0705, lng: 106.078 } },
  { name: 'Gedung Rektorat', address: 'Gedung Rektorat UBB, Kampus Terpadu UBB Balunijuk', location: { lat: -2.0699, lng: 106.0775 } },
  { name: 'Fakultas Teknik', address: 'Fakultas Teknik UBB, Kampus Terpadu UBB Balunijuk', location: { lat: -2.0712, lng: 106.0795 } },
  { name: 'Perpustakaan', address: 'Perpustakaan UBB, Kampus Terpadu UBB Balunijuk', location: { lat: -2.0692, lng: 106.0783 } },
  { name: 'Kos Mahasiswa', address: 'Kos Putra Blok B, Desa Balunijuk, Merawang', location: { lat: -2.075, lng: 106.07 } },
  { name: 'Lapak UMKM', address: 'Kantin sekitar Kampus Terpadu UBB, Balunijuk', location: { lat: -2.062, lng: 106.0845 } }
];

export const mockDatabase = {
  users: [
    { user_id: 1, full_name: 'Rina Pelanggan', phone_number: '081200000001', email: 'rina.pelanggan@mail.com', role: 'CUSTOMER', created_at: '2026-11-02T00:30:00.000Z' },
    { user_id: 2, full_name: 'Dimas Pelanggan', phone_number: '081200000002', email: 'dimas.pelanggan@mail.com', role: 'CUSTOMER', created_at: '2026-11-02T00:30:00.000Z' },
    { user_id: 3, full_name: 'Sinta Pelanggan', phone_number: '081200000003', email: 'sinta.pelanggan@mail.com', role: 'CUSTOMER', created_at: '2026-11-02T00:30:00.000Z' },
    { user_id: 4, full_name: 'Budi Kurir', phone_number: '081200000004', email: 'budi.kurir@mail.com', role: 'COURIER', created_at: '2026-11-02T00:30:00.000Z' },
    { user_id: 5, full_name: 'Sari Kurir', phone_number: '081200000005', email: 'sari.kurir@mail.com', role: 'COURIER', created_at: '2026-11-02T00:30:00.000Z' },
    { user_id: 6, full_name: 'Fajar Kurir', phone_number: '081200000006', email: 'fajar.kurir@mail.com', role: 'COURIER', created_at: '2026-11-02T00:30:00.000Z' },
    { user_id: 7, full_name: 'Admin CampusGo', phone_number: '081200000007', email: 'admin@campusgo.id', role: 'ADMIN', created_at: '2026-11-02T00:30:00.000Z' }
  ],
  couriers: [
    { courier_id: 1, user_id: 4, vehicle_type: 'MOTORCYCLE', availability_status: 'AVAILABLE', current_location: { lat: -2.0705, lng: 106.078 } },
    { courier_id: 2, user_id: 5, vehicle_type: 'MOTORCYCLE', availability_status: 'BUSY', current_location: { lat: -2.068, lng: 106.081 } },
    { courier_id: 3, user_id: 6, vehicle_type: 'BICYCLE', availability_status: 'OFFLINE', current_location: { lat: -2.0735, lng: 106.072 } }
  ],
  orders: [
    { order_id: 1, customer_id: 1, courier_id: 1, pickup_address: 'Kos Putri sekitar Jl. Raya Balunijuk, Merawang', destination_address: 'Gedung Rektorat UBB, Kampus Terpadu UBB Balunijuk', pickup_location: { lat: -2.062, lng: 106.0845 }, destination_location: { lat: -2.0699, lng: 106.0775 }, item_description: 'Berkas proposal PKM dalam map plastik', order_status: 'DELIVERED', created_at: '2026-11-02T01:10:00.000Z' },
    { order_id: 2, customer_id: 2, courier_id: 1, pickup_address: 'Kantin sekitar Kampus Terpadu UBB, Balunijuk', destination_address: 'Kos Putra Blok B, Desa Balunijuk, Merawang', pickup_location: { lat: -2.067, lng: 106.081 }, destination_location: { lat: -2.075, lng: 106.07 }, item_description: 'Nasi ayam geprek 2 porsi', order_status: 'DELIVERED', created_at: '2026-11-02T02:00:00.000Z' },
    { order_id: 3, customer_id: 3, courier_id: 2, pickup_address: 'Toko Jl. Raya Balunijuk arah Pangkalpinang', destination_address: 'Fakultas Teknik UBB, Kampus Terpadu UBB Balunijuk', pickup_location: { lat: -2.083, lng: 106.099 }, destination_location: { lat: -2.0712, lng: 106.0795 }, item_description: 'Paket belanja online ukuran sedang', order_status: 'PICKED_UP', created_at: '2026-11-03T01:20:00.000Z' },
    { order_id: 4, customer_id: 2, courier_id: null, pickup_address: 'Fotokopi dan Percetakan Jl. Raya Balunijuk', destination_address: 'Gedung Serba Guna UBB, Kampus Terpadu UBB Balunijuk', pickup_location: { lat: -2.06, lng: 106.0865 }, destination_location: { lat: -2.0685, lng: 106.076 }, item_description: 'Cetak dan jilid proposal 3 rangkap', order_status: 'PENDING', created_at: '2026-11-03T01:35:00.000Z' },
    { order_id: 5, customer_id: 3, courier_id: null, pickup_address: 'Kos Putri sekitar Jl. Raya Balunijuk, Merawang', destination_address: 'Perpustakaan UBB, Kampus Terpadu UBB Balunijuk', pickup_location: { lat: -2.062, lng: 106.0845 }, destination_location: { lat: -2.0692, lng: 106.0783 }, item_description: 'Charger laptop yang tertinggal di kos', order_status: 'CANCELLED', created_at: '2026-11-02T03:00:00.000Z' },
    { order_id: 6, customer_id: 1, courier_id: 3, pickup_address: 'Perpustakaan UBB, Kampus Terpadu UBB Balunijuk', destination_address: 'Fakultas Teknik UBB, Kampus Terpadu UBB Balunijuk', pickup_location: { lat: -2.0692, lng: 106.0783 }, destination_location: { lat: -2.0712, lng: 106.0795 }, item_description: 'Buku referensi skripsi', order_status: 'DELIVERED', created_at: '2026-11-02T04:15:00.000Z' }
  ],
  delivery_routes: [
    { route_id: 1, order_id: 1, route_geometry: [[-2.062, 106.0845], [-2.062, 106.082167], [-2.062, 106.079833], [-2.062, 106.0775], [-2.064633, 106.0775], [-2.067267, 106.0775], [-2.0699, 106.0775]], distance_km: 1.66, estimated_duration: 5 },
    { route_id: 2, order_id: 2, route_geometry: [[-2.067, 106.081], [-2.067, 106.077333], [-2.067, 106.073667], [-2.067, 106.07], [-2.069667, 106.07], [-2.072333, 106.07], [-2.075, 106.07]], distance_km: 2.11, estimated_duration: 6 },
    { route_id: 3, order_id: 3, route_geometry: [[-2.083, 106.099], [-2.083, 106.0925], [-2.083, 106.086], [-2.083, 106.0795], [-2.079067, 106.0795], [-2.075133, 106.0795], [-2.0712, 106.0795]], distance_km: 3.48, estimated_duration: 10 },
    { route_id: 4, order_id: 6, route_geometry: [[-2.0692, 106.0783], [-2.0692, 106.0789], [-2.0692, 106.0795], [-2.0702, 106.0795], [-2.0712, 106.0795]], distance_km: 0.36, estimated_duration: 3 }
  ],
  payments: [
    { payment_id: 1, order_id: 1, payment_method: 'QRIS', delivery_fee: 5000, payment_status: 'PAID', paid_at: '2026-11-02T01:30:00.000Z' },
    { payment_id: 2, order_id: 2, payment_method: 'CASH', delivery_fee: 8000, payment_status: 'PAID', paid_at: '2026-11-02T02:20:00.000Z' },
    { payment_id: 3, order_id: 3, payment_method: 'CASH', delivery_fee: 8000, payment_status: 'PENDING', paid_at: null },
    { payment_id: 4, order_id: 4, payment_method: 'QRIS', delivery_fee: 5000, payment_status: 'PENDING', paid_at: null },
    { payment_id: 5, order_id: 5, payment_method: 'TRANSFER', delivery_fee: 5000, payment_status: 'CANCELLED', paid_at: null },
    { payment_id: 6, order_id: 6, payment_method: 'E_WALLET', delivery_fee: 5000, payment_status: 'PAID', paid_at: '2026-11-02T04:30:00.000Z' }
  ],
  ratings: [
    { rating_id: 1, order_id: 1, customer_id: 1, courier_id: 1, score: 5, review: 'Cepat dan berkasnya aman sampai di rektorat.', created_at: '2026-11-02T01:35:00.000Z' },
    { rating_id: 2, order_id: 2, customer_id: 2, courier_id: 1, score: 4, review: 'Makanan masih hangat, hanya sedikit menunggu di kantin.', created_at: '2026-11-02T02:25:00.000Z' },
    { rating_id: 3, order_id: 6, customer_id: 1, courier_id: 3, score: 5, review: 'Buku sampai tepat waktu sebelum bimbingan.', created_at: '2026-11-02T04:35:00.000Z' }
  ]
};

export function cloneMockDatabase() {
  return structuredClone(mockDatabase);
}
