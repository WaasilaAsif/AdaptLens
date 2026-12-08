// Site category: news / docs / forum / other.
//
// The category is context for learned preferences: someone may like reader view
// on news but not on documentation. It is a quick heuristic, no model:
// 1. well-known hostnames decide straight away;
// 2. otherwise hostname/path hints and page structure each add points, and the
//    category with the most points wins if it has enough (else "other").
// Only the hostname, the path and the page's tags are looked at, never its text.
import type { SiteCategory } from '../shared/types';

export interface CategoryResult {
  category: SiteCategory;
  /** Short reasons, shown in the debug panel and useful when a page is misfiled. */
  reasons: string[];
}

const KNOWN_HOSTS: Record<Exclude<SiteCategory, 'other'>, string[]> = {
  news: [
    'bbc.com', 'bbc.co.uk', 'cnn.com', 'nytimes.com', 'theguardian.com', 'reuters.com', 'apnews.com',
    'aljazeera.com', 'washingtonpost.com', 'dawn.com', 'thenews.com.pk', 'tribune.com.pk', 'npr.org',
  ],
  docs: [
    'developer.mozilla.org', 'learn.microsoft.com', 'docs.python.org', 'readthedocs.io', 'devdocs.io',
    'w3.org', 'nodejs.org', 'react.dev', 'typescriptlang.org',
  ],
  forum: [
    'reddit.com', 'stackoverflow.com', 'stackexchange.com', 'news.ycombinator.com', 'quora.com',
    'discourse.org', 'superuser.com', 'serverfault.com',
  ],
};

/** Points needed to call a page anything other than "other". */
const MIN_SCORE = 2;

function matchesHost(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

export function knownCategory(hostname: string): SiteCategory | null {
  const host = hostname.toLowerCase();
  for (const [category, domains] of Object.entries(KNOWN_HOSTS) as [SiteCategory, string[]][]) {
    if (domains.some((domain) => matchesHost(host, domain))) return category;
  }
  return null;
}

/** Signals from the address: subdomains like docs./forum. and paths like /docs/. */
function urlHints(hostname: string, pathname: string, add: (c: SiteCategory, points: number, why: string) => void): void {
  const host = hostname.toLowerCase();
  const path = pathname.toLowerCase();
  if (/^(docs|developer|devdocs|api|wiki)\./.test(host) || /\/(docs?|documentation|reference|api|manual|guide)(\/|$)/.test(path)) {
    add('docs', 2, 'docs-style address');
  }
  if (/^(forum|forums|community|discuss|discussions|board)\./.test(host) || /\/(forum|forums|thread|threads|topic|t|r|questions)\//.test(path)) {
    add('forum', 2, 'forum-style address');
  }
  if (/^news\./.test(host) || /\/(news|article|articles|story|stories)\//.test(path) || /\/20\d\d\/\d\d\//.test(path)) {
    add('news', 2, 'news-style address');
  }
}

function count(doc: Document, selector: string): number {
  return doc.querySelectorAll(selector).length;
}

/** Signals from the page's structure (tags and attributes only). */
function structureHints(doc: Document, add: (c: SiteCategory, points: number, why: string) => void): void {
  const ogType = doc.querySelector('meta[property="og:type"]')?.getAttribute('content')?.toLowerCase();
  if (ogType === 'article') add('news', 1, 'og:type article');
  if (doc.querySelector('meta[property="article:published_time"], meta[name="pubdate"], [itemprop="datePublished"]')) {
    add('news', 2, 'publish date');
  }
  if (doc.querySelector('article time, [rel="author"], [itemprop="author"], .byline')) add('news', 1, 'byline/date');
  if (doc.querySelector('[itemtype*="NewsArticle"]')) add('news', 2, 'NewsArticle schema');

  const codeBlocks = count(doc, 'pre, pre code');
  if (codeBlocks >= 3) add('docs', 2, `${codeBlocks} code blocks`);
  else if (codeBlocks >= 1) add('docs', 1, 'code block');
  if (count(doc, 'nav a, aside a') >= 25) add('docs', 1, 'large navigation');
  if (count(doc, 'h2[id], h3[id], h2 > a[href^="#"], h3 > a[href^="#"]') >= 3) add('docs', 1, 'anchored headings');

  if (doc.querySelector('[itemtype*="DiscussionForumPosting"], [itemtype*="QAPage"]')) add('forum', 3, 'forum schema');
  const comments = count(doc, '[class*="comment" i], [id*="comment" i], [class*="reply" i], [data-testid*="comment" i]');
  if (comments >= 10) add('forum', 2, `${comments} comment elements`);
  else if (comments >= 4) add('forum', 1, 'comment elements');
  if (count(doc, '[class*="vote" i], [class*="upvote" i], [aria-label*="upvote" i]') >= 3) add('forum', 1, 'voting');
}

/** Decides the category of the current page. Pure apart from reading the document. */
export function detectCategory(doc: Document, url: { hostname: string; pathname: string }): CategoryResult {
  const known = knownCategory(url.hostname);
  if (known) return { category: known, reasons: [`known site (${url.hostname})`] };

  const scores: Record<SiteCategory, number> = { news: 0, docs: 0, forum: 0, other: 0 };
  const reasons: Record<SiteCategory, string[]> = { news: [], docs: [], forum: [], other: [] };
  const add = (category: SiteCategory, points: number, why: string) => {
    scores[category] += points;
    reasons[category].push(why);
  };
  urlHints(url.hostname, url.pathname, add);
  structureHints(doc, add);

  // Highest score wins; ties go to the order below (forum > docs > news),
  // because forum and docs signals are rarer and more specific than news ones.
  const order: SiteCategory[] = ['forum', 'docs', 'news'];
  const best = order.reduce((a, b) => (scores[b] > scores[a] ? b : a));
  if (scores[best] < MIN_SCORE) return { category: 'other', reasons: ['no clear signals'] };
  return { category: best, reasons: reasons[best] };
}
