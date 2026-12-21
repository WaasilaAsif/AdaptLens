// AdaptLens demo story, ACT 2 ("a week later"). Paste into the same service worker console
// just before scene 7, press Enter, then reload the dense article (F5).
//
// The reader's history now says: nothing just because a page looks hard any more, but when this
// reader REALLY struggles (scrolling back to re-read), they always keep dyslexia-friendly text.
// It also sets the level to "Make changes for me", so AdaptLens may act by itself.
(async () => {
  const keep = { kept: 30, undone: 0 };
  const no = { kept: 0, undone: 30 };
  const ids = ['reading-profile', 'focus-mode', 'reading-ruler', 'low-vision', 'migraine', 'reader-view'];
  const only = (favourite) => Object.fromEntries(ids.map((id) => [id, id === favourite ? keep : no]));
  const CATEGORIES = ['news', 'docs', 'forum', 'other']; // the same history on every kind of site, real sites included
  const everywhere = (maybe, struggling) =>
    Object.fromEntries(CATEGORIES.flatMap((c) => [[`${c}/maybe`, only(maybe)], [`${c}/struggling`, only(struggling)]]));
  const { userModel: m = {}, settings: s = {} } = await chrome.storage.local.get(['userModel', 'settings']);
  await chrome.storage.local.set({
    userModel: { ...m, version: 2, traits: m.traits ?? [], blocked: {}, preferences: everywhere(null, 'reading-profile') },
    settings: { ...s, automationLevel: 'automatic', debugPanel: true },
  });
  return 'Act 2 ready: "Make changes for me" is on. Reload (F5) the dense article.';
})();
