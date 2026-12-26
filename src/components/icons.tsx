const PATHS = {
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-5 16-5 16 0" /></>,
  team: <><circle cx="9" cy="8" r="3.5" /><path d="M2 20c0-5 14-5 14 0M16 5a3.5 3.5 0 0 1 0 6.5M18.5 15c2 .8 3.500 2 3.500 5" /></>,
  key: <><circle cx="8" cy="15" r="4" /><path d="M11 12L20 3M16 7l3 3" /></>,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  back: <path d="M15 5l-7 7 7 7" />,
  warn: <path d="M12 4L2.500 20h19zM12 10v4M12 17v.5" />,
};
export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}

export function Logo({ size = 30 }: { size?: number }) {
  return (
    <span className="logo">
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <path fill="var(--brick)" d="M0 0H13V64H0ZM23 0H52.570L23 22.530ZM23 64H52.570L23 41.470Z" />
        <path fill="var(--yard)" d="M25.430 32L64 2.610V61.390Z" />
      </svg>
      <span className="word" style={{ fontSize: Math.round(size * 0.93) }}>Kvartal</span>
    </span>
  );
}
