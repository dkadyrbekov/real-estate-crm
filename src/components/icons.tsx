const PATHS = {
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-5 16-5 16 0" /></>,
  team: <><circle cx="9" cy="8" r="3.5" /><path d="M2 20c0-5 14-5 14 0M16 5a3.5 3.5 0 0 1 0 6.5M18.5 15c2 .8 3.500 2 3.500 5" /></>,
  key: <><circle cx="8" cy="15" r="4" /><path d="M11 12L20 3M16 7l3 3" /></>,
  gear: <path d="M4 8h9M17 8h3M4 16h3M11 16h9M15 6v4M9 14v4" />,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l5 5" /></>,
  filter: <path d="M4 7h16M7 12h10M10 17h4" />,
  home: <path d="M4 20V5h7v15M11 10h9v10M3 20h18M7 9h1M7 13h1M15 14h1" />,
  open: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 7.500-2" /></>,
  phone: <path d="M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2z" />,
  edit: <path d="M4 20l1-5L16 4l4 4L9 19z" />,
  copy: <path d="M9 9h11v11H9zM5 15H4V4h11v1" />,
  send: <path d="M21 3L10 14M21 3l-7 18-4-7-7-4z" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  next: <path d="M9 5l7 7-7 7" />,
  back: <path d="M15 5l-7 7 7 7" />,
  video: <><rect x="3" y="6" width="12" height="12" rx="2" /><path d="M15 10.500l6-3.500v10l-6-3.500" /></>,
  doc: <path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6" />,
  link: <path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1" />,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>,
  stop: <rect x="6" y="6" width="12" height="12" rx="1.500" />,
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
