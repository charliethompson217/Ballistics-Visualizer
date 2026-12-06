import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { CalculationQuality, GraphBounds, GraphMetric, GraphView, Shot, ShotTrajectory } from '../../ballistics/types'
import type { ImperialRangeUnit, UnitSystem } from '../../units/conversions'
import { BullseyeView } from '../target/BullseyeView'
import { GraphControls } from './GraphControls'
import { TrajectoryGraph } from './TrajectoryGraph'
import { TrajectoryTooltip } from './TrajectoryTooltip'
import { applyGraphWheelInput, clampGraphRange, MIN_GRAPH_RANGE_WIDTH, type GraphRange, type GraphWheelInput } from './navigation'

const DEFAULT_GRAPH_HEIGHTS: Record<GraphView, number> = {
  pathInches: 520,
  windageInches: 320,
  velocityFps: 360,
  energyFtLb: 360,
  bullseye: 540,
}
const GRAPH_INFO: Record<GraphView, { title: string; detail: string }> = {
  pathInches: { title: 'Vertical path', detail: 'Side view · line of sight' },
  windageInches: { title: 'Horizontal path', detail: 'Top view · wind and spin drift' },
  velocityFps: { title: 'Velocity', detail: 'Remaining projectile speed' },
  energyFtLb: { title: 'Kinetic energy', detail: 'Requires bullet weight' },
  bullseye: { title: 'Bullseye impact', detail: 'Range-driven point of impact' },
}

function isGraphMetric(view: GraphView): view is GraphMetric {
  return view !== 'bullseye'
}

interface GraphWorkspaceProps {
  shots: Shot[]
  trajectories: ShotTrajectory[]
  visibleViews: GraphView[]
  viewOrder: GraphView[]
  configuredRange: GraphRange
  units: UnitSystem
  rangeUnit: ImperialRangeUnit
  calculationQuality: CalculationQuality
  sidebarOpen: boolean
  onRangeChange: (range: GraphRange) => void
  onViewsChange: (views: GraphView[]) => void
  onViewOrderChange: (views: GraphView[]) => void
  onUnitsChange: (units: UnitSystem) => void
  onRangeUnitChange: (unit: ImperialRangeUnit) => void
  onCalculationQualityChange: (quality: CalculationQuality) => void
  onToggleSidebar: () => void
  onExportResults: () => void
}

interface GraphViewport {
  bounds: GraphBounds
  inspectionRange: number
  inspectionMetric: GraphMetric
}

export function GraphWorkspace({
  shots, trajectories, visibleViews, viewOrder, configuredRange, units, rangeUnit, calculationQuality, sidebarOpen,
  onRangeChange, onViewsChange, onViewOrderChange, onUnitsChange, onRangeUnitChange, onCalculationQualityChange,
  onToggleSidebar, onExportResults,
}: GraphWorkspaceProps) {
  const [viewport, setViewport] = useState<GraphViewport>(() => ({
    bounds: { ...configuredRange, autoY: true, minY: -20, maxY: 10 },
    inspectionRange: 50,
    inspectionMetric: 'pathInches',
  }))
  const { bounds, inspectionRange, inspectionMetric } = viewport
  const [graphHeights, setGraphHeights] = useState(DEFAULT_GRAPH_HEIGHTS)
  const [showCursorGuides, setShowCursorGuides] = useState(true)
  const wheelFrame = useRef<number | null>(null)
  const wheelInputs = useRef<Array<{ input: GraphWheelInput; metric: GraphMetric }>>([])

  const cancelWheelNavigation = useCallback(() => {
    if (wheelFrame.current !== null) cancelAnimationFrame(wheelFrame.current)
    wheelFrame.current = null
    wheelInputs.current = []
  }, [])

  useEffect(() => cancelWheelNavigation, [cancelWheelNavigation])

  const resetView = (range: GraphRange) => {
    cancelWheelNavigation()
    setViewport((current) => ({
      ...current,
      bounds: { ...current.bounds, ...range, autoY: true },
      inspectionRange: Math.min(range.maxX, Math.max(range.minX, current.inspectionRange)),
    }))
  }

  const handleRangeChange = (next: GraphRange) => {
    const minX = Math.max(0, Number.isFinite(next.minX) ? next.minX : 0)
    const maxX = Math.max(minX + MIN_GRAPH_RANGE_WIDTH, Number.isFinite(next.maxX) ? next.maxX : minX + 100)
    const range = { minX, maxX }
    resetView(range)
    onRangeChange(range)
  }

  const handleViewChange = (minX: number, maxX: number) => {
    cancelWheelNavigation()
    const range = clampGraphRange({ minX, maxX }, configuredRange)
    setViewport((current) => ({
      ...current,
      bounds: { ...current.bounds, ...range },
      inspectionRange: Math.min(range.maxX, Math.max(range.minX, current.inspectionRange)),
    }))
  }

  const handleWheelNavigate = (input: GraphWheelInput, metric: GraphMetric) => {
    wheelInputs.current.push({ input, metric })
    if (wheelFrame.current !== null) return

    // Keep every delta in order while sharing a single update across the linked graphs.
    wheelFrame.current = requestAnimationFrame(() => {
      const inputs = wheelInputs.current
      wheelInputs.current = []
      wheelFrame.current = null
      const last = inputs[inputs.length - 1]
      setViewport((current) => {
        const range = inputs.reduce<GraphRange>(
          (previous, step) => applyGraphWheelInput(previous, configuredRange, step.input),
          current.bounds,
        )
        if (range.minX === current.bounds.minX && range.maxX === current.bounds.maxX) return current
        return {
          bounds: { ...current.bounds, ...range },
          inspectionRange: range.minX + (range.maxX - range.minX) * last.input.anchor,
          inspectionMetric: last.metric,
        }
      })
    })
  }

  const handleInspectRange = (range: number) => {
    setViewport((current) => ({ ...current, inspectionRange: range }))
  }
  const handleGraphInspectRange = (range: number, metric: GraphMetric) => {
    setViewport((current) => {
      if (range === current.inspectionRange && metric === current.inspectionMetric) return current
      return { ...current, inspectionRange: range, inspectionMetric: metric }
    })
  }

  const visibleMetrics = visibleViews.filter(isGraphMetric)
  const activeInspectionMetric = visibleMetrics.includes(inspectionMetric) ? inspectionMetric : (visibleMetrics[0] ?? 'pathInches')
  const missingEnergyWeights = visibleViews.includes('energyFtLb')
    ? shots.filter((shot) => shot.visible && shot.projectile.weightGrains === undefined)
    : []

  const startGraphResize = (event: ReactPointerEvent<HTMLButtonElement>, view: GraphView) => {
    event.preventDefault()
    const startY = event.clientY
    const startHeight = graphHeights[view]
    const minimumHeight = 140

    const handlePointerMove = (moveEvent: PointerEvent) => {
      setGraphHeights((current) => ({
        ...current,
        [view]: Math.max(minimumHeight, startHeight + moveEvent.clientY - startY),
      }))
    }
    const stopResize = () => {
      document.body.classList.remove('is-resizing-graphs')
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', stopResize)
    }

    document.body.classList.add('is-resizing-graphs')
    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', stopResize)
  }

  const setGraphLayout = (layout: 'compact' | 'full') => {
    const fullHeight = Math.max(420, window.innerHeight - 150)
    setGraphHeights((current) => {
      const next = { ...current }
      for (const view of visibleViews) next[view] = layout === 'full' ? fullHeight : view === 'bullseye' ? 260 : 180
      return next
    })
  }

  const toggleGraphHeight = (view: GraphView) => {
    const fullHeight = Math.max(420, window.innerHeight - 150)
    const compactHeight = view === 'bullseye' ? 260 : 180
    setGraphHeights((current) => ({
      ...current,
      [view]: current[view] >= fullHeight * 0.72 ? compactHeight : fullHeight,
    }))
  }

  return (
    <section className="visualizer-panel">
      <div className="graph-card">
        <GraphControls
          views={visibleViews}
          viewOrder={viewOrder}
          range={configuredRange}
          units={units}
          rangeUnit={rangeUnit}
          sidebarOpen={sidebarOpen}
          showCursorGuides={showCursorGuides}
          calculationQuality={calculationQuality}
          onViewsChange={onViewsChange}
          onViewOrderChange={onViewOrderChange}
          onGraphLayoutChange={setGraphLayout}
          onRangeChange={handleRangeChange}
          onReset={() => resetView(configuredRange)}
          onToggleSidebar={onToggleSidebar}
          onToggleCursorGuides={() => setShowCursorGuides((visible) => !visible)}
          onUnitsChange={onUnitsChange}
          onRangeUnitChange={onRangeUnitChange}
          onCalculationQualityChange={onCalculationQualityChange}
          onExportResults={onExportResults}
        />
        <div className="graph-stack">
          {visibleViews.map((view, index) => (
            <div className="graph-stack__item" key={view}>
              {view === 'bullseye' ? (
                <BullseyeView
                  height={graphHeights.bullseye}
                  range={inspectionRange}
                  bounds={bounds}
                  shots={shots}
                  trajectories={trajectories}
                  units={units}
                  rangeUnit={rangeUnit}
                  onRangeChange={handleInspectRange}
                />
              ) : (
                <>
                  <div className={`chart-section-label ${index > 0 ? 'chart-section-label--bordered' : ''}`}>
                    <span>{GRAPH_INFO[view].title}</span>
                    <small>{GRAPH_INFO[view].detail}</small>
                  </div>
                  <div className="chart-frame" style={{ height: graphHeights[view] }}>
                    {view === 'energyFtLb' && missingEnergyWeights.length > 0 && (
                      <div className="chart-message" role="status">
                        Enter bullet weight for {missingEnergyWeights.map((shot) => shot.name || 'Untitled trajectory').join(', ')} to plot kinetic energy.
                      </div>
                    )}
                    <TrajectoryGraph
                      shots={shots}
                      trajectories={trajectories}
                      metric={view}
                      bounds={bounds}
                      units={units}
                      rangeUnit={rangeUnit}
                      inspectionRange={inspectionRange}
                      showCursorGuides={showCursorGuides}
                      onInspectRange={handleGraphInspectRange}
                      onViewChange={handleViewChange}
                      onWheelNavigate={handleWheelNavigate}
                    />
                  </div>
                </>
              )}
              <button
                className="graph-resize-handle"
                type="button"
                aria-label={`Resize ${GRAPH_INFO[view].title}`}
                title="Drag to resize · Double-click for full or compact height"
                onPointerDown={(event) => startGraphResize(event, view)}
                onDoubleClick={() => toggleGraphHeight(view)}
              ><span /></button>
            </div>
          ))}
        </div>

        {visibleMetrics.length > 0 && (
          <TrajectoryTooltip range={inspectionRange} shots={shots} trajectories={trajectories} metric={activeInspectionMetric} units={units} rangeUnit={rangeUnit} />
        )}
      </div>
    </section>
  )
}
