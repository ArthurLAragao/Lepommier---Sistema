/**
 * Le Pommier brand marks drawn in SVG so the interface works without external assets.
 * These are interface ornaments inspired by the store's visual language (red apple,
 * apple-rose flourish, serif wordmark). Replace with official vector files when supplied.
 */

export function AppleMark({
  size = 40,
  className = '',
  title,
}: {
  size?: number;
  className?: string;
  title?: string;
}) {
  return (
    <svg
      className={`apple-mark ${className}`}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <path
        className="apple-leaf"
        d="M34.5 15.5c1.8-6.4 7.6-10 14-9.3-1.2 6.6-6.8 10.6-14 9.3Z"
        fill="#5d7f3a"
      />
      <path
        className="apple-stem"
        d="M31.6 19.5c.2-4.3-.9-8-3.4-11"
        fill="none"
        stroke="#6b3a24"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        className="apple-body"
        d="M32 21.2c-4.8-3.6-12.6-4-17.3.7-5.6 5.6-5 15.9-.6 24 3.4 6.4 8.2 11.6 12.6 11.6 2.4 0 3.5-1.3 5.3-1.3s2.9 1.3 5.3 1.3c4.4 0 9.2-5.2 12.6-11.6 4.4-8.1 5-18.4-.6-24-4.7-4.7-12.5-4.3-17.3-.7Z"
        fill="currentColor"
      />
      <path
        className="apple-shine"
        d="M19.4 27.4c-2.2 2.7-2.6 7-1.4 10.8"
        fill="none"
        stroke="#fff"
        strokeOpacity=".55"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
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

export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className={`wordmark ${compact ? 'wordmark-compact' : ''}`}>
      <span className="wordmark-le">Le</span>
      <span className="wordmark-name">Pommier</span>
    </span>
  );
}
