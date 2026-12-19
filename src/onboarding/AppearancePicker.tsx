import { useEffect, useState } from 'react';
import { updateSettings } from '../shared/storage';
import { setPageThemeAttributes } from '../shared/page-theme';
import {
  COLOUR_MODES,
  deriveTokens,
  effectiveShade,
  MODE_NAMES,
  THEME_IDS,
  THEME_NAMES,
  type ColourMode,
  type ThemeId,
} from '../shared/theme';

// AdaptLens's own look: the theme and light / dark / match system. Used in
// onboarding (a small picker) and the dashboard (Appearance). Applies at once
// on this page and, through the stored setting, on every other AdaptLens page
// and card.

const THEME_HINT: Record<ThemeId, string> = {
  'ink-teal': 'Warm paper, dark ink, teal.',
  'reading-room': 'Soft paper, green like a library lamp.',
  'ink-blue': 'Cool paper, deep blue, amber marks.',
};

function systemDark(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
}

/** A small card in the theme's own colours: paper, text, the ring and a button in its accent. */
function Swatch({ theme, mode }: { theme: ThemeId; mode: ColourMode }) {
  const t = deriveTokens(theme, effectiveShade(mode, systemDark()));
  return (
    <span className="swatch" aria-hidden="true" style={{ background: t.paper, color: t.ink, borderColor: t.rule }}>
      <span className="swatch-ring" style={{ borderColor: t.lens }} />
      <span className="swatch-text">
        Aa
        <span className="swatch-muted" style={{ color: t.muted }}>
          {' '}
          text
        </span>
      </span>
      <span className="swatch-button" style={{ background: t.lens, color: t.lensOn }}>
        On
      </span>
    </span>
  );
}

export function AppearancePicker({ theme: savedTheme, mode: savedMode, compact = false }: { theme: ThemeId; mode: ColourMode; compact?: boolean }) {
  const [theme, setTheme] = useState(savedTheme);
  const [mode, setMode] = useState(savedMode);
  useEffect(() => setTheme(savedTheme), [savedTheme]);
  useEffect(() => setMode(savedMode), [savedMode]);

  const choose = (nextTheme: ThemeId, nextMode: ColourMode) => {
    setTheme(nextTheme);
    setMode(nextMode);
    setPageThemeAttributes(nextTheme, nextMode); // at once, before storage answers
    void updateSettings({ theme: nextTheme, colourMode: nextMode });
  };

  return (
    <div className={compact ? 'appearance compact' : 'appearance'} data-testid="appearance">
      <fieldset className="themes">
        <legend>Theme</legend>
        {THEME_IDS.map((id) => (
          <label key={id} className="theme-choice">
            <input
              type="radio"
              name="theme"
              value={id}
              data-testid={`theme-${id}`}
              checked={theme === id}
              onChange={() => choose(id, mode)}
            />
            <Swatch theme={id} mode={mode} />
            <span>
              {THEME_NAMES[id]}
              {!compact && <span className="muted hint"> {THEME_HINT[id]}</span>}
            </span>
          </label>
        ))}
      </fieldset>
      <fieldset className="modes">
        <legend>Light or dark</legend>
        {COLOUR_MODES.map((value) => (
          <label key={value}>
            <input
              type="radio"
              name="colour-mode"
              value={value}
              data-testid={`mode-${value}`}
              checked={mode === value}
              onChange={() => choose(theme, value)}
            />
            <span>{MODE_NAMES[value]}</span>
          </label>
        ))}
      </fieldset>
    </div>
  );
}
