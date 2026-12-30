export type Point = { x: number; y: number }
export type Size = { width: number; height: number }
/** Percentages of the finder, ready for left, top, width and height. */
export type Box = { left: number; top: number; width: number; height: number }

const clamp = (n: number) => Math.min(100, Math.max(0, n))

/** The box on screen around a code's corners, given in the camera's own pixels, for a video shown with object-fit: cover; `pad` is the margin as a fraction of the finder, taller than wide so a line barcode's printed digits sit inside. */
export function boxAround(corners: Point[], video: Size, shown: Size, pad = { x: 0.06, y: 0.12 }): Box {
  const scale = Math.max(shown.width / video.width, shown.height / video.height)
  const x = corners.map((p) => ((p.x * scale + (shown.width - video.width * scale) / 2) / shown.width) * 100)
  const y = corners.map((p) => ((p.y * scale + (shown.height - video.height * scale) / 2) / shown.height) * 100)
  const left = clamp(Math.min(...x) - pad.x * 100)
  const top = clamp(Math.min(...y) - pad.y * 100)
  return {
    left,
    top,
    width: clamp(Math.max(...x) + pad.x * 100) - left,
    height: clamp(Math.max(...y) + pad.y * 100) - top,
  }
}
