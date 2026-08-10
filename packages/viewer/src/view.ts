import * as THREE from "three";

/** The camera/OrbitControls fields that participate in a view reset. */
export interface ViewSnapshot {
  position: THREE.Vector3;
  target: THREE.Vector3;
  near: number;
  far: number;
  minDistance: number;
  maxDistance: number;
  zoom: number;
}

/** Small structural type so view snapshots stay unit-testable without WebGL. */
export interface ViewControls {
  target: THREE.Vector3;
  minDistance: number;
  maxDistance: number;
  update(): void;
}

export function captureViewSnapshot(camera: THREE.PerspectiveCamera, controls: ViewControls): ViewSnapshot {
  return {
    position: camera.position.clone(),
    target: controls.target.clone(),
    near: camera.near,
    far: camera.far,
    minDistance: controls.minDistance,
    maxDistance: controls.maxDistance,
    zoom: camera.zoom,
  };
}

export function restoreViewSnapshot(
  camera: THREE.PerspectiveCamera,
  controls: ViewControls,
  view: ViewSnapshot,
): void {
  camera.position.copy(view.position);
  controls.target.copy(view.target);
  camera.near = view.near;
  camera.far = view.far;
  controls.minDistance = view.minDistance;
  controls.maxDistance = view.maxDistance;
  camera.zoom = view.zoom;
  camera.updateProjectionMatrix();
  controls.update();
}
