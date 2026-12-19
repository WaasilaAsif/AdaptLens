// Service worker: routes messages and owns things only the extension context can do
// (badge, opening extension pages). MV3 may stop it at any time, so it keeps no
// state in variables: anything that must survive goes to chrome.storage.
import { BADGE_TEXT_COLOUR, badgeLook, type BadgeState } from '../shared/badge';
import { getSettings } from '../shared/storage';
import { forgetZoom, releaseOrphanedZoom, setPageZoom } from './zoom';
import { isMessage, type Message, type ResponseFor } from '../shared/messages';
import { aiStatus, defineWord, EXPLAIN_PORT, isExplainRequest, streamAnswer, warmUp } from './explain';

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
    case 'DEFINE_WORD':
      return { definition: await defineWord(message.text) };
    case 'AI_STATUS':
      return { status: await aiStatus() };
    case 'AI_WARM_UP':
      return { ok: await warmUp() };
  }
}

// Explain card (feature B): one port per answer; the page disconnects it to cancel.
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== EXPLAIN_PORT) return;
  port.onMessage.addListener((request: unknown) => {
    if (isExplainRequest(request)) void streamAnswer(port, request);
  });
});

// "Explain the selection" from chrome://extensions/shortcuts (Alt+Shift+E by default).
chrome.commands?.onCommand.addListener((command, tab) => {
  if (tab?.id === undefined) return;
  if (command === 'explain-selection') chrome.tabs.sendMessage(tab.id, { type: 'EXPLAIN_SELECTION' }).catch(() => undefined);
  if (command === 'open-command-box') chrome.tabs.sendMessage(tab.id, { type: 'OPEN_COMMAND_BOX' }).catch(() => undefined);
});

void releaseOrphanedZoom();
chrome.tabs.onRemoved.addListener((tabId) => void forgetZoom(tabId));

/** Shows this tab's state on the toolbar icon: count, who changed it, or paused. */
async function setBadge(tabId: number | undefined, state: BadgeState): Promise<void> {
  if (tabId === undefined) return;
  const look = badgeLook(state, (await getSettings()).theme);
  await chrome.action.setBadgeText({ tabId, text: look.text });
  await chrome.action.setBadgeBackgroundColor({ tabId, color: look.color });
  await chrome.action.setBadgeTextColor({ tabId, color: BADGE_TEXT_COLOUR });
  await chrome.action.setTitle({ tabId, title: look.title });
}
