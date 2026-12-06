export function BrandMonogram({ size = 40, ivory = false }: { size?: number; ivory?: boolean }) {
  return (
    <img
      className="apple-mark"
      src={ivory ? '/brand/monogram-ivory.png' : '/brand/monogram.png'}
      width={size}
      height={size}
      alt=""
    />
  );
}

/** Thin ornament used between titles and descriptions, echoing the brand's printed flourishes. */
export function Flourish({ className = '' }: { className?: string }) {
  return (
    <svg
      className={`flourish ${className}`}
      width="132"
      height="14"
      viewBox="0 0 132 14"
      aria-hidden="true"
    >
      <path
        d="M2 7h38c6 0 8-5 13-5 4 0 5 3 3 4.6M130 7H92c-6 0-8-5-13-5-4 0-5 3-3 4.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
      <circle cx="66" cy="7" r="3.2" fill="currentColor" />
      <circle cx="57.5" cy="7" r="1.2" fill="currentColor" />
      <circle cx="74.5" cy="7" r="1.2" fill="currentColor" />
    </svg>
  );
}

export function Wordmark({ variant = 'compact' }: { variant?: 'compact' | 'full' | 'ivory' }) {
  const file = { compact: 'wordmark', full: 'signature', ivory: 'signature-ivory' }[variant];
  return (
    <img
      className={`brand-wordmark brand-wordmark-${variant}`}
      src={`/brand/${file}.png`}
      width={470}
      height={variant === 'compact' ? 79 : 272}
      alt={variant === 'compact' ? 'Le Pommier' : 'Le Pommier · Especialidades Gourmet'}
    />
  );
}
