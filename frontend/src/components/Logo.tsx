// The Estela mark: a paper plane whose contrail draws a check mark.
export function PlaneIcon({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <path d="M4 17 31 5 21 31l-5-10Z" fill="currentColor" />
      <path d="M16 21 31 5" stroke="#0b1020" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="brand">
      <span style={{ color: "var(--accent)", display: "grid" }}>
        <PlaneIcon size={26} />
      </span>
      Estela
    </span>
  );
}
