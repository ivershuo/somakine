import type { Components } from "react-markdown";
import Markdown from "react-markdown";
import rehypeSlug from "rehype-slug";
import remarkGfm from "remark-gfm";

import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import {
  documentationNavigation,
  documentForRoute,
  resolveDocumentationHref,
  type DocumentationEntry,
} from "@/lib/documentation";

function MarkdownContent({ document }: { document: DocumentationEntry }): React.JSX.Element {
  const components: Components = {
    a: ({ node: _node, href, children, ...props }) => {
      const resolvedHref = resolveDocumentationHref(href, document.sourcePath, document.route);
      const external = resolvedHref ? /^(?:https?:|mailto:)/i.test(resolvedHref) : false;
      return (
        <a
          {...props}
          href={resolvedHref}
          target={external ? "_blank" : undefined}
          rel={external ? "noreferrer" : undefined}
        >
          {children}
        </a>
      );
    },
  };

  return (
    <Markdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSlug]} components={components}>
      {document.content}
    </Markdown>
  );
}

function DocumentationSidebar({ currentRoute }: { currentRoute: string }): React.JSX.Element {
  return (
    <nav className="docs-sidebar" aria-label="Documentation navigation">
      {documentationNavigation.map((group) => (
        <div className="docs-sidebar-group" key={group.label}>
          <span className="docs-sidebar-label">{group.label}</span>
          <div className="docs-sidebar-links">
            {group.entries.map((entry) => (
              <a
                key={entry.route}
                href={entry.route}
                aria-current={entry.route === currentRoute ? "page" : undefined}
              >
                {entry.label}
              </a>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}

function DocumentationToc({ document }: { document: DocumentationEntry }): React.JSX.Element | null {
  if (document.headings.length === 0) return null;

  return (
    <aside className="docs-toc" aria-label="On this page">
      <span className="docs-sidebar-label">On this page</span>
      <nav>
        {document.headings.map((heading) => (
          <a className={`docs-toc-depth-${heading.depth}`} key={heading.id} href={`${document.route}#${heading.id}`}>
            {heading.text}
          </a>
        ))}
      </nav>
    </aside>
  );
}

function DocumentationNotFound({ route }: { route: string }): React.JSX.Element {
  return (
    <div className="site-page">
      <SiteHeader />
      <main className="placeholder-page page-width">
        <p className="section-kicker">Somakine / docs</p>
        <h1>Documentation not found.</h1>
        <p className="placeholder-copy">There is no published document for {route}.</p>
        <a className="text-link" href="/docs">
          Return to the developer guide <span aria-hidden="true">↗</span>
        </a>
      </main>
      <SiteFooter />
    </div>
  );
}

export function DocsPage({ route }: { route: string }): React.JSX.Element {
  const document = documentForRoute(route);
  if (!document) return <DocumentationNotFound route={route} />;

  return (
    <div className="site-page">
      <SiteHeader />
      <main className="docs-main">
        <div className="docs-layout page-width">
          <DocumentationSidebar currentRoute={document.route} />
          <article className="docs-article">
            <p className="section-kicker">Somakine / documentation</p>
            <div className="docs-source-links" aria-label="Document sources">
              <a href={document.githubUrl} target="_blank" rel="noreferrer">
                View on GitHub <span aria-hidden="true">↗</span>
              </a>
            </div>
            <MarkdownContent document={document} />
            <aside className="docs-agent-note">
              <span className="docs-agent-note-label">For AI-assisted development</span>
              <p>
                Using Codex, Claude Code, OpenCode, or another coding agent? Give it the{" "}
                <a href={document.rawRoute} target="_blank" rel="noreferrer">
                  Raw Markdown <span aria-hidden="true">↗</span>
                </a>{" "}
                source to provide the complete document as context while you build.
              </p>
            </aside>
          </article>
          <DocumentationToc document={document} />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
