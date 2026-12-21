// AdaptLens demo story, ACT 3 ("a different reader"). Paste into the same service worker console
// after act 2, press Enter, then reload the dense article (F5).
//
// Same page, same struggle, a different person: Ali has low vision, and when Ali struggles,
// Ali always keeps high-contrast mode (white on black, 150 % zoom). AdaptLens stays on
// "Make changes for me", so it switches that on by itself.
//
// Want a different automatic change? Replace 'low-vision' below with 'migraine',
// 'focus-mode', 'reading-ruler' or 'reading-profile' (not 'reader-view': AdaptLens never
// applies that by itself). The rehearsal only checks 'low-vision'.
(async () => {
  const FAVOURITE = 'low-vision';
  const keep = { kept: 30, undone: 0 };
  const no = { kept: 0, undone: 30 };
  const ids = ['reading-profile', 'focus-mode', 'reading-ruler', 'low-vision', 'migraine', 'reader-view'];
  const only = (favourite) => Object.fromEntries(ids.map((id) => [id, id === favourite ? keep : no]));
  const CATEGORIES = ['news', 'docs', 'forum', 'other']; // the same history on every kind of site, real sites included
  const everywhere = (maybe, struggling) =>
    Object.fromEntries(CATEGORIES.flatMap((c) => [[`${c}/maybe`, only(maybe)], [`${c}/struggling`, only(struggling)]]));
  const { userModel: m = {}, settings: s = {} } = await chrome.storage.local.get(['userModel', 'settings']);
  await chrome.storage.local.set({
    userModel: {
      ...m,
      version: 2,
      traits: m.traits ?? [],
      blocked: {},
      preferences: everywhere(null, FAVOURITE),
      options: { ...(m.options ?? {}), 'low-vision': { theme: 'dark', zoomPercent: 150 } },
    },
    settings: { ...s, automationLevel: 'automatic', debugPanel: true },
  });
  await chrome.storage.local.remove('adaptations');
  return `Act 3 ready: Ali's history (${FAVOURITE}), "Make changes for me" is on. Reload (F5) the dense article.`;
})();
