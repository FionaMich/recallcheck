import { describe, expect, it } from 'vitest'
import { boxAround } from '../scan-box'

// A 1280x720 camera shown in a 640x480 finder with object-fit: cover: scaled by 2/3, 106.7 px cut off each side.
const video = { width: 1280, height: 720 }
const shown = { width: 640, height: 480 }
const rect = (x0: number, y0: number, x1: number, y1: number) => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
]

describe('boxAround', () => {
  it('locks onto a line barcode as a wide box, where it is shown on screen', () => {
    const box = boxAround(rect(400, 300, 880, 420), video, shown, { x: 0, y: 0 })
    expect(box.left).toBeCloseTo(25, 1)
    expect(box.width).toBeCloseTo(50, 1)
    expect(box.top).toBeCloseTo(41.67, 1)
    expect(box.height).toBeCloseTo(16.67, 1)
  })

  it('locks onto a DataMatrix as a square on screen', () => {
    const box = boxAround(rect(540, 260, 740, 460), video, shown, { x: 0, y: 0 })
    expect((box.width / 100) * shown.width).toBeCloseTo((box.height / 100) * shown.height, 5)
  })

  it('never reaches past the finder, even for a code at the cropped edge', () => {
    const box = boxAround(rect(0, 0, 200, 100), video, shown)
    expect(box.left).toBe(0)
    expect(box.top).toBe(0)
    expect(box.left + box.width).toBeLessThanOrEqual(100)
  })
})
