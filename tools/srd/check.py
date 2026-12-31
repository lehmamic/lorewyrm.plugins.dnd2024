import difflib
import hashlib
import json
import re
import sys
import unicodedata
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import yaml

import book
import book_check
import exceptions
import heads
import spells
import statblocks
import texts
import toolbox
import weights
from problem import LANGS, Problem
from texts import text_of

ROOT = Path(__file__).resolve().parents[2]
LISTS = {'spells': 'spell', 'monsters': 'monster', 'magicItems': 'magic-item', 'rules': 'rule', 'classes': 'class',
         'features': 'feature', 'subclasses': 'subclass', 'backgrounds': 'background', 'species': 'species',
         'feats': 'feat', 'skills': 'skill', 'tools': 'tool', 'weapons': 'weapon', 'armor': 'armor', 'items': 'item',
         'languages': 'language', 'poisons': 'poison', 'traps': 'trap', 'contagions': 'contagion', 'curses': 'curse',
         'environmentalEffects': 'environmental-effect', 'vehicles': 'vehicle'}
UNLISTED_TYPES = ('proficiency',)
SPLIT_FEATS = {'Magic Initiate': ('cleric', 'druid', 'wizard')}
ENTRY_ID = re.compile(r'^dnd-2024:[a-z0-9-]+:[a-z0-9-]+$')
REFERENCE = re.compile(r'dnd-2024:[a-z0-9-]+:[^\s"\'#:,;)\]]+')
BROKEN_WORD = re.compile('[\u00ad\u2011]')
# The rules drawn left and right of a table head that spans columns. A single dash is an empty cell.
DRAWN_RULE = re.compile('—{2,}')
TRAIT_HEADING = re.compile(r'^\*\*\*(.+?)[.:]\*\*\* +')
TOKEN = re.compile(r'\d+(?:[.,]\d+)*|[^\W\d_]+|\S')
ABILITIES = {'en': ('Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha'), 'de': ('Stä', 'Ges', 'Kon', 'Int', 'Wei', 'Cha')}
ABILITY_KEYS = ('str', 'dex', 'con', 'int', 'wis', 'cha')
STAT_LABELS = {'en': ('AC', 'HP', 'CR'), 'de': ('RK', 'TP', 'HG')}
SRD_SOURCE = 'srd-5-2-1'
SIGNS = ('+', '−', '–', '-')


def load_entries(root):
    entries = []
    for path in sorted((root / 'srd/entries').glob('*.json')):
        entries += json.loads(path.read_text(encoding='utf-8'))
    return entries


def check_found(entries):
    return [] if entries else [Problem('list', 'srd/entries', None, 'has no entries')]


def slug(entry):
    return entry['id'].rsplit(':', 1)[-1]


def is_trait(entry):
    return entry['type'] == 'feature' and 'species' in entry.get('data', {})


def is_shared_feature(entry):
    return entry['type'] == 'feature' and entry.get('data', {}).get('prerequisiteOnly') is True


def split_feat(entry):
    """(PDF heading, class slug) of a feat that stands for one spell list of a PDF entry, else None."""
    if entry['type'] != 'feat':
        return None
    name = text_of(entry, 'name', 'en') or ''
    for heading, classes in SPLIT_FEATS.items():
        for cls in classes:
            if name == f'{heading} ({cls.title()})' and slug(entry).endswith(f'-{cls}'):
                return heading, cls
    return None


def owner_of(entry, by_id, lang):
    data = entry.get('data', {})
    kind = 'subclass' if data.get('subclass') else 'class'
    owner = by_id.get(f'dnd-2024:{kind}:{data.get(kind)}')
    return text_of(owner, 'name', lang) if owner else None


def embedded_statblocks(entries):
    """The ids of the monsters whose stat block the SRD prints, below its name, only in the text of a spell or an item. No name
    list and no heading of a monster names them, and the text of the spell or item is compared with the PDF."""
    owners = [e for e in entries if e['type'] in ('spell', 'magic-item')]

    def is_part_of(monster, owner):
        return all(f'**{monster["name"].get(lang)}**\n\n{text_of(monster, "description", lang)}'
                   in (text_of(owner, 'description', lang) or '') for lang in LANGS)

    return {e['id'] for e in entries if e['type'] == 'monster' and any(is_part_of(e, owner) for owner in owners)}


def pdf_key(entry, lang, by_id):
    name = text_of(entry, 'name', lang)
    if name is None:
        return None
    if split_feat(entry):
        name = name.rsplit(' (', 1)[0]
    owner = owner_of(entry, by_id, lang) if entry['type'] == 'feature' else None
    return book.key(book.srd_kind(entry), name, owner, entry.get('data', {}).get('level', 0))


def pdf_entry(entry, lang, books, by_id):
    return books[lang].entries.get(pdf_key(entry, lang, by_id))


def name_other_headings(entries, books, rules):
    """Moves the text below the heading that a `heading` exception names to the name of its entry, so that every check
    still compares it."""
    by_id = {e['id']: e for e in entries}
    for rule in rules:
        if rule.check != 'heading' or rule.lang is None or rule.subject not in by_id:
            continue
        found, ours = books[rule.lang].entries, pdf_key(by_id[rule.subject], rule.lang, by_id)
        theirs = ours and (*ours[:-1], book.name_key(rule.extra))
        if theirs in found and ours not in found:
            found[ours] = found.pop(theirs)


def heading_of(entry, lang, books):
    found = pdf_entry(entry, lang, books, {})
    return found and found.name


def check_lists(entries, names):
    problems = []
    by_id = {e['id']: e for e in entries}
    embedded = embedded_statblocks(entries)
    listed, expected = {}, {}
    for section, rows in names.items():
        if section in ('source', 'license'):
            continue
        if section not in LISTS:
            problems.append(Problem('list', section, None, 'the name list has an unknown section'))
            continue
        for row in rows:
            kind = LISTS[section]
            if kind == 'feature':
                owner, level, name = row.split('/', 2)
                keys = [(kind, book.name_key(owner), int(level), book.name_key(name))]
            elif kind == 'feat' and row in SPLIT_FEATS:
                keys = [(kind, None, 0, book.name_key(f'{row} ({cls})')) for cls in SPLIT_FEATS[row]]
            else:
                keys = [(kind, None, 0, book.name_key(row))]
            for key in keys:
                expected[key] = f'{section}/{row}'
    feature_names = {key[3] for key in expected if key[0] == 'feature'}
    for entry in entries:
        kind, name = book.srd_kind(entry), text_of(entry, 'name', 'en')
        if kind in UNLISTED_TYPES or is_trait(entry) or entry['id'] in embedded:
            continue
        if is_shared_feature(entry):
            if name is None or book.name_key(name) not in feature_names:
                problems.append(Problem('list', entry['id'], None, f'no class feature in the lists is named {name!r}'))
            continue
        data = entry.get('data', {})
        owner = owner_of(entry, by_id, 'en') if kind == 'feature' else None
        key = (kind, book.name_key(owner) if owner else None, data.get('level', 0) if kind == 'feature' else 0,
               book.name_key(name or ''))
        if key not in expected:
            where = f' for {owner} at level {key[2]}' if owner else ''
            problems.append(Problem('list', entry['id'], None, f'no list names the {kind} {name!r}{where}'))
        elif key in listed:
            problems.append(Problem('list', entry['id'], None, f'is a second entry of {expected[key]}: {listed[key]}'))
        else:
            listed[key] = entry['id']
    for key, subject in expected.items():
        if key not in listed:
            problems.append(Problem('list', subject, None, 'is listed but has no entry'))
    return problems


def check_headings(entries, books):
    problems = []
    by_id = {e['id']: e for e in entries}
    for lang in LANGS:
        used = {pdf_key(entry, lang, by_id) for entry in entries}
        for key, found in books[lang].entries.items():
            if key not in used:
                where = f'{found.owner}/{found.level}/' if key[0] == 'feature' else ''
                problems.append(Problem('list', f'{key[0]}/{where}{found.name}', lang,
                                        f'the heading on page {found.page} of the PDF has no entry'))
    return problems


def tokens(markdown):
    """(words and signs of the running text in order, those of all table cells as a bag), without Markdown."""
    prose, table = [], Counter()
    for line in unicodedata.normalize('NFC', book_check.plain(markdown)).split('\n'):
        line = re.sub(r'\\?\*', '', line.strip())
        if line.startswith('|'):
            if not re.fullmatch(r'[|:\s-]+', line):
                table.update(TOKEN.findall(DRAWN_RULE.sub(' ', line.replace('|', ' '))))
        else:
            prose += TOKEN.findall(re.sub(r'^(?:#{1,6}|-)\s+', '', line).replace('•', ' '))
    return prose, table


def joined(words):
    return re.sub(r'(?<=[(\[]) | (?=[.,;:!?)\]])', '', ' '.join(words))


def difference(entry_text, pdf_text):
    """(what only the PDF text has, what only the entry has), or None when the words are the same."""
    ours, theirs = tokens(entry_text), tokens(pdf_text)
    if ours == theirs:
        return None
    extra, missing = [], []
    matcher = difflib.SequenceMatcher(None, theirs[0], ours[0], autojunk=False)
    for tag, a, b, c, d in matcher.get_opcodes():
        if tag != 'equal':
            extra += [joined(theirs[0][a:b])] if b > a else []
            missing += [joined(ours[0][c:d])] if d > c else []
    for found, cells in ((extra, theirs[1] - ours[1]), (missing, ours[1] - theirs[1])):
        if cells:
            found.append('[table] ' + ' '.join(sorted(cells.elements())))
    return ' … '.join(extra), ' … '.join(missing)


def paragraphs(markdown):
    """{number of words before it: (whether it is an item of a list, its first words)} of each paragraph of the running text"""
    found, prose = {}, tokens(markdown)[0]
    start = 0
    for paragraph in re.split(r'\n\s*\n|\n(?=- )', markdown):
        if words := tokens(paragraph)[0]:
            found[start] = paragraph.startswith('- '), joined(prose[start:start + 5])
            start += len(words)
    return found


def paragraph_difference(entry_text, pdf_text):
    """Like `difference`, for texts with the same words. The PDF prints some lists in columns without bullets."""
    ours, theirs = paragraphs(entry_text), paragraphs(pdf_text)
    extra = [words for at, (item, words) in theirs.items() if at not in ours or item and not ours[at][0]]
    missing = [words for at, (item, words) in ours.items() if at not in theirs and not item]
    return (' … '.join(extra), ' … '.join(missing)) if extra or missing else None


def strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for item in value.values():
            yield from strings(item)
    elif isinstance(value, list):
        for item in value:
            yield from strings(item)


def check_texts(entries, books):
    problems = []
    by_id = {e['id']: e for e in entries}
    for entry in entries:
        if any(BROKEN_WORD.search(s) for s in strings(entry)):
            problems.append(Problem('text', entry['id'], None, 'has a soft or non-breaking hyphen (U+00AD, U+2011)'))
        if book.srd_kind(entry) not in book.SECTION_TYPES or is_shared_feature(entry) or is_trait(entry):
            continue
        for lang in LANGS:
            text = text_of(entry, 'description', lang)
            if text is None:
                continue
            found = pdf_entry(entry, lang, books, by_id)
            if found and (diff := difference(text, found.markdown)):
                problems.append(Problem('text', entry['id'], lang,
                                        f'the description differs from page {found.page} of the PDF', *diff))
            elif found and (diff := paragraph_difference(text, found.markdown)):
                problems.append(Problem('text', entry['id'], lang,
                                        f'the paragraphs or list items differ from page {found.page} of the PDF', *diff))
    return problems


def species_blocks(markdown):
    blocks = markdown.split('\n\n')
    start = next((i for i, block in enumerate(blocks) if TRAIT_HEADING.match(block)), len(blocks))
    for block in blocks[start:]:
        heading = TRAIT_HEADING.match(block)
        yield (heading.group(1), block[heading.end():]) if heading else (None, block)


def check_traits(entries):
    problems = []
    species = {slug(e): e for e in entries if e['type'] == 'species'}
    traits = [e for e in entries if is_trait(e)]
    for trait in traits:
        if trait['data']['species'] not in species:
            problems.append(Problem('trait', trait['id'], None, f'there is no species {trait["data"]["species"]!r}'))
    for key, entry in species.items():
        own = [t for t in traits if t['data']['species'] == key]
        for lang in LANGS:
            text = text_of(entry, 'description', lang)
            if text is None:
                continue
            wanted, found = Counter(species_blocks(text)), Counter()
            for trait in own:
                body = text_of(trait, 'description', lang)
                if body is None:
                    continue
                first, *rest = body.split('\n\n')
                found.update([(text_of(trait, 'name', lang), first), *((None, block) for block in rest)])
            if wanted != found:
                extra, missing = (' … '.join(f'{name}: {block}' if name else block
                                             for name, block in (a - b).elements())
                                  for a, b in ((wanted, found), (found, wanted)))
                problems.append(Problem('trait', entry['id'], lang,
                                        'the traits differ from the text of the species (extra: only in the '
                                        'species, missing: only in the traits)', extra, missing))
    return problems


def occurs(name, text):
    return re.search(rf'(?<![\w-]){re.escape(book.fold(name))}(?!\w)', text) is not None


def roll_labels(value):
    for roll in value:
        if 'label' in roll:
            yield roll['id'], roll['label']
        yield from roll_labels(roll.get('damage', []))


def check_names(entries, books):
    problems = []
    by_id = {e['id']: e for e in entries}
    embedded = embedded_statblocks(entries)
    headings = {lang: {} for lang in LANGS}
    for lang in LANGS:
        for (kind, *_, name) in books[lang].entries:
            headings[lang].setdefault(kind, set()).add(name)
    for entry in entries:
        if is_trait(entry):
            continue
        kind = book.srd_kind(entry)
        for lang in LANGS:
            name = text_of(entry, 'name', lang)
            if name is None:
                problems.append(Problem('name', entry['id'], lang, 'has no name'))
            elif is_shared_feature(entry):
                if book.name_key(name) not in headings[lang].get('feature', ()):
                    problems.append(Problem('name', entry['id'], lang, f'no class feature in the PDF is named {name!r}'))
            elif kind not in book.SECTION_TYPES or entry['id'] in embedded:
                if kind not in UNLISTED_TYPES and not occurs(name, books[lang].text):
                    problems.append(Problem('name', entry['id'], lang, f'{name!r} does not occur in the PDF'))
            elif (found := pdf_entry(entry, lang, books, by_id)) is None:
                close = difflib.get_close_matches(book.name_key(name), headings[lang].get(kind, ()), 3)
                owner = owner_of(entry, by_id, lang) if kind == 'feature' else None
                where = f' of {owner} at level {entry["data"].get("level", 0)}' if owner else ''
                problems.append(Problem('name', entry['id'], lang,
                                        f'the PDF has no {kind} heading {name!r}{where}; closest: {close}'))
            elif book.name_key(found.name) != pdf_key(entry, lang, by_id)[-1]:
                problems.append(Problem('heading', entry['id'], lang,
                                        f'the name differs from the heading on page {found.page} of the PDF',
                                        found.name, name))
            elif split := split_feat(entry):
                cls = by_id.get(f'dnd-2024:class:{split[1]}')
                suffix = f' ({text_of(cls, "name", lang)})' if cls else None
                if suffix is None or not name.endswith(suffix):
                    problems.append(Problem('name', entry['id'], lang, f'{name!r} does not end with the class {suffix!r}'))
        for roll, label in roll_labels(entry.get('rolls', [])):
            for lang in LANGS:
                text = label.get(lang)
                if not text or not occurs(text, books[lang].text):
                    problems.append(Problem('name', entry['id'], lang,
                                            f'the label {text!r} of the roll {roll} does not occur in the PDF'))
    return list(dict.fromkeys(problems))


def check_pairing(entries):
    problems = []
    for entry in entries:
        texts = {lang: text_of(entry, 'description', lang) for lang in LANGS}
        if not all(texts.values()):
            continue
        dice = {lang: heads.dice(texts[lang], lang) for lang in LANGS}
        if dice['en'] != dice['de']:
            only = [' '.join(sorted(dice[a] - dice[b])) for a, b in (('en', 'de'), ('de', 'en'))]
            problems.append(Problem('pairing', entry['id'], None,
                                    'the dice differ (extra: only in English, missing: only in German)', *only))
        if entry['type'] in heads.KINDS:
            head = {lang: heads.head(entry['type'], texts[lang], lang) for lang in LANGS}
            if head['en'] != head['de'] or head['en'] is None:
                problems.append(Problem('pairing', entry['id'], None,
                                        'the heads differ (extra: English, missing: German)',
                                        repr(head['en']), repr(head['de'])))
    return problems


def check_spells(entries):
    problems = []
    for entry in entries:
        if entry['type'] != 'spell':
            continue
        for lang in LANGS:
            text = text_of(entry, 'description', lang)
            if text is not None and (wrong := heads.malformed_spell_details(text, lang)):
                problems.append(Problem('spell', entry['id'], lang,
                                        'casting time, range, components and duration are not one paragraph each after the '
                                        f'first line: {wrong[0]!r}'))
    return problems


def number(text):
    try:
        return int(text.replace('−', '-').replace('–', '-'))
    except (AttributeError, ValueError):
        return None


def stats(markdown, lang):
    armor, points, challenge = STAT_LABELS[lang]

    def find(pattern):
        match = re.search(pattern, markdown)
        return match.group(1) if match else None

    dice = find(rf'\*\*{points}\*\*\s+\d+\s*\((\d+[dW]\d[^)]*)\)')
    rating = find(rf'\*\*{challenge}\*\*\s+(\d+(?:/\d+)?)')
    found = {'ac': number(find(rf'(?m)\*\*{armor}\*\*\s+(\d+)\s*(?:\*\*|$)')),
             'initiative': number(find(r'\*\*Initiative\*\*\s+([+−–-]?\d+)')),
             'hp': number(find(rf'(?m)\*\*{points}\*\*\s+(\d+)\s*(?:\(\d+[dW]\d|\*\*|$)')),
             'hpDice': dice and re.sub(r'\s', '', dice).replace('W', 'd').replace('−', '-'),
             'cr': rating and (1 / int(rating[2:]) if rating.startswith('1/') else int(rating))}
    for label, ability in zip(ABILITIES[lang], ABILITY_KEYS):
        row = re.search(rf'^\|\s*{label}\s*\|([^|]*)\|([^|]*)\|([^|]*)\|', markdown, re.M)
        found[ability] = row and {field: number(cell.strip()) if field == 'score' or cell.strip()[:1] in SIGNS else None
                                  for field, cell in zip(('score', 'mod', 'save'), row.groups())}
    return found


def check_data(entries):
    problems = []
    embedded = embedded_statblocks(entries)
    for entry in entries:
        if entry['type'] != 'monster':
            continue
        data = entry.get('data', {})
        for lang in LANGS:
            text = text_of(entry, 'description', lang)
            if text is None:
                continue
            found = stats(text, lang)

            def differs(field, in_text, in_data):
                problems.append(Problem('data', entry['id'], lang,
                                        f'{field} differs (extra: the text, missing: the data)',
                                        f'{field} {in_text}', f'{field} {in_data}'))

            for field in ('ac', 'initiative', 'hp', 'hpDice', 'cr'):
                is_text = found[field] is None and entry['id'] in embedded
                if found[field] != data.get(field) or found[field] is None and not is_text:
                    differs(field, found[field], data.get(field))
            if found['cr'] is None and data.get('xp') != 0:
                differs('xp', 0, data.get('xp'))
            for ability in ABILITY_KEYS:
                have = data.get('abilities', {}).get(ability, {})
                if found[ability] is None:
                    problems.append(Problem('data', entry['id'], lang, f'the text has no {ability} row',
                                            '', f'{ability} row'))
                    continue
                for field, value in found[ability].items():
                    if value is None or value != have.get(field):
                        differs(f'{ability} {field}', value, have.get(field))
    return problems


def check_source(entries):
    problems = []
    for entry in entries:
        for field in ('variants', 'image'):
            if field in entry:
                problems.append(Problem('source', entry['id'], None, f'has {field}, the SRD entries have none'))
        if 'sources' in entry:
            others = [s for s in entry['sources'] if not isinstance(s, dict) or s.get('source') != SRD_SOURCE]
            if others or not entry['sources']:
                problems.append(Problem('source', entry['id'], None, f'sources names {others}, not only {SRD_SOURCE}'))
    return problems


def check_references(entries, pack_ids=frozenset()):
    problems = []
    ids = {e['id'] for e in entries}
    for entry in entries:
        if not ENTRY_ID.match(entry['id']):
            problems.append(Problem('reference', entry['id'], None, 'is not an entry id of this plugin'))
        former = set(entry.get('replaces', []))
        for kept in sorted(former & ids):
            problems.append(Problem('reference', entry['id'], None, f'replaces {kept}, which is still an entry'))
        rest = {key: value for key, value in entry.items() if key != 'replaces'}
        found = {match for text in strings(rest) for match in REFERENCE.findall(text)}
        rows = entry.get('rollTable', {}).get('rows', [])
        rolled = {result['entry'] for row in rows for result in row['results'] if 'entry' in result}
        for missing in sorted(found - ids - (rolled & pack_ids)):
            problems.append(Problem('reference', entry['id'], None, f'refers to {missing}, which does not exist'))
    return problems


def plain_attribution(text):
    text = re.sub(r'available at \[[^\]]*\]\(([^)]*)\)', r'available at \1', text)
    text = re.sub(r'\[([^\]]*)\]\(([^)]*)\)', r'\1, available at \2', text)
    return book.fold(text)


def check_attribution(root):
    wanted = plain_attribution(
        yaml.safe_load((root / 'srd/sources/en/source.yaml').read_text(encoding='utf-8'))['attribution'])
    texts = {path: (root / path).read_text(encoding='utf-8') for path in ('srd/LICENSE.md', 'README.md')}
    texts['pack.json'] = json.loads((root / 'pack.json').read_text(encoding='utf-8')).get('attribution', {}).get('en', '')
    return [Problem('attribution', path, None, 'does not carry the attribution of srd/sources/en/source.yaml')
            for path, text in texts.items() if wanted not in plain_attribution(text)]


def ids_of_pack(root):
    pack = json.loads((root / book_check.PACK).read_text(encoding='utf-8'))
    return {entry['id'] for entry in pack['entries']}


def sources(root):
    """{lang: (PDF path, sha256 of source.yaml)}"""
    out = {}
    for lang in LANGS:
        folder = root / 'srd' / 'sources' / lang
        source = yaml.safe_load((folder / 'source.yaml').read_text(encoding='utf-8'))
        out[lang] = folder / source['file'], source['sha256']
    return out


def check_checksums(root):
    return [Problem('checksum', str(path.relative_to(root)), lang, 'the sha256 differs from source.yaml')
            for lang, (path, wanted) in sources(root).items()
            if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != wanted]


def read_books(root):
    found = sources(root)
    with ProcessPoolExecutor(len(found)) as pool:
        books = pool.map(book.read, [str(path) for path, _ in found.values()], found)
        return dict(zip(found, books))


def run(root):
    """(entries, problems that no exception allows, number of exceptions)."""
    entries = load_entries(root)
    names = yaml.safe_load((root / 'srd/sources/srd-5.2.1-names.yaml').read_text(encoding='utf-8'))
    rules, broken = exceptions.parse((root / 'srd/exceptions.yaml').read_text(encoding='utf-8'))
    books = read_books(root)
    name_other_headings(entries, books, rules)
    problems = (check_found(entries) + check_checksums(root) + check_attribution(root) + check_source(entries)
                + check_references(entries, ids_of_pack(root)) + check_lists(entries, names) + check_headings(entries, books)
                + check_names(entries, books) + check_texts(entries, books) + check_pairing(entries) + check_data(entries)
                + statblocks.check(entries) + check_spells(entries) + spells.check(entries) + check_traits(entries) + texts.check(entries, book_check.own_texts(root, entries))
                + weights.check_book(root, entries)
                + toolbox.check(entries, weights.chapters_of(root), lambda entry, lang: heading_of(entry, lang, books))
                + book_check.check(root, entries, {lang: path for lang, (path, _) in sources(root).items()}, tokens))
    return entries, broken + exceptions.apply(problems, rules), len(rules)


def main():
    entries, problems, rules = run(ROOT)
    for problem in problems:
        print(problem)
    if problems:
        counts = ', '.join(f'{check} {n}' for check, n in sorted(Counter(p.check for p in problems).items()))
        print(f'check:srd: {len(problems)} problems ({counts})')
        return 1
    print(f'check:srd: {len(entries)} entries and the book match the name lists and the SRD 5.2.1 PDFs '
          f'({rules} exceptions)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
