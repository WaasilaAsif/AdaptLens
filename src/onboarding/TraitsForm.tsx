import { useEffect, useState } from 'react';
import { getUserModel, onUserModelChanged, setTraits } from '../shared/storage';
import { TRAITS, type Trait } from '../shared/types';

// Optional stated needs (M4). Used in onboarding and on the dashboard. The
// answers only set AdaptLens's starting guesses (src/intelligence/rules.ts);
// they stay on this device and can be changed or cleared at any time.

export const TRAIT_TEXT: Record<Trait, { label: string; hint: string }> = {
  'reading-difficulty': {
    label: 'Reading takes me extra effort',
    hint: 'For example dyslexia, or losing my place in long lines.',
  },
  attention: {
    label: 'I get distracted easily while reading',
    hint: 'For example ADHD, or busy pages with ads and pop-ups.',
  },
  'low-vision': {
    label: 'I find small or low-contrast text hard to see',
    hint: 'For example low vision, or needing to zoom in a lot.',
  },
  'light-sensitivity': {
    label: 'Bright screens or moving content bother me',
    hint: 'For example migraines, or sensitivity to light and motion.',
  },
};

export function TraitsForm({ headingLevel = 2 }: { headingLevel?: 2 | 3 }) {
  const [traits, setLocal] = useState<Trait[] | null>(null);
  const Heading = headingLevel === 2 ? 'h2' : 'h3';

  useEffect(() => {
    void getUserModel().then((model) => setLocal(model.traits));
    return onUserModelChanged((model) => setLocal(model.traits));
  }, []);

  if (traits === null) return <p>Loading…</p>;

  const toggle = (trait: Trait, on: boolean) => {
    const next = on ? [...traits, trait] : traits.filter((t) => t !== trait);
    setLocal(next); // shown at once; storage confirms a moment later
    void setTraits(next);
  };

  return (
    <fieldset className="traits" data-testid="traits-form">
      <legend>
        <Heading>What helps you read? (optional)</Heading>
      </legend>
      <p className="muted">
        Tick any that fit, or none. This only sets AdaptLens's first guesses about which adaptations may help you; it
        learns from what you keep or undo. Your answers stay on this device, and you can change or clear them on the
        dashboard at any time.
      </p>
      {TRAITS.map((trait) => (
        <label key={trait} className="trait">
          <input
            type="checkbox"
            data-testid={`trait-${trait}`}
            checked={traits.includes(trait)}
            onChange={(event) => toggle(trait, event.target.checked)}
          />
          <span>
            {TRAIT_TEXT[trait].label}
            <span className="muted hint"> {TRAIT_TEXT[trait].hint}</span>
          </span>
        </label>
      ))}
      {traits.length > 0 && (
        <button
          type="button"
          className="secondary"
          data-testid="clear-traits"
          onClick={() => {
            setLocal([]);
            void setTraits([]);
          }}
        >
          Clear my answers
        </button>
      )}
    </fieldset>
  );
}
