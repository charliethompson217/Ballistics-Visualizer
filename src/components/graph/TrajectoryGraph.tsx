import { useEffectEvent, useLayoutEffect, useMemo, useRef, type CSSProperties } from 'react'
import uPlot from 'uplot'
import 'uplot/dist/uPlot.min.css'
import type { GraphBounds, GraphMetric, Shot, ShotTrajectory } from '../../ballistics/types'
import { interpolatePoint } from '../../ballistics/engine'
import {
  axisRangeLabel,
  fromAxisRange,
  toAxisRange,
  toDisplayUnit,
  unitLabel,
  type ImperialRangeUnit,
  type Quantity,
  type UnitSystem,
} from '../../units/conversions'
import { formatAxisTicks } from '../../units/formatting'
import { createGraphWheelGesture, type GraphRange, type GraphWheelInput } from './navigation'

const METRIC_LABELS: Record<GraphMetric, { axis: string; quantity: Quantity }> = {
  pathInches: { axis: 'PATH', quantity: 'path' },
  velocityFps: { axis: 'VELOCITY', quantity: 'velocity' },
  windageInches: { axis: 'WIND DRIFT', quantity: 'path' },
  energyFtLb: { axis: 'ENERGY', quantity: 'energy' },
}
const cursorNumber = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 })

interface TrajectoryGraphProps {
  shots: Shot[]
  trajectories: ShotTrajectory[]
  metric: GraphMetric
  bounds: GraphBounds
  units: UnitSystem
  rangeUnit: ImperialRangeUnit
  inspectionRange: number
  showCursorGuides: boolean
  onInspectRange: (range: number, metric: GraphMetric) => void
  onViewChange: (min: number, max: number) => void
  onWheelNavigate: (input: GraphWheelInput, metric: GraphMetric) => void
}

function makeData(shots: Shot[], trajectories: ShotTrajectory[], metric: GraphMetric, bounds: GraphRange, units: UnitSystem, rangeUnit: ImperialRangeUnit): uPlot.AlignedData {
  const width = Math.max(0.1, bounds.maxX - bounds.minX)
  const sampleCount = 500
  const internalRanges = Array.from({ length: sampleCount + 1 }, (_, index) => bounds.minX + (index / sampleCount) * width)
  const ranges = internalRanges.map((range) => toAxisRange(range, units, rangeUnit, false))
  const series = shots.filter((shot) => shot.visible).map((shot) => {
    const trajectory = trajectories.find((item) => item.shotId === shot.id)
    if (!trajectory || trajectory.error) return ranges.map(() => null)
    return internalRanges.map((range) => {
      const point = interpolatePoint(trajectory.points, range)
      const value = point?.[metric]
      return typeof value === 'number' && Number.isFinite(value)
        ? toDisplayUnit(value, METRIC_LABELS[metric].quantity, units, false)
        : null
    })
  })
  return [ranges, ...series] as uPlot.AlignedData
}

function wheelNavigationPlugin(onNavigate: (input: GraphWheelInput) => void, minZoomWidth: number): uPlot.Plugin {
  return {
    hooks: {
      ready: [
        (plot) => {
          const getGestureMode = createGraphWheelGesture()
          const handler = (event: WheelEvent) => {
            const { deltaMode, deltaX, deltaY } = event
            if (!deltaX && !deltaY) return

            const mode = getGestureMode(event)
            if (mode === 'page' || !event.cancelable) return
            event.preventDefault()
            if (mode === 'discard') return

            const pan = mode === 'pan' || mode === 'pan-and-zoom'
            const zoom = mode === 'zoom' || mode === 'pan-and-zoom'
            const panDelta = pan ? deltaX || deltaY : 0
            // Some browsers deliver Shift + vertical wheel input as a horizontal delta.
            const zoomDelta = zoom ? deltaY || (pan ? deltaX : 0) : 0
            if (!panDelta && !zoomDelta) return
            const rect = plot.rect
            const pixelsPerUnit = deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
              : deltaMode === WheelEvent.DOM_DELTA_PAGE ? rect.width : 1
            onNavigate({
              panPixels: panDelta * pixelsPerUnit,
              zoomPixels: zoomDelta * pixelsPerUnit,
              anchor: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
              minZoomWidth,
            })
          }
          plot.over.addEventListener('wheel', handler, { passive: false })
        },
      ],
    },
  }
}

export function TrajectoryGraph({ shots, trajectories, metric, bounds, units, rangeUnit, inspectionRange, showCursorGuides, onInspectRange, onViewChange, onWheelNavigate }: TrajectoryGraphProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const plotRef = useRef<uPlot | null>(null)
  const pointerRef = useRef<Pick<PointerEvent, 'clientX' | 'clientY'> | null>(null)
  const xLabelRef = useRef<HTMLSpanElement>(null)
  const visibleShots = useMemo(() => shots.filter((shot) => shot.visible), [shots])
  const { minX, maxX, autoY, minY, maxY } = bounds
  const data = useMemo(() => makeData(shots, trajectories, metric, { minX, maxX }, units, rangeUnit), [shots, trajectories, metric, minX, maxX, units, rangeUnit])

  const xUnit = axisRangeLabel(units, rangeUnit)
  const xValue = Math.min(maxX, Math.max(minX, inspectionRange))
  const xLabelText = `x = ${cursorNumber.format(toAxisRange(xValue, units, rangeUnit, false))} ${xUnit}`
  const displayMinX = toAxisRange(minX, units, rangeUnit, false)
  const displayMaxX = toAxisRange(maxX, units, rangeUnit, false)
  const readPlotView = useEffectEvent(() => ({ data, displayMinX, displayMaxX }))
  const inspectRange = useEffectEvent((range: number) => onInspectRange(range, metric))
  const navigateWheel = useEffectEvent((input: GraphWheelInput) => onWheelNavigate(input, metric))
  const navigateSelection = useEffectEvent((min: number, max: number) => onViewChange(min, max))
  const syncXLabel = useEffectEvent(() => {
    if (xLabelRef.current) xLabelRef.current.textContent = xLabelText
  })
  useLayoutEffect(() => { syncXLabel() }, [xLabelText])

  useLayoutEffect(() => {
    const host = hostRef.current
    if (!host) return

    const metricInfo = METRIC_LABELS[metric]
    const yUnit = unitLabel(metricInfo.quantity, units)
    const initialView = readPlotView()
    const toInternalRange = (value: number) => fromAxisRange(value, units, rangeUnit)
    let syncYGuide: (() => void) | undefined
    const options: uPlot.Options = {
      width: Math.max(320, host.clientWidth),
      height: Math.max(140, host.clientHeight || 500),
      padding: [18, 20, 4, 4],
      legend: { show: false },
      cursor: {
        x: false,
        y: false,
        drag: { x: true, y: false, setScale: false },
        points: { size: 7, width: 2 },
      },
      scales: {
        x: { time: false, min: initialView.displayMinX, max: initialView.displayMaxX },
        y: autoY
          ? {
              auto: true,
              range: metric === 'windageInches'
                ? (_plot, minimum, maximum) => {
                    const extent = Math.max(Math.abs(minimum), Math.abs(maximum), 0.5)
                    return [-extent * 1.12, extent * 1.12]
                  }
                : undefined,
            }
          : { auto: false, min: minY, max: maxY },
      },
      axes: [
        {
          stroke: '#969696',
          grid: { show: true, stroke: '#303030', width: 1 },
          ticks: { show: false },
          size: 48,
          label: `RANGE · ${xUnit === 'yd' ? 'YARDS' : xUnit === 'ft' ? 'FEET' : 'METERS'}`,
          labelSize: 24,
          labelFont: '600 10px Inter, sans-serif',
          font: '11px Inter, sans-serif',
        },
        {
          stroke: '#969696',
          grid: { show: true, stroke: '#303030', width: 1 },
          ticks: { show: false },
          size: 62,
          label: `${metricInfo.axis} · ${yUnit.toUpperCase()}`,
          labelSize: 22,
          labelFont: '600 10px Inter, sans-serif',
          font: '11px Inter, sans-serif',
          values: (_plot, values) => formatAxisTicks(values),
        },
      ],
      series: [
        { label: 'Range' },
        ...visibleShots.map((shot) => ({
          label: shot.name,
          stroke: shot.color,
          width: 2.8,
          points: { show: false },
          spanGaps: true,
        })),
      ],
      hooks: {
        ready: [
          (plot) => {
            const xGuide = document.createElement('div')
            xGuide.className = 'graph-cursor-x'
            xGuide.setAttribute('aria-hidden', 'true')
            const xLabel = document.createElement('span')
            xLabel.className = 'graph-cursor-value'
            xGuide.append(xLabel)
            xLabelRef.current = xLabel
            syncXLabel()

            const yGuide = document.createElement('div')
            yGuide.className = 'graph-cursor-y'
            yGuide.hidden = true
            yGuide.setAttribute('aria-hidden', 'true')
            const yLabel = document.createElement('span')
            yLabel.className = 'graph-cursor-value'
            yGuide.append(yLabel)

            const lineLabel = document.createElement('div')
            lineLabel.className = 'graph-line-label'
            plot.over.append(xGuide, yGuide, lineLabel)

            const showYAt = (position: number) => {
              const value = plot.posToVal(position, 'y')
              yGuide.hidden = !Number.isFinite(value)
              if (yGuide.hidden) return
              yGuide.style.setProperty('--cursor-y', `${position}px`)
              yLabel.textContent = `y = ${cursorNumber.format(value)} ${yUnit}`
            }

            syncYGuide = () => {
              lineLabel.style.display = 'none'
              const pointer = pointerRef.current
              const rect = plot.rect
              if (pointer && pointer.clientX >= rect.left && pointer.clientX <= rect.right &&
                  pointer.clientY >= rect.top && pointer.clientY <= rect.bottom) {
                showYAt(pointer.clientY - rect.top)
              } else {
                yGuide.hidden = true
              }
            }
            syncYGuide()

            plot.over.addEventListener('pointermove', (event) => {
              const rect = plot.rect
              const localX = Math.min(rect.width, Math.max(0, event.clientX - rect.left))
              const localY = Math.min(rect.height, Math.max(0, event.clientY - rect.top))
              if (event.pointerType !== 'touch') {
                pointerRef.current = { clientX: event.clientX, clientY: event.clientY }
                showYAt(localY)
              }
              inspectRange(toInternalRange(plot.posToVal(localX, 'x')))

              const dataIndex = plot.posToIdx(localX)
              let closest: { shot: Shot; y: number; distance: number } | null = null
              for (let shotIndex = 0; shotIndex < visibleShots.length; shotIndex += 1) {
                const shot = visibleShots[shotIndex]
                const value = plot.data[shotIndex + 1]?.[dataIndex]
                if (typeof value !== 'number' || !Number.isFinite(value)) continue
                const y = plot.valToPos(value, 'y')
                const distance = Math.abs(y - localY)
                if (!closest || distance < closest.distance) closest = { shot, y, distance }
              }

              if (!closest || closest.distance > 14) {
                lineLabel.style.display = 'none'
                return
              }

              lineLabel.textContent = closest.shot.name || 'Untitled trajectory'
              lineLabel.style.setProperty('--line-color', closest.shot.color)
              lineLabel.style.display = 'flex'
              const left = localX + 13 + lineLabel.offsetWidth > rect.width
                ? localX - lineLabel.offsetWidth - 13
                : localX + 13
              const top = Math.min(rect.height - lineLabel.offsetHeight - 4, Math.max(4, closest.y - lineLabel.offsetHeight / 2))
              lineLabel.style.left = `${Math.max(4, left)}px`
              lineLabel.style.top = `${top}px`
            })
            plot.over.addEventListener('pointerleave', () => {
              pointerRef.current = null
              yGuide.hidden = true
              lineLabel.style.display = 'none'
            })
          },
        ],
        draw: [() => syncYGuide?.()],
        setSelect: [
          (plot) => {
            const { left, width } = plot.select
            if (width <= 0) return
            const min = toInternalRange(plot.posToVal(left, 'x'))
            const max = toInternalRange(plot.posToVal(left + width, 'x'))
            plot.setSelect({ left: 0, top: 0, width: 0, height: 0 }, false)
            navigateSelection(min, max)
          },
        ],
      },
      plugins: [wheelNavigationPlugin((input) => navigateWheel(input), toInternalRange(0.25))],
    }

    const plot = new uPlot(options, initialView.data, host)
    plotRef.current = plot
    const observer = new ResizeObserver(([entry]) => {
      plot.setSize({ width: Math.max(320, entry.contentRect.width), height: Math.max(140, entry.contentRect.height || 500) })
    })
    observer.observe(host)

    return () => {
      observer.disconnect()
      plot.destroy()
      plotRef.current = null
      xLabelRef.current = null
    }
  }, [autoY, minY, maxY, metric, rangeUnit, units, visibleShots, xUnit])

  useLayoutEffect(() => {
    const plot = plotRef.current
    if (!plot || plot.data === data) return
    plot.batch(() => {
      plot.setData(data)
      plot.setScale('x', { min: displayMinX, max: displayMaxX })
    })
  }, [data, displayMinX, displayMaxX])

  if (visibleShots.length === 0) {
    return (
      <div className="graph-empty">
        <span className="graph-empty__target" />
        <strong>No trajectories visible</strong>
        <p>Turn on the eye icon beside a trajectory to draw it here.</p>
      </div>
    )
  }

  const width = Math.max(0.0001, maxX - minX)
  const ratio = (xValue - minX) / width
  return (
    <div
      className={`trajectory-plot${showCursorGuides ? '' : ' trajectory-plot--hide-cursor-guides'}`}
      style={{ '--inspection-x': `${ratio * 100}%` } as CSSProperties}
      ref={hostRef}
    />
  )
}
