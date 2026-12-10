import { useEffect, useState } from 'react';
import { updateSettings } from '../shared/storage';
import type { AutomationLevel } from '../shared/types';

// The automation level: used in the popup, onboarding and the dashboard.

export const LEVELS: { value: AutomationLevel; label: string; hint: string }[] = [
  { value: 'manual', label: 'Only when I ask', hint: 'AdaptLens never suggests or changes anything by itself.' },
  { value: 'suggest', label: 'Suggest changes', hint: 'It offers an adaptation when reading looks hard; you decide.' },
  { value: 'automatic', label: 'Make changes for me', hint: 'When it is confident, it adapts the page itself and tells you why, with Undo.' },
];

/** The user's cap on AdaptLens's initiative (M5). Applies to every tab at once. */
export function AutomationControl({ level: saved }: { level: AutomationLevel }) {
  const [level, setLevel] = useState(saved);
  useEffect(() => setLevel(saved), [saved]);
  return (
    <fieldset className="automation" data-testid="automation-level">
      <legend>When reading gets hard, AdaptLens should:</legend>
      {LEVELS.map((option) => (
        <label key={option.value}>
          <input
            type="radio"
            name="automation"
            value={option.value}
            data-testid={`automation-${option.value}`}
            checked={level === option.value}
            onChange={() => {
              setLevel(option.value);
              void updateSettings({ automationLevel: option.value });
            }}
          />
          <span>
            {option.label}
            <span className="muted hint"> {option.hint}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

