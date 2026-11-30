export default function CampusGoLogo({ className = '' }) {
  return (
    <span className={`campusgo-logo ${className}`}>
      <svg className="campusgo-logo-mark" viewBox="0 0 48 48" role="img" aria-labelledby="campusgo-logo-title">
        <title id="campusgo-logo-title">Logo CampusGo</title>
        <defs>
          <linearGradient id="campusgo-logo-gradient" x1="5" y1="5" x2="43" y2="43" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FFC629" />
            <stop offset="1" stopColor="#F47721" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="44" height="44" rx="16" fill="url(#campusgo-logo-gradient)" />
        <path d="M24 39s-11-9.4-11-19a11 11 0 1 1 22 0c0 9.6-11 19-11 19Z" fill="white" />
        <circle cx="24" cy="20" r="4" fill="#F47721" />
        <path d="M17.5 29.5h5l4-7h4" stroke="#C65A13" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="m28.5 19.5 2 3 3.5-.5" stroke="#C65A13" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="campusgo-logo-copy">
        <span className="campusgo-logo-name">Campus<span>Go</span></span>
        <span className="campusgo-logo-tagline">Kirim dekat, beres cepat</span>
      </span>
    </span>
  );
}
