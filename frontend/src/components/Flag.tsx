// Country flags as SVG files served by the app itself (flag-icons 7.6.0, MIT, see
// public/flags/LICENSE). Emoji flags are not used: Windows shows them as two letters.

export function Flag({ iso2, size = 24, label }: { iso2: string; size?: number; label?: string }) {
  const code = iso2.toLowerCase();
  if (!/^[a-z]{2}$/.test(code)) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="flag"
      src={`/flags/${code}.svg`}
      width={Math.round(size * (4 / 3))}
      height={size}
      alt={label ?? ""}
      loading="lazy"
      decoding="async"
    />
  );
}
