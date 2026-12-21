// AdaptLens demo story, ACT 1. Paste into the service worker console before the talk:
// chrome://extensions → AdaptLens → "service worker" → Console → paste → Enter.
//
// It gives AdaptLens the history of a reader who, on pages like the samples:
//   - keeps READER VIEW when a page looks hard   → the dense article gets a reader view suggestion,
//   - keeps DYSLEXIA-FRIENDLY TEXT when really struggling (used in act 2),
//   - keeps FOCUS MODE when they say "too cluttered".
//   - keeps the READING RULER when they say "I keep losing my place".
// Only stored data changes. The extension's code, and how it normally learns, stay exactly as they are:
// this only fast-forwards the learning that would otherwise take weeks of use.
(async () => {
  const keep = { kept: 30, undone: 0 };
  const no = { kept: 0, undone: 30 };
  const ids = ['reading-profile', 'focus-mode', 'reading-ruler', 'low-vision', 'migraine', 'reader-view'];
  const only = (favourite) => Object.fromEntries(ids.map((id) => [id, id === favourite ? keep : no]));
  const { userModel: m = {}, settings: s = {} } = await chrome.storage.local.get(['userModel', 'settings']);
  await chrome.storage.local.set({
    userModel: {
      version: 2,
      traits: m.traits ?? [],
      blocked: {},
      preferences: { 'other/maybe': only('reader-view'), 'other/struggling': only('reading-profile') },
      options: {
        ...(m.options ?? {}),
        'reading-profile': { font: 'opendyslexic', letterSpacingEm: 0.06, wordSpacingEm: 0.2, lineHeight: 2, maxLineCh: 60, softContrast: true },
      },
      ...(m.explainDepth ? { explainDepth: m.explainDepth } : {}),
      intentPrefs: {
        declutter: { 'focus-mode': keep, 'reader-view': no },
        focus: { 'reading-ruler': keep, 'focus-mode': no },
      },
    },
    settings: { ...s, automationLevel: 'suggest', debugPanel: true, pausedSites: [] },
  });
  await chrome.storage.local.remove('adaptations');
  return 'Act 1 ready. Reload (F5) the sample pages.';
})();
