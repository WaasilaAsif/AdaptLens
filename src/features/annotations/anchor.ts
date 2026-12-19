// Finding highlighted text again (M8).
//
// A highlight is stored as its words plus up to 32 characters before and after
// (a "text quote", the approach of the W3C Web Annotation model). When the page
// is opened again, every place the words occur is scored by how much of the
// stored context matches around it, and the best one wins. This survives most
// page edits (ads, comments, layout changes) that would break a stored DOM path.
//
// Nothing here changes the page: the result is a Range, drawn with the CSS
// Custom Highlight API (highlights.ts).
import type { PageKey } from '../../shared/types';

export const CONTEXT_CHARS = 32;

/** Tags whose text is not reading text. */
const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'TEXTAREA', 'ADAPTLENS-UI']);

/** All reading text under a root, with where each text node starts. */
export interface TextIndex {
  text: string;
  nodes: { node: Text; start: number }[];
}

/** origin + path + query: the same article with another #section is the same page. */
export function pageKey(url: string): PageKey {
  const parsed = new URL(url);
  return `${parsed.origin}${parsed.pathname}${parsed.search}`;
}

export function buildTextIndex(root: Node): TextIndex {
  const nodes: TextIndex['nodes'] = [];
  let text = '';
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      for (let parent = node.parentElement; parent !== null; parent = parent.parentElement) {
        if (SKIP.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const textNode = node as Text;
    nodes.push({ node: textNode, start: text.length });
    text += textNode.data;
  }
  return { text, nodes };
}

/** Offset in the index of a point (text node + offset) inside the indexed root, or null. */
export function offsetOf(index: TextIndex, container: Node, offset: number): number | null {
  if (container.nodeType === Node.TEXT_NODE) {
    const entry = index.nodes.find((item) => item.node === container);
    return entry === undefined ? null : entry.start + offset;
  }
  // A point between child elements: use the first text node at or after it.
  const after = container.childNodes[offset] ?? null;
  for (const entry of index.nodes) {
    const position = after === null ? container.compareDocumentPosition(entry.node) : after.compareDocumentPosition(entry.node);
    const isAfter =
      after === null
        ? (position & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 && (position & Node.DOCUMENT_POSITION_CONTAINED_BY) === 0
        : after === entry.node || (position & (Node.DOCUMENT_POSITION_FOLLOWING | Node.DOCUMENT_POSITION_CONTAINED_BY)) !== 0;
    if (isAfter) return entry.start;
  }
  return index.text.length;
}

export interface TextQuote {
  quote: string;
  prefix: string;
  suffix: string;
}

/** The quote for a selected range, or null if it holds no reading text. */
export function describeRange(index: TextIndex, range: Range, maxQuote: number): TextQuote | null {
  const start = offsetOf(index, range.startContainer, range.startOffset);
  const end = offsetOf(index, range.endContainer, range.endOffset);
  if (start === null || end === null || end <= start) return null;
  const quote = index.text.slice(start, end);
  if (quote.trim().length === 0 || quote.length > maxQuote) return null;
  return {
    quote,
    prefix: index.text.slice(Math.max(0, start - CONTEXT_CHARS), start),
    suffix: index.text.slice(end, end + CONTEXT_CHARS),
  };
}

/** Number of characters two strings share at their ends (a: from the end, b: from the start). */
function sharedEnd(a: string, b: string): number {
  let count = 0;
  while (count < a.length && count < b.length && a[a.length - 1 - count] === b[b.length - 1 - count]) count++;
  return count;
}
function sharedStart(a: string, b: string): number {
  let count = 0;
  while (count < a.length && count < b.length && a[count] === b[count]) count++;
  return count;
}

/** Start and end offsets of the best match for a quote, or null if the words are gone. */
export function findQuote(index: TextIndex, target: TextQuote): [number, number] | null {
  let best: [number, number] | null = null;
  let bestScore = -1;
  for (let at = index.text.indexOf(target.quote); at !== -1; at = index.text.indexOf(target.quote, at + 1)) {
    const end = at + target.quote.length;
    const before = index.text.slice(Math.max(0, at - target.prefix.length), at);
    const after = index.text.slice(end, end + target.suffix.length);
    const score = sharedEnd(before, target.prefix) + sharedStart(after, target.suffix);
    if (score > bestScore) {
      best = [at, end];
      bestScore = score;
    }
  }
  return best;
}

/** A Range covering index offsets [start, end). */
export function rangeFor(index: TextIndex, start: number, end: number): Range | null {
  const locate = (offset: number, preferNext: boolean) => {
    for (let i = 0; i < index.nodes.length; i++) {
      const entry = index.nodes[i]!;
      const nodeEnd = entry.start + entry.node.data.length;
      // At a boundary, starts belong to the next node and ends to the previous one.
      if (offset < nodeEnd || (!preferNext && offset === nodeEnd)) return { node: entry.node, offset: offset - entry.start };
    }
    return null;
  };
  const from = locate(start, true);
  const to = locate(end, false);
  if (from === null || to === null) return null;
  const range = document.createRange();
  range.setStart(from.node, from.offset);
  range.setEnd(to.node, to.offset);
  return range;
}

/** Finds a stored quote on the current page. */
export function anchor(index: TextIndex, target: TextQuote): Range | null {
  const found = findQuote(index, target);
  return found === null ? null : rangeFor(index, found[0], found[1]);
}
