import { Bike, CheckCircle2 } from 'lucide-react';
import { findNearestAvailableCourier } from '../utils/couriers.js';
import { haversineDistanceKm } from '../utils/geo.js';
import { availabilityLabels } from '../utils/formatters.js';

export default function CourierSelector({ couriers, users, pickup, selectedCourierId, onSelect }) {
  const nearest = findNearestAvailableCourier(couriers, pickup);
  return (
    <div className="courier-options">
      {!nearest && <div className="empty-note">Belum ada kurir tersedia. Pesanan akan menunggu kurir.</div>}
      {couriers.map((courier) => {
        const user = users.find((item) => item.user_id === courier.user_id);
        const distance = haversineDistanceKm(courier.current_location, pickup);
        const isRecommended = nearest?.courier_id === courier.courier_id;
        const isSelected = selectedCourierId === courier.courier_id;
        return (
          <button
            type="button"
            className={`courier-option ${isSelected ? 'selected' : ''} ${courier.availability_status !== 'AVAILABLE' ? 'unavailable' : ''}`}
            key={courier.courier_id}
            onClick={() => courier.availability_status === 'AVAILABLE' && onSelect(courier.courier_id)}
            disabled={courier.availability_status !== 'AVAILABLE'}
          >
            <span className="courier-option-icon"><Bike size={19} /></span>
            <span className="courier-option-copy"><strong>{user?.full_name || 'Kurir'}</strong><small>{courier.vehicle_type === 'BICYCLE' ? 'Sepeda' : 'Sepeda motor'} · {availabilityLabels[courier.availability_status]}</small></span>
            <span className="courier-option-distance">{courier.availability_status === 'AVAILABLE' ? `${distance.toFixed(1)} km` : 'Tidak tersedia'}</span>
            {isRecommended && <span className="recommended-chip">Terdekat</span>}
            {isSelected && <CheckCircle2 size={18} className="courier-selected-icon" />}
          </button>
        );
      })}
    </div>
  );
}
