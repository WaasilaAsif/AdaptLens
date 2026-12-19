// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
  chunkSpan,
  collectText,
  rangeForSpan,
  sentencesFromRange,
  splitSentences,
  MAX_CHUNK,
} from '../../src/features/read-aloud/sentences';
import { groupVoices, localVoices, pickVoice, shortVoiceName, type VoiceLike } from '../../src/features/read-aloud/voices';
import { DEFAULT_READ_ALOUD, pitchLabel, sanitiseReadAloud } from '../../src/features/read-aloud/settings';
import { ReadAloudPlayer, type UtteranceLike } from '../../src/features/read-aloud/player';

const texts = (text: string) => splitSentences(text, 'en').map((s) => text.slice(s.start, s.end));

describe('sentence splitting', () => {
  it('splits on sentence ends and trims spaces', () => {
    expect(texts('  First one.  Second one!   Third?  ')).toEqual(['First one.', 'Second one!', 'Third?']);
  });

  it('keeps titles like "Dr." and "e.g." inside the sentence', () => {
    expect(texts('Dr. Smith came. Use tools, e.g. a hammer. Done.')).toEqual([
      'Dr. Smith came.',
      'Use tools, e.g. a hammer.',
      'Done.',
    ]);
  });

  it('treats a line break as the end of a sentence (headings, list items)', () => {
    expect(texts('A heading\nThe paragraph starts here.')).toEqual(['A heading', 'The paragraph starts here.']);
  });

  it('skips pieces with nothing to say', () => {
    expect(texts('Hello. … — ! World.')).toEqual(['Hello.', 'World.']);
  });

  it('cuts very long sentences at a clause or space, never mid-word', () => {
    const long = `${'word '.repeat(30)}and then, ${'more '.repeat(40)}end.`;
    const chunks = chunkSpan(long, { start: 0, end: long.length });
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      const piece = long.slice(chunk.start, chunk.end);
      expect(piece.length).toBeLessThanOrEqual(MAX_CHUNK);
      expect(piece).toMatch(/^\S.*\S$/);
    }
    // Nothing lost: the chunks together hold every word.
    const words = chunks.map((c) => long.slice(c.start, c.end)).join(' ').split(/\s+/);
    expect(words).toEqual(long.trim().split(/\s+/));
  });
});

describe('selection to sentences and ranges', () => {
  function page(html: string): HTMLElement {
    document.body.innerHTML = html;
    return document.body;
  }

  it('maps every sentence back to the exact page text without changing the page', () => {
    const body = page('<p>One <b>bold</b> sentence. Two here.</p><h2>Heading</h2><p>Last one.</p>');
    const before = body.innerHTML;
    const range = document.createRange();
    range.selectNodeContents(body);
    const sentences = sentencesFromRange(range, 'en');
    expect(sentences.map((s) => s.text)).toEqual(['One bold sentence.', 'Two here.', 'Heading', 'Last one.']);
    expect(sentences.map((s) => s.range?.toString())).toEqual(['One bold sentence.', 'Two here.', 'Heading', 'Last one.']);
    expect(body.innerHTML).toBe(before);
  });

  it('starts and ends inside text nodes as the selection does', () => {
    page('<p>Alpha beta. Gamma delta.</p>');
    const text = document.querySelector('p')!.firstChild as Text;
    const range = document.createRange();
    range.setStart(text, 6); // "beta. Gamma de"
    range.setEnd(text, 20);
    const sentences = sentencesFromRange(range, 'en');
    expect(sentences.map((s) => s.range?.toString())).toEqual(['beta.', 'Gamma de']);
  });

  it('does not read scripts, styles or hidden text', () => {
    page('<p>Seen.<script>var x = 1;</script><style>p{}</style><span aria-hidden="true">Hidden.</span></p>');
    const range = document.createRange();
    range.selectNodeContents(document.body);
    expect(collectText(range).text).toBe('Seen.');
  });

  it('returns null for a span outside the collected text', () => {
    page('<p>Short.</p>');
    const range = document.createRange();
    range.selectNodeContents(document.body);
    expect(rangeForSpan(collectText(range), { start: 50, end: 60 })).toBeNull();
  });
});

describe('voices', () => {
  const voice = (name: string, lang: string, localService: boolean, isDefault = false): VoiceLike => ({
    voiceURI: name,
    name,
    lang,
    localService,
    default: isDefault,
  });
  const online = voice('Google UK English Female', 'en-GB', false, true);
  const zira = voice('Microsoft Zira', 'en-US', true);
  const hazel = voice('Microsoft Hazel', 'en-GB', true);
  const hortense = voice('Microsoft Hortense', 'fr-FR', true, true);

  it('offers on-device voices only (online voices would send the text away)', () => {
    expect(localVoices([online, zira, hortense, hazel]).map((v) => v.name)).toEqual([
      'Microsoft Hazel',
      'Microsoft Zira',
      'Microsoft Hortense',
    ]);
  });

  it('never picks an online voice, even the default, and says when there is none', () => {
    expect(pickVoice([online], null, 'en')).toBeNull();
    expect(pickVoice([online, zira], null, 'en-GB')).toBe(zira);
  });

  it('groups on-device voices by language and accent, page language first', () => {
    const groups = groupVoices([online, hortense, zira, hazel], 'fr');
    expect(groups.map((g) => [g.label, g.voices.map((v) => v.name)])).toEqual([
      ['French (France)', ['Microsoft Hortense']],
      ['English (United Kingdom)', ['Microsoft Hazel']],
      ['English (United States)', ['Microsoft Zira']],
    ]);
  });

  it('drops the language part Windows adds to voice names', () => {
    expect(shortVoiceName('Microsoft Hazel - English (United Kingdom)')).toBe('Microsoft Hazel');
    expect(shortVoiceName('Microsoft Zira Desktop')).toBe('Microsoft Zira Desktop');
  });

  it('prefers the saved voice, then one that speaks the page language', () => {
    const all = [online, zira, hazel, hortense];
    expect(pickVoice(all, 'Microsoft Zira', 'fr')).toBe(zira);
    expect(pickVoice(all, 'gone voice', 'en-GB')).toBe(hazel);
    expect(pickVoice(all, null, 'en-us')).toBe(zira);
    expect(pickVoice(all, null, 'fr-CA')).toBe(hortense);
    // No voice for the page language: the system default.
    expect(pickVoice(all, null, 'de')).toBe(hortense);
  });
});

describe('read-aloud settings', () => {
  it('accepts known values and repairs anything else', () => {
    expect(sanitiseReadAloud({ rate: 1.5, pitch: 0.75, voiceURI: 'Microsoft Zira' })).toEqual({
      rate: 1.5,
      pitch: 0.75,
      voiceURI: 'Microsoft Zira',
    });
    // Saved before pitch existed: pitch is filled in.
    expect(sanitiseReadAloud({ rate: 1.25, voiceURI: 'x' })).toEqual({ rate: 1.25, pitch: 1, voiceURI: 'x' });
    expect(sanitiseReadAloud({ rate: 7, pitch: 9, voiceURI: 3 })).toEqual(DEFAULT_READ_ALOUD);
    expect(sanitiseReadAloud({ rate: Number.NaN, voiceURI: '' })).toEqual(DEFAULT_READ_ALOUD);
    expect(sanitiseReadAloud(null)).toEqual(DEFAULT_READ_ALOUD);
    expect(sanitiseReadAloud('x'.repeat(10))).toEqual(DEFAULT_READ_ALOUD);
  });

  it('describes pitch in plain words', () => {
    expect(pitchLabel(1)).toBe('Normal');
    expect(pitchLabel(0.75)).toBe('Lower (−25 %)');
    expect(pitchLabel(1.5)).toBe('Higher (+50 %)');
  });
});

describe('player', () => {
  function setup(sentences: string[]) {
    const spoken: UtteranceLike[] = [];
    const synth = { speak: vi.fn((u: UtteranceLike) => spoken.push(u)), cancel: vi.fn() };
    const events = { onSentence: vi.fn(), onState: vi.fn(), onError: vi.fn() };
    const player = new ReadAloudPlayer(sentences, {
      synth,
      makeUtterance: (text) => ({ text, rate: 1, pitch: 1, lang: '', voice: null, onend: null, onerror: null }),
      events,
      rate: 1.25,
      pitch: 0.75,
      voice: null,
      lang: 'en',
      defer: (run) => run(),
    });
    const finish = (index: number) => spoken[index]!.onend!(new Event('end'));
    return { player, spoken, synth, events, finish };
  }

  it('reads each sentence in order, then stops', () => {
    const { player, spoken, events, finish } = setup(['A.', 'B.']);
    player.play();
    expect(spoken.map((u) => u.text)).toEqual(['A.']);
    expect(spoken[0]!.rate).toBe(1.25);
    finish(0);
    expect(spoken.map((u) => u.text)).toEqual(['A.', 'B.']);
    finish(1);
    expect(player.currentState).toBe('stopped');
    expect(events.onSentence.mock.calls).toEqual([[0, 2], [1, 2]]);
    expect(events.onState.mock.calls.map((c) => c[0])).toEqual(['playing', 'stopped']);
  });

  it('pause re-reads the current sentence on resume, and ignores the cancelled utterance', () => {
    const { player, spoken, finish } = setup(['A.', 'B.', 'C.']);
    player.play();
    finish(0);
    player.pause();
    finish(1); // Chrome fires end/error for the cancelled utterance: must not move on.
    expect(player.currentIndex).toBe(1);
    player.play();
    expect(spoken.map((u) => u.text)).toEqual(['A.', 'B.', 'B.']);
  });

  it('applies a new speed or pitch at once by restarting the sentence', () => {
    const { player, spoken } = setup(['A.', 'B.']);
    player.play();
    player.setRate(2);
    player.setPitch(1.5);
    expect(spoken.map((u) => [u.text, u.rate, u.pitch])).toEqual([['A.', 1.25, 0.75], ['A.', 2, 0.75], ['A.', 2, 1.5]]);
  });

  it('skips back and forward within bounds', () => {
    const { player, spoken } = setup(['A.', 'B.', 'C.']);
    player.play();
    player.skip(1);
    player.skip(5);
    player.skip(-10);
    expect(spoken.map((u) => u.text)).toEqual(['A.', 'B.', 'C.', 'A.']);
  });

  it('stops and reports real speech errors, but not interruptions', () => {
    const { player, spoken, events } = setup(['A.', 'B.']);
    player.play();
    spoken[0]!.onerror!({ error: 'interrupted' } as SpeechSynthesisErrorEvent);
    expect(player.currentState).toBe('playing');
    spoken[0]!.onerror!({ error: 'synthesis-failed' } as SpeechSynthesisErrorEvent);
    expect(player.currentState).toBe('stopped');
    expect(events.onError).toHaveBeenCalledWith('synthesis-failed');
  });

  it('does not speak after stop, even if a deferred start was pending', () => {
    const pending: (() => void)[] = [];
    const synth = { speak: vi.fn(), cancel: vi.fn() };
    const player = new ReadAloudPlayer(['A.'], {
      synth,
      makeUtterance: (text) => ({ text, rate: 1, pitch: 1, lang: '', voice: null, onend: null, onerror: null }),
      events: { onSentence: vi.fn(), onState: vi.fn(), onError: vi.fn() },
      rate: 1,
      pitch: 1,
      voice: null,
      lang: 'en',
      defer: (run) => pending.push(run),
    });
    player.play();
    player.stop();
    pending.forEach((run) => run());
    expect(synth.speak).not.toHaveBeenCalled();
  });
});
