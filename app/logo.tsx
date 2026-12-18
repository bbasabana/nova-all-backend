/** The Nova mark: a cloud with the two sync arrows, on the violet tile (same family as the app icons). */
export function NovaLogo({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <defs>
        <linearGradient id="nova-g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8e7cff" />
          <stop offset="1" stopColor="#4a38e0" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill="url(#nova-g)" />
      <path d="M13.4,29 H26.6 A5.6,5.6 0 0 0 27.5,17.9 A8.1,8.1 0 0 0 12.1,16 A6.6,6.6 0 0 0 13.4,29 Z" fill="#fff" />
      <path d="M15.9,21.6 A4,4 0 0 1 23,19.8 M23.7,17.9 V20.2 H21.4 M23.6,24.6 A4,4 0 0 1 16.5,26.4 M15.8,28.3 V26 H18.1"
        stroke="#4a38e0" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Icon({ name, color }: { name: "lock" | "sync" | "chart" | "users" | "cloud" | "file" | "home" | "pulse" | "logout" | "key" | "chat" | "restore"; color: string }) {
  const p: Record<string, string> = {
    lock: "M7 11V8a5 5 0 0 1 10 0v3 M5.5 11h13a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19.5v-7A1.5 1.5 0 0 1 5.5 11z M12 15v2.5",
    sync: "M4.5 10a7.5 7.5 0 0 1 13.4-3.2 M19 4v4h-4 M19.5 14a7.5 7.5 0 0 1-13.4 3.2 M5 20v-4h4",
    chart: "M4 20h16 M7 16v-5 M12 16V7 M17 16v-8",
    users: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M2.5 20a6.5 6.5 0 0 1 13 0 M16 4.3a3.5 3.5 0 0 1 0 6.4 M18 14.2a6.5 6.5 0 0 1 3.5 5.8",
    cloud: "M7 19h10.5a4.5 4.5 0 0 0 .8-8.9A6.5 6.5 0 0 0 5.6 9.5 5 5 0 0 0 7 19z",
    file: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z M14 3v5h5 M9 13h6 M9 17h4",
    home: "M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5H15v-6H9v6H5.5A1.5 1.5 0 0 1 4 19z",
    pulse: "M3 12h4l2.5-6 5 12 2.5-6h4",
    chat: "M5 5h14a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 17h-8l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 5 5z M8 10h8 M8 13h5",
    restore: "M4.5 12a7.5 7.5 0 1 0 2.2-5.3 M4 4v4h4 M12 8v4l3 2",
    logout: "M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3 M10 16l-4-4 4-4 M6 12h10",
    key: "M14.5 9.5a4 4 0 1 1-1.2-2.8 M13.3 6.7 20 13.4 M17.5 11l-2 2 M20 13.5l-1.5 1.5",
  };
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={p[name]} />
    </svg>
  );
}
