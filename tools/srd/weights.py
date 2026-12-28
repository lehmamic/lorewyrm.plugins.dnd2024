"""The weights in the data of the items, against every place of the SRD text that names one: the tables of the book and
of the entries, the lines of the tools, and the descriptions. The German text has kilograms, half as many as pounds."""
import json
import re
from fractions import Fraction

import book
from problem import LANGS, Problem
from texts import money, text_of

TYPES = ('weapon', 'armor', 'item', 'tool', 'magic-item')
VARIES = 'varies'
COLUMNS = {'en': ('Weight', 'Amount', 'Cost'), 'de': ('Gewicht', 'Anzahl', 'Kosten')}
WORDS = {'half a': '1/2', 'half an': '1/2', 'a': '1', 'an': '1', 'ein': '1', 'zwei': '2'}
SIGNS = {'½': '1/2', '¼': '1/4', '¾': '3/4'}
POUNDS = {'lb.': 1, 'pound': 1, 'pounds': 1, 'ounce': Fraction(1, 16), 'ounces': Fraction(1, 16),
          'kg': 2, 'kilogramm': 2, 'g': Fraction(2, 1000), 'gramm': Fraction(2, 1000)}
OUNCE_IN_GRAMS = 30
AMOUNT = r'(?:half an?|an?|ein|zwei|[\d.,]+(?:/\d+)?[½¼¾]?)'
UNIT = r'(?:lb\.|pounds?|ounces?|(?:kg|Kilogramm|g|Gramm)\b)'
WEIGHT = re.compile(rf'({AMOUNT})[ -]({UNIT})', re.I)
WRITTEN = {
    'en': re.compile(rf'\*\*Weight:\*\* (?P<line>[^*\n]+)|\bweigh(?:s|ing)(?: more than)? (?P<verb>{AMOUNT} {UNIT})'
                     rf'|\bthis (?P<adjective>{AMOUNT}-pound)\b'),
    'de': re.compile(rf'\*\*Gewicht:\*\* (?P<line>[^*\n]+)'
                     rf'|\bwiegt(?: rund| insgesamt| unabhängig von seinem Inhalt(?: immer)?)? '
                     rf'(?P<verb>{AMOUNT} {UNIT})'
                     rf'|(?P<adjective>\b{AMOUNT} {UNIT}) (?:wiegt|schweren|zu wiegen)')}
BUNDLES = {'en': re.compile(rf'contains (\d+) pieces, which weigh ({AMOUNT} {UNIT}) and cost ([\d,]+ [A-Z]P)\b'),
           'de': re.compile(rf'erhältst du (\d+) Stück, die ({AMOUNT} {UNIT}) wiegen und ([\d.]+ [A-Z]M) kosten\b')}
VARIANTS = {'en': re.compile(r'^\*\*Variants:\*\* (.+)', re.M), 'de': re.compile(r'^\*\*Varianten:\*\* (.+)', re.M)}
VARIANT = re.compile(rf'([^(),]+) \([\d.,]+ [A-Z]+, ({AMOUNT} {UNIT})\)')


def pounds(text, lang):
    """The pounds of a written weight: None for the dash of the SRD, VARIES, or a ValueError."""
    if text.strip() in ('—', '−', '–'):
        return None
    if text.strip() in ('Varies', 'Variiert'):
        return VARIES
    match = WEIGHT.match(text.strip())
    if match is None:
        raise ValueError(f'{text!r} is no weight')
    amount, unit = match[1].lower(), match[2].lower()
    parts = [WORDS.get(amount, amount)]
    if amount[-1] in SIGNS:
        parts = [amount[:-1] or '0', SIGNS[amount[-1]]]
    plain = str.maketrans({',': None} if lang == 'en' else {'.': None, ',': '.'})
    number = sum(Fraction(part.translate(plain)) for part in parts)
    if unit in ('g', 'gramm') and number == OUNCE_IN_GRAMS:
        return POUNDS['ounce']
    return number * POUNDS[unit]


def tables(markdown):
    """(caption, header, rows) of every table; the caption is the bold line above it."""
    caption, rows = '', []
    for line in [*markdown.split('\n'), '']:
        if line.startswith('|'):
            rows.append([cell.strip() for cell in line.strip().strip('|').split('|')])
            continue
        if rows:
            yield caption, rows[0], rows[2:]
            rows = []
        if line.strip():
            caption = line.strip().strip('*')


def table_rows(markdown, lang):
    """(name, name with the caption, cells of the columns of COLUMNS) of every row with a weight."""
    for caption, header, rows in tables(markdown):
        if COLUMNS[lang][0] not in header:
            continue
        for row in rows:
            cells = dict(zip(header, row))
            weight, count, cost = (cells.get(column) for column in COLUMNS[lang])
            name = row[0].strip('*')
            if weight:
                yield name, f'{caption}: {name}', weight, count, cost


def spaced(text):
    return text.replace('\xa0', ' ')


def written(entries, chapters, aliases, lang):
    """{id: [weights]} and {id: [bundles]} of all places in the texts. A bundle is (count, pounds, price, name)."""
    ids = {book.fold(name): entry_id for name, entry_id in aliases[lang]['names'].items()}
    ids |= {book.fold(entry['name'][lang]): entry['id'] for entry in entries if entry['type'] in TYPES[:4]}
    weights, bundles = {}, {}
    descriptions = {entry['id']: spaced(text_of(entry, 'description', lang) or '')
                    for entry in entries if entry['type'] in TYPES}
    for text in [*map(spaced, chapters), *descriptions.values()]:
        for name, captioned, weight, count, cost in table_rows(text, lang):
            entry_id = ids.get(book.fold(captioned)) or ids.get(book.fold(name))
            if entry_id and count:
                bundles.setdefault(entry_id, []).append((int(count), pounds(weight, lang), cost, name))
            elif entry_id:
                weights.setdefault(entry_id, []).append(pounds(weight, lang))
        for line in VARIANTS[lang].findall(text):
            for name, weight in VARIANT.findall(line):
                if entry_id := ids.get(book.fold(name)):
                    weights.setdefault(entry_id, []).append(pounds(weight, lang))
    for entry_id, text in descriptions.items():
        if match := WRITTEN[lang].search(text):
            weights.setdefault(entry_id, []).append(pounds(match[match.lastgroup], lang))
        for count, weight, cost in BUNDLES[lang].findall(text):
            bundles.setdefault(entry_id, []).append((int(count), pounds(weight, lang), cost, None))
    return weights, bundles


def shown(weight):
    return weight if isinstance(weight, str) else 'no weight' if weight is None else f'{float(weight):g} lb.'


def bundles_of(data, lang):
    return {(bundle['count'], Fraction(str(bundle['weight'])), money(bundle['cost'], lang)):
            bundle.get('for', {}).get(lang, '') for bundle in data.get('bundles', [])}


def bundle_faults(data, found, lang):
    wanted = bundles_of(data, lang)
    if {bundle[:3] for bundle in found} != set(wanted):
        yield 'the bundles differ', sorted({bundle[:3] for bundle in found}), sorted(wanted)
    for *bundle, name in found:
        kind = wanted.get(tuple(bundle), '')
        if name and book.fold(kind) not in book.fold(name):
            yield 'the bundle is for something else', name, kind
    single = [Fraction(weight) / count for count, weight, _ in wanted]
    if len(single) == 1 and abs(single[0] - Fraction(str(data.get('weight', 0)))) > Fraction(1, 10 ** 6):
        yield 'the weight of one piece differs', shown(single[0]), shown(data.get('weight'))
    if len(single) > 1 and 'weight' in data:
        yield 'one piece has a weight, but the bundles differ', '', shown(data['weight'])


def check(entries, chapters, aliases):
    """`chapters` are the texts of the book per language."""
    problems = []
    for lang in LANGS:
        weights, bundles = written(entries, chapters[lang], aliases, lang)
        for entry in entries:
            if entry['type'] not in TYPES:
                continue
            data = entry.get('data') or {}
            wanted = VARIES if data.get('varies') else data.get('weight')
            wanted = Fraction(str(wanted)) if isinstance(wanted, (int, float)) else wanted
            faults = [] if 'bundles' in data else [
                ('the weight differs', shown(found), shown(wanted))
                for found in dict.fromkeys(weights.get(entry['id'], [None])) if found != wanted]
            faults += bundle_faults(data, bundles.get(entry['id'], []), lang)
            problems += [Problem('data', entry['id'], lang, f'{message} (extra: the text, missing: the data)',
                                 str(extra), str(missing)) for message, extra, missing in faults]
    return problems


def check_book(root, entries):
    chapters = {lang: [path.read_text(encoding='utf-8') for path in sorted((root / 'srd/book' / lang).glob('*.md'))]
                for lang in LANGS}
    return check(entries, chapters, json.loads((root / 'srd/book/aliases.json').read_text(encoding='utf-8')))
