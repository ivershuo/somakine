import { useRef, useState } from "react";
import { bodyParts3DMusculoskeletalStats } from "@somakine/bodyparts3d-musculoskeletal";

import { HeroSkeletonModel } from "@/components/hero-skeleton-model";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";

const installCommand = "npm install @somakine/viewer @somakine/bodyparts3d-musculoskeletal three";

function CopyCommand(): React.JSX.Element {
  const [copied, setCopied] = useState(false);

  async function copyCommand(): Promise<void> {
    try {
      await navigator.clipboard.writeText(installCommand);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button className="copy-command" type="button" onClick={copyCommand} aria-label="Copy install command">
      <code>{installCommand}</code>
      <span>{copied ? "Copied" : "Copy"}</span>
    </button>
  );
}

export function HomePage(): React.JSX.Element {
  const heroRef = useRef<HTMLElement | null>(null);

  return (
    <div className="site-page">
      <SiteHeader />
      <main>
        <section ref={heroRef} className="opening page-width" aria-labelledby="opening-title">
          <div className="opening-grid">
            <div className="opening-copy">
              <p className="section-kicker">Somakine / open body framework</p>
              <h1 id="opening-title">Infrastructure for interactive anatomy.</h1>
              <p className="opening-lede">
                A framework-neutral TypeScript foundation for anatomical identity, geometry, provenance, and product UI.
              </p>
              <div className="action-row">
                <Button asChild size="lg">
                  <a href="/playground">Open Playground</a>
                </Button>
                <a className="text-link" href="/docs">
                  Read the API <span aria-hidden="true">↗</span>
                </a>
              </div>

            </div>

            <div className="opening-model">
              <HeroSkeletonModel trackingRef={heroRef} />
            </div>
          </div>

          <div className="opening-evidence" aria-label="Framework properties">
            <div>
              <span className="evidence-label">Runtime</span>
              <strong>Three.js viewer</strong>
            </div>
            <div>
              <span className="evidence-label">Hosts</span>
              <strong>Vanilla · React · Vue</strong>
            </div>
            <div>
              <span className="evidence-label">Data contract</span>
              <strong>Source, license, digest</strong>
            </div>
            <div>
              <span className="evidence-label">Data pack</span>
              <strong>BodyParts3D 4.0</strong>
            </div>
          </div>
        </section>

        <section className="section architecture-section" aria-labelledby="architecture-title">
          <div className="page-width">
            <div className="section-heading compact-heading">
              <h2 id="architecture-title">A body layer that stops at the right boundary.</h2>
              <p>Somakine gives each concern a clear home. You can adopt the layer you need without inheriting an application architecture.</p>
            </div>

            <figure className="system-map" aria-labelledby="system-map-caption">
              <div className="system-map-flow">
                <div className="system-node">
                  <span className="system-node-label">Core</span>
                  <strong>Identity and relations</strong>
                  <p>Canonical IDs, regions, labels, validation.</p>
                </div>
                <span className="system-arrow" aria-hidden="true">→</span>
                <div className="system-node">
                  <span className="system-node-label">Data packs</span>
                  <strong>Geometry and provenance</strong>
                  <p>Coverage, assets, source and license contracts.</p>
                </div>
                <span className="system-arrow" aria-hidden="true">→</span>
                <div className="system-node system-node-focus">
                  <span className="system-node-label">Viewer</span>
                  <strong>Scene and interaction</strong>
                  <p>Loading, picking, styling, focus and reset.</p>
                </div>
                <span className="system-arrow" aria-hidden="true">→</span>
                <div className="system-node">
                  <span className="system-node-label">Host app</span>
                  <strong>Your product surface</strong>
                  <p>Controls, education, navigation and meaning.</p>
                </div>
              </div>
              <figcaption id="system-map-caption">The host owns the experience. Somakine owns the body layer underneath it.</figcaption>
            </figure>
          </div>
        </section>

        <section className="section install-section" aria-labelledby="install-title">
          <div className="page-width install-grid">
            <div>
              <p className="section-kicker">Start from one container</p>
              <h2 id="install-title">Bring the model into the product you already have.</h2>
              <p className="install-lede">The first render is a typed call. The controls and content around it remain yours.</p>
              <a className="text-link text-link-on-contrast" href="/docs">
                See the integration surface <span aria-hidden="true">↗</span>
              </a>
            </div>
            <div className="install-code">
              <span className="code-label">Install</span>
              <CopyCommand />
              <pre>
                <code>
                  <span className="code-line"><span className="code-keyword">const</span> viewer = <span className="code-keyword">await</span> createSomakine(container, &#123;</span>
                  <span className="code-line code-line-indent-2">dataset,</span>
                  <span className="code-line code-line-indent-2">onSelection: (&#123; structure &#125;) =&gt;</span>
                  <span className="code-line code-line-indent-4">console.log(structure.id),</span>
                  <span className="code-line">&#125;);</span>
                </code>
              </pre>
            </div>
          </div>
        </section>

        <section className="section data-section" aria-labelledby="data-title">
          <div className="page-width">
            <div className="section-heading compact-heading">
              <h2 id="data-title">The data contract stays visible.</h2>
              <p>Coverage is not implied. Each pack carries its source, license, geometry budget, and unavailable states with it.</p>
            </div>

            <div className="data-table-wrap">
              <table className="data-table">
                <caption>Published BodyParts3D musculoskeletal pack summary</caption>
                <thead>
                  <tr>
                    <th scope="col">Pack</th>
                    <th scope="col" className="numeric-cell">Regions</th>
                    <th scope="col" className="numeric-cell">Structures</th>
                    <th scope="col" className="numeric-cell">Assets</th>
                    <th scope="col">Coverage</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">BodyParts3D 4.0 musculoskeletal</th>
                    <td className="numeric-cell">{bodyParts3DMusculoskeletalStats.regions}</td>
                    <td className="numeric-cell">{bodyParts3DMusculoskeletalStats.structures}</td>
                    <td className="numeric-cell">{bodyParts3DMusculoskeletalStats.assets}</td>
                    <td>
                      {bodyParts3DMusculoskeletalStats.coverage.direct} direct · {bodyParts3DMusculoskeletalStats.coverage.compound} compound · {bodyParts3DMusculoskeletalStats.coverage.context} context · {bodyParts3DMusculoskeletalStats.coverage.unavailable} unavailable
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="data-notes">
              <span>Source: BodyParts3D 4.0</span>
              <span>License: CC BY 4.0</span>
              <span>Runtime query: SomakineCatalog</span>
              <a className="text-link" href="/packs">Inspect data packs <span aria-hidden="true">↗</span></a>
            </div>
          </div>
        </section>

        <section className="section closing-section" aria-labelledby="closing-title">
          <div className="page-width closing-grid">
            <h2 id="closing-title">Use the body layer. Shape the product yourself.</h2>
            <div>
              <p>Open source framework code, explicit data provenance, and a viewer that fits into the host instead of replacing it.</p>
              <div className="action-row">
                <Button asChild>
                  <a href="https://github.com/ivershuo/somakine" target="_blank" rel="noreferrer">View on GitHub ↗</a>
                </Button>
                <a className="text-link" href="/docs">Read the docs <span aria-hidden="true">↗</span></a>
              </div>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
