// Minimal in-memory stand-in for chrome.storage.local, enough for the storage helpers.
// Unit tests run in Node, where the real `chrome` global does not exist.
type Listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => void;

export function installFakeChrome(): { data: Record<string, unknown> } {
  const data: Record<string, unknown> = {};
  const listeners = new Set<Listener>();

  const notify = (changes: Record<string, chrome.storage.StorageChange>) => {
    for (const listener of listeners) listener(changes, 'local');
  };

  const local = {
    async get(key: string) {
      return key in data ? { [key]: structuredClone(data[key]) } : {};
    },
    async set(items: Record<string, unknown>) {
      const changes: Record<string, chrome.storage.StorageChange> = {};
      for (const [key, value] of Object.entries(items)) {
        changes[key] = { oldValue: data[key], newValue: structuredClone(value) };
        data[key] = structuredClone(value);
      }
      notify(changes);
    },
    async remove(key: string) {
      const changes = { [key]: { oldValue: data[key] } };
      delete data[key];
      notify(changes);
    },
    async clear() {
      for (const key of Object.keys(data)) delete data[key];
    },
  };

  (globalThis as unknown as { chrome: unknown }).chrome = {
    storage: {
      local,
      onChanged: {
        addListener: (listener: Listener) => listeners.add(listener),
        removeListener: (listener: Listener) => listeners.delete(listener),
      },
    },
  };
  return { data };
}
