// Applies the chosen theme and colour mode to an extension page (popup,
// dashboard, onboarding): data-theme and data-mode on <html> pick the token
// set in page.css. Follows changes made on another page at once.
import { getSettings, onSettingsChanged } from './storage';
import type { ColourMode, ThemeId } from './theme';

export function setPageThemeAttributes(theme: ThemeId, mode: ColourMode): void {
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.mode = mode;
}

export function applyPageTheme(): void {
  getSettings()
    .then((settings) => setPageThemeAttributes(settings.theme, settings.colourMode))
    .catch(() => undefined); // the default (Ink & Teal, light) stays
  onSettingsChanged((settings) => setPageThemeAttributes(settings.theme, settings.colourMode));
}
