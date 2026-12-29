interface BotanicalProps {
  className?: string;
}

/**
 * Original Aura Skincare wordmark: minimal hairline ampoule-drop monogram
 * paired with tracked Bodoni Moda uppercase typography.
 */
export function AuraWordmark({ className = '' }: BotanicalProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg
        width="18"
        height="22"
        viewBox="0 0 18 22"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M9 1.6C9 1.6 2.8 9.1 2.8 14.1C2.8 17.52 5.58 20.3 9 20.3C12.42 20.3 15.2 17.52 15.2 14.1C15.2 9.1 9 1.6 9 1.6Z"
          stroke="currentColor"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
        <circle
          cx="9"
          cy="14.2"
          r="2.1"
          stroke="var(--accent-amber)"
          strokeWidth="1.1"
        />
        <path
          d="M6.2 12.2C6.4 10.6 7.3 9.2 8.2 8.2"
          stroke="currentColor"
          strokeWidth="0.9"
          strokeLinecap="round"
          opacity="0.55"
        />
      </svg>
      <span className="inline-flex items-baseline gap-2">
        <span className="font-display text-[19px] sm:text-[21px] font-medium tracking-[0.14em] uppercase leading-none text-[var(--ink-primary)]">
          Aura
        </span>
        <span className="hidden sm:inline font-sans text-[11px] font-normal tracking-[0.22em] uppercase text-[var(--ink-muted)] leading-none">
          Skincare
        </span>
      </span>
    </span>
  );
}

/**
 * Faint botanical green tea leaf sprig drawn in a single hairline weight.
 * Used sparingly as a quiet atmospheric mark.
 */
export function GreenTeaLeaf({ className = '' }: BotanicalProps) {
  return (
    <svg
      viewBox="0 0 140 220"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none select-none text-[var(--accent-sage)] ${className}`}
    >
      <path
        d="M68 206C69 162 70 112 72 58"
        stroke="currentColor"
        strokeWidth="0.85"
        strokeLinecap="round"
      />
      <path
        d="M72 60C44 58 28 38 30 16C54 18 72 36 72 60Z"
        stroke="currentColor"
        strokeWidth="0.85"
        strokeLinejoin="round"
      />
      <path
        d="M72 56C56 44 43 32 32 19"
        stroke="currentColor"
        strokeWidth="0.65"
        strokeLinecap="round"
      />
      <path
        d="M70 104C98 100 118 82 122 56C98 56 78 76 70 104Z"
        stroke="currentColor"
        strokeWidth="0.85"
        strokeLinejoin="round"
      />
      <path
        d="M72 101C88 88 104 74 118 60"
        stroke="currentColor"
        strokeWidth="0.65"
        strokeLinecap="round"
      />
      <path
        d="M69 144C40 142 20 124 14 98C38 98 58 116 69 144Z"
        stroke="currentColor"
        strokeWidth="0.85"
        strokeLinejoin="round"
      />
      <path
        d="M67 141C50 128 34 115 19 102"
        stroke="currentColor"
        strokeWidth="0.65"
        strokeLinecap="round"
      />
      <path
        d="M68 176C90 174 106 160 110 140C92 140 76 155 68 176Z"
        stroke="currentColor"
        strokeWidth="0.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Faint damask rose blossom in minimal continuous linework.
 * Used sparingly on empty states and editorial section margins.
 */
export function DamaskRose({ className = '' }: BotanicalProps) {
  return (
    <svg
      viewBox="0 0 140 140"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none select-none text-[var(--accent-sage)] ${className}`}
    >
      <path
        d="M70 128C70 108 69 92 70 76"
        stroke="currentColor"
        strokeWidth="0.85"
        strokeLinecap="round"
      />
      <path
        d="M70 108C56 108 46 99 42 88C54 88 64 95 70 108Z"
        stroke="currentColor"
        strokeWidth="0.8"
        strokeLinejoin="round"
      />
      <path
        d="M70 102C84 102 95 93 99 81C86 82 76 90 70 102Z"
        stroke="currentColor"
        strokeWidth="0.8"
        strokeLinejoin="round"
      />
      <path
        d="M70 72C48 72 34 58 38 40C48 38 56 30 70 28C84 30 92 38 102 40C106 58 92 72 70 72Z"
        stroke="currentColor"
        strokeWidth="0.85"
        strokeLinejoin="round"
      />
      <path
        d="M52 46C56 36 68 34 76 41C82 47 79 59 69 61C60 63 51 56 54 48"
        stroke="currentColor"
        strokeWidth="0.8"
        strokeLinecap="round"
      />
      <path
        d="M64 49C66 44 73 45 73 50C73 54 67 56 64 53"
        stroke="currentColor"
        strokeWidth="0.75"
        strokeLinecap="round"
      />
    </svg>
  );
}
