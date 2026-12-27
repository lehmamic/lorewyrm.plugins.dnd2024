"""The texts that are written for the plugin: the summaries, the texts of the options, and the descriptions of entries
without a section of their own in the PDFs. The PDFs have no text to compare them with, so they are compared with the
data of the entry and with the SRD texts that they summarise."""
import json
import re

import book
import heads
from problem import LANGS, Problem

SUMMARY_LIMIT = 300
NUMBER = re.compile(r'\d*[dW]\d+|\d+(?:[.,]\d+)*')
MARKUP = re.compile(r'[*_`#|\[\]<>\n]|  |^\s|\s$')
MASTERY = 'dnd-2024:rule:weapon-mastery-'

CURRENCIES = {'en': {'cp': 'CP', 'sp': 'SP', 'ep': 'EP', 'gp': 'GP', 'pp': 'PP'},
              'de': {'cp': 'KM', 'sp': 'SM', 'ep': 'EM', 'gp': 'GM', 'pp': 'PM'}}
CATEGORIES = {'en': {'light': 'Light armor', 'medium': 'Medium armor', 'heavy': 'Heavy armor', 'shield': 'Shield',
                     'simple melee': 'Simple Melee weapon', 'simple ranged': 'Simple Ranged weapon',
                     'martial melee': 'Martial Melee weapon', 'martial ranged': 'Martial Ranged weapon'},
              'de': {'light': 'Leichte Rüstung', 'medium': 'Mittelschwere Rüstung', 'heavy': 'Schwere Rüstung',
                     'shield': 'Schild', 'simple melee': 'Einfache Nahkampfwaffe',
                     'simple ranged': 'Einfache Fernkampfwaffe', 'martial melee': 'Nahkampf-Kriegswaffe',
                     'martial ranged': 'Fernkampf-Kriegswaffe'}}
DAMAGE = {'en': {'bludgeoning': 'Bludgeoning damage', 'piercing': 'Piercing damage', 'slashing': 'Slashing damage'},
          'de': {'bludgeoning': 'Wuchtschaden', 'piercing': 'Stichschaden', 'slashing': 'Hiebschaden'}}
PROPERTIES = {'en': {'ammunition': 'Ammunition', 'finesse': 'Finesse', 'heavy': 'Heavy', 'light': 'Light',
                     'loading': 'Loading', 'reach': 'Reach', 'thrown': 'Thrown', 'two-handed': 'Two-Handed',
                     'versatile': 'Versatile'},
              'de': {'ammunition': 'Geschosse', 'finesse': 'Finesse', 'heavy': 'Schwer', 'light': 'Leicht',
                     'loading': 'Laden', 'reach': 'Weitreichend', 'thrown': 'Wurfwaffe', 'two-handed': 'Zweihändig',
                     'versatile': 'Vielseitig'}}
COST = {'en': r'\bcosts ([\d,]+ [A-Z]P)\b', 'de': r'\bkostet ([\d.]+ [A-Z]M)\b'}
WRITTEN = {
    'weapon': {
        'en': {'category': r'^(\w+ \w+ weapon)\.', 'cost': COST['en'],
               'damage': r'\bdeals (\S+ \w+ damage)\b',
               'range': r'normal range of (\S+) feet and a long range of (\S+) feet',
               'range of the property': r'^\*\*[^*]*\(Range (\d+)/(\d+)',
               'versatile die': r'^\*\*Versatile \((\w+)\)',
               'mastery': r'^\*\*Mastery: (\w+)\.\*\*'},
        'de': {'category': r'^([^.\n]*waffe)\.', 'cost': COST['de'],
               'damage': r'\bbewirkt (\S+ \w+schaden)\b',
               'range': r'Grundreichweite von (\S+) Metern und eine Maximalreichweite von (\S+) Metern',
               'range of the property': r'^\*\*[^*]*\(Reichweite (\d+(?:,\d)?)/(\d+(?:,\d)?)',
               'versatile die': r'^\*\*Vielseitig \((\w+)\)',
               'mastery': r'^\*\*Beherrschung \((\w+)\):\*\*'}},
    'armor': {
        'en': {'category': r'^(\w+ armor|Shield)\.', 'cost': COST['en'],
               'Armor Class': r'\bbase Armor Class is (\d+)', 'bonus': r'\+(\d+) bonus to Armor Class',
               'Dexterity': r'(plus your Dexterity modifier(?: \(maximum 2\))?)',
               'Strength': r'\bStrength score is lower than (\d+)',
               'Stealth': r'\b(Disadvantage on Dexterity \(Stealth\) checks)'},
        'de': {'category': r'^(\w+ Rüstung|Schild)\.', 'cost': COST['de'],
               'Armor Class': r'\bBasis-RK beträgt (\d+)', 'bonus': r'Bonus von \+(\d+) auf die Rüstungsklasse',
               'Dexterity': r'(plus deinen Geschicklichkeitsmodifikator(?: \(höchstens 2\))?)',
               'Strength': r'\bStärkewert niedriger als (\d+)',
               'Stealth': r'\b(Geschicklichkeitswürfen \(Heimlichkeit\) im Nachteil)'}}}
DEXTERITY = {'en': {'light': 'plus your Dexterity modifier', 'medium': 'plus your Dexterity modifier (maximum 2)'},
             'de': {'light': 'plus deinen Geschicklichkeitsmodifikator',
                    'medium': 'plus deinen Geschicklichkeitsmodifikator (höchstens 2)'}}
STEALTH = {'en': 'Disadvantage on Dexterity (Stealth) checks',
           'de': 'Geschicklichkeitswürfen (Heimlichkeit) im Nachteil'}


def text_of(owner, field, lang):
    value = owner.get(field)
    text = value.get(lang) if isinstance(value, dict) else None
    return text if isinstance(text, str) and text.strip() else None


def options_of(entry):
    """(id of the option, the option) for all fixed options of the entry, also those of nested choices."""
    def of(value):
        if isinstance(value, list):
            for item in value:
                yield from of(item)
        elif isinstance(value, dict):
            for option in value.get('options') or []:
                yield f'{entry["id"]}#{value["id"]}.{option["id"]}', option
            for item in value.values():
                yield from of(item)
    yield from of([entry.get(field) for field in ('choices', 'grants', 'progression')])


def check_missing(entries):
    problems = []
    for entry in entries:
        # The plugin writes the text of a species option itself. A test asks it for every one of them.
        in_option = ('summary',) if entry['type'] == 'species' else ('description', 'summary')
        rows = [(entry['id'], entry, ('description', 'summary'))]
        rows += [(subject, option, in_option) for subject, option in options_of(entry)]
        problems += [Problem('missing', subject, lang, f'has no {field}')
                     for subject, owner, fields in rows for field in fields for lang in LANGS
                     if text_of(owner, field, lang) is None]
    return problems


def numbers(text):
    return set(NUMBER.findall(text))


def numbers_of(entry, lang):
    """The numbers of the description and the data. The dice of the data are written as in English."""
    data = json.dumps(entry.get('data', {}))
    if lang == 'de':
        data = re.sub(r'(\d)d(\d)', r'\1W\2', data)
    return numbers(f'{text_of(entry, "description", lang) or ""} {data}')


def check_summary(subject, summary, known):
    problems = []
    for lang in LANGS:
        text = text_of({'summary': summary}, 'summary', lang)
        if text is None:
            continue
        faults = []
        if len(text) > SUMMARY_LIMIT:
            faults.append(f'has {len(text)} characters, more than {SUMMARY_LIMIT}')
        if MARKUP.search(text):
            faults.append('is not one line of plain text')
        if unknown := numbers(text) - known[lang]:
            faults.append(f'has numbers that neither the description nor the data has: {" ".join(sorted(unknown))}')
        problems += [Problem('summary', subject, lang, f'the summary {fault}') for fault in faults]
    dice = {lang: heads.dice(text_of({'summary': summary}, 'summary', lang) or '', lang) for lang in LANGS}
    if dice['en'] != dice['de'] and all(text_of({'summary': summary}, 'summary', lang) for lang in LANGS):
        problems.append(Problem('summary', subject, None, 'the summaries name different dice'))
    return problems


def check_summaries(entries):
    problems = []
    for entry in entries:
        known = {lang: numbers_of(entry, lang) for lang in LANGS}
        problems += check_summary(entry['id'], entry.get('summary'), known)
        for subject, option in options_of(entry):
            own = {lang: numbers(text_of(option, 'description', lang) or '') or known[lang] for lang in LANGS}
            problems += check_summary(subject, option.get('summary'), own)
    return problems


def check_options(entries):
    """The description of an option is a part of the text of its entry, or needs an exception with a reason."""
    problems = []
    for entry in entries:
        whole = {lang: book.fold(text_of(entry, 'description', lang) or '') for lang in LANGS}
        for subject, option in options_of(entry):
            texts = {lang: text_of(option, 'description', lang) for lang in LANGS}
            if any(text and book.fold(text).rstrip('.') not in whole[lang] for lang, text in texts.items()):
                problems.append(Problem('own', subject, None, 'the description is not a part of the text of the entry'))
            for lang, text in texts.items():
                if unknown := numbers(text or '') - numbers_of(entry, lang):
                    problems.append(Problem('own', subject, lang, 'the description has numbers that the entry does not '
                                                                  f'have: {" ".join(sorted(unknown))}'))
    return problems


def metres(feet):
    return f'{feet * 3 / 10:g}'.replace('.', ',')


def cost_of(data, lang):
    cost = data.get('cost')
    if not cost:
        return None
    amount = f'{cost["amount"]:,}'
    return f'{amount if lang == "en" else amount.replace(",", ".")} {CURRENCIES[lang][cost["currency"]]}'


def weapon_facts(entry, lang, by_id):
    data = entry['data']
    damage = entry['rolls'][0]['damage'][0]
    dice = '1' if damage['dice'] == '1d1' else damage['dice']
    versatile = data.get('versatileDice')
    reach = data.get('range')
    distances = reach and '/'.join(str(reach[key]) if lang == 'en' else metres(reach[key]) for key in ('normal', 'long'))
    mastery = by_id.get(f'{MASTERY}{data["mastery"]}')
    return {'category': CATEGORIES[lang][f'{data["category"]} {"ranged" if "ranged" in entry["tags"] else "melee"}'],
            'cost': cost_of(data, lang),
            'damage': f'{in_lang(dice, lang)} {DAMAGE[lang][damage["damageType"]]}',
            'range': distances, 'range of the property': distances,
            'versatile die': versatile and in_lang(versatile, lang),
            'mastery': mastery and mastery['name'][lang].rsplit(': ', 1)[-1],
            'properties': ', '.join(sorted(PROPERTIES[lang][key] for key in data['properties']))}


def in_lang(dice, lang):
    return dice if lang == 'en' else dice.replace('d', 'W')


def armor_facts(entry, lang, _):
    data = entry['data']

    def text(key):
        return str(data[key]) if key in data else None

    return {'category': CATEGORIES[lang][data['category']], 'cost': cost_of(data, lang),
            'Armor Class': text('baseArmorClass'), 'bonus': text('armorClassBonus'),
            'Dexterity': DEXTERITY[lang].get(data['category']), 'Strength': text('strength'),
            'Stealth': STEALTH[lang] if data.get('stealthDisadvantage') else None}


FACTS = {'weapon': weapon_facts, 'armor': armor_facts}


def written_facts(kind, text, lang):
    found = {}
    for name, pattern in WRITTEN[kind][lang].items():
        match = re.search(pattern, text, re.M)
        found[name] = match and '/'.join(match.groups())
    if kind == 'weapon':
        labels = re.findall(r'^\*\*([^*(:.]+?)(?: \([^*]*\))?[.:]\*\*', text, re.M)
        known = set(PROPERTIES[lang].values())
        found['properties'] = ', '.join(sorted(label for label in labels if label in known))
    return found


def check_facts(entries, own):
    """The description of weapons and armor against their data, and the cost in every other description of the ids in
    `own`, which are not a text of the PDFs."""
    problems = []
    by_id = {entry['id']: entry for entry in entries}
    for entry in entries:
        for lang in LANGS:
            text = text_of(entry, 'description', lang)
            if text is None:
                continue
            if entry['type'] in FACTS:
                wanted = FACTS[entry['type']](entry, lang, by_id)
                found = written_facts(entry['type'], text, lang)
            elif entry['id'] in own and 'cost' in entry.get('data', {}):
                cost = re.search(COST[lang], text)
                wanted, found = {'cost': cost_of(entry['data'], lang)}, {'cost': cost and cost.group(1)}
            else:
                continue
            problems += [Problem('data', entry['id'], lang, f'{name} differs (extra: the text, missing: the data)',
                                 f'{name} {found[name]}', f'{name} {wanted[name]}')
                         for name in wanted if found[name] != wanted[name]]
    return problems


def check(entries, own):
    return check_missing(entries) + check_summaries(entries) + check_options(entries) + check_facts(entries, own)
