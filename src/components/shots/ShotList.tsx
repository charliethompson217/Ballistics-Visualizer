import { useEffect, useRef, useState, type DragEvent } from 'react'
import type { Shot, ShotInputMode } from '../../ballistics/types'
import type { ShotErrors } from '../../validation/shotSchema'
import type { UnitSystem } from '../../units/conversions'
import { Icon } from '../Icon'
import { ShotCard } from './ShotCard'

interface ShotListProps {
  shots: Shot[]
  errors: Map<string, ShotErrors>
  units: UnitSystem
  energyRequested: boolean
  expandedId: string | null
  inputMode: ShotInputMode
  onExpand: (id: string) => void
  onChange: (shot: Shot) => void
  onHideAll: () => void
  onReorder: (sourceId: string, targetId: string, position: 'before' | 'after') => void
  onInputModeChange: (mode: ShotInputMode) => void
  onAdd: () => void
  onDuplicate: (shot: Shot) => void
  onDelete: (id: string) => void
  fileStatus: { type: 'success' | 'error'; message: string } | null
  onImport: (file: File) => Promise<void>
  onExport: () => void
}

type DragPoint = Pick<DragEvent, 'clientX' | 'clientY'>
type DropTarget = { id: string; position: 'before' | 'after' }

function getDropTarget(list: HTMLDivElement, { clientX, clientY }: DragPoint, draggedId: string): DropTarget | null {
  let item = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>('[data-shot-id]')
  if (!item || !list.contains(item)) {
    // The gaps and the panel controls can also serve as drop positions.
    const items = Array.from(list.querySelectorAll<HTMLElement>('[data-shot-id]:not([hidden])'))
    item = items.find((row) => clientY < row.getBoundingClientRect().bottom) ?? items.at(-1)
  }
  const id = item?.dataset.shotId
  if (!item || !id || id === draggedId) return null

  const { top, height } = item.getBoundingClientRect()
  return { id, position: clientY < top + height / 2 ? 'before' : 'after' }
}

function scrollNearDragEdge(panel: HTMLElement, clientY: number): boolean {
  const bounds = panel.getBoundingClientRect()
  const top = Math.max(0, bounds.top)
  const bottom = Math.min(window.innerHeight, bounds.bottom)
  if (clientY < top || clientY >= bottom) return false

  const edgeSize = Math.min(72, (bottom - top) / 2)
  const up = Math.max(0, 1 - (clientY - top) / edgeSize)
  const down = Math.max(0, 1 - (bottom - clientY) / edgeSize)
  const step = Math.round((down - up) * 24)
  if (!step) return false

  const scroller = panel.scrollHeight > panel.clientHeight ? panel : document.scrollingElement
  if (!scroller) return false

  const previousTop = scroller.scrollTop
  scroller.scrollTop += step
  return scroller.scrollTop !== previousTop
}

export function ShotList({ shots, errors, units, energyRequested, expandedId, inputMode, onExpand, onChange, onHideAll, onReorder, onInputModeChange, onAdd, onDuplicate, onDelete, fileStatus, onImport, onExport }: ShotListProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const dragPointRef = useRef<DragPoint | null>(null)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null)
  const [reorderStatus, setReorderStatus] = useState('')
  const sourceName = shots.find((shot) => shot.id === expandedId)?.name ?? shots[0]?.name ?? 'the first trajectory'
  const searchTerm = search.trim().toLowerCase()
  const matchingIds = debouncedSearch
    ? new Set(shots.filter((shot) => (shot.name || 'Untitled trajectory').toLowerCase().includes(debouncedSearch)).map((shot) => shot.id))
    : null
  const noMatches = matchingIds?.size === 0

  useEffect(() => {
    if (!searchTerm) return
    const timeout = window.setTimeout(() => setDebouncedSearch(searchTerm), 175)
    return () => window.clearTimeout(timeout)
  }, [searchTerm])

  useEffect(() => {
    const panel = panelRef.current
    const list = listRef.current
    if (!draggedId || !panel || !list) return

    let frame: number
    let previousPoint: DragPoint | null = null
    const updateDrag = () => {
      const point = dragPointRef.current
      if (point && (scrollNearDragEdge(panel, point.clientY) || point !== previousPoint)) {
        const target = getDropTarget(list, point, draggedId)
        setDropTarget((current) => current?.id === target?.id && current?.position === target?.position ? current : target)
      }
      previousPoint = point
      frame = window.requestAnimationFrame(updateDrag)
    }

    frame = window.requestAnimationFrame(updateDrag)
    return () => window.cancelAnimationFrame(frame)
  }, [draggedId])

  const updateSearch = (value: string) => {
    setSearch(value)
    if (!value.trim()) setDebouncedSearch('')
  }

  const stopDragging = () => {
    dragPointRef.current = null
    setDraggedId(null)
    setDropTarget(null)
  }

  const handleDragOver = (event: DragEvent<HTMLElement>) => {
    if (!draggedId) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    dragPointRef.current = { clientX: event.clientX, clientY: event.clientY }
  }

  const handleDragLeave = (event: DragEvent<HTMLElement>) => {
    if (!draggedId) return
    const next = event.relatedTarget ?? document.elementFromPoint(event.clientX, event.clientY)
    if (next instanceof Node && event.currentTarget.contains(next)) return
    dragPointRef.current = null
    setDropTarget(null)
  }

  const handleDrop = (event: DragEvent<HTMLElement>) => {
    const list = listRef.current
    if (!draggedId || !list) return
    event.preventDefault()
    const target = getDropTarget(list, event, draggedId)
    if (target) onReorder(draggedId, target.id, target.position)
    stopDragging()
  }

  const moveWithKeyboard = (index: number, direction: -1 | 1) => {
    const target = shots[index + direction]
    if (!target) return
    onReorder(shots[index].id, target.id, direction === -1 ? 'before' : 'after')
    setReorderStatus(`${shots[index].name || 'Untitled trajectory'} moved to position ${index + direction + 1} of ${shots.length}.`)
  }

  return (
    <aside
      ref={panelRef}
      className="shot-panel"
      id="trajectory-editor"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="panel-heading">
        <h2>Trajectories</h2>
        <div className="panel-heading__actions">
          <span className="count-badge">{shots.length}</span>
          <button
            className="icon-button shot-hide-all"
            type="button"
            title="Hide all trajectories on the graph"
            disabled={!shots.some((shot) => shot.visible)}
            onClick={onHideAll}
          >
            <Icon name="eyeOff" size={15} />
            Hide all
          </button>
        </div>
      </div>

      <section className="input-mode-panel" aria-labelledby="input-mode-title">
        <div className="input-mode-panel__heading">
          <span id="input-mode-title">Trajectory inputs</span>
          <div className="mode-switch" aria-label="Trajectory input relationship">
            <button className={inputMode === 'independent' ? 'is-active' : ''} type="button" onClick={() => onInputModeChange('independent')}>Independent</button>
            <button className={inputMode === 'sharedConditions' ? 'is-active' : ''} type="button" onClick={() => onInputModeChange('sharedConditions')} title={`Copy shared conditions from ${sourceName}`}>Shared conditions</button>
          </div>
        </div>
        <p>
          {inputMode === 'sharedConditions'
            ? 'Scope, atmosphere, wind, angle, and rifle twist stay matched. Ammunition and powder inputs remain separate.'
            : `Each trajectory is fully separate. Choosing Shared conditions copies the non-ammunition setup from ${sourceName}.`}
        </p>
      </section>

      <div className="shot-search">
        <Icon name="search" size={16} />
        <input
          ref={searchInputRef}
          type="search"
          aria-label="Search trajectories"
          placeholder="Search trajectories"
          value={search}
          onChange={(event) => updateSearch(event.currentTarget.value)}
        />
        {search && (
          <button type="button" aria-label="Clear trajectory search" onClick={() => {
            updateSearch('')
            searchInputRef.current?.focus()
          }}>
            <Icon name="close" size={16} />
          </button>
        )}
      </div>
      <p className="shot-list__hint">Drag the grip to reorder · Click a color to change it</p>
      <span className="visually-hidden" role="status">{reorderStatus}</span>
      <div className="shot-list" ref={listRef}>
        <p className={noMatches ? 'shot-list__empty' : 'visually-hidden'} role="status">
          {noMatches ? 'No matching trajectories.' : matchingIds && `${matchingIds.size} of ${shots.length} trajectories shown.`}
        </p>
        {shots.map((shot, index) => (
          <div
            key={shot.id}
            data-shot-id={shot.id}
            hidden={matchingIds !== null && !matchingIds.has(shot.id)}
            className={`shot-list__item ${draggedId === shot.id ? 'is-dragging' : ''} ${dropTarget?.id === shot.id ? `shot-list__item--drop-${dropTarget.position}` : ''}`}
          >
            <ShotCard
              shot={shot}
              index={index}
              errors={errors.get(shot.id) ?? {}}
              units={units}
              energyRequested={energyRequested}
              expanded={expandedId === shot.id}
              sharedConditions={inputMode === 'sharedConditions'}
              onExpand={() => onExpand(shot.id)}
              onChange={onChange}
              onDuplicate={() => onDuplicate(shot)}
              onDelete={() => onDelete(shot.id)}
              onDragStart={() => setDraggedId(shot.id)}
              onDragEnd={stopDragging}
              onMove={(direction) => moveWithKeyboard(index, direction)}
            />
          </div>
        ))}
      </div>

      <button className="add-shot-button" type="button" onClick={onAdd}>
        <Icon name="plus" />
        Add trajectory
      </button>

      <div className="shot-file-actions">
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          aria-label="Import trajectory JSON file"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) void onImport(file)
            event.currentTarget.value = ''
          }}
        />
        <button type="button" onClick={() => fileInputRef.current?.click()}>
          <Icon name="upload" size={15} />
          Import JSON
        </button>
        <button type="button" onClick={onExport} disabled={shots.length === 0}>
          <Icon name="download" size={15} />
          Export JSON
        </button>
      </div>
      {fileStatus && <p className={`shot-file-status shot-file-status--${fileStatus.type}`} role="status">{fileStatus.message}</p>}
    </aside>
  )
}
