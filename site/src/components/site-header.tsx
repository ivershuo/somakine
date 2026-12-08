const navigation = [
  { label: "Playground", href: "/playground" },
  { label: "Docs", href: "/docs" },
  { label: "Data packs", href: "/packs" },
];

export function SiteHeader(): React.JSX.Element {
  const pathname = window.location.pathname.replace(/\/$/, "") || "/";
  const isPlayground = pathname === "/playground";

  return (
    <header className="site-header">
      <div className="site-header-inner page-width">
        <a className="site-brand" href="/" aria-label="Somakine home">
          <span className="site-brand-mark" aria-hidden="true">
            s
          </span>
          <span>somakine</span>
        </a>

        <nav className="site-nav" aria-label="Primary navigation">
          {navigation.map((item) => (
            <a
              key={item.href}
              href={item.href}
              aria-current={pathname === item.href || (item.href === "/docs" && pathname.startsWith("/docs/")) ? "page" : undefined}
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="site-header-actions">
          <a className={isPlayground ? "site-github-link site-star-link" : "site-github-link"} href="https://github.com/ivershuo/somakine" target="_blank" rel="noreferrer">
            <svg className="site-github-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 2.5a9.5 9.5 0 0 0-3 18.52c.48.09.65-.21.65-.46v-1.67c-2.65.58-3.21-1.13-3.21-1.13-.44-1.12-1.08-1.42-1.08-1.42-.86-.59.07-.58.07-.58.95.07 1.45.98 1.45.98.85 1.45 2.23 1.03 2.77.79.09-.62.33-1.03.6-1.27-2.12-.24-4.35-1.06-4.35-4.72 0-1.04.37-1.89.98-2.56-.1-.24-.43-1.21.09-2.52 0 0 .8-.26 2.62.98A9.1 9.1 0 0 1 12 8.14c.81 0 1.62.11 2.38.33 1.82-1.24 2.62-.98 2.62-.98.52 1.31.19 2.28.09 2.52.61.67.98 1.52.98 2.56 0 3.67-2.23 4.48-4.36 4.71.34.29.64.86.64 1.74v2.58c0 .25.17.55.65.46A9.5 9.5 0 0 0 12 2.5Z" />
            </svg>
            <span>{isPlayground ? "Star on GitHub" : "GitHub"}</span> <span aria-hidden="true">↗</span>
          </a>
        </div>
      </div>
    </header>
  );
}
