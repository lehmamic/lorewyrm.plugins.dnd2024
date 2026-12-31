import re

from problem import LANGS, Problem
from texts import ABILITIES, text_of

SAVES = {'en': r'\b(\w+) saving throw\b', 'de': r'\b(\w+?)s?rettungswurfs?\b(?!:\*)'}
HALF = {'en': r'\bhalf as much\b|\bhalf the initial damage\b', 'de': r'\bhalb so viel\b|\bdie Hälfte\b'}
COINS = {'en': {'CP': 1, 'Copper': 1, 'SP': 10, 'GP': 100}, 'de': {'KM': 1, 'Kupfer': 1, 'SM': 10, 'GM': 100}}
MATERIAL = {'en': r'^\*\*Components?:\*\* .*\bM \((.+)\)$', 'de': r'^\*\*Komponenten?:\*\* .*\bM \((.+)\)$'}


def saves_of_text(text, lang):
    """A saving throw that somebody has Advantage on is in the plural, and one of a stat block is a label."""
    keys = {name: key for key, name in ABILITIES[lang].items()}
    found = [(keys[m.group(1)], m) for m in re.finditer(SAVES[lang], text) if m.group(1) in keys]
    ends = [m.start() for _, m in found[1:]] + [len(text)]
    return by_ability((key, re.search(HALF[lang], text[m.end():end], re.I)) for (key, m), end in zip(found, ends))


def saves_of_rolls(rolls):
    return by_ability((roll['stat'], roll.get('onSuccess') == 'half') for roll in rolls if roll['type'] == 'save')


def by_ability(saves):
    halved = {}
    for ability, is_half in saves:
        halved[ability] = halved.get(ability, False) or bool(is_half)
    return ', '.join(f'{ability} {"half" if is_half else "none"}' for ability, is_half in sorted(halved.items()))


def copper_price_of_text(text, lang):
    material = re.search(MATERIAL[lang], text, re.M)
    price = material and re.search(rf'(\d[\d.,]*)\+? ({"|".join(COINS[lang])})', material.group(1))
    return int(re.sub(r'\D', '', price.group(1))) * COINS[lang][price.group(2)] if price else None


def check(entries):
    problems = []
    for entry in entries:
        if entry['type'] != 'spell':
            continue
        rolled = saves_of_rolls(entry.get('rolls') or [])
        ids = {roll['id'] for roll in entry.get('rolls') or [] if roll['type'] == 'save'}
        for roll in entry.get('rolls') or []:
            if (named := (roll.get('data') or {}).get('save')) and named not in ids:
                problems.append(Problem('save', entry['id'], None, f'the damage "{roll["id"]}" names no saving throw of the spell',
                                        ', '.join(sorted(ids)), named))
        cost = entry['data']['components'].get('materialCostGp')
        for lang in LANGS:
            text = text_of(entry, 'description', lang)
            if text is None:
                continue
            text = text.replace('\xa0', ' ')
            if (asked := saves_of_text(text, lang)) != rolled:
                problems.append(Problem('save', entry['id'], lang, 'the saving throws of the text differ from the rolls',
                                        asked, rolled))
            if (price := copper_price_of_text(text, lang)) != (None if cost is None else round(cost * 100)):
                problems.append(Problem('data', entry['id'], lang, 'the price of the material differs from the data',
                                        'none' if price is None else f'{price} CP', 'none' if cost is None else f'{cost} GP'))
    return problems
