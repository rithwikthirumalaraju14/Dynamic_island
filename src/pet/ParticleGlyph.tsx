/** Tiny vector particles (no emoji): crisp at any DPI and tinted to match. */
export function ParticleGlyph({ kind, size }: { kind: string; size: number }) {
  switch (kind) {
    case "heart":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24">
          <path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.5 3 4.5 6.9 4.5c2.1 0 3.6 1.1 5.1 3 1.5-1.9 3-3 5.1-3 3.9 0 6 4 4.5 7.3C19.5 16.4 12 21 12 21z" fill="#ff5d8f" />
          <path d="M7.2 7.6c-1.3.2-2.2 1.3-2.2 2.6" stroke="#fff" strokeOpacity={0.6} strokeWidth={1.4} strokeLinecap="round" fill="none" />
        </svg>
      );
    case "star":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24">
          <path d="M12 2.5c.6 4.6 2.9 6.9 7.5 7.5-4.6.6-6.9 2.9-7.5 7.5-.6-4.6-2.9-6.9-7.5-7.5 4.6-.6 6.9-2.9 7.5-7.5z" fill="#ffd24a" />
        </svg>
      );
    case "note":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="var(--accent-ink)">
          <path d="M9 17.5V5.8l10-2.3v11.7" stroke="var(--accent-ink)" strokeWidth={2} fill="none" strokeLinejoin="round" />
          <ellipse cx="6.5" cy="17.8" rx="3" ry="2.4" />
          <ellipse cx="16.5" cy="15.4" rx="3" ry="2.4" />
        </svg>
      );
    case "zzz":
      return <span style={{ fontSize: size, color: "#b9c4ff", fontWeight: 800, lineHeight: 1 }}>z</span>;
    case "leaf":
      return (
        <svg width={size * 0.55} height={size * 0.4} viewBox="0 0 12 8">
          <path d="M1 7 C 2 2, 7 0, 11 1 C 9 5, 5 7.5, 1 7 Z" fill="#7cc35a" />
        </svg>
      );
    case "drop":
      return (
        <svg width={size * 0.5} height={size * 0.6} viewBox="0 0 10 12">
          <path d="M5 0.5C6.8 3.6 9 5.6 9 7.8A4 4 0 0 1 1 7.8C1 5.6 3.2 3.6 5 0.5z" fill="#f4f1ff" />
        </svg>
      );
    default:
      return <span className="block rounded-full" style={{ width: size * 0.35, height: size * 0.35, background: "#d9a066" }} />;
  }
}
