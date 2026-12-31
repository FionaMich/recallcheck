import * as THREE from 'three'

/** The pharmacy bottle both 3D scenes share, in world units: radius of the body, then its outline and cap. */
export const R = 0.98

/** The body's outline for a lathe, with a rounded base, shoulder and neck. */
export function bottleOutline(): THREE.Vector2[] {
  const outline = [new THREE.Vector2(0, -1.4)]
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 2)
    outline.push(new THREE.Vector2(R - 0.12 + 0.12 * Math.sin(a), -1.28 - 0.12 * Math.cos(a)))
  }
  outline.push(new THREE.Vector2(R, 0.98))
  for (let i = 1; i <= 10; i++) {
    const a = (i / 10) * (Math.PI / 2)
    outline.push(new THREE.Vector2(0.7 + (R - 0.7) * Math.cos(a), 0.98 + 0.3 * Math.sin(a)))
  }
  outline.push(new THREE.Vector2(0.7, 1.44))
  return outline
}

/** A child-resistant cap: a ridged cylinder with a flat top. */
export function cap(mat: THREE.Material): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(0.76, 0.78, 0.56, 180, 1)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    const r = Math.hypot(x, z)
    if (r < 0.75) continue
    const k = 1 + 0.014 * Math.sign(Math.sin(Math.atan2(z, x) * 60))
    pos.setX(i, x * k)
    pos.setZ(i, z * k)
  }
  geo.computeVertexNormals()
  return new THREE.Mesh(geo, mat)
}

/** Frees everything a scene put on the graphics card. */
export function disposeScene(scene: THREE.Scene) {
  scene.traverse((o) => {
    const m = o as THREE.Mesh
    m.geometry?.dispose()
    for (const mat of [m.material ?? []].flat()) {
      ;(mat as THREE.MeshStandardMaterial).map?.dispose()
      mat.dispose()
    }
  })
}
