import { describe, expect, it } from 'vitest';
import { countSentences, countSyllables, fleschReadingEase, splitWords } from '../../src/content/sensing/page-analysis';

const EASY = 'The cat sat on the mat. It was a warm day. The sun was out. We had fun in the park. Then we went home to eat. '.repeat(3);
const HARD =
  'Notwithstanding considerable methodological heterogeneity, contemporary epidemiological investigations consistently demonstrate statistically significant associations between socioeconomic deprivation and cardiovascular morbidity, particularly among institutionalised populations experiencing intergenerational disadvantage. '.repeat(2);

describe('syllable estimate', () => {
  it.each([
    ['cat', 1],
    ['table', 2],
    ['reading', 2],
    ['beautiful', 3],
    ['make', 1],
    ['education', 4],
  ])('%s has about %i syllables', (word, expected) => {
    expect(Math.abs(countSyllables(word) - expected)).toBeLessThanOrEqual(1);
  });

  it('ignores punctuation and empty input', () => {
    expect(countSyllables('')).toBe(0);
    expect(countSyllables('cat,')).toBe(1);
  });
});

describe('words and sentences', () => {
  it('splits words and counts sentences', () => {
    expect(splitWords("It's a well-known fact, 42 times.")).toEqual(["It's", 'a', 'well-known', 'fact', 'times']);
    expect(countSentences('One. Two! Three? Four')).toBe(4);
    expect(countSentences('')).toBe(1);
  });
});

describe('Flesch Reading Ease', () => {
  it('returns null when there are too few words to judge', () => {
    expect(fleschReadingEase('Short text only.')).toBeNull();
  });

  it('scores simple text as easy and academic text as very difficult', () => {
    const easy = fleschReadingEase(EASY)!;
    const hard = fleschReadingEase(HARD)!;
    expect(easy).toBeGreaterThan(80);
    expect(hard).toBeLessThan(10);
    expect(easy).toBeGreaterThan(hard);
  });

  it('stays fast and finite on very long text', () => {
    const score = fleschReadingEase(EASY.repeat(500));
    expect(Number.isFinite(score)).toBe(true);
  });
});
