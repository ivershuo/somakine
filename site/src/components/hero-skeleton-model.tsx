import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { SomakineCatalog, type StructureId } from "@somakine/core";
import { bodyParts3DMusculoskeletal } from "@somakine/bodyparts3d-musculoskeletal";
import { SomakineViewer, type SomakineViewerHandle } from "@somakine/react";
import type { StructureStyle, ViewerState } from "@somakine/viewer";

const metallicBoneStyle: StructureStyle = {
  color: "#aeb6bf",
  emissive: "#59636d",
  emissiveIntensity: 0.08,
  roughness: 0.24,
  metalness: 0.92,
};

const heroYawRange = 0.38;
const heroYawSmoothing = 0.14;
const dragThreshold = 6;

interface HeroSkeletonModelProps {
  trackingRef: RefObject<HTMLElement | null>;
}

export function HeroSkeletonModel({ trackingRef }: HeroSkeletonModelProps): React.JSX.Element {
  const viewerRef = useRef<SomakineViewerHandle>(null);
  const catalog = useMemo(() => new SomakineCatalog(bodyParts3DMusculoskeletal), []);
  const boneStructureIds = useMemo(
    () =>
      catalog
        .structures()
        .filter((structure) => {
          if (structure.type !== "bone") return false;
          const representationMode = catalog.representation(structure.id)?.mode;
          return representationMode === "direct" || representationMode === "compound";
        })
        .map((structure) => structure.id),
    [catalog],
  );
  const [phase, setPhase] = useState<ViewerState["phase"]>("loading");
  const targetYawRef = useRef(0);
  const currentYawRef = useRef(0);
  const animationFrameRef = useRef<number | null>(null);
  const pointerDownRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const trackingEnabledRef = useRef(true);
  const explodedRef = useRef(false);

  function toggleExploded(): void {
    const nextExploded = !explodedRef.current;
    explodedRef.current = nextExploded;
    viewerRef.current?.setExplode(nextExploded ? 0.52 : 0, { types: ["bone"] });
    viewerRef.current?.selectStructures([]);
  }

  useEffect(() => {
    if (phase === "ready") viewerRef.current?.setLayerStyle("bone", metallicBoneStyle);
  }, [phase]);

  useEffect(() => {
    if (phase === "ready") viewerRef.current?.setViewYaw(currentYawRef.current);
  }, [phase]);

  useEffect(() => {
    const trackingElement = trackingRef.current;
    if (!trackingElement) return;
    const element = trackingElement;

    function scheduleYaw(): void {
      if (animationFrameRef.current !== null) return;

      const animate = (): void => {
        animationFrameRef.current = null;
        const delta = targetYawRef.current - currentYawRef.current;
        if (Math.abs(delta) < 0.001) {
          currentYawRef.current = targetYawRef.current;
          viewerRef.current?.setViewYaw(currentYawRef.current);
          return;
        }

        currentYawRef.current += delta * heroYawSmoothing;
        viewerRef.current?.setViewYaw(currentYawRef.current);
        animationFrameRef.current = window.requestAnimationFrame(animate);
      };

      animationFrameRef.current = window.requestAnimationFrame(animate);
    }

    function handlePointerMove(event: PointerEvent): void {
      if (!trackingEnabledRef.current || event.pointerType === "touch") return;
      const pointerDown = pointerDownRef.current;
      if (pointerDown) {
        if (pointerDown.pointerId !== event.pointerId) return;
        const distance = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y);
        if (distance >= dragThreshold) {
          trackingEnabledRef.current = false;
          pointerDownRef.current = null;
          targetYawRef.current = currentYawRef.current;
          if (animationFrameRef.current !== null) {
            window.cancelAnimationFrame(animationFrameRef.current);
            animationFrameRef.current = null;
          }
        }
        return;
      }
      const bounds = element.getBoundingClientRect();
      if (bounds.width <= 0) return;
      const normalizedX = Math.max(-1, Math.min(1, ((event.clientX - bounds.left) / bounds.width) * 2 - 1));
      targetYawRef.current = -normalizedX * heroYawRange;
      scheduleYaw();
    }

    function handlePointerLeave(): void {
      if (!trackingEnabledRef.current || pointerDownRef.current) return;
      targetYawRef.current = 0;
      scheduleYaw();
    }

    function handlePointerDown(event: PointerEvent): void {
      if (event.pointerType === "touch") return;
      const canvas = element.querySelector<HTMLCanvasElement>("canvas");
      if (event.target !== canvas) return;
      pointerDownRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
    }

    function handlePointerUp(event: PointerEvent): void {
      if (pointerDownRef.current?.pointerId === event.pointerId) pointerDownRef.current = null;
    }

    element.addEventListener("pointermove", handlePointerMove);
    element.addEventListener("pointerleave", handlePointerLeave);
    element.addEventListener("pointerdown", handlePointerDown, true);
    element.addEventListener("pointerup", handlePointerUp, true);
    element.addEventListener("pointercancel", handlePointerUp, true);

    return () => {
      element.removeEventListener("pointermove", handlePointerMove);
      element.removeEventListener("pointerleave", handlePointerLeave);
      element.removeEventListener("pointerdown", handlePointerDown, true);
      element.removeEventListener("pointerup", handlePointerUp, true);
      element.removeEventListener("pointercancel", handlePointerUp, true);
      if (animationFrameRef.current !== null) window.cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    };
  }, [trackingRef]);

  return (
    <div className="hero-model-viewer" aria-busy={phase === "loading"}>
      <SomakineViewer
        ref={viewerRef}
        dataset={bodyParts3DMusculoskeletal}
        locale="en"
        accessibleLabel="Metallic bone-only anatomy model"
        background={null}
        initialVisibleStructureIds={boneStructureIds as readonly StructureId[]}
        initialViewDirection={[0.3, -1, 0.18]}
        initialViewUp={[0, 0, 1]}
        loading={{ mode: "visible", concurrency: 2 }}
        zoomLimits={{ initialDistanceFactor: 0.72, minDistanceFactor: 0.58, maxDistanceFactor: 1.25 }}
        onSelection={toggleExploded}
        onStateChange={(state) => setPhase(state.phase)}
        onError={() => setPhase("error")}
        style={{ height: "100%" }}
      />
    </div>
  );
}
