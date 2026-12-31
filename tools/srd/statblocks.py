"""The numbers of a stat block, compared between the two languages: a misprint in one PDF stands out against the other."""
import re
from collections import Counter
from fractions import Fraction

from problem import Problem
from texts import text_of

NUMBER_WORDS = {
    'en': {word: n for n, word in enumerate(('one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'), 1)},
    'de': {'einen': 1, 'einem': 1, **{word: n for n, word in enumerate(
        ('zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf'), 2)}}}
UNITS = {'en': (('ft', r'(?:feet|foot|ft)', 1), ('ft', r'inch(?:es)?', Fraction(1, 12)), ('mi', r'miles?', 1)),
         'de': (('ft', r'(?:Metern?|m)', Fraction(10, 3)), ('ft', r'Zentimetern?', Fraction(1, 30)),
                ('mi', r'Kilometern?', Fraction(5, 8)))}
AMOUNT = {'en': r'\d[\d,]*', 'de': r'\d[\d.]*(?:,\d+)?'}
MARKS = {'en': {'AC': r'\*\*AC\*\* (\d+)', 'DC': r'\bDC (\d+)', 'CR': r'\*\*CR\*\* ([\d/]+)',
                'XP': r'\bXP ([\d,]*\d)|\(([\d,]*\d) XP\b|\bor ([\d,]*\d) in lair\b',
                'Initiative score': r'\*\*Initiative\*\* \S+ \((\d+)\)', 'Passive Perception': r'Passive Perception (\d+)',
                'flat damage': r'\*Hit:\* (\d+) (?!\()', 'Recharge': r'\(Recharge ([\d-]+)\)', 'uses': r'(\d+)/Day\b',
                'Legendary Action uses': r'Legendary Action Uses: (\d+)', 'in lair': r'\((\d+) in Lair\)',
                'spell level': r'\blevel (\d) version'},
         'de': {'AC': r'\*\*RK\*\* (\d+)', 'DC': r'\bSG[ -](\d+)', 'CR': r'\*\*HG\*\* ([\d/]+)',
                'XP': r'\bEP ([\d.]*\d)|\(([\d.]*\d) EP\b|\boder ([\d.]*\d) im Hort\b',
                'Initiative score': r'\*\*Initiative\*\* \S+ \((\d+)\)', 'Passive Perception': r'Passive Wahrnehmung (\d+)',
                'flat damage': r'\*Treffer:\* (\d+) (?!\()', 'Recharge': r'\(Aufladung ([\d-]+)\)', 'uses': r'(\d+)-mal täglich\b',
                'Legendary Action uses': r'Anwendungen legendärer Aktionen: (\d+)', 'in lair': r'\((\d+) im Hort\)',
                'spell level': r'\bVersion des (\d)\. Grades'}}
DICE = re.compile(r'(?:(\d+) ?\()?\b(\d+)[dW](\d+)(?: ?([+-]) ?(\d+))?')
TABLE_ROW = re.compile(r'^\| *\w+ *\|([^|]*\d[^|]*)\|([^|]*)\|([^|]*)\|$', re.M)


def plain(markdown):
    return re.sub(r'[−–]', '-', markdown.replace('\xa0', ' '))


def distances(text, lang):
    words = NUMBER_WORDS[lang]
    amount = rf'{AMOUNT[lang]}|\b(?:{"|".join(words)})\b'
    for unit, name, factor in UNITS[lang]:
        for found in re.findall(rf'((?:{amount})(?:/{AMOUNT[lang]})?)\+?[ -]{name}(?!\w)', text):
            for part in found.split('/'):
                digits = part.replace(',', '') if lang == 'en' else part.replace('.', '').replace(',', '.')
                yield f'{float(round((words.get(part) or Fraction(digits)) * factor, 1)):g} {unit}'


def numbers(markdown, lang):
    text = plain(markdown)
    found = Counter(f'row {" ".join(cell.strip() for cell in row)}' for row in TABLE_ROW.findall(text))
    text = TABLE_ROW.sub('', text)
    found.update(f'{average + " " if average else ""}{count}d{sides}{sign}{bonus}'
                 for average, count, sides, sign, bonus in DICE.findall(text))
    for label, pattern in MARKS[lang].items():
        found.update(f'{label} {re.sub("[.,]", "", "".join(match) if isinstance(match, tuple) else match)}'
                     for match in re.findall(pattern, text))
    found.update(re.findall(r'(?<!\w)[+-]\d+', DICE.sub('', text)))
    found.update(distances(text, lang))
    return found


def check(entries):
    problems = []
    for entry in entries:
        texts = {lang: text_of(entry, 'description', lang) for lang in ('en', 'de')}
        if entry['type'] != 'monster' or None in texts.values():
            continue
        english, german = (numbers(text, lang) for lang, text in texts.items())
        if english != german:
            extra, missing = (', '.join(sorted(rest.elements())) for rest in (german - english, english - german))
            problems.append(Problem('statblock', entry['id'], 'de',
                                    'the numbers differ from the English text (extra: only in the German text, '
                                    'missing: only in the English text)', extra, missing))
    return problems
