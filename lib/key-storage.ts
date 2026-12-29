const LEGACY = 'panel:api_key'
const SAVED = 'panel:api_key:opted-in'

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export function loadKey(store: Store) {
  if (store.getItem(LEGACY)) return { legacy: true, value: '' }
  return { legacy: false, value: store.getItem(SAVED) ?? '' }
}

export function savePreference(store: Store, value: string, remember: boolean) {
  if (remember && value.trim()) store.setItem(SAVED, value.trim())
  else store.removeItem(SAVED)
  store.removeItem(LEGACY)
}

export function readLegacyKey(store: Store) {
  return store.getItem(LEGACY) ?? ''
}
