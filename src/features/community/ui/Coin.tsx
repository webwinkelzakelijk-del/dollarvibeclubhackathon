export function Coin({ size = 16, className = "" }: { size?: number; className?: string }) {
  return (
    <svg className={`vtc-coin ${className}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10.5" fill="#F2C06B" stroke="#10151D" strokeWidth="2" />
      <circle cx="12" cy="12" r="7.2" fill="none" stroke="#10151D" strokeWidth="1.2" strokeDasharray="2 2.2" opacity=".55" />
      <path d="M8.2 8.4 12 16l3.8-7.6" fill="none" stroke="#10151D" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6.6 7.4a7 7 0 0 1 4-2.6" fill="none" stroke="#FFF6DF" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
