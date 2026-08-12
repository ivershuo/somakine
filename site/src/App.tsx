import { HomePage } from "@/pages/home-page";
import { DataPacksPage } from "@/pages/data-packs-page";
import { DocsPage } from "@/pages/docs-page";
import { NotFoundPage } from "@/pages/not-found-page";
import { PlaygroundPage } from "@/pages/playground-page";
import { PlaceholderPage } from "@/pages/placeholder-page";

export function App(): React.JSX.Element {
  const path = window.location.pathname.replace(/\/$/, "") || "/";

  if (path === "/") return <HomePage />;
  if (path === "/docs" || path.startsWith("/docs/")) return <DocsPage route={path} />;
  if (path === "/playground") return <PlaygroundPage />;
  if (path === "/packs") return <DataPacksPage />;
  if (path === "/examples") return <PlaceholderPage path={path} />;
  return <NotFoundPage />;
}
