import re

DICE = {'en': re.compile(r'(?<!\w)(\d*)[dD](\d+)'), 'de': re.compile(r'(?<!\w)(\d*)W(\d+)')}
SCHOOLS = {'abjuration': 'bann', 'conjuration': 'beschwörung', 'divination': 'erkenntnis', 'enchantment': 'verzauberung',
           'evocation': 'hervorrufung', 'illusion': 'illusion', 'necromancy': 'nekromantie', 'transmutation': 'verwandlung'}
CLASSES = {'bard': 'barde', 'cleric': 'kleriker', 'druid': 'druide', 'paladin': 'paladin', 'ranger': 'waldläufer',
           'sorcerer': 'zauberer', 'warlock': 'hexenmeister', 'wizard': 'magier'}
CATEGORIES = {'armor': 'rüstung', 'weapon': 'waffe', 'wondrous item': 'wundersamer gegenstand', 'potion': 'trank',
              'ring': 'ring', 'rod': 'zepter', 'scroll': 'schriftrolle', 'staff': 'stab', 'wand': 'zauberstab'}
RARITIES = {'common': 'gewöhnlich', 'uncommon': 'ungewöhnlich', 'rare': 'selten', 'very rare': 'sehr selten',
            'legendary': 'legendär', 'artifact': 'artefakt', 'rarity varies': 'seltenheit variiert'}
SPELL_LABELS = {'en': ('Casting Time', 'Range', 'Components?', 'Duration'),
                'de': ('Zeitaufwand', 'Reichweite', 'Komponenten?', 'Wirkungsdauer')}
KINDS = ('spell', 'monster', 'magic-item')


def dice(markdown, lang):
    """Which dice the text names. Not how often, since a table that breaks over a page repeats its head in one
    language only, and without the d20, which either language may name where the other says 'the roll'."""
    return {f'{a or 1}d{b}' for a, b in DICE[lang].findall(markdown) if b != '20'}


def spell_details(markdown, lang):
    """The paragraphs with the casting time, range, components and duration of a spell that do not hold exactly one of them,
    in this order."""
    labels = SPELL_LABELS[lang]
    rows = markdown.split('\n\n')[1:len(labels) + 1]
    rows += [''] * (len(labels) - len(rows))
    return [row for label, row in zip(labels, rows)
            if not re.fullmatch(rf'\*\*{label}:\*\* \S.*', row) or len(re.findall(rf'\b(?:{"|".join(labels)}):', row)) > 1]


def head(kind, markdown, lang):
    """Level, school and classes of a spell, category, rarity and attunement of an item, AC, HP and ability scores
    of a monster, as the same German words for both languages. None if the text has no such head."""
    first = markdown.split('\n')[0].lower()
    if kind == 'monster':
        ac = re.search(r'\*\*(?:AC|RK)\*\* (\d+)', markdown)
        hp = re.search(r'\*\*(?:HP|TP)\*\* (\d+)', markdown)
        scores = re.findall(r'^\| \S+ \| (\d+) \|', markdown, re.M)
        return (ac.group(1), hp.group(1), tuple(scores)) if ac and hp and scores else None
    if kind == 'spell':
        if lang == 'en':
            m = re.search(r'level (\d) (\w+)|(\w+) cantrip', first)
            if not m:
                return None
            level, school = (m.group(1), m.group(2)) if m.group(1) else ('0', m.group(3))
            school = SCHOOLS.get(school)
            classes = sorted(CLASSES[c] for c in re.findall(r'\b(%s)\b' % '|'.join(CLASSES), first))
        else:
            m = re.search(r'(\d)\. grades', first)
            level = m.group(1) if m else '0' if 'zaubertrick' in first else None
            school = next((v for v in SCHOOLS.values() if v[:5] in first), None)
            classes = sorted(set(re.findall(r'\b(%s)\b' % '|'.join(CLASSES.values()), first)))
        return (level, school, tuple(classes)) if level and school else None
    if lang == 'en':
        category = next((v for k, v in CATEGORIES.items() if first.strip('*').startswith(k)), None)
        rarities = re.findall(r'\b(very rare|uncommon|common|rare|legendary|artifact|rarity varies)\b', first)
        rarities = [RARITIES[r] for r in rarities]
        attune = 'attunement' in first
    else:
        category = next((v for v in sorted(CATEGORIES.values(), key=len, reverse=True)
                         if first.strip('*').startswith(v)), None)
        rarities = re.findall(r'(seltenheit variiert|sehr selten|ungewöhnlich|gewöhnlich|selten|legendär|artefakt)', first)
        attune = 'einstimmung' in first
    return (category, tuple(rarities), attune) if category and rarities else None
