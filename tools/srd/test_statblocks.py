import unittest

import check
import statblocks
from test_check import block, monster


def faults(en, de):
    imp = {**monster(), 'description': {'en': en, 'de': de}}
    return [(p.check, p.lang, p.extra, p.missing) for p in statblocks.check([imp])]


ENGLISH = ('***Glass Bite.*** *Melee Attack Roll:* +5, reach 5 ft. or range 30/120 ft. *Hit:* 7 (1d8 + 3) Cold damage. '
           'DC 13, each creature in a 30-foot Cone, 1 mile away or 6 inches high.')
GERMAN = ('***Glasbiss:*** *Nahkampfangriffswurf:* +5, Reichweite 1,5 m oder Reichweite 9/36 m. *Treffer:* 7 (1W8+3) '
          'Kälteschaden. SG 13, jede Kreatur in einem Kegel von neun Metern, 1,6 Kilometer weit oder 15 Zentimeter hoch.')
GERMAN_BLOCK = block('de').replace('XP', 'EP')


class Numbers(unittest.TestCase):
    def test_the_same_in_the_words_of_each_language(self):
        self.assertEqual(faults(f'{block("en")}\n\n{ENGLISH}', f'{GERMAN_BLOCK}\n\n{GERMAN}'), [])

    def test_each_kind_of_number(self):
        for right, wrong, extra, missing in (
                ('1W8+3', '1W8+4', '7 1d8+4', '7 1d8+3'), ('7 (', '8 (', '8 1d8+3', '7 1d8+3'),
                ('+5', '+6', '+6', '+5'), ('1,5 m', '4,5 m', '15 ft', '5 ft'), ('9/36', '9/18', '60 ft', '120 ft'),
                ('neun', 'sechs', '20 ft', '30 ft'), ('SG 13', 'SG 15', 'DC 15', 'DC 13'),
                ('1,6 K', '3,2 K', '2 mi', '1 mi'), ('15 Z', '30 Z', '1 ft', '0.5 ft')):
            with self.subTest(wrong):
                self.assertEqual(faults(ENGLISH, GERMAN.replace(right, wrong)), [('statblock', 'de', extra, missing)])

    def test_the_rows_of_the_abilities_and_the_labels(self):
        self.assertEqual(faults(block('en'), GERMAN_BLOCK.replace('| Wei | 12 | +1 | +1 |', '| Wei | 12 | +1 | +3 |')),
                         [('statblock', 'de', 'row 12 +1 +3', 'row 12 +1 +1')])
        self.assertEqual(faults('**CR** 10 (XP 5,900, or 7,200 in lair; PB +4)', '**HG** 9 (EP 5.900 oder 7.100 im Hort; ÜB +4)'),
                         [('statblock', 'de', 'CR 9, XP 7100', 'CR 10, XP 7200')])


class Signs(unittest.TestCase):
    def test_a_saving_throw_without_its_sign(self):
        imp = monster()
        imp['description']['en'] = block('en').replace('| Int | 12 | +1 | +1 |', '| Int | 12 | +1 | 1 |')
        self.assertEqual([(p.lang, p.extra, p.missing) for p in check.check_data([imp])],
                         [('en', 'int save None', 'int save 1')])


if __name__ == '__main__':
    unittest.main()
