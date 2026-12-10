// What the toolbar badge shows for one tab (M6). Pure, so it is unit-tested;
// the service worker applies it (content scripts cannot call chrome.action).

export interface BadgeState {
  /** Adaptations on in this tab. */
  count: number;
  /** Of those, how many AdaptLens switched on itself for this tab only. */
  byAdaptLens: number;
  /** The user paused AdaptLens on this site. */
  paused: boolean;
}

export interface BadgeLook {
  text: string;
  /** Background colour (text is white; both colours pass 4.5:1 contrast with it). */
  color: string;
  /** Toolbar tooltip, read by screen readers on the button. */
  title: string;
}

/** Blue: your own adaptations. Purple: AdaptLens changed something itself. Grey: paused. */
export const BADGE_COLORS = { user: '#1a4fa0', adaptlens: '#6a2c91', paused: '#555555' } as const;

const plural = (n: number) => (n === 1 ? 'adaptation' : 'adaptations');

export function badgeLook(state: BadgeState): BadgeLook {
  if (state.paused) return { text: 'II', color: BADGE_COLORS.paused, title: 'AdaptLens: paused on this site' };
  if (state.count === 0) return { text: '', color: BADGE_COLORS.user, title: 'AdaptLens: nothing changed on this page' };
  const byUs = state.byAdaptLens > 0 ? ` (${state.byAdaptLens} by AdaptLens on this tab)` : '';
  return {
    text: String(state.count),
    color: state.byAdaptLens > 0 ? BADGE_COLORS.adaptlens : BADGE_COLORS.user,
    title: `AdaptLens: ${state.count} ${plural(state.count)} on${byUs}`,
  };
}
