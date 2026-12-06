export interface GraphRange {
  minX: number
  maxX: number
}

export interface GraphWheelInput {
  panPixels: number
  zoomPixels: number
  anchor: number
  minZoomWidth: number
}

type WheelMode = 'page' | 'pan' | 'zoom' | 'pan-and-zoom'
type WheelGestureEvent = Pick<WheelEvent, 'timeStamp' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'deltaX' | 'deltaY' | 'deltaMode'> & {
  readonly momentum?: boolean
}

// A quiet gap can separate gestures on browsers without WheelEvent.momentum.
const WHEEL_IDLE_MS = 160
export const MIN_GRAPH_RANGE_WIDTH = 0.1

export function createGraphWheelGesture() {
  let activeMode: WheelMode = 'page'
  let interrupted = false
  let previous: { timeStamp: number; delta: number; deltaMode: number } | undefined

  return ({ timeStamp, shiftKey, ctrlKey, metaKey, deltaX, deltaY, deltaMode, momentum }: WheelGestureEvent): WheelMode | 'discard' => {
    const zoom = ctrlKey || metaKey
    const mode: WheelMode = shiftKey ? (zoom ? 'pan-and-zoom' : 'pan') : (zoom ? 'zoom' : 'page')

    if (momentum === true) {
      interrupted ||= mode !== activeMode
      return interrupted ? 'discard' : activeMode
    }

    if (momentum === undefined) {
      // Use the dominant delta so Shift's horizontal remapping keeps the same direction.
      const delta = Math.abs(deltaX) > Math.abs(deltaY) ? deltaX : deltaY
      const last = previous
      previous = { timeStamp, delta, deltaMode }
      if (last && (mode !== activeMode || interrupted) && timeStamp - last.timeStamp < WHEEL_IDLE_MS) {
        const magnitude = Math.abs(delta)
        const lastMagnitude = Math.abs(last.delta)
        const sameDetent = deltaMode !== 0 && magnitude === lastMagnitude
        const jitter = Math.max(deltaMode === 0 ? 1 : 0, lastMagnitude * 0.1)
        const decaying = last.deltaMode === deltaMode && Math.sign(delta) === Math.sign(last.delta)
          && magnitude <= lastMagnitude + jitter && !sameDetent

        if (decaying) {
          interrupted = true
          return 'discard'
        }
      }
    }

    activeMode = mode
    interrupted = false
    return mode
  }
}

export function clampGraphRange(range: GraphRange, limits: GraphRange): GraphRange {
  const width = Math.min(limits.maxX - limits.minX, Math.max(MIN_GRAPH_RANGE_WIDTH, range.maxX - range.minX))
  const minX = Math.min(limits.maxX - width, Math.max(limits.minX, range.minX))
  return { minX, maxX: Math.min(limits.maxX, minX + width) }
}

export function applyGraphWheelInput(range: GraphRange, limits: GraphRange, input: GraphWheelInput): GraphRange {
  const width = range.maxX - range.minX
  // A standard 100-pixel wheel tick changes the width by about 7%.
  const zoomFactor = Math.exp(input.zoomPixels * 0.0007)
  const minWidth = Math.min(width, Math.max(MIN_GRAPH_RANGE_WIDTH, input.minZoomWidth))
  const nextWidth = Math.min(limits.maxX - limits.minX, Math.max(minWidth, width * zoomFactor))
  if (nextWidth === width && input.panPixels === 0) return range
  const panOffset = input.panPixels * width * 0.00075
  const minX = range.minX + (width - nextWidth) * input.anchor + panOffset
  return clampGraphRange({ minX, maxX: minX + nextWidth }, limits)
}
