import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

const sceneItems = ["Anatomy scene", "Data pack", "Selection", "Annotations"];
const inspectorItems = [
  ["Structure", "No selection"],
  ["Coverage", "—"],
  ["Source", "BodyParts3D 4.0"],
];

export function PlaygroundPage(): React.JSX.Element {
  return (
    <div className="site-page">
      <SiteHeader />
      <main>
        <section className="playground-intro page-width" aria-labelledby="playground-title">
          <div>
            <p className="section-kicker">Somakine / playground</p>
            <h1 id="playground-title">A working surface for the body layer.</h1>
            <p className="playground-lede">
              The Playground is a separate product surface for composing anatomy scenes, data packs, and semantic interactions.
            </p>
          </div>
          <dl className="playground-intro-meta">
            <div>
              <dt>Surface</dt>
              <dd>Interactive anatomy</dd>
            </div>
            <div>
              <dt>State</dt>
              <dd>Framework shell</dd>
            </div>
          </dl>
        </section>

        <section className="playground-frame page-width" aria-labelledby="playground-frame-title">
          <header className="playground-frame-header">
            <div>
              <span className="control-label">Workspace</span>
              <h2 id="playground-frame-title">Untitled anatomy scene</h2>
            </div>
            <div className="playground-frame-actions" aria-label="Workspace state">
              <span className="playground-state">Local session</span>
              <span className="playground-state">No saved changes</span>
            </div>
          </header>

          <div className="playground-workspace">
            <aside className="playground-panel playground-panel-left" aria-label="Scene navigation">
              <span className="control-label">Scene</span>
              <div className="playground-scene-list">
                {sceneItems.map((item, index) => (
                  <div className={index === 0 ? "playground-scene-item is-active" : "playground-scene-item"} key={item}>
                    <span className="playground-scene-index">0{index + 1}</span>
                    <span>{item}</span>
                  </div>
                ))}
              </div>
              <div className="playground-panel-note">
                <span className="control-label">Composition</span>
                <p>Scene controls and model state will live here.</p>
              </div>
            </aside>

            <div className="playground-viewport" aria-label="Reserved Playground model viewport">
              <span className="playground-viewport-label">Model viewport reserved</span>
            </div>

            <aside className="playground-panel playground-panel-right" aria-label="Scene inspector">
              <span className="control-label">Inspector</span>
              <div className="playground-inspector-list">
                {inspectorItems.map(([label, value]) => (
                  <div key={label}>
                    <span>{label}</span>
                    <strong>{value}</strong>
                  </div>
                ))}
              </div>
              <div className="playground-panel-note">
                <span className="control-label">Semantic event</span>
                <p>Selection details will be exposed to the host surface.</p>
              </div>
            </aside>
          </div>

          <footer className="playground-frame-footer">
            <span>Somakine Playground shell</span>
            <span>Model, controls, and extensions are intentionally decoupled.</span>
          </footer>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
