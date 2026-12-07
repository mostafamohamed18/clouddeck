// CloudDeck's own mark: a stack of "deck" layers with a status dot.
export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="6" fill="#0F1B2A" />
      <path d="M7 21.5h18M9 17h14M11 12.5h10" stroke="#FF9900" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="16" cy="8" r="2" fill="#fff" />
    </svg>
  );
}
