// Service worker: routes messages and owns things only the extension context can do
// (badge, opening extension pages). MV3 may stop it at any time, so it keeps no
// state in variables: anything that must survive goes to chrome.storage.
import { badgeLook, type BadgeState } from '../shared/badge';
import { forgetZoom, releaseOrphanedZoom, setPageZoom } from './zoom';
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
      await setBadge(sender.tab?.id, { count: 0, byAdaptLens: 0, paused: false });
      return { ok: true };
    case 'SET_BADGE':
      await setBadge(sender.tab?.id, { count: message.count, byAdaptLens: message.byAdaptLens, paused: message.paused });
      return { ok: true };
    case 'SET_PAGE_ZOOM':
      return { ok: await setPageZoom(sender.tab?.id, message.percent) };
  }
}

void releaseOrphanedZoom();
chrome.tabs.onRemoved.addListener((tabId) => void forgetZoom(tabId));

/** Shows this tab's state on the toolbar icon: count, who changed it, or paused. */
async function setBadge(tabId: number | undefined, state: BadgeState): Promise<void> {
  if (tabId === undefined) return;
  const look = badgeLook(state);
  await chrome.action.setBadgeText({ tabId, text: look.text });
  await chrome.action.setBadgeBackgroundColor({ tabId, color: look.color });
  await chrome.action.setBadgeTextColor({ tabId, color: '#ffffff' });
  await chrome.action.setTitle({ tabId, title: look.title });
}
