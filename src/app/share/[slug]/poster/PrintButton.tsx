"use client";

export function PrintButton() {
  return (
    <button type="button" className="poster-btn poster-primary" onClick={() => window.print()}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M7 8.5V3.5h10v5M7 16.5H5a1.5 1.5 0 0 1-1.5-1.5v-5A1.5 1.5 0 0 1 5 8.5h14a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5h-2" />
        <rect x="7" y="13.5" width="10" height="7" rx="1" />
      </svg>
      Print poster
    </button>
  );
}
