import { useState } from "react";

import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { dataPackListings, type DataPackListing } from "@/lib/data-packs";

function PackInstallCommand({ pack }: { pack: DataPackListing }): React.JSX.Element {
  const [copied, setCopied] = useState(false);

  async function copyCommand(): Promise<void> {
    try {
      await navigator.clipboard.writeText(pack.installCommand);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="pack-install">
      <span className="pack-field-label">Install</span>
      <div className="pack-install-row">
        <code>{pack.installCommand}</code>
        <button
          className="pack-copy-button"
          type="button"
          onClick={copyCommand}
          data-state={copied ? "copied" : undefined}
          aria-label={`Copy install command for ${pack.packageName}`}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

function PackStats({ stats }: { stats: DataPackListing["stats"] }): React.JSX.Element {
  return (
    <dl className="pack-stats">
      <div>
        <dt>Regions</dt>
        <dd>{stats.regions}</dd>
      </div>
      <div>
        <dt>Structures</dt>
        <dd>{stats.structures}</dd>
      </div>
      <div>
        <dt>Assets</dt>
        <dd>{stats.assets}</dd>
      </div>
      <div className="pack-stat-wide">
        <dt>Coverage</dt>
        <dd>
          {stats.coverage.direct} direct · {stats.coverage.compound} compound · {stats.coverage.context} context ·{" "}
          {stats.coverage.unavailable} unavailable
        </dd>
      </div>
    </dl>
  );
}

function PackEntry({ pack }: { pack: DataPackListing }): React.JSX.Element {
  return (
    <article className="pack-entry">
      <header className="pack-entry-header">
        <div>
          <span className="pack-kind">{pack.kind}</span>
          <h2>{pack.title}</h2>
          <p>{pack.description}</p>
        </div>
        <span className="pack-version">{pack.version}</span>
      </header>

      <PackStats stats={pack.stats} />

      <div className="pack-evidence">
        <div>
          <span className="pack-field-label">Source</span>
          <a href={pack.sourceUrl} target="_blank" rel="noreferrer">
            {pack.sourceLabel} <span aria-hidden="true">↗</span>
          </a>
        </div>
        <div>
          <span className="pack-field-label">License</span>
          <a href={pack.licenseUrl} target="_blank" rel="noreferrer">
            {pack.licenseLabel} <span aria-hidden="true">↗</span>
          </a>
        </div>
      </div>

      <PackInstallCommand pack={pack} />

      <footer className="pack-entry-footer">
        <p>{pack.note}</p>
        <div className="pack-entry-links">
          <a className="text-link" href="/docs/api/data-packs">
            Data pack API <span aria-hidden="true">↗</span>
          </a>
          <a
            className="text-link"
            href={`https://github.com/ivershuo/somakine/tree/main/data-packs/${pack.packageName.replace("@somakine/", "")}`}
            target="_blank"
            rel="noreferrer"
          >
            Package source <span aria-hidden="true">↗</span>
          </a>
        </div>
      </footer>
    </article>
  );
}

export function DataPacksPage(): React.JSX.Element {
  return (
    <div className="site-page">
      <SiteHeader />
      <main>
        <section className="packs-intro page-width" aria-labelledby="packs-title">
          <div>
            <p className="section-kicker">Somakine / data packs</p>
            <h1 id="packs-title">Published anatomy data, ready to load.</h1>
            <p className="packs-lede">
              Choose a validated DataPack by its source, coverage, and license. Install the package alongside the Viewer,
              then keep the data contract visible in your host application.
            </p>
          </div>
          <dl className="packs-intro-meta">
            <div>
              <dt>Available now</dt>
              <dd>{dataPackListings.length} packages</dd>
            </div>
            <div>
              <dt>Shared contract</dt>
              <dd>Validated DataPack</dd>
            </div>
          </dl>
        </section>

        <section className="packs-catalog section" aria-labelledby="packs-catalog-title">
          <div className="page-width">
            <div className="packs-catalog-heading">
              <h2 id="packs-catalog-title">Choose the data source for your host.</h2>
              <p>Both packages follow the same core contract. The difference is whether you need a test fixture or sourced anatomy geometry.</p>
            </div>
            <div className="packs-grid">
              {dataPackListings.map((pack) => (
                <PackEntry key={pack.packageName} pack={pack} />
              ))}
            </div>
          </div>
        </section>

        <section className="packs-contract section" aria-labelledby="packs-contract-title">
          <div className="page-width packs-contract-grid">
            <h2 id="packs-contract-title">The pack carries more than geometry.</h2>
            <div>
              <p>
                A DataPack includes canonical structures, regions, relations, representations, provenance, licenses, and asset
                integrity metadata. The Core validates it before the Viewer turns it into a scene.
              </p>
              <p className="packs-contribution-note">
                Have a dataset to contribute? Start with its source, license, coverage, and asset provenance, then propose it in
                the <a href="https://github.com/ivershuo/somakine" target="_blank" rel="noreferrer">Somakine repository</a>.
                The <a href="/docs/api/data-packs">data pack API</a> describes the contract a new pack should satisfy.
              </p>
              <a className="text-link" href="/docs">
                Read the developer guide <span aria-hidden="true">↗</span>
              </a>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
