import { useEffect, useMemo, useState } from 'react'
import './App.css'
import type { CalculationQuality, Shot, ShotInputMode, ShotTrajectory } from './ballistics/types'
import { calculateTrajectory, calculationRangeForView } from './ballistics/engine'
import { GraphWorkspace } from './components/graph/GraphWorkspace'
import { ExportResultsDialog } from './components/graph/ExportResultsDialog'
import { ShotList } from './components/shots/ShotList'
import { PanelDivider } from './components/PanelDivider'
import {
  loadCalculationQuality, loadGraphViewPreferences, loadRangeUnit, loadShots, loadShotInputMode, loadUnitSystem,
  saveCalculationQuality, saveGraphViewPreferences, saveRangeUnit, saveShots, saveShotInputMode, saveUnitSystem,
} from './state/persistence'
import { copySharedConditions, shareConditionsAcrossShots } from './state/sharedConditions'
import { downloadShotFile, parseShotFile } from './state/shotFiles'
import { createShot, defaultShots, reorderShot } from './state/shots'
import type { ImperialRangeUnit, UnitSystem } from './units/conversions'
import { validateShot } from './validation/shotSchema'

const DEFAULT_GRAPH_RANGE = { minX: 0, maxX: 100 }

function App() {
  const [shots, setShots] = useState<Shot[]>(() => loadShots() ?? defaultShots)
  const [shotInputMode, setShotInputMode] = useState<ShotInputMode>(() => loadShotInputMode())
  const [expandedId, setExpandedId] = useState<string | null>(() => shots[0]?.id ?? null)
  const [graphViewPreferences, setGraphViewPreferences] = useState(() => loadGraphViewPreferences())
  const [units, setUnits] = useState<UnitSystem>(() => loadUnitSystem())
  const [rangeUnit, setRangeUnit] = useState<ImperialRangeUnit>(() => loadRangeUnit())
  const [calculationQuality, setCalculationQuality] = useState<CalculationQuality>(() => loadCalculationQuality())
  const [configuredRange, setConfiguredRange] = useState(DEFAULT_GRAPH_RANGE)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [exportResultsOpen, setExportResultsOpen] = useState(false)
  const [shotFileStatus, setShotFileStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null)

  useEffect(() => {
    const handle = window.setTimeout(() => saveShots(shots), 180)
    return () => window.clearTimeout(handle)
  }, [shots])

  useEffect(() => saveUnitSystem(units), [units])
  useEffect(() => saveRangeUnit(rangeUnit), [rangeUnit])
  useEffect(() => saveCalculationQuality(calculationQuality), [calculationQuality])
  useEffect(() => saveShotInputMode(shotInputMode), [shotInputMode])
  useEffect(() => saveGraphViewPreferences(graphViewPreferences), [graphViewPreferences])

  const validations = useMemo(() => new Map(shots.map((shot) => [shot.id, validateShot(shot)])), [shots])
  const errors = useMemo(
    () => new Map([...validations].map(([id, result]) => [id, result.errors])),
    [validations],
  )

  const trajectories = useMemo<ShotTrajectory[]>(() => {
    return shots.filter((shot) => shot.visible).map((shot) => {
      const validation = validations.get(shot.id)
      if (!validation?.valid) return { shotId: shot.id, points: [], error: 'Fix invalid inputs' }

      try {
        const calculationRange = calculationRangeForView(configuredRange.maxX, shot.scope.zeroDistanceYards)
        const points = calculateTrajectory(shot, calculationRange, calculationQuality)
        if (shot.projectile.weightGrains === undefined) {
          return { shotId: shot.id, points: points.map((point) => ({ ...point, energyFtLb: undefined })) }
        }
        return { shotId: shot.id, points }
      } catch (error) {
        return {
          shotId: shot.id,
          points: [],
          error: error instanceof Error ? error.message.replace(/^Error:\s*/, '') : 'Calculation failed',
        }
      }
    })
  }, [calculationQuality, configuredRange.maxX, shots, validations])

  const updateShot = (updated: Shot) => {
    setShots((current) => current.map((shot) => {
      if (shot.id === updated.id) return updated
      return shotInputMode === 'sharedConditions' ? copySharedConditions(updated, shot) : shot
    }))
  }

  const hideAllShots = () => {
    setShots((current) => current.map((shot) => shot.visible ? { ...shot, visible: false } : shot))
  }

  const changeShotInputMode = (mode: ShotInputMode) => {
    if (mode === 'sharedConditions') {
      setShots((current) => {
        const sourceId = current.some((shot) => shot.id === expandedId) ? expandedId : current[0]?.id
        return sourceId ? shareConditionsAcrossShots(current, sourceId) : current
      })
    }
    setShotInputMode(mode)
  }

  const addShot = () => {
    const created = createShot(shots.length)
    setShots((current) => {
      const source = current.find((shot) => shot.id === expandedId) ?? current[0]
      const next = shotInputMode === 'sharedConditions' && source
        ? copySharedConditions(source, created)
        : created
      return [...current, next]
    })
    setExpandedId(created.id)
  }

  const duplicateShot = (source: Shot) => {
    const created = createShot(shots.length, source)
    const next = shotInputMode === 'sharedConditions' ? copySharedConditions(source, created) : created
    setShots((current) => [...current, next])
    setExpandedId(next.id)
  }

  const deleteShot = (id: string) => {
    setShots((current) => current.filter((shot) => shot.id !== id))
    if (expandedId === id) setExpandedId(null)
  }

  const importShots = async (file: File) => {
    try {
      const imported = parseShotFile(await file.text()).map((shot) => ({
        ...shot,
        id: crypto.randomUUID(),
      }))
      setShots((current) => {
        if (shotInputMode !== 'sharedConditions') return [...current, ...imported]
        const source = current.find((shot) => shot.id === expandedId) ?? current[0] ?? imported[0]
        const additions = source
          ? imported.map((shot) => shot.id === source.id ? shot : copySharedConditions(source, shot))
          : imported
        return [...current, ...additions]
      })
      setExpandedId(imported[0]?.id ?? null)
      setShotFileStatus({ type: 'success', message: `Added ${imported.length} ${imported.length === 1 ? 'trajectory' : 'trajectories'} from ${file.name}.` })
    } catch (error) {
      setShotFileStatus({ type: 'error', message: error instanceof Error ? error.message : 'Could not import this file.' })
    }
  }

  const exportShots = () => {
    downloadShotFile(shots)
    setShotFileStatus({ type: 'success', message: `Exported ${shots.length} ${shots.length === 1 ? 'trajectory' : 'trajectories'}.` })
  }

  const viewOrder = graphViewPreferences.order
  const visibleViews = viewOrder.filter((view) => graphViewPreferences.visible.includes(view))
  const energyRequested = visibleViews.includes('energyFtLb')

  return (
    <div className={`app-shell ${sidebarOpen ? '' : 'app-shell--sidebar-closed'}`}>
      <main className="workspace">
        <GraphWorkspace
          shots={shots}
          trajectories={trajectories}
          visibleViews={visibleViews}
          viewOrder={viewOrder}
          configuredRange={configuredRange}
          units={units}
          rangeUnit={rangeUnit}
          calculationQuality={calculationQuality}
          sidebarOpen={sidebarOpen}
          onRangeChange={setConfiguredRange}
          onViewsChange={(visible) => setGraphViewPreferences((current) => ({ ...current, visible }))}
          onViewOrderChange={(order) => setGraphViewPreferences((current) => ({ ...current, order }))}
          onUnitsChange={setUnits}
          onRangeUnitChange={setRangeUnit}
          onCalculationQualityChange={setCalculationQuality}
          onToggleSidebar={() => setSidebarOpen((open) => !open)}
          onExportResults={() => setExportResultsOpen(true)}
        />

        {sidebarOpen && <PanelDivider />}

        {sidebarOpen && (
          <ShotList
            shots={shots}
            errors={errors}
            units={units}
            energyRequested={energyRequested}
            expandedId={expandedId}
            inputMode={shotInputMode}
            onExpand={(id) => setExpandedId((current) => current === id ? null : id)}
            onChange={updateShot}
            onHideAll={hideAllShots}
            onReorder={(sourceId, targetId, position) => setShots((current) => reorderShot(current, sourceId, targetId, position))}
            onInputModeChange={changeShotInputMode}
            onAdd={addShot}
            onDuplicate={duplicateShot}
            onDelete={deleteShot}
            fileStatus={shotFileStatus}
            onImport={importShots}
            onExport={exportShots}
          />
        )}
      </main>
      {exportResultsOpen && (
        <ExportResultsDialog
          shots={shots}
          trajectories={trajectories}
          range={configuredRange}
          calculationQuality={calculationQuality}
          units={units}
          rangeUnit={rangeUnit}
          onClose={() => setExportResultsOpen(false)}
        />
      )}
    </div>
  )
}

export default App
