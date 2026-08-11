import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

const titles: Record<string, string> = {
  "/docs": "The developer center is being prepared.",
  "/packs": "The data pack index is being prepared.",
  "/examples": "The examples index is being prepared.",
};

export function PlaceholderPage({ path }: { path: string }): React.JSX.Element {
  const title = titles[path] ?? "This surface is reserved for Somakine.";

  return (
    <div className="site-page">
      <SiteHeader />
      <main className="placeholder-page page-width">
        <p className="section-kicker">Somakine / {path.replace(/^\//, "") || "site"}</p>
        <h1>{title}</h1>
        <p className="placeholder-copy">The visual system is in place. This page will be filled after the homepage is settled.</p>
        <a className="text-link" href="/">
          Return to the homepage <span aria-hidden="true">↗</span>
        </a>
      </main>
      <SiteFooter />
    </div>
  );
}
