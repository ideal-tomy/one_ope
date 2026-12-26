type IconName =
  | 'camera'
  | 'image'
  | 'edit'
  | 'sales'
  | 'invoice'
  | 'calendar'
  | 'ledger'
  | 'search'
  | 'pending'
  | 'reconcile'
  | 'settings'
  | 'home'
  | 'chevron';

type IconProps = {
  name: IconName;
  well?: boolean;
  nav?: boolean;
};

export function HomeIcon({ name, well = false, nav = false }: IconProps) {
  const svg = (
    <svg
      className={`home-icon${nav ? ' home-icon-nav' : ''}`}
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      {name === 'camera' && (
        <>
          <path d="M4 8h3l1.5-2h7L17 8h3v11H4z" />
          <circle cx="12" cy="13.5" r="3.2" />
        </>
      )}
      {name === 'image' && (
        <>
          <rect x="4" y="5" width="16" height="14" rx="1.5" />
          <path d="M4 16l4.5-4.5 3 3 3.5-4 5 5.5" />
          <circle cx="9" cy="9" r="1.2" />
        </>
      )}
      {name === 'edit' && (
        <>
          <path d="M5 19h14" />
          <path d="M14.5 5.5l4 4L9 19H5v-4z" />
        </>
      )}
      {name === 'sales' && (
        <>
          <path d="M5 19V9" />
          <path d="M10 19V5" />
          <path d="M15 19v-7" />
          <path d="M20 19V8" />
        </>
      )}
      {name === 'invoice' && (
        <>
          <path d="M7 4h8l4 4v12H7z" />
          <path d="M15 4v4h4" />
          <path d="M10 12h6" />
          <path d="M10 16h6" />
        </>
      )}
      {name === 'calendar' && (
        <>
          <rect x="4" y="6" width="16" height="14" rx="1.5" />
          <path d="M4 10h16" />
          <path d="M8 4v4" />
          <path d="M16 4v4" />
        </>
      )}
      {name === 'ledger' && (
        <>
          <path d="M6 4h12v16H6z" />
          <path d="M9 8h6" />
          <path d="M9 12h6" />
          <path d="M9 16h4" />
        </>
      )}
      {name === 'search' && (
        <>
          <circle cx="11" cy="11" r="5.5" />
          <path d="M15.5 15.5L20 20" />
        </>
      )}
      {name === 'pending' && (
        <>
          <circle cx="12" cy="12" r="8" />
          <path d="M12 8v5" />
          <path d="M12 16.5h.01" />
        </>
      )}
      {name === 'reconcile' && (
        <>
          <path d="M5 8h10" />
          <path d="M12 5l3 3-3 3" />
          <path d="M19 16H9" />
          <path d="M12 13l-3 3 3 3" />
        </>
      )}
      {name === 'settings' && (
        <>
          <circle cx="12" cy="12" r="3" />
          <path d="M12 4.5v2.2M12 17.3v2.2M4.5 12h2.2M17.3 12h2.2M6.4 6.4l1.6 1.6M16 16l1.6 1.6M17.6 6.4L16 8M8 16l-1.6 1.6" />
        </>
      )}
      {name === 'home' && (
        <>
          <path d="M4 11.5L12 5l8 6.5" />
          <path d="M7 10.5V19h10v-8.5" />
        </>
      )}
      {name === 'chevron' && <path d="M14.5 6L9 12l5.5 6" />}
    </svg>
  );

  if (!well) return svg;
  return <span className="home-icon-well">{svg}</span>;
}
