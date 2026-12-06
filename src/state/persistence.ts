import type { CalculationQuality, GraphView, Shot, ShotInputMode } from '../ballistics/types'
import { editableShotSchema } from '../validation/shotSchema'
import type { ImperialRangeUnit, UnitSystem } from '../units/conversions'

const STORAGE_KEY = 'trajectory-lab:shots:v1'
const UNITS_STORAGE_KEY = 'trajectory-lab:units:v1'
const RANGE_UNITS_STORAGE_KEY = 'trajectory-lab:range-units:v1'
const CALCULATION_QUALITY_STORAGE_KEY = 'trajectory-lab:calculation-quality:v1'
const SHOT_INPUT_MODE_STORAGE_KEY = 'trajectory-lab:shot-input-mode:v1'
const GRAPH_VIEWS_STORAGE_KEY = 'trajectory-lab:graph-views:v1'

const DEFAULT_GRAPH_ORDER: GraphView[] = ['pathInches', 'windageInches', 'velocityFps', 'energyFtLb', 'bullseye']
const DEFAULT_VISIBLE_VIEWS: GraphView[] = ['pathInches', 'windageInches', 'bullseye']

interface GraphViewPreferences {
  order: GraphView[]
  visible: GraphView[]
}

function isGraphView(value: unknown): value is GraphView {
  return DEFAULT_GRAPH_ORDER.some((view) => view === value)
}

export function loadGraphViewPreferences(): GraphViewPreferences {
  try {
    const raw = localStorage.getItem(GRAPH_VIEWS_STORAGE_KEY)
    if (raw) {
      const saved: unknown = JSON.parse(raw)
      if (saved && typeof saved === 'object') {
        const savedOrder = 'order' in saved && Array.isArray(saved.order) ? saved.order.filter(isGraphView) : []
        const savedVisible = 'visible' in saved && Array.isArray(saved.visible) ? saved.visible : []
        const order = [...new Set([...savedOrder, ...DEFAULT_GRAPH_ORDER])]
        const visible = order.filter((view) => savedVisible.includes(view))
        return { order, visible: visible.length ? visible : DEFAULT_VISIBLE_VIEWS }
      }
    }
  } catch {
    // Use the default layout if storage is unavailable or the saved data is invalid.
  }
  return { order: DEFAULT_GRAPH_ORDER, visible: DEFAULT_VISIBLE_VIEWS }
}

export function saveGraphViewPreferences(preferences: GraphViewPreferences) {
  try {
    localStorage.setItem(GRAPH_VIEWS_STORAGE_KEY, JSON.stringify(preferences))
  } catch {
    // The layout can still change for the current page when storage is unavailable.
  }
}

export function loadShots(): Shot[] | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return null
    const valid = parsed.map((shot) => editableShotSchema.safeParse(shot)).filter((result) => result.success)
    return valid.length > 0
      ? valid.map((result) => result.data)
      : null
  } catch {
    return null
  }
}

export function saveShots(shots: Shot[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(shots))
  } catch {
    // Persistence is a convenience; calculation should still work when storage is unavailable.
  }
}

export function loadUnitSystem(): UnitSystem {
  try {
    const requested = new URLSearchParams(window.location.search).get('units')
    if (requested === 'metric' || requested === 'imperial') return requested
    return localStorage.getItem(UNITS_STORAGE_KEY) === 'metric' ? 'metric' : 'imperial'
  } catch {
    return 'imperial'
  }
}

export function saveUnitSystem(units: UnitSystem) {
  try {
    localStorage.setItem(UNITS_STORAGE_KEY, units)
  } catch {
    // Unit preference can safely fall back to imperial when storage is unavailable.
  }
}

export function loadRangeUnit(): ImperialRangeUnit {
  try {
    const requested = new URLSearchParams(window.location.search).get('range')
    if (requested === 'feet' || requested === 'yards') return requested
    return localStorage.getItem(RANGE_UNITS_STORAGE_KEY) === 'feet' ? 'feet' : 'yards'
  } catch {
    return 'yards'
  }
}

export function saveRangeUnit(unit: ImperialRangeUnit) {
  try {
    localStorage.setItem(RANGE_UNITS_STORAGE_KEY, unit)
  } catch {
    // Range display preference can safely fall back to yards.
  }
}

export function loadCalculationQuality(): CalculationQuality {
  try {
    const value = localStorage.getItem(CALCULATION_QUALITY_STORAGE_KEY)
    return value === 'fast' || value === 'maximum' ? value : 'detailed'
  } catch {
    return 'detailed'
  }
}

export function saveCalculationQuality(quality: CalculationQuality) {
  try {
    localStorage.setItem(CALCULATION_QUALITY_STORAGE_KEY, quality)
  } catch {
    // Calculation quality can safely fall back to the detailed preset.
  }
}

export function loadShotInputMode(): ShotInputMode {
  try {
    return localStorage.getItem(SHOT_INPUT_MODE_STORAGE_KEY) === 'sharedConditions'
      ? 'sharedConditions'
      : 'independent'
  } catch {
    return 'independent'
  }
}

export function saveShotInputMode(mode: ShotInputMode) {
  try {
    localStorage.setItem(SHOT_INPUT_MODE_STORAGE_KEY, mode)
  } catch {
    // Input mode can safely fall back to independent trajectories.
  }
}
