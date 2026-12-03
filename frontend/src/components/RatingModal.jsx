import { useState } from 'react';
import { Star, X } from 'lucide-react';

export default function RatingModal({ order, courierName, onClose, onSubmit }) {
  const [score, setScore] = useState(5);
  const [review, setReview] = useState('');
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="rating-modal" role="dialog" aria-modal="true" aria-labelledby="rating-title">
        <button className="modal-close" onClick={onClose} aria-label="Tutup"><X size={20} /></button>
        <div className="modal-kicker">Pesanan CG-{String(order.order_id).padStart(5, '0')}</div>
        <h2 id="rating-title">Bagaimana pengirimannya?</h2>
        <p className="muted">Beri ulasan untuk {courierName}.</p>
        <div className="rating-stars" role="radiogroup" aria-label="Nilai bintang">
          {[1, 2, 3, 4, 5].map((value) => (
            <button key={value} role="radio" aria-checked={score === value} aria-label={`${value} bintang`} onClick={() => setScore(value)} className={value <= score ? 'selected' : ''}>
              <Star size={30} fill={value <= score ? 'currentColor' : 'none'} />
            </button>
          ))}
        </div>
        <textarea value={review} maxLength={500} onChange={(event) => setReview(event.target.value)} placeholder="Ceritakan pengalamanmu (opsional)" />
        <button className="button-primary full-width" onClick={() => onSubmit({ score, review })}>Kirim ulasan</button>
      </section>
    </div>
  );
}
