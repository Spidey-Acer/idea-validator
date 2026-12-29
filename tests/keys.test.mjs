import test from 'node:test'
import assert from 'node:assert/strict'
import { loadKey, readLegacyKey, savePreference } from '../lib/key-storage.ts'
import { resolveKey } from '../lib/resolve-key.ts'

function browser() {
  const data = new Map()
  return {
    getItem: name => data.get(name) ?? null,
    setItem: (name, value) => data.set(name, value),
    removeItem: name => data.delete(name),
  }
}

test('temporary by default, saved only by choice, removable', () => {
  const store = browser()
  savePreference(store, 'placeholder', false)
  assert.ok(!loadKey(store).value)
  savePreference(store, 'placeholder', true)
  assert.ok(loadKey(store).value === 'placeholder')
  savePreference(store, '', false)
  assert.ok(!loadKey(store).value)
})

test('legacy storage prompts without filling the field, then clears on either choice', () => {
  for (const use of [true, false]) {
    const store = browser()
    store.setItem('panel:api_key', 'placeholder')
    assert.ok(loadKey(store).legacy && !loadKey(store).value)
    const value = use ? readLegacyKey(store) : ''
    savePreference(store, value, false)
    assert.ok(!loadKey(store).legacy && !loadKey(store).value)
    assert.ok(Boolean(value) === use)
  }
})

test('server fallback needs explicit opt-in, visitor credentials take precedence', () => {
  for (const flag of [undefined, 'false', '1', 'true']) {
    const settings = { PANEL_ALLOW_SERVER_KEY: flag, ANTHROPIC_API_KEY: 'placeholder' }
    assert.ok(Boolean(resolveKey(undefined, null, settings)) === (flag === 'true'))
  }
  const settings = {
    PANEL_ALLOW_SERVER_KEY: 'true',
    get ANTHROPIC_API_KEY() { throw new Error('unexpected fallback') },
  }
  assert.ok(resolveKey('placeholder', null, settings) === 'placeholder')
  assert.ok(resolveKey(undefined, 'Bearer placeholder', settings) === 'placeholder')
})
