import re

import book
import weights
from problem import LANGS, Problem
from texts import ABILITIES, cost_of, text_of

SHIP_KINDS = {'en': {'air': 'An airborne vehicle', 'water': 'A waterborne vehicle'},
              'de': {'air': 'Ein Luftfahrzeug', 'water': 'Ein Wasserfahrzeug'}}
KINDS = ('poison', 'trap', 'contagion', 'curse', 'environmental-effect')
UNITS = {'en': {'minute': 'minute', 'hour': 'hour', 'day': 'day'},
         'de': {'minute': 'Minute', 'hour': 'Stunde', 'day': 'Tag'}}
NUMBER_WORDS = {'eine': 1, 'einen': 1, 'zwei': 2, 'drei': 3, 'vier': 4, 'fünf': 5, 'sechs': 6, 'sieben': 7, 'acht': 8,
                'neun': 9, 'zehn': 10}
DAMAGE = {'en': {'acid': 'Acid', 'bludgeoning': 'Bludgeoning', 'cold': 'Cold', 'fire': 'Fire', 'piercing': 'Piercing',
                 'poison': 'Poison', 'psychic': 'Psychic', 'slashing': 'Slashing'},
          'de': {'acid': 'Säure', 'bludgeoning': 'Wucht', 'cold': 'Kälte', 'fire': 'Feuer', 'piercing': 'Stich',
                 'poison': 'Gift', 'psychic': 'psychischen? ', 'slashing': 'Hieb'}}
CONDITIONS = {
    'en': {name: rf'\b{name.title()} condition' for name in
           ('blinded', 'charmed', 'deafened', 'frightened', 'incapacitated', 'paralyzed', 'petrified', 'poisoned',
            'prone', 'restrained', 'stunned', 'unconscious')} | {'exhaustion': r'\bExhaustion (?:level|condition)'},
    'de': {'blinded': r'\bblind\b', 'charmed': r'\bbezaubert\b', 'deafened': r'\btaub\b',
           'frightened': r'\bverängstigt\b', 'incapacitated': r'\bkampfunfähig\b', 'paralyzed': r'\bgelähmt\b',
           'petrified': r'\bversteinert\b', 'poisoned': r'\bvergiftet\b', 'prone': r'\bLiegend\b',
           'restrained': r'\bfestgesetzt\b', 'stunned': r'\bbetäubt\b', 'unconscious': r'\bbewusstlos\b',
           'exhaustion': r'\bErschöpf(?:ung|t)'}}
CREATURES = {'en': {'beast': r'\bBeasts?\b', 'humanoid': r'\bHumanoids?\b'},
             'de': {'beast': r'\bTier(?:en?)?\b', 'humanoid': r'\bHumanoiden?\b'}}
POISONS = {'en': {'Contact Poison': 'contact', 'Ingested Poison': 'ingested', 'Inhaled Poison': 'inhaled',
                  'Injury Poison': 'injury'},
           'de': {'Kontaktgift': 'contact', 'Einnahmegift': 'ingested', 'Inhalationsgift': 'inhaled',
                  'Verletzungsgift': 'injury'}}
SEVERITIES = {'en': {'deadly': 'deadly', 'nuisance': 'nuisance'}, 'de': {'tödliche': 'deadly', 'lästige': 'nuisance'}}
SIZES = {'en': {'Large': 'large'}, 'de': {'großer': 'large'}}
PATTERNS = {
    'en': {'save': r'\bDC (\d+) (\w+) saving throw', 'first save': r'(\w+) saving throw .*?\bThe DC is (\d+) for the first',
           'check': r'\bDC (\d+) (\w+) \(([^)]+)\) check', 'half': r'\bhalf as much damage',
           'label': r'^\*\*{}:\*\* (.+)$', 'trigger': 'Trigger', 'duration': 'Duration',
           'higher': r'\*\*\*At Higher Levels\.\*\*\*', 'threat': r'(\w+) trap \(levels (\d+)–(\d+)\)',
           'lasts': r'\bPoisoned condition for (\S+) (\w+?)s?\b', 'incubation': r'\b(\d+d\d+) (day)s after infection',
           'interval': r'\b(?:after|at the end of) each (hour|minute)\b|\beach additional (hour|minute)\b',
           'increase': r'\bincreases by (\d+) for each additional', 'pit': r'\b(\S+)-foot-deep pit',
           'cone': r'\b(\S+)-foot Cone', 'projectiles': r'\bstruck by (\d+d\d+) ', 'deep': r'\bmore than (\S+) feet deep', 'high': r'\baltitudes of (\S+) feet or higher',
           'hot': r'\btemperature is (\S+) degrees Fahrenheit or higher',
           'cold': r'\btemperature is (\S+) degrees Fahrenheit or lower', 'bears': r'(\d+d\d+) × (\d+) pounds',
           'object': r'is a (\w+) object that has AC (\d+), HP (\d+), a Damage Threshold of (\d+), and Immunity to '
                     r'([^.]+) damage', 'initiative': r'a \+(\d+) bonus on its Initiative', 'moves': r'the stone moves (\S+) feet',
           'dc column': 'Save DC', 'depth column': 'Pit Depth', 'area column': 'Area of Effect',
           'dc row': r'\bDC (\d+) at levels (\d+)–(\d+)', 'dice row': r'\((\d+d\d+)\) at levels (\d+)–(\d+)',
           'neutralized': r'ends the Poisoned condition'},
    'de': {'save': r'\bSG-(\d+)-(\w+?)s?rettungsw[uü]rf', 'first save': r'(\w+?)s?rettungswurf .*?\bDer SG beträgt dabei nach der ersten Stunde (\d+)',
           'check': r'\bSG-(\d+)-(\w+?)s?wurf \(([^)]+)\)', 'half': r'\banderenfalls die Hälfte|\bhalb so viel Schaden',
           'label': r'^\*\*{}:\*\* (.+)$', 'trigger': 'Auslöser', 'duration': 'Wirkungsdauer',
           'higher': r'\*\*\*Auf höheren Stufen:\*\*\*', 'threat': r'(\w+) falle \(stufen (\d+)–(\d+)\)',
           'lasts': r'\b(\S+) (Minute|Stunde)n? lang vergiftet', 'incubation': r'\b(\d+W\d+) (Tag)e lang',
           'interval': r'\bnach jeder (Stunde|Minute)\b|\bjede zusätzliche (Stunde|Minute)\b',
           'increase': r'für jede zusätzliche Stunde um (\d+) erhöht', 'pit': r'Grube ist (\S+) Meter tief',
           'cone': r'\bKegel von (\S+) Metern', 'projectiles': r'\bvon (\d+W\d+) \w+ getroffen', 'deep': r'\bab (\S+) Meter Tiefe', 'high': r'\bHöhen ab (\S+) Metern',
           'hot': r'\bab (\S+) Grad Celsius', 'cold': r'\bvon (\S+) Grad Celsius und darunter',
           'bears': r'(\d+W\d+) × (\d+) Kilogramm',
           'object': r'ist ein (\w+) Gegenstand, besitzt eine RK von (\d+), (\d+) Trefferpunkte, einen '
                     r'Schadensschwellenwert von (\d+) und ist gegen ([^.]+) Schaden immun',
           'initiative': r'einen Bonus von \+(\d+) auf seinen Initiativewurf', 'moves': r'bewegt sich in seinem Zug (\S+) Meter weit',
           'dc column': 'Rettungswurf-SG', 'depth column': 'Grubentiefe', 'area column': 'Wirkungsbereich',
           'dc row': r'\bSG (\d+) auf den Stufen (\d+)–(\d+)', 'dice row': r'\((\d+W\d+)\) auf den Stufen (\d+)–(\d+)',
           'neutralized': r'den Zustand Vergiftet beendet'}}
SHIP_COLUMNS = {'en': ('Ship', 'Speed', 'Crew', 'Passengers', 'Cargo (Tons)', 'AC', 'HP', 'Damage Threshold', 'Cost'),
                'de': ('Schiff', 'Bewegungsrate', 'Besatzung', 'Passagiere', 'Fracht (Tonnen)', 'RK', 'TP',
                       'Schadensschwellenwert', 'Kosten')}
SHIP_FIELDS = ('speedMph', 'crew', 'passengers', 'cargoTons', 'ac', 'hp', 'damageThreshold')
SHIP_TEXT = {'en': (r'speed of (\S+) mph', r'crew of (\S+)', r'(\S+) passengers', r'(\S+) tons? of cargo', r'\bAC (\d+)',
                    r'(\d+) HP', r'Damage Threshold of (\d+)'),
             'de': (r'Bewegungsrate von (\S+) km/h', r'Besatzung von (\S+)', r'(\S+) Passagiere', r'(\S+) Tonnen? Fracht',
                    r'\bRK (\d+)', r'(\d+) TP', r'Schadensschwellenwert von (\d+)')}
FEET_PER_METRE = 10 / 3
KMH_PER_MPH = 1.6


def number(text, lang):
    if text in NUMBER_WORDS:
        return NUMBER_WORDS[text]
    if '/' in text:
        top, bottom = text.split('/')
        return int(top) / int(bottom)
    plain = text.replace('−', '-').replace('½', '.5')
    plain = plain.replace(',', '') if lang == 'en' else plain.replace('.', '').replace(',', '.')
    return float(plain)


def feet(text, lang):
    return shown(number(text, lang) * (1 if lang == 'en' else FEET_PER_METRE))


def degrees(fahrenheit, lang):
    return shown(fahrenheit if lang == 'en' else round((fahrenheit - 32) * 5 / 9))


def shown(value):
    return f'{round(value, 1):g}'


def english_dice(text):
    return text.replace('W', 'd')


def listed(values):
    return ', '.join(sorted(set(values))) or None


def rolled(values):
    return ', '.join(sorted(values)) or None


def damage_type(word, lang):
    return next((key for key, name in DAMAGE[lang].items() if re.match(name, word)), word)


def damages(text, lang):
    kinds = '|'.join(DAMAGE[lang].values())
    after = ' damage' if lang == 'en' else '[Ss]chaden'
    return [f'{english_dice(dice)} {damage_type(kind, lang)}'
            for dice, kind in re.findall(rf'\((\d+[dW]\d+)\) ({kinds}){after}', text)]


def span(amount, unit, lang):
    unit = next((key for key, name in UNITS[lang].items() if name == unit), unit)
    return f'{english_dice(amount) if re.fullmatch(r"\d+[dW]\d+", amount) else shown(number(amount, lang))} {unit}'


def ability(word, lang):
    return next((key for key, name in ABILITIES[lang].items() if name == word), word)


def higher_levels(text, lang):
    patterns, rows = PATTERNS[lang], []
    for _, header, cells in weights.tables(text):
        for first, *values in cells:
            parts = []
            for column, value in zip(header[1:], values):
                if column == patterns['dc column']:
                    parts.append(f'DC {value}')
                elif column == patterns['depth column']:
                    parts.append(f'depth {feet(value.split()[0], lang)}')
                elif column == patterns['area column']:
                    parts.append(f'cone {feet(re.split("[- ]", value)[0], lang)}')
                else:
                    parts += [f'{english_dice(dice)} {damage_type(kind or column, lang)}'
                              for dice, kind in re.findall(r'\((\d+[dW]\d+)\)(?: (\w+))?', value)]
            rows.append(f'{first.replace("–", "-")}: {", ".join(sorted(parts))}')
    rows += [f'{low}-{high}: DC {dc}' for dc, low, high in re.findall(patterns['dc row'], text)]
    if found := re.findall(patterns['dice row'], text):
        kinds = '|'.join(DAMAGE[lang].values())
        kind = re.search(rf'({kinds})(?: damage|schaden)', text)
        rows += [f'{low}-{high}: {english_dice(dice)} {kind and damage_type(kind[1], lang)}' for dice, low, high in found]
    return ' | '.join(rows) or None


def written(kind, text, lang, spells):
    patterns = PATTERNS[lang]
    text, *higher = re.split(patterns['higher'], text, maxsplit=1)
    lines = text.split('\n')
    prose = re.sub(patterns['neutralized'], '', text)

    def find(name, value=lambda match: match[1], flags=0):
        match = re.search(patterns[name], prose, flags)
        return match and value(match)

    def measure(name):
        return find(name, lambda match: feet(match[1], lang))

    first = re.search(patterns['first save'], prose, re.S)
    interval = re.search(patterns['interval'], prose, re.I)
    threshold = {name: find(name) for name in ('hot', 'cold')}
    facts = {
        'saving throws': rolled([f'{ability(word, lang)} {dc}' for dc, word in re.findall(patterns['save'], prose)]
                                + ([f'{ability(first[1], lang)} {first[2]}'] if first else [])),
        'checks': rolled(f'{ability(word, lang)} {skill} {dc}' for dc, word, skill in re.findall(patterns['check'], prose)),
        'damage': listed(damages(prose, lang)),
        'half damage on a success': 'yes' if find('half', lambda _: True) else None,
        'conditions': listed(name for name, pattern in CONDITIONS[lang].items() if re.search(pattern, prose))}
    if kind in ('poison', 'trap'):
        facts['conditionDuration'] = find('lasts', lambda match: span(match[1], match[2], lang))
    if kind == 'poison':
        facts['poisonType'] = POISONS[lang].get(lines[0].strip('*'), lines[0])
    if kind == 'trap':
        threats = re.findall(patterns['threat'], lines[0].lower())
        found = re.search(patterns['object'], prose)
        facts |= {
            'threats': ' | '.join(f'{SEVERITIES[lang].get(word, word)} {low}-{high}' for word, low, high in threats),
            'trigger': next(iter(re.findall(patterns['label'].format(patterns['trigger']), text, re.M)), None),
            'duration': next(iter(re.findall(patterns['label'].format(patterns['duration']), text, re.M)), None),
            'projectiles': find('projectiles', lambda match: english_dice(match[1])),
            'depth': measure('pit'), 'area': find('cone', lambda match: f'cone {feet(match[1], lang)}'),
            'higherLevels': higher_levels(higher[0], lang) if higher else None,
            'object': found and ', '.join([
                SIZES[lang].get(found[1], found[1]), *found.groups()[1:4],
                *sorted(damage_type(word, lang) for word in re.split(r'-? (?:and|und) ', found[5] + ' ')),
                f'initiative {find("initiative")}', f'speed {measure("moves")}'])}
    if kind == 'contagion':
        facts |= {'incubation': find('incubation', lambda match: span(match[1], match[2], lang)),
                  'creatureTypes': listed(name for name, pattern in CREATURES[lang].items() if re.search(pattern, prose))}
        text = '\n'.join(lines[1:])
    if kind in ('contagion', 'curse'):
        facts['endedBy'] = listed(spells.get(book.fold(name), name)
                                  for name in re.findall(r'(?<!\*)\*([^*\n]+)\*(?!\*)', text))
    if kind == 'environmental-effect':
        facts |= {
            'depth': measure('deep'), 'altitude': measure('high'),
            'temperature': listed(f'{name} {shown(number(value, lang))}' for name, value in threshold.items() if value),
            'saveInterval': interval and span('1', (interval[1] or interval[2]).capitalize() if lang == 'de' else interval[1] or interval[2], lang),
            'difficultyIncrease': find('increase'),
            'weightTolerance': find('bears', lambda match: f'{english_dice(match[1])} × '
                                                           f'{int(match[2]) * (1 if lang == "en" else 2)}')}
    return facts


def of_span(value):
    return value and f'{value.get("dice") or shown(value["amount"])} {value["unit"]}'


def of_area(value):
    return value and f'{value["shape"]} {shown(value["size"])}'


def of_row(row):
    parts = [f'DC {row["difficulty"]}'] if 'difficulty' in row else []
    parts += [f'depth {shown(row["depth"])}'] if 'depth' in row else []
    parts += [of_area(row['area'])] if 'area' in row else []
    parts += [f'{damage["dice"]} {damage["damageType"]}' for damage in row.get('damage', [])]
    return f'{row["minLevel"]}-{row["maxLevel"]}: {", ".join(sorted(parts))}'


def of_object(value):
    return value and ', '.join([value['size'], *(str(value[key]) for key in ('ac', 'hp', 'damageThreshold')),
                                *sorted(value['immunities']), f'initiative {value["initiative"]}',
                                f'speed {shown(value["speed"])}'])


def recorded(kind, entry, lang, names):
    data, rolls = entry.get('data', {}), entry.get('rolls', [])

    def of(type_):
        return [roll for roll in rolls if roll["type"] == type_]

    def slugs(field):
        return listed(value.rsplit(':', 1)[-1] for value in data.get(field, []))

    def measure(field):
        return shown(data[field]) if field in data else None

    facts = {
        'saving throws': rolled(f'{roll["stat"]} {roll["difficulty"]}' for roll in of('save')),
        'checks': rolled(f'{roll["stat"]} {names.get(roll["skill"], {}).get(lang)} {roll["difficulty"]}'
                         for roll in of('check')),
        'damage': listed(f'{roll["dice"]} {roll["damageType"]}' for roll in of('damage')),
        'half damage on a success': 'yes' if any(roll.get('onSuccess') == 'half' for roll in of('save')) else None,
        'conditions': slugs('conditions')}
    if kind in ('poison', 'trap'):
        facts['conditionDuration'] = of_span(data.get('conditionDuration'))
    if kind == 'poison':
        facts['poisonType'] = data.get('poisonType')
    if kind == 'trap':
        facts |= {
            'threats': ' | '.join(f'{threat["severity"]} {threat["minLevel"]}-{threat["maxLevel"]}'
                                  for threat in data.get('threats', [])),
            'trigger': weights.spaced(data.get('trigger', {}).get(lang, '')),
            'duration': weights.spaced(data.get('duration', {}).get(lang, '')),
            'projectiles': data.get('projectiles'), 'depth': measure('depth'), 'area': of_area(data.get('area')),
            'higherLevels': ' | '.join(map(of_row, data.get('higherLevels', []))) or None,
            'object': of_object(data.get('object'))}
    if kind == 'contagion':
        facts |= {'incubation': of_span(data.get('incubation')), 'creatureTypes': slugs('creatureTypes')}
    if kind in ('contagion', 'curse'):
        facts['endedBy'] = listed(data.get('endedBy', []))
    if kind == 'environmental-effect':
        temperature, tolerance = data.get('temperature', {}), data.get('weightTolerance')
        facts |= {
            'depth': measure('depth'), 'altitude': measure('altitude'),
            'temperature': listed(f'{name} {degrees(temperature[key], lang)}'
                                  for name, key in (('hot', 'min'), ('cold', 'max')) if key in temperature),
            'saveInterval': of_span(data.get('saveInterval')), 'difficultyIncrease': measure('difficultyIncrease'),
            'weightTolerance': tolerance and f'{tolerance["dice"]} × {tolerance["times"]}'}
    return facts


def compare(entry, lang, found, wanted):
    return [Problem('data', entry['id'], lang, f'{name} differs (extra: the text, missing: the data)',
                    f'{name} {found.get(name)}', f'{name} {wanted[name]}')
            for name in wanted if found.get(name) != wanted[name]]


def check_unread(entry, facts):
    unread = sorted(set(entry.get('data', {})) - set(facts) - {'cost'})
    return [Problem('data', entry['id'], None, f'{field} is not compared with the text', field, '') for field in unread]


def ship_facts(cells, lang):
    def value(text):
        return None if text is None or text in ('—', '−') else number(text.split()[0], lang)
    speed, *others = map(value, cells)
    return dict(zip(SHIP_FIELDS, (speed and speed / (1 if lang == 'en' else KMH_PER_MPH), *others)))


def check_ships(entries, chapters):
    problems = []
    ships = [entry for entry in entries if entry['type'] == 'vehicle']
    for lang in LANGS:
        rows = {row[0]: row[1:] for text in chapters[lang] for _, header, body in weights.tables(text)
                if tuple(header) == SHIP_COLUMNS[lang] for row in body}
        for entry in ships:
            data, name = entry['data'], entry['name'][lang]
            wanted = {field: shown(data[field]) if field in data else None for field in SHIP_FIELDS}
            wanted['cost'] = cost_of(data, lang)
            if name not in rows:
                problems.append(Problem('data', entry['id'], lang, 'is not in the table of ships', '', name))
                continue
            *cells, cost = rows[name]
            first = text_of(entry, 'description', lang).split('\n\n')[0]
            named = next((kind for kind, words in SHIP_KINDS[lang].items() if first.startswith(words)), None)
            problems += compare(entry, lang, {'kind': named}, {'kind': data.get('kind')})
            told = [match and match[1] for match in (re.search(pattern, first) for pattern in SHIP_TEXT[lang])]
            for texts, price in ((cells, cost), (told, wanted['cost'])):
                found = {field: None if value is None else shown(value) for field, value in ship_facts(texts, lang).items()}
                problems += compare(entry, lang, found | {'cost': price}, wanted)
    return problems


def check(entries, chapters, heading_of):
    problems = check_ships(entries, chapters)
    names = {entry['id']: entry['name'] for entry in entries}
    for entry in entries:
        kind = book.srd_kind(entry)
        if kind == 'vehicle':
            problems += check_unread(entry, (*SHIP_FIELDS, 'kind', 'weight'))
        if kind not in KINDS:
            continue
        for lang in LANGS:
            text = text_of(entry, 'description', lang)
            if text is None:
                continue
            spells = {book.fold(other['name'][lang]): other['id'] for other in entries if other['type'] == 'spell'}
            found, wanted = written(kind, weights.spaced(text), lang, spells), recorded(kind, entry, lang, names)
            if kind == 'poison':
                price = book.PRICE.search(heading_of(entry, lang) or '')
                found['cost'] = price and number(price[1], lang)
                wanted['cost'] = entry['data']['cost']['amount'] if entry['data']['cost']['currency'] == 'gp' else None
            problems += compare(entry, lang, found, wanted)
        problems += check_unread(entry, wanted)
    return problems
