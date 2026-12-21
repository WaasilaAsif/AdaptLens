// AdaptLens demo story, AFTER THE DEMO. Puts AdaptLens back to normal:
// "Suggest changes", feature panel off, and forgets the demo history (keeps your reading needs).
// Same as dashboard → "Reset what AdaptLens learned" plus setting the level back.
(async () => {
  const { userModel: m = {}, settings: s = {} } = await chrome.storage.local.get(['userModel', 'settings']);
  await chrome.storage.local.set({
    userModel: { version: 2, traits: m.traits ?? [], blocked: {}, preferences: {}, options: m.options ?? {} },
    settings: { ...s, automationLevel: 'suggest', debugPanel: false },
  });
  return 'Back to normal: Suggest changes, demo history forgotten.';
})();
