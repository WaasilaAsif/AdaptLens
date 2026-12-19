// Low-vision browser zoom in the service worker (M7), with a fake chrome.tabs.
import { beforeEach, describe, expect, it } from 'vitest';
import { releaseOrphanedZoom, setPageZoom } from '../../src/background/zoom';

interface FakeTab {
  zoom: number;
  scope: 'per-origin' | 'per-tab';
}

let tabs: Map<number, FakeTab>;
let session: Record<string, unknown>;

beforeEach(() => {
  tabs = new Map([
    [1, { zoom: 1.1, scope: 'per-origin' }],
    [2, { zoom: 1, scope: 'per-origin' }],
  ]);
  session = {};
  const tab = (id: number) => {
    const found = tabs.get(id);
    if (!found) throw new Error('No tab');
    return found;
  };
  (globalThis as unknown as { chrome: unknown }).chrome = {
    tabs: {
      query: async () => [...tabs.keys()].map((id) => ({ id })),
      getZoom: async (id: number) => tab(id).zoom,
      setZoom: async (id: number, factor: number) => {
        tab(id).zoom = factor === 0 ? 1 : factor; // 0 = Chrome's default (100 % here)
      },
      getZoomSettings: async (id: number) => ({ scope: tab(id).scope }),
      setZoomSettings: async (id: number, settings: { scope: FakeTab['scope'] }) => {
        tab(id).scope = settings.scope;
      },
    },
    storage: {
      session: {
        get: async (key: string | null) => (key === null ? { ...session } : key in session ? { [key]: session[key] } : {}),
        set: async (items: Record<string, unknown>) => Object.assign(session, items),
        remove: async (key: string) => void delete session[key],
      },
    },
  };
});

describe('low-vision browser zoom', () => {
  it('magnifies one tab and gives back exactly the zoom it had', async () => {
    expect(await setPageZoom(1, 200)).toBe(true);
    expect(tabs.get(1)).toEqual({ zoom: 2, scope: 'per-tab' });
    expect(tabs.get(2)).toEqual({ zoom: 1, scope: 'per-origin' }); // other tabs untouched

    await setPageZoom(1, 150); // a new magnification keeps the original "before" value
    await setPageZoom(1, null);
    expect(tabs.get(1)).toEqual({ zoom: 1.1, scope: 'per-origin' });
    expect(session).toEqual({});
  });

  it('reports failure (so the page uses CSS zoom) when Chrome refuses', async () => {
    expect(await setPageZoom(99, 150)).toBe(false);
    expect(await setPageZoom(undefined, 150)).toBe(false);
  });

  it('on start-up releases per-tab zoom left by an earlier copy, but not its own', async () => {
    await setPageZoom(1, 200); // recorded: ours, still wanted
    tabs.set(2, { zoom: 1.5, scope: 'per-tab' }); // no record: left by a copy before a reload
    await releaseOrphanedZoom();
    expect(tabs.get(1)).toEqual({ zoom: 2, scope: 'per-tab' });
    expect(tabs.get(2)).toEqual({ zoom: 1, scope: 'per-origin' });
  });
});
