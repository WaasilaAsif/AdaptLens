// Turns what the reader selected into sentences that can be spoken and highlighted.
//
// How: the text nodes inside the selection are joined into one flat string, and
// we remember where each node's text starts in it. The string is cut into
// sentences (Intl.Segmenter, which follows the Unicode sentence rules), and each
// sentence's start/end offsets are mapped back to a DOM Range over the original
// text nodes. The page is only read, never changed: the Range is used for the
// highlight and nothing else.

/** A sentence as offsets into the flat text: [start, end). */
export interface TextSpan {
  start: number;
  end: number;
}

/** One text node's share of the flat text. */
export interface TextPiece {
  node: Text;
  /** Where the used part starts inside the node (non-zero for the first node of a selection). */
  nodeOffset: number;
  /** Where it starts in the flat text. */
  flatStart: number;
  length: number;
}

export interface CollectedText {
  text: string;
  pieces: TextPiece[];
}

/**
 * Chrome stops some voices after about 15 seconds of one utterance, and long
 * utterances make pause/resume and speed changes coarse. So very long sentences
 * are cut further at a comma, semicolon or space.
 */
export const MAX_CHUNK = 220;

/** Text in these is never read: it is code, styling or hidden templates. */
const SKIP = 'script, style, noscript, template, textarea, [aria-hidden="true"]';

/** Elements that start a new line of text; a line break is added between them so sentences don't run together. */
const BLOCKS =
  'p, div, li, dt, dd, h1, h2, h3, h4, h5, h6, td, th, caption, blockquote, pre, figcaption, section, article, header, footer, aside, nav, main, tr, table, ul, ol, dl, form, fieldset, details, summary';

function blockOf(node: Text): Element | null {
  return node.parentElement?.closest(BLOCKS) ?? null;
}

/** Collects the selected text nodes and the flat string they make. */
export function collectText(range: Range): CollectedText {
  const pieces: TextPiece[] = [];
  let text = '';
  const root = range.commonAncestorContainer;
  const doc = root.ownerDocument ?? (root as Document);
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let previousBlock: Element | null | undefined;

  // The walker does not visit the root itself, so handle a selection inside a single text node.
  const nodes: Text[] = root.nodeType === Node.TEXT_NODE ? [root as Text] : [];
  for (let next = walker.nextNode(); next !== null; next = walker.nextNode()) nodes.push(next as Text);

  for (const node of nodes) {
    if (!range.intersectsNode(node)) continue;
    if (node.parentElement?.closest(SKIP)) continue;
    const from = node === range.startContainer ? range.startOffset : 0;
    const to = node === range.endContainer ? range.endOffset : node.data.length;
    if (to <= from) continue;

    const block = blockOf(node);
    if (previousBlock !== undefined && block !== previousBlock) text += '\n';
    previousBlock = block;

    pieces.push({ node, nodeOffset: from, flatStart: text.length, length: to - from });
    text += node.data.slice(from, to);
  }
  return { text, pieces };
}

/** Splits text into sentences with the Unicode rules, or a simple fallback where Intl.Segmenter is missing. */
function rawSentences(text: string, lang: string): TextSpan[] {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    let segmenter: Intl.Segmenter;
    try {
      segmenter = new Intl.Segmenter(lang || undefined, { granularity: 'sentence' });
    } catch {
      segmenter = new Intl.Segmenter(undefined, { granularity: 'sentence' });
    }
    return [...segmenter.segment(text)].map((s) => ({ start: s.index, end: s.index + s.segment.length }));
  }
  const spans: TextSpan[] = [];
  for (const match of text.matchAll(/[^.!?\n]+(?:[.!?]+["'”’)\]]*|\n|$)|[.!?\n]+/g)) {
    spans.push({ start: match.index, end: match.index + match[0].length });
  }
  return spans;
}

/**
 * Intl.Segmenter ends a sentence after "Dr." or "e.g.", which would read
 * "Doctor." with a pause and highlight half a sentence. A short list of
 * English title abbreviations is re-joined to the next sentence.
 */
const ABBREVIATION = /(?:^|[\s(])(?:Dr|Mr|Mrs|Ms|Prof|St|Jr|Sr|vs|No|Fig|e\.g|i\.e)\.\s*$/i;

function joinAbbreviations(text: string, spans: TextSpan[]): TextSpan[] {
  const joined: TextSpan[] = [];
  for (const span of spans) {
    const previous = joined[joined.length - 1];
    const previousText = previous ? text.slice(previous.start, previous.end) : '';
    if (previous && ABBREVIATION.test(previousText) && !previousText.includes('\n')) previous.end = span.end;
    else joined.push({ ...span });
  }
  return joined;
}

/** Drops leading and trailing whitespace from a span; null if nothing is left. */
function trimSpan(text: string, span: TextSpan): TextSpan | null {
  let { start, end } = span;
  while (start < end && /\s/.test(text[start]!)) start++;
  while (end > start && /\s/.test(text[end - 1]!)) end--;
  return end > start ? { start, end } : null;
}

/** Cuts a span longer than `max` at the last comma/semicolon/colon, else the last space, before the limit. */
export function chunkSpan(text: string, span: TextSpan, max = MAX_CHUNK): TextSpan[] {
  const chunks: TextSpan[] = [];
  let start = span.start;
  while (span.end - start > max) {
    const window = text.slice(start, start + max);
    const clause = Math.max(window.lastIndexOf(', '), window.lastIndexOf('; '), window.lastIndexOf(': '));
    const space = window.lastIndexOf(' ');
    // Prefer a clause break unless it would leave a tiny first chunk.
    const cut = clause > max / 3 ? clause + 1 : space > 0 ? space : max;
    const piece = trimSpan(text, { start, end: start + cut });
    if (piece) chunks.push(piece);
    start += cut;
  }
  const last = trimSpan(text, { start, end: span.end });
  if (last) chunks.push(last);
  return chunks;
}

/** Sentences (and chunks of very long ones) that contain something to say. */
export function splitSentences(text: string, lang = ''): TextSpan[] {
  const spans: TextSpan[] = [];
  for (const raw of joinAbbreviations(text, rawSentences(text, lang))) {
    const trimmed = trimSpan(text, raw);
    // Skip "sentences" that are only punctuation or symbols: there is nothing to say.
    if (trimmed === null || !/[\p{L}\p{N}]/u.test(text.slice(trimmed.start, trimmed.end))) continue;
    spans.push(...chunkSpan(text, trimmed));
  }
  return spans;
}

/** The text piece that holds flat offset `offset` (for an end offset, the piece it closes). */
function pieceAt(pieces: TextPiece[], offset: number, isEnd: boolean): TextPiece | undefined {
  return pieces.find((p) =>
    isEnd ? offset > p.flatStart && offset <= p.flatStart + p.length : offset < p.flatStart + p.length,
  );
}

/** Maps a sentence's flat offsets back to a DOM Range over the original text nodes. */
export function rangeForSpan(collected: CollectedText, span: TextSpan): Range | null {
  const first = pieceAt(collected.pieces, span.start, false);
  const last = pieceAt(collected.pieces, span.end, true);
  if (!first || !last) return null;
  const range = first.node.ownerDocument.createRange();
  range.setStart(first.node, first.nodeOffset + Math.max(0, span.start - first.flatStart));
  range.setEnd(last.node, last.nodeOffset + Math.min(last.length, span.end - last.flatStart));
  return range;
}

/** Everything needed to read a selection: the sentences' text and their places on the page. */
export interface Sentence {
  text: string;
  range: Range | null;
}

export function sentencesFromRange(range: Range, lang = ''): Sentence[] {
  const collected = collectText(range);
  return splitSentences(collected.text, lang).map((span) => ({
    // Line breaks inside a sentence (from <br> or wrapped HTML) are read as spaces.
    text: collected.text.slice(span.start, span.end).replace(/\s+/g, ' '),
    range: rangeForSpan(collected, span),
  }));
}
