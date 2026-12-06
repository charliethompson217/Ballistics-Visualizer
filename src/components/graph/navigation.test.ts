import { describe, expect, it } from 'vitest'
import { applyGraphWheelInput, createGraphWheelGesture } from './navigation'

const limits = { minX: 0, maxX: 100 }
const input = { anchor: 0.4, minZoomWidth: 0.25, panPixels: 0, zoomPixels: 0 }
const wheel = { ctrlKey: false, metaKey: false, shiftKey: false, deltaMode: 0, deltaX: 0, deltaY: 20 }

describe('createGraphWheelGesture', () => {
  it('uses the browser’s momentum flag to separate a fresh scroll from canceled zoom inertia', () => {
    const gesture = createGraphWheelGesture()
    expect(gesture({ ...wheel, timeStamp: 0, ctrlKey: true, momentum: false })).toBe('zoom')
    expect(gesture({ ...wheel, timeStamp: 16, ctrlKey: true, momentum: true })).toBe('zoom')
    expect(gesture({ ...wheel, timeStamp: 32, momentum: true })).toBe('discard')
    expect(gesture({ ...wheel, timeStamp: 400, momentum: true })).toBe('discard')
    expect(gesture({ ...wheel, timeStamp: 408, deltaY: 1, momentum: false })).toBe('page')
    expect(gesture({ ...wheel, timeStamp: 424, momentum: true })).toBe('page')
  })

  it('does not turn page momentum into graph navigation when a key is pressed', () => {
    const gesture = createGraphWheelGesture()
    expect(gesture({ ...wheel, timeStamp: 0, momentum: false })).toBe('page')
    expect(gesture({ ...wheel, timeStamp: 20, metaKey: true, momentum: true })).toBe('discard')
    expect(gesture({ ...wheel, timeStamp: 40, momentum: true })).toBe('discard')
    expect(gesture({ ...wheel, timeStamp: 45, metaKey: true, momentum: false })).toBe('zoom')
  })

  it('accepts a fresh push in the same direction while unmarked momentum is still arriving', () => {
    const gesture = createGraphWheelGesture()
    expect(gesture({ ...wheel, timeStamp: 0, ctrlKey: true })).toBe('zoom')
    expect(gesture({ ...wheel, timeStamp: 16, deltaY: 14 })).toBe('discard')
    expect(gesture({ ...wheel, timeStamp: 32, deltaY: 8 })).toBe('discard')
    expect(gesture({ ...wheel, timeStamp: 112, deltaY: 4 })).toBe('discard')
    expect(gesture({ ...wheel, timeStamp: 128, deltaY: 12 })).toBe('page')
    expect(gesture({ ...wheel, timeStamp: 144, deltaY: 10 })).toBe('page')
  })

  it('lets fresh input reverse direction immediately even when Shift remapped the previous deltas', () => {
    const gesture = createGraphWheelGesture()
    expect(gesture({ ...wheel, timeStamp: 0, shiftKey: true, deltaX: 20, deltaY: 0 })).toBe('pan')
    expect(gesture({ ...wheel, timeStamp: 16, deltaY: 14 })).toBe('discard')
    expect(gesture({ ...wheel, timeStamp: 32, deltaY: -3 })).toBe('page')
  })

  it('never starts page scrolling in the middle of a decaying trackpad tail', () => {
    const gesture = createGraphWheelGesture()
    expect(gesture({ ...wheel, timeStamp: 0, ctrlKey: true, shiftKey: true })).toBe('pan-and-zoom')
    for (let frame = 1; frame <= 100; frame += 1) {
      const deltaY = 20 * 0.94 ** frame + (frame % 2 === 0 ? 0.1 : 0)
      expect(gesture({ ...wheel, timeStamp: frame * 16, deltaY })).toBe('discard')
    }
    expect(gesture({ ...wheel, timeStamp: 1800, deltaY: 0.1 })).toBe('page')
  })

  it('accepts a fresh detent at the same speed after releasing Ctrl', () => {
    const gesture = createGraphWheelGesture()
    expect(gesture({ ...wheel, timeStamp: 0, ctrlKey: true, deltaMode: 1, deltaY: 3 })).toBe('zoom')
    expect(gesture({ ...wheel, timeStamp: 25, deltaMode: 1, deltaY: 3 })).toBe('page')
  })
})

describe('applyGraphWheelInput', () => {
  it('preserves the cursor anchor and gives fine wheel deltas proportionally smaller zoom steps', () => {
    const fromNotch = applyGraphWheelInput(limits, limits, { ...input, zoomPixels: -100 })
    const fromFineDeltas = Array.from({ length: 100 }, () => -1).reduce(
      (range, zoomPixels) => applyGraphWheelInput(range, limits, { ...input, zoomPixels }),
      limits,
    )
    expect(fromFineDeltas.minX).toBeCloseTo(fromNotch.minX, 8)
    expect(fromFineDeltas.maxX).toBeCloseTo(fromNotch.maxX, 8)
    expect(fromNotch.minX + (fromNotch.maxX - fromNotch.minX) * input.anchor).toBeCloseTo(40, 8)
  })

  it('combines pan and zoom and preserves the width when panning alone', () => {
    const start = { minX: 20, maxX: 80 }
    const panned = applyGraphWheelInput(start, limits, { ...input, panPixels: 100 })
    const zoomed = applyGraphWheelInput(start, limits, { ...input, zoomPixels: -100 })
    const both = applyGraphWheelInput(start, limits, { ...input, panPixels: 100, zoomPixels: -100 })
    expect(panned.maxX - panned.minX).toBeCloseTo(60)
    expect(both.minX - zoomed.minX).toBeCloseTo(panned.minX - start.minX)
    expect(both.maxX - both.minX).toBeCloseTo(zoomed.maxX - zoomed.minX)
  })

  it('stops at the configured range boundaries and the wheel zoom limit', () => {
    const start = { minX: 20, maxX: 80 }
    expect(applyGraphWheelInput(start, limits, { ...input, panPixels: -1000 })).toEqual({ minX: 0, maxX: 60 })
    expect(applyGraphWheelInput(start, limits, { ...input, panPixels: 1000 })).toEqual({ minX: 40, maxX: 100 })
    expect(applyGraphWheelInput(start, limits, { ...input, zoomPixels: 10000 })).toEqual(limits)
    const zoomed = applyGraphWheelInput(start, limits, { ...input, zoomPixels: -10000 })
    expect(zoomed.maxX - zoomed.minX).toBeCloseTo(0.25)
  })

  it('keeps the range stationary at the minimum width even in feet', () => {
    const minRange = applyGraphWheelInput(limits, limits, { ...input, minZoomWidth: 0.25 / 3, zoomPixels: -10000 })
    const continuedZoom = applyGraphWheelInput(minRange, limits, { ...input, minZoomWidth: 0.25 / 3, zoomPixels: -100 })
    expect(minRange.maxX - minRange.minX).toBeCloseTo(0.1)
    expect(continuedZoom).toEqual(minRange)
  })
})
