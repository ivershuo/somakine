export function SiteFooter(): React.JSX.Element {
  return (
    <footer className="site-footer">
      <div className="site-footer-inner page-width">
        <div className="site-footer-brand">
          <a className="site-brand" href="/" aria-label="Somakine home">
            <span className="site-brand-mark" aria-hidden="true">
              s
            </span>
            <span>somakine</span>
          </a>
          <p>Open infrastructure for interactive anatomy products.</p>
        </div>
        <div className="site-footer-links">
          <a href="https://github.com/ivershuo/somakine/blob/main/SECURITY.md" target="_blank" rel="noreferrer">
            Security
          </a>
          <a href="https://github.com/ivershuo/somakine/blob/main/NOTICE" target="_blank" rel="noreferrer">
            Attribution
          </a>
          <a href="https://github.com/ivershuo/somakine" target="_blank" rel="noreferrer">
            GitHub ↗
          </a>
        </div>
      </div>
      <div className="site-footer-meta page-width">
        <span>MIT licensed framework</span>
        <span>BodyParts3D data retains CC BY 4.0 attribution</span>
        <span>2026</span>
      </div>
    </footer>
  );
}
