import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

export function NotFoundPage(): React.JSX.Element {
  return (
    <div className="site-page">
      <SiteHeader />
      <main className="not-found-page page-width" aria-labelledby="not-found-title">
        <div>
          <h1 id="not-found-title">404</h1>
          <p>Page not found.</p>
          <a className="text-link" href="/">
            Return to the homepage <span aria-hidden="true">↗</span>
          </a>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
