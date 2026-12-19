"""Builds AdaptLens's offline word list (feature B, layer 1) from WordNet 3.1.

Usage: python -I scripts/build-wordnet.py <WordNet dict/ folder> <output folder> [word limit] [format]

Default: every single word (about 82,000) in the sorted format.

Writes one file per first letter (a.json … z.json), so opening the Explain
card loads only the letter it needs, plus WORDNET-LICENSE.txt (the licence
from WordNet's own data files).

Download: https://wordnetcode.princeton.edu/wn3.1.dict.tar.gz (WordNet 3.1).

WordNet has no word-frequency list. "Most common" is ranked by WordNet's own
sense-tagged counts (how often each word was seen in the SemCor corpus,
the `tagsense_cnt` field of the index files), then by how many senses the
word has (common words have more). Only single words of letters are kept, plus
a few hyphenated ones. Each word keeps its first one or two senses (WordNet
orders senses by frequency), each a one-line definition: the gloss up to the
first ";" (the rest is examples), cut at 110 characters.
"""
import json, re, sys
from pathlib import Path

src, out = Path(sys.argv[1]), Path(sys.argv[2])
LIMIT = int(sys.argv[3]) if len(sys.argv) > 3 else 200000
# object (first version), sorted (word array + binary search) or dawg (compressed trie)
FORMAT = sys.argv[4] if len(sys.argv) > 4 else 'sorted'
SENSES, MAX_LEN = 2, 110
POS = {'noun': 'n', 'verb': 'v', 'adj': 'adj', 'adv': 'adv'}
WORD = re.compile(r"^[a-z]+(-[a-z]+)?$")

def glosses(pos):
    table = {}
    for line in (src / f'data.{pos}').open(encoding='latin-1'):
        if line.startswith('  '):
            continue
        offset, _, gloss = line.partition(' | ')
        table[offset.split(' ', 1)[0]] = gloss.strip()
    return table

def short(gloss):
    text = gloss.split(';')[0].strip().strip('"').strip()
    text = re.sub(r'\s+', ' ', text)
    if len(text) > MAX_LEN:
        text = text[:MAX_LEN].rsplit(' ', 1)[0] + '…'
    return text

words = {}
for pos, tag in POS.items():
    gl = glosses(pos)
    for line in (src / f'index.{pos}').open(encoding='latin-1'):
        if line.startswith('  '):
            continue
        parts = line.split()
        lemma, synset_cnt, p_cnt = parts[0], int(parts[2]), int(parts[3])
        if not WORD.match(lemma):
            continue
        tagged = int(parts[5 + p_cnt])
        offsets = parts[6 + p_cnt:]
        entry = words.setdefault(lemma, {'tagged': 0, 'senses': 0, 'defs': []})
        entry['tagged'] += tagged
        entry['senses'] += synset_cnt
        entry['defs'].append((tagged, tag, [short(gl[o]) for o in offsets[:SENSES]]))

ranked = sorted(words.items(), key=lambda kv: (-kv[1]['tagged'], -kv[1]['senses'], kv[0]))[:LIMIT]
result = {}
for lemma, entry in ranked:
    # The part of speech seen most often first; two senses in all.
    defs = []
    for _, tag, senses in sorted(entry['defs'], key=lambda d: -d[0]):
        for s in senses:
            if len(defs) < SENSES and s:
                defs.append([tag, s])
    result[lemma] = defs

# Irregular forms (ran → run, mice → mouse) for the words kept.
irregular = {}
for pos in POS:
    for line in (src / f'{pos}.exc').open(encoding='latin-1'):
        form, *bases = line.split()
        base = next((b for b in bases if b in result), None)
        if base and form != base and WORD.match(form) and form not in result:
            irregular[form] = base

out.mkdir(parents=True, exist_ok=True)
for old in out.glob('*.json'):
    old.unlink()

def sense_text(defs):
    """One string per word: "pos<TAB>gloss" lines. One string is far cheaper to parse and keep than nested arrays."""
    return '\n'.join(f'{tag}\t{gloss}' for tag, gloss in defs)

def build_dawg(keys):
    """
    Minimal acyclic automaton (DAWG) for sorted keys, built incrementally
    (Daciuk et al. 2000): shared prefixes and shared suffixes are stored once.
    Each node keeps how many words lie below it, so a walk can count the words
    it skips and turn a word into its position in the sorted list.
    Returns flat arrays: per node the first edge and whether it ends a word;
    per edge its letter, target node and the words in that target.
    """
    nodes = [{'final': False, 'edges': {}}]   # 0 = root
    register = {}
    unchecked = []                             # (parent, letter, child) on the last word's path
    previous = ''

    def signature(n):
        node = nodes[n]
        return (node['final'], tuple(sorted(node['edges'].items())))

    def minimise(down_to):
        while len(unchecked) > down_to:
            parent, letter, child = unchecked.pop()
            sig = signature(child)
            if sig in register:
                nodes[parent]['edges'][letter] = register[sig]
            else:
                register[sig] = child

    for key in keys:
        common = 0
        while common < min(len(key), len(previous)) and key[common] == previous[common]:
            common += 1
        minimise(common)
        node = unchecked[-1][2] if unchecked else 0
        for letter in key[common:]:
            nodes.append({'final': False, 'edges': {}})
            child = len(nodes) - 1
            nodes[node]['edges'][letter] = child
            unchecked.append((node, letter, child))
            node = child
        nodes[node]['final'] = True
        previous = key
    minimise(0)

    # Keep only reachable nodes, numbered in visit order; count words below each.
    order, seen = [], {}
    stack = [0]
    while stack:
        n = stack.pop()
        if n in seen:
            continue
        seen[n] = len(order)
        order.append(n)
        for letter in sorted(nodes[n]['edges'], reverse=True):
            stack.append(nodes[n]['edges'][letter])
    counts = {}
    def count(n):
        if n not in counts:
            counts[n] = (1 if nodes[n]['final'] else 0) + sum(count(c) for c in nodes[n]['edges'].values())
        return counts[n]
    import sys as _sys
    _sys.setrecursionlimit(10000)
    first, final, letters, targets, below = [], [], [], [], []
    for n in order:
        first.append(len(letters))
        final.append(1 if nodes[n]['final'] else 0)
        for letter in sorted(nodes[n]['edges']):
            child = nodes[n]['edges'][letter]
            letters.append(letter)
            targets.append(seen[child])
            below.append(count(child))
    first.append(len(letters))
    return {'first': first, 'final': ''.join(map(str, final)), 'letters': ''.join(letters), 'targets': targets, 'below': below}

by_letter = {}
for lemma, defs in result.items():
    by_letter.setdefault(lemma[0], {'words': {}, 'irregular': {}})['words'][lemma] = defs
for form, base in irregular.items():
    by_letter.setdefault(form[0], {'words': {}, 'irregular': {}})['irregular'][form] = base
for letter, data in sorted(by_letter.items()):
    keys = sorted(data['words'])
    forms = sorted(data['irregular'])
    if FORMAT == 'object':
        payload = data
    elif FORMAT == 'sorted':
        payload = {'format': 'sorted', 'words': keys, 'senses': [sense_text(data['words'][k]) for k in keys],
                   'forms': forms, 'bases': [data['irregular'][f] for f in forms]}
    else:
        payload = {'format': 'dawg', 'dawg': build_dawg(keys), 'senses': [sense_text(data['words'][k]) for k in keys],
                   'forms': forms, 'bases': [data['irregular'][f] for f in forms]}
    (out / f'{letter}.json').write_text(json.dumps(payload, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')

# The licence, exactly as WordNet prints it at the top of every data file.
licence = []
for line in (src / 'data.adv').open(encoding='latin-1'):
    if not line.startswith('  '):
        break
    licence.append(line[2:].split(' ', 1)[1].rstrip() if ' ' in line[2:].strip() else '')
(out / 'WORDNET-LICENSE.txt').write_text('\n'.join(licence).strip() + '\n', encoding='utf-8')
tagged = sum(1 for _, e in ranked if e['tagged'] > 0)
print(f'{len(result)} words ({tagged} seen in SemCor), {len(irregular)} irregular forms')
