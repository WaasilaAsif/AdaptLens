// Tells the service worker what the toolbar badge should show for this tab
// (content scripts cannot call chrome.action). See src/shared/badge.ts.
import { sendToBackground } from '../../shared/messages';
import type { BadgeState } from '../../shared/badge';

export function reportBadge(state: BadgeState): void {
  sendToBackground({ type: 'SET_BADGE', ...state }).catch(() => {
    // The service worker may be restarting; the badge catches up on the next change.
  });
}
