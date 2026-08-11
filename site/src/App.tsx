import { HomePage } from "@/pages/home-page";
import { PlaygroundPage } from "@/pages/playground-page";
import { PlaceholderPage } from "@/pages/placeholder-page";

export function App(): React.JSX.Element {
  const path = window.location.pathname.replace(/\/$/, "") || "/";

  if (path === "/") return <HomePage />;
  if (path === "/playground") return <PlaygroundPage />;
  return <PlaceholderPage path={path} />;
}
