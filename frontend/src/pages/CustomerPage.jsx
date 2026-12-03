import { useMemo, useState } from 'react';
import { ArrowRight, Clock3, LocateFixed, MapPin, PackagePlus, Route, Star } from 'lucide-react';
import CourierSelector from '../components/CourierSelector.jsx';
import MapViewer from '../components/MapViewer.jsx';
import OrderCard from '../components/OrderCard.jsx';
import RatingModal from '../components/RatingModal.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { campusLocations } from '../data/mockDatabase.js';
import { estimateDeliveryFee, estimateDurationMinutes, generateRouteGeometry, haversineDistanceKm } from '../utils/geo.js';
import { formatRupiah, paymentMethodLabels } from '../utils/formatters.js';

const initialPickup = campusLocations[0];
const initialDestination = campusLocations[2];

export default function CustomerPage({ database, user, page, selectedOrderId, setSelectedOrderId, onCreateOrder, onAdvanceTracking, onRateOrder, onCancelOrder }) {
  const [description, setDescription] = useState('Flashdisk & Hardcopy Tugas di Kos');
  const [pickup, setPickup] = useState(initialPickup);
  const [destination, setDestination] = useState(initialDestination);
  const [pointMode, setPointMode] = useState('pickup');
  const [paymentMethod, setPaymentMethod] = useState('E_WALLET');
  const [selectedCourierId, setSelectedCourierId] = useState(null);
  const [ratingOrder, setRatingOrder] = useState(null);
  const [notice, setNotice] = useState('');

  const distance = haversineDistanceKm(pickup.location, destination.location);
  const availableCouriers = database.couriers.filter((courier) => courier.availability_status === 'AVAILABLE');
  const nearest = availableCouriers
    .map((courier) => ({ courier, distance: haversineDistanceKm(courier.current_location, pickup.location) }))
    .sort((a, b) => a.distance - b.distance)[0]?.courier;
  const manuallySelectedCourier = database.couriers.find((courier) => courier.courier_id === selectedCourierId && courier.availability_status === 'AVAILABLE');
  const matchedCourier = manuallySelectedCourier || nearest;
  const fee = estimateDeliveryFee(distance, matchedCourier?.vehicle_type);
  const duration = estimateDurationMinutes(distance, matchedCourier?.vehicle_type);
  const routeGeometry = useMemo(() => generateRouteGeometry(pickup.location, destination.location), [pickup, destination]);
  const orders = database.orders.filter((order) => order.customer_id === user.user_id).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  const selectedOrder = orders.find((order) => order.order_id === selectedOrderId) || orders[0];
  const selectedRoute = selectedOrder && database.delivery_routes.find((route) => route.order_id === selectedOrder.order_id);
  const selectedPayment = selectedOrder && database.payments.find((payment) => payment.order_id === selectedOrder.order_id);
  const trackingCourier = selectedOrder && database.couriers.find((courier) => courier.courier_id === selectedOrder.courier_id);
  const selectedCourierUser = trackingCourier && database.users.find((item) => item.user_id === trackingCourier.user_id);
  const ratingCourier = ratingOrder && database.couriers.find((courier) => courier.courier_id === ratingOrder.courier_id);
  const ratingCourierUser = ratingCourier && database.users.find((item) => item.user_id === ratingCourier.user_id);

  const setLocation = (field, name, location) => {
    const option = {
      name: `${name} (${location.lat.toFixed(5)}, ${location.lng.toFixed(5)})`,
      address: `${name} (${location.lat.toFixed(5)}, ${location.lng.toFixed(5)})`,
      location
    };
    if (field === 'pickup') setPickup(option);
    else setDestination(option);
  };

  const choosePreset = (field, value) => {
    const location = campusLocations.find((item) => item.name === value);
    if (!location) return;
    if (field === 'pickup') setPickup(location);
    else setDestination(location);
  };

  const createOrder = (event) => {
    event.preventDefault();
    if (!description.trim()) {
      setNotice('Deskripsi barang tidak boleh kosong.');
      return;
    }
    const order = onCreateOrder({
      customer_id: user.user_id,
      courier_id: matchedCourier?.courier_id || null,
      pickup_address: pickup.address,
      destination_address: destination.address,
      pickup_location: pickup.location,
      destination_location: destination.location,
      item_description: description.trim(),
      order_status: matchedCourier ? 'ASSIGNED' : 'PENDING',
      payment_method: paymentMethod,
      delivery_fee: fee,
      distance_km: distance,
      estimated_duration: duration,
      route_geometry: routeGeometry
    });
    setSelectedOrderId(order.order_id);
    setNotice(matchedCourier
      ? `Pesanan dibuat. ${database.users.find((item) => item.user_id === matchedCourier.user_id)?.full_name} dipilih sebagai kurir terdekat.`
      : 'Pesanan dibuat dan menunggu kurir yang tersedia.');
  };

  const handleRate = ({ score, review }) => {
    onRateOrder(ratingOrder.order_id, score, review);
    setNotice('Terima kasih, ulasan Anda tersimpan.');
    setRatingOrder(null);
  };

  return (
    <div className="customer-layout">
      {page !== 'tracking' && <section className="panel booking-panel">
        <div className="section-heading"><span className="section-icon"><PackagePlus size={20} /></span><div><h2>Pesan kurir kampus</h2><p>Kirim barang dengan cepat di sekitar kampus.</p></div></div>
        {notice && <div className="inline-notice">{notice}</div>}
        <form className="booking-form" onSubmit={createOrder}>
          <label className="field-label">Apa yang mau dikirim?
            <input value={description} onChange={(event) => setDescription(event.target.value)} required maxLength={255} placeholder="Contoh: Flashdisk dan hardcopy tugas" />
          </label>
          <div className="preset-grid">
            {[['pickup', pickup], ['destination', destination]].map(([key, value]) => (
              <label className="field-label" key={key}>{key === 'pickup' ? 'Lokasi penjemputan' : 'Lokasi tujuan'}
                <select value={value.name} onChange={(event) => choosePreset(key, event.target.value)}>
                  {!campusLocations.some((location) => location.name === value.name) && <option value={value.name}>{value.name}</option>}
                  {campusLocations.map((location) => <option key={location.name} value={location.name}>{location.name}</option>)}
                </select>
              </label>
            ))}
          </div>
          <div className="coordinate-summary">
            <span><MapPin size={14} /> A · {pickup.location.lat.toFixed(5)}, {pickup.location.lng.toFixed(5)}</span>
            <ArrowRight size={15} />
            <span><MapPin size={14} /> B · {destination.location.lat.toFixed(5)}, {destination.location.lng.toFixed(5)}</span>
          </div>
          <div className="map-pick-controls">
            <span>Pilih titik langsung di peta</span>
            <div>
              <button type="button" className={`map-pick-button ${pointMode === 'pickup' ? 'active' : ''}`} onClick={() => setPointMode('pickup')}>Titik jemput</button>
              <button type="button" className={`map-pick-button ${pointMode === 'destination' ? 'active' : ''}`} onClick={() => setPointMode('destination')}>Titik tujuan</button>
            </div>
          </div>
          <MapViewer
            pickup={pickup.location}
            destination={destination.location}
            routeGeometry={routeGeometry}
            pointMode={pointMode}
            onMapClick={(location) => setLocation(pointMode, 'Titik pilihan pada peta', location)}
            className="booking-map"
          />
          <div className="courier-select-heading"><div><h3>Kurir terdekat</h3><span>{nearest ? 'Rekomendasi berdasarkan jarak ke lokasi jemput' : 'Kurir sedang tidak tersedia'}</span></div><LocateFixed size={18} /></div>
          <CourierSelector couriers={database.couriers} users={database.users} pickup={pickup.location} selectedCourierId={matchedCourier?.courier_id} onSelect={setSelectedCourierId} />
          <div className="preset-grid payment-fields">
            <label className="field-label">Metode pembayaran
              <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
                {Object.entries(paymentMethodLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <div className="estimated-cost"><span>Ongkir · {distance.toFixed(2)} km · ±{duration} menit</span><strong>{formatRupiah(fee)}</strong></div>
          </div>
          <button className="button-primary full-width"><PackagePlus size={18} /> Buat pesanan</button>
        </form>
      </section>}

      <aside className={`customer-side ${page === 'tracking' ? 'tracking-only' : ''}`}>
        <section className="panel tracking-panel">
          <div className="section-heading"><span className="section-icon"><Route size={20} /></span><div><h2>Pesanan & pelacakan</h2><p>Lihat status perjalanan dan pembayaran.</p></div></div>
          <div className="customer-order-list">
            {orders.map((order) => {
              const route = database.delivery_routes.find((item) => item.order_id === order.order_id);
              const payment = database.payments.find((item) => item.order_id === order.order_id);
              const courier = database.couriers.find((item) => item.courier_id === order.courier_id);
              const courierUser = courier && database.users.find((item) => item.user_id === courier.user_id);
              return (
                <OrderCard
                  key={order.order_id}
                  order={order}
                  route={route}
                  payment={payment}
                  courier={courierUser}
                  selected={selectedOrder?.order_id === order.order_id}
                  onSelect={() => setSelectedOrderId(order.order_id)}
                  actions={<>
                    <StatusBadge status={payment?.payment_status || 'PENDING'} kind="payment" />
                    {order.order_status === 'PICKED_UP' && <button className="button-secondary compact" onClick={() => onAdvanceTracking(order.order_id)}>Simulasikan pergerakan</button>}
                    {['PENDING', 'ASSIGNED'].includes(order.order_status) && <button className="button-danger compact" onClick={() => onCancelOrder(order.order_id)}>Batalkan</button>}
                    {order.order_status === 'DELIVERED' && !database.ratings.some((rating) => rating.order_id === order.order_id) && <button className="button-secondary compact" onClick={() => setRatingOrder(order)}><Star size={15} /> Beri ulasan</button>}
                  </>}
                />
              );
            })}
          </div>
          {selectedOrder && (
            <div className="selected-tracking">
              <div className="selected-tracking-title"><div><h3>Pelacakan langsung</h3><p>CG-{String(selectedOrder.order_id).padStart(5, '0')} · {selectedCourierUser?.full_name || 'Menunggu kurir'}</p></div><StatusBadge status={selectedOrder.order_status} /></div>
              <MapViewer pickup={selectedOrder.pickup_location} destination={selectedOrder.destination_location} routeGeometry={selectedRoute?.route_geometry} couriers={trackingCourier ? [{ ...trackingCourier, full_name: selectedCourierUser?.full_name }] : []} className="tracking-map" />
              <div className="timeline-row">
                <span className={['ASSIGNED', 'PICKED_UP', 'DELIVERED'].includes(selectedOrder.order_status) ? 'done' : ''}>Pesanan dibuat</span>
                <span className={['PICKED_UP', 'DELIVERED'].includes(selectedOrder.order_status) ? 'done' : ''}>Dijemput</span>
                <span className={selectedOrder.order_status === 'DELIVERED' ? 'done' : ''}>Terkirim</span>
              </div>
            </div>
          )}
        </section>
        {page !== 'tracking' && <div className="customer-tip"><Clock3 size={17} /><span>Kurir lokal kampus siap membantu kebutuhan harianmu.</span></div>}
      </aside>
      {ratingOrder && <RatingModal order={ratingOrder} courierName={ratingCourierUser?.full_name || 'kurir'} onClose={() => setRatingOrder(null)} onSubmit={handleRate} />}
    </div>
  );
}
