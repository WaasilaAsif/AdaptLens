"""Builds AdaptLens's offline word list (feature B, layer 1) from WordNet 3.1.

Usage: python -I scripts/build-wordnet.py <WordNet dict/ folder> <output folder> [word limit]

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
LIMIT = int(sys.argv[3]) if len(sys.argv) > 3 else 20000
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
by_letter = {}
for lemma, defs in result.items():
    by_letter.setdefault(lemma[0], {'words': {}, 'irregular': {}})['words'][lemma] = defs
for form, base in irregular.items():
    by_letter.setdefault(form[0], {'words': {}, 'irregular': {}})['irregular'][form] = base
for letter, data in sorted(by_letter.items()):
    (out / f'{letter}.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')

# The licence, exactly as WordNet prints it at the top of every data file.
licence = []
for line in (src / 'data.adv').open(encoding='latin-1'):
    if not line.startswith('  '):
        break
    licence.append(line[2:].split(' ', 1)[1].rstrip() if ' ' in line[2:].strip() else '')
(out / 'WORDNET-LICENSE.txt').write_text('\n'.join(licence).strip() + '\n', encoding='utf-8')
tagged = sum(1 for _, e in ranked if e['tagged'] > 0)
print(f'{len(result)} words ({tagged} seen in SemCor), {len(irregular)} irregular forms')
