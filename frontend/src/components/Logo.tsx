// The Estela mark: an airliner seen from above, pointing up, so it can be turned to fly in any
// direction. Its contrail ("estela") is drawn separately where the plane flies.

const PLANE =
  "M24 3.5c1.7 0 3 1.6 3 3.6V18l15 8.6v3.6l-15-4.6v10.2l4.6 3.4V42L24 39.8 16.4 42v-2.8l4.6-3.4V25.6L6 30.2v-3.6L21 18V7.1c0-2 1.3-3.6 3-3.6Z";

export function PlaneMark({ size = 36, angle = 0, title }: { size?: number; angle?: number; title?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <path d={PLANE} fill="currentColor" transform={angle === 0 ? undefined : `rotate(${angle} 24 24)`} />
    </svg>
  );
}

/** The app icon: the plane climbing to the upper right, leaving its contrail behind. */
export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <defs>
        <linearGradient id="estela-trail" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#f4f6fb" stopOpacity="0" />
          <stop offset="1" stopColor="#f4f6fb" stopOpacity="0.9" />
        </linearGradient>
      </defs>
      <path d="M3 45 C14 40 19 33 25 24" stroke="url(#estela-trail)" strokeWidth="3" strokeLinecap="round" fill="none" />
      <g transform="translate(17 1) scale(0.62)">
        <path d={PLANE} fill="var(--accent)" transform="rotate(45 24 24)" />
      </g>
    </svg>
  );
}

export function Logo({ size = 30 }: { size?: number }) {
  return (
    <span className="brand">
      <BrandMark size={size} />
      Estela
    </span>
  );
}
