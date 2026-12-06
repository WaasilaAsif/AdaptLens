// Service worker: routes messages and owns things only the extension context can do
// (badge, opening extension pages). MV3 may stop it at any time, so it keeps no
// state in variables: anything that must survive goes to chrome.storage.
import { isMessage, type Message, type ResponseFor } from '../shared/messages';

const ONBOARDING_PATH = 'src/onboarding/index.html';

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === chrome.runtime.OnInstalledReason.INSTALL) {
    void chrome.tabs.create({ url: chrome.runtime.getURL(ONBOARDING_PATH) });
  }
});

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  if (!isMessage(message)) return false;
  handleMessage(message, sender)
    .then(sendResponse)
    .catch((error: unknown) => console.error('AdaptLens: message failed', message.type, error));
  // Returning true keeps the channel open for the asynchronous reply.
  return true;
});

async function handleMessage(
  message: Message,
  sender: chrome.runtime.MessageSender,
): Promise<ResponseFor[Message['type']]> {
  switch (message.type) {
    case 'PING':
      return { ok: true, from: 'service-worker' };
    case 'CONTENT_READY':
      // Fresh page: no adaptations are active yet.
      await setBadge(sender.tab?.id, 0);
      return { ok: true };
    case 'SET_BADGE':
      await setBadge(sender.tab?.id, message.count);
      return { ok: true };
  }
}

/** Shows the number of active adaptations on the toolbar icon for one tab. */
async function setBadge(tabId: number | undefined, count: number): Promise<void> {
  if (tabId === undefined) return;
  await chrome.action.setBadgeText({ tabId, text: count > 0 ? String(count) : '' });
  await chrome.action.setBadgeBackgroundColor({ tabId, color: '#1a4fa0' });
}
