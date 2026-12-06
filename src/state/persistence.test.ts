import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { loadGraphViewPreferences, loadShots, saveGraphViewPreferences, saveShots } from './persistence'
import { parseShotFile, serializeShotFile } from './shotFiles'
import { defaultShots, reorderShot } from './shots'

beforeEach(() => {
  const storage = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  })
})

afterEach(() => vi.unstubAllGlobals())

it('preserves custom colors and trajectory order across storage and JSON round trips', () => {
  const shots = structuredClone(defaultShots)
  shots[0].color = '#123abc'
  const reordered = reorderShot(shots, shots[0].id, shots[shots.length - 1].id, 'after')

  expect(reordered.map((shot) => shot.id)).toEqual([...shots.slice(1).map((shot) => shot.id), shots[0].id])
  expect(shots[0].id).toBe(defaultShots[0].id)
  saveShots(reordered)

  expect(loadShots()).toEqual(reordered)
  expect(parseShotFile(serializeShotFile(reordered))).toEqual(reordered)
  expect(reorderShot(reordered, shots[0].id, reordered[0].id, 'before')).toEqual(shots)
})

it('preserves graph visibility and the order of both shown and hidden views', () => {
  const preferences: Parameters<typeof saveGraphViewPreferences>[0] = {
    order: ['bullseye', 'velocityFps', 'energyFtLb', 'pathInches', 'windageInches'],
    visible: ['bullseye', 'pathInches'],
  }
  saveGraphViewPreferences(preferences)

  expect(loadGraphViewPreferences()).toEqual(preferences)
})

it('repairs a stale graph order while retaining a single saved visible view', () => {
  localStorage.setItem('trajectory-lab:graph-views:v1', JSON.stringify({
    order: ['bullseye', 'removedView', 'bullseye'],
    visible: ['removedView', 'velocityFps'],
  }))

  expect(loadGraphViewPreferences()).toEqual({
    order: ['bullseye', 'pathInches', 'windageInches', 'velocityFps', 'energyFtLb'],
    visible: ['velocityFps'],
  })
})

it.each([null, '{', '{"visible":[]}'])('uses graph defaults for missing or invalid preferences (%s)', (stored) => {
  if (stored !== null) localStorage.setItem('trajectory-lab:graph-views:v1', stored)

  expect(loadGraphViewPreferences()).toEqual({
    order: ['pathInches', 'windageInches', 'velocityFps', 'energyFtLb', 'bullseye'],
    visible: ['pathInches', 'windageInches', 'bullseye'],
  })
})
