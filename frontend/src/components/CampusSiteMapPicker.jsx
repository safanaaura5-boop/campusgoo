import { useMemo, useState } from 'react';
import { Building2, Search } from 'lucide-react';
import { UBB_CAMPUS_BUILDINGS } from '../data/campus.js';

const buildingMap = Object.fromEntries(UBB_CAMPUS_BUILDINGS.map((b) => [b.id, b]));

const northWestIds = ['perpustakaan-ubb', 'gedung-c', 'gedung-b', 'gedung-a', 'dropping-area-barat'];
const northEastIds = ['dropping-area-utara', 'gedung-babel-4', 'gedung-babel-3', 'gedung-timah-2', 'taman-kampus'];
const centerIds = ['bengkel-teknik-mesin', 'gedung-genset', 'lapangan-olahraga', 'kantin-ubb', 'masjid-ubb'];
const eastIds = ['gedung-timah-1', 'dropping-area-timur', 'gedung-babel-2', 'gedung-babel-1'];
const southIds = ['videotron-bundaran', 'gedung-rektorat', 'pos-induk', 'pos-satpam-gerbang'];

export default function CampusSiteMapPicker({ selectedId, onSelect }) {
  const [filterText, setFilterText] = useState('');

  const filteredBuildings = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return null;
    return UBB_CAMPUS_BUILDINGS.filter(
      (b) => b.label.toLowerCase().includes(q) || b.detail.toLowerCase().includes(q)
    );
  }, [filterText]);

  const selectedBuilding = buildingMap[selectedId] || null;

  const renderTile = (id, accent = '#0f766e') => {
    const item = buildingMap[id];
    if (!item) return null;
    const active = selectedId === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onSelect(item.id)}
        title={`${item.label} — ${item.detail}`}
        style={{
          padding: '6px 8px',
          borderRadius: '7px',
          border: active ? `2px solid ${accent}` : '1px solid #cbd5e1',
          background: active ? '#ecfdf5' : '#ffffff',
          color: active ? '#065f46' : '#0f172a',
          fontWeight: active ? 700 : 600,
          fontSize: '0.75rem',
          lineHeight: 1.25,
          textAlign: 'center',
          cursor: 'pointer',
          boxShadow: active ? '0 0 0 2px rgba(15,118,110,0.18)' : 'none',
          transition: 'all 0.15s ease'
        }}
      >
        {item.shortLabel}
      </button>
    );
  };

  return (
    <div
      style={{
        border: '1px solid #cbd5e1',
        borderRadius: '12px',
        padding: '12px',
        background: '#f8fafc',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <strong style={{ fontSize: '0.9rem', color: '#0f172a' }}>
          <Building2 size={15} style={{ verticalAlign: 'middle', marginRight: '5px', color: '#0f766e' }} />
          Denah Lokasi Kampus Terpadu UBB ({UBB_CAMPUS_BUILDINGS.length} Gedung & Fasilitas)
        </strong>
        <div style={{ position: 'relative', minWidth: '210px', flex: '1 1 210px', maxWidth: '280px' }}>
          <Search size={13} style={{ position: 'absolute', left: '9px', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
          <input
            type="text"
            value={filterText}
            onChange={(event) => setFilterText(event.target.value)}
            placeholder="Cari gedung / lab (mis. Babel 4, TIK)…"
            aria-label="Cari gedung atau laboratorium UBB"
            style={{ width: '100%', paddingLeft: '28px', fontSize: '0.8rem', height: '32px' }}
          />
        </div>
      </div>

      {filteredBuildings ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '6px' }}>
          {filteredBuildings.length ? filteredBuildings.map((item) => {
            const active = selectedId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => { onSelect(item.id); setFilterText(''); }}
                style={{
                  textAlign: 'left',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  border: active ? '2px solid #0f766e' : '1px solid #cbd5e1',
                  background: active ? '#ecfdf5' : '#ffffff',
                  cursor: 'pointer'
                }}
              >
                <div style={{ fontWeight: 700, fontSize: '0.8rem', color: '#0f172a' }}>{item.label}</div>
                <div style={{ fontSize: '0.72rem', color: '#475569', marginTop: '2px' }}>{item.detail}</div>
              </button>
            );
          }) : <small style={{ color: '#64748b' }}>Gedung atau laboratorium tidak ditemukan.</small>}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {/* BARIS UTARA: Barat (Perpustakaan, Gedung C, B, A) & Timur (Babel 4, Babel 3, Timah 2, Taman) */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '8px' }}>
            <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '9px', padding: '8px' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#1d4ed8', marginBottom: '6px' }}>
                SISI BARAT LAUT (PERPUSTAKAAN & GEDUNG A–C)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '5px' }}>
                {northWestIds.map((id) => renderTile(id, '#1d4ed8'))}
              </div>
            </div>

            <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '9px', padding: '8px' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#15803d', marginBottom: '6px' }}>
                SISI UTARA (BABEL 4, BABEL 3, TIMAH 2 & TAMAN)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '5px' }}>
                {northEastIds.map((id) => renderTile(id, '#15803d'))}
              </div>
            </div>
          </div>

          {/* BARIS TENGAH & SISI TIMUR */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '8px' }}>
            <div style={{ background: '#fefce8', border: '1px solid #fde047', borderRadius: '9px', padding: '8px' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#a16207', marginBottom: '6px' }}>
                AREA TENGAH (BENGKEL MESIN, LAPANGAN, KANTIN & MASJID)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '5px' }}>
                {centerIds.map((id) => renderTile(id, '#a16207'))}
              </div>
            </div>

            <div style={{ background: '#f0fdfa', border: '1px solid #99f6e4', borderRadius: '9px', padding: '8px' }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#0f766e', marginBottom: '6px' }}>
                SISI TIMUR (GEDUNG TIMAH 1, BABEL II & BABEL I)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '5px' }}>
                {eastIds.map((id) => renderTile(id, '#0f766e'))}
              </div>
            </div>
          </div>

          {/* BARIS SELATAN: REKTORAT, VIDEOTRON, POS INDUK & GERBANG UTAMA */}
          <div style={{ background: '#fff1f2', border: '1px solid #fecdd3', borderRadius: '9px', padding: '8px' }}>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#be123c', marginBottom: '6px' }}>
              SISI SELATAN & PINTU MASUK UTAMA (REKTORAT, POS INDUK & GERBANG UBB)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: '5px' }}>
              {southIds.map((id) => renderTile(id, '#be123c'))}
            </div>
          </div>
        </div>
      )}

      {selectedBuilding && (
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #99f6e4',
            borderRadius: '8px',
            padding: '8px 10px',
            fontSize: '0.8rem',
            color: '#0f172a'
          }}
        >
          <strong style={{ color: '#0f766e' }}>Tujuan dipilih: {selectedBuilding.label}</strong>
          <div style={{ color: '#475569', marginTop: '2px' }}>{selectedBuilding.detail}</div>
        </div>
      )}
    </div>
  );
}