import { Component, createRef, type ReactNode } from "react";
import type { EventView } from "./useSavedEvents";

type Props = { view: EventView; order: string; children: ReactNode; fallback: boolean; publicIds: ReadonlySet<string> };
type Snapshot = { cards: Map<string, { node: HTMLElement; rect: DOMRect }>; height: number };

// Capture the current on-screen positions before React removes or reorders
// keyed cards, including any partially completed transition.
export class EventResults extends Component<Props, object, Snapshot | null> {
  private grid = createRef<HTMLElement>();
  private layer = createRef<HTMLDivElement>();
  private animations = new Set<Animation>();

  private track(animation: Animation) {
    this.animations.add(animation);
    animation.addEventListener("finish", () => this.animations.delete(animation), { once: true });
  }

  private cancel() {
    for (const animation of this.animations) animation.cancel();
    this.animations.clear();
    this.layer.current?.replaceChildren();
  }

  getSnapshotBeforeUpdate(previous: Props): Snapshot | null {
    const grid = this.grid.current;
    if (!grid || (previous.order === this.props.order && previous.view === this.props.view)) return null;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
    const cards: Snapshot["cards"] = new Map();
    for (const node of grid.querySelectorAll<HTMLElement>(":scope > article")) {
      cards.set(node.id, { node, rect: node.getBoundingClientRect() });
    }
    return { cards, height: grid.getBoundingClientRect().height };
  }

  componentDidUpdate(previous: Props, _state: object, snapshot?: Snapshot | null) {
    if (previous.order === this.props.order && previous.view === this.props.view) return;
    this.cancel();
    const grid = this.grid.current;
    const layer = this.layer.current;
    if (!snapshot || !grid || !layer) return;
    const bounds = grid.getBoundingClientRect();
    const options = { duration: 250, easing: "cubic-bezier(.2,.7,.3,1)" };
    const positions = Array.from(grid.querySelectorAll<HTMLElement>(":scope > article"),
      node => ({ node, rect: node.getBoundingClientRect() }));
    for (const { node, rect } of positions) {
      const from = snapshot.cards.get(node.id)?.rect;
      snapshot.cards.delete(node.id);
      const x = from ? from.left - rect.left : 0;
      const y = from ? from.top - rect.top : 10;
      if (!from || x || y || previous.view !== this.props.view) {
        this.track(node.animate([
          { transform: `translate(${x}px,${y}px)`, opacity: from ? 1 : 0 },
          { transform: "translate(0,0)", opacity: 1 },
        ], options));
      }
    }
    for (const { node, rect } of snapshot.cards.values()) {
      if (!this.props.publicIds.has(node.id) || rect.bottom < 0 || rect.top > window.innerHeight) continue;
      // Use the detached, inert card for its last frame only.
      node.removeAttribute("id");
      node.inert = true;
      Object.assign(node.style, {
        position: "absolute", top: rect.top - bounds.top + "px", left: rect.left - bounds.left + "px",
        width: rect.width + "px", height: rect.height + "px",
      });
      layer.append(node);
      const exit = node.animate([{ opacity: 1 }, { opacity: 0, transform: "translateY(-8px)" }],
        { duration: 200, easing: "ease-out", fill: "forwards" });
      exit.onfinish = () => node.remove();
      this.track(exit);
    }
    if (bounds.height !== snapshot.height) {
      this.track(grid.animate([{ height: snapshot.height + "px" }, { height: bounds.height + "px" }], options));
    }
  }

  componentWillUnmount() { this.cancel(); }

  render() {
    return (
      <div className="result-stage">
        <div className="event-results departing" aria-hidden="true" inert ref={this.layer} data-view={this.props.view} />
        <section aria-label={this.props.fallback ? undefined : "Event results"}
          aria-labelledby={this.props.fallback ? "saved-heading" : undefined} ref={this.grid} className="event-results" data-view={this.props.view}>
          {this.props.children}
        </section>
      </div>
    );
  }
}
