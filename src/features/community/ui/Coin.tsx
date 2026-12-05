/** A simulated "tip" token: a minimal gold disc. */
export function Coin({ size = 16, className = "" }: { size?: number; className?: string }) {
  return (
    <svg className={`vtc-coin ${className}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id="vtc-coin-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#F8D89A" />
          <stop offset=".55" stopColor="#F2C06B" />
          <stop offset="1" stopColor="#C99439" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="10.5" fill="url(#vtc-coin-g)" />
      <circle cx="12" cy="12" r="7.4" fill="none" stroke="#10151D" strokeOpacity=".28" strokeWidth="1.1" />
      <path d="M8.6 8.8 12 15.4l3.4-6.6" fill="none" stroke="#10151D" strokeOpacity=".78" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
