import unittest

import spells


def both(en, de):
    return {'en': en, 'de': de}


def save(stat, success='none'):
    return {'id': f'{stat}-save', 'type': 'save', 'stat': stat, 'onSuccess': success}


def spell(text, *rolls, **components):
    return {'id': 'dnd-2024:spell:glass-rain', 'type': 'spell', 'description': text, 'rolls': list(rolls),
            'data': {'components': components}}


def faults(entry):
    return [(p.check, p.lang, p.extra, p.missing) for p in spells.check([entry])]


SHARDS = both('Each creature makes a Dexterity saving throw, taking 3d6 damage on a failed save or half as much on a success.',
              'Jede Kreatur führt einen Geschicklichkeitsrettungswurf aus. Misslingt er, erleidet sie 3W6, anderenfalls die Hälfte.')
GLARE = both('It must succeed on a Wisdom saving throw or see glass.',
             'Sie muss einen Weisheitsrettungswurf bestehen, oder sie sieht Glas.')
TWO = both(f'{SHARDS["en"]}\n\n{GLARE["en"]}', f'{SHARDS["de"]}\n\n{GLARE["de"]}')


class Saves(unittest.TestCase):
    def test_rolls_of_every_save_fit(self):
        self.assertEqual(faults(spell(TWO, save('dex', 'half'), save('wis'))), [])

    def test_a_second_save_without_a_roll(self):
        self.assertEqual(faults(spell(TWO, save('dex', 'half'))),
                         [('save', lang, 'dex half, wis none', 'dex half') for lang in ('en', 'de')])

    def test_another_ability(self):
        self.assertEqual(faults(spell(GLARE, save('str'))),
                         [('save', lang, 'wis none', 'str none') for lang in ('en', 'de')])

    def test_half_damage_belongs_to_the_save_before_it(self):
        self.assertEqual(faults(spell(TWO, save('dex'), save('wis', 'half'))),
                         [('save', lang, 'dex half, wis none', 'dex none, wis half') for lang in ('en', 'de')])

    def test_half_damage_in_a_table_after_the_save(self):
        table = both('Make a Dexterity saving throw.\n\n| 1 | Successful Save: Half as much damage. |',
                     'Führe einen Geschicklichkeitsrettungswurf aus.\n\n| 1 | Erfolg: Halb so viel Schaden. |')
        self.assertEqual(faults(spell(table, save('dex', 'half'))), [])

    def test_two_saves_of_one_ability_are_compared_as_one(self):
        again = both(f'{SHARDS["en"]} Later it makes a Dexterity saving throw.',
                     f'{SHARDS["de"]} Später führt sie einen Geschicklichkeitsrettungswurf aus.')
        self.assertEqual(faults(spell(again, save('dex', 'half'))), [])
        self.assertEqual(faults(spell(again, save('dex', 'half'), save('dex'))), [])

    def test_advantage_on_saves_asks_for_none(self):
        text = both('The target has Advantage on Strength and Dexterity saving throws.',
                    'Das Ziel ist bei Stärke- und Geschicklichkeitsrettungswürfen im Vorteil.')
        self.assertEqual(faults(spell(text)), [])
        self.assertEqual(faults(spell(text, save('dex'))), [('save', lang, '', 'dex none') for lang in ('en', 'de')])

    def test_a_save_of_a_stat_block_is_that_of_the_monster(self):
        text = both('***Shatter.*** *Constitution Saving Throw:* DC 10. *Success:* Half damage.',
                    '***Zersplittern:*** *Konstitutionsrettungswurf:* SG 10. *Erfolg:* Halber Schaden.')
        self.assertEqual(faults(spell(text)), [])

    def test_a_damage_names_a_save_of_the_spell(self):
        text = both('It makes a Dexterity saving throw.', 'Sie führt einen Geschicklichkeitsrettungswurf aus.')
        damage = {'id': 'cold', 'type': 'damage', 'dice': '1d6'}
        self.assertEqual(faults(spell(text, save('dex'), {**damage, 'data': {'save': save('dex')['id']}})), [])
        self.assertEqual(faults(spell(text, save('dex'), {**damage, 'data': {'save': 'glass'}})),
                         [('save', None, save('dex')['id'], 'glass')])


def material(en, de):
    return both(f'**Components:** V, S, M ({en})\n\nIt rains.', f'**Komponenten:** V, G, M ({de})\n\nEs regnet.')


class Prices(unittest.TestCase):
    def test_prices(self):
        for text, cost in ((material('glass worth 1,000+ GP', 'Glas im Wert von mindestens 1.000 GM'), 1000),
                           (material('one 150+ GP pane for each corpse', 'eine Scheibe im Wert von 150 GM je Leiche'), 150),
                           (material('a pane worth 1+ CP', 'eine Scheibe im Wert von mindestens 1 KM'), .01),
                           (material('2 Copper Pieces', '2 Kupfermünzen'), .02),
                           (material('a pane worth 3 SP', 'eine Scheibe im Wert von 3 SM'), .3)):
            with self.subTest(text['en']):
                self.assertEqual(faults(spell(text, materialCostGp=cost)), [])

    def test_a_price_that_the_data_does_not_have(self):
        self.assertEqual(faults(spell(material('a pane worth 1+ CP', 'eine Scheibe für 1 KM'))),
                         [('data', lang, '1 CP', 'none') for lang in ('en', 'de')])

    def test_a_price_that_the_text_does_not_have(self):
        self.assertEqual(faults(spell(material('a pane', 'eine Scheibe'), materialCostGp=5)),
                         [('data', lang, 'none', '5 GP') for lang in ('en', 'de')])


if __name__ == '__main__':
    unittest.main()
