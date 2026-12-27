import copy
import unittest

import exceptions
import texts


def both(en, de):
    return {'en': en, 'de': de}


def entry(kind='rule', slug='moss', **more):
    return {'id': f'dnd-2024:{kind}:{slug}', 'type': kind, 'name': both('Moss', 'Moos'),
            'description': both('Deals 2d8 damage within 30 feet.', 'Bewirkt 2W8 Schaden innerhalb von 9 Metern.'),
            'summary': both('2d8 damage within 30 feet.', '2W8 Schaden innerhalb von 9 Metern.'), **more}


def option(slug='red', **more):
    return {'id': slug, 'label': both('Red', 'Rot'), 'description': both('Deals 2d8 damage', 'Bewirkt 2W8 Schaden'),
            'summary': both('2d8 damage.', '2W8 Schaden.'), **more}


def choice(*options, slug='color'):
    return {'id': slug, 'type': 'pick', 'options': list(options)}


def rows(problems):
    return [(p.check, p.subject, p.lang) for p in problems]


class Missing(unittest.TestCase):
    def test_entry_without_a_text_in_one_language(self):
        self.assertEqual(texts.check_missing([entry()]), [])
        bare = entry(summary={'en': 'Moss.'}, description=both('Moss.', ' '))
        self.assertEqual([(p.lang, p.message) for p in texts.check_missing([bare])],
                         [('de', 'has no description'), ('de', 'has no summary')])

    def test_every_type_needs_the_texts(self):
        bare = {'id': 'dnd-2024:glass:pane', 'type': 'glass', 'name': both('Pane', 'Scheibe')}
        self.assertEqual(len(texts.check_missing([bare])), 4)

    def test_options_also_of_nested_choices(self):
        bare = {'id': 'bare', 'label': both('Bare', 'Kahl')}
        nested = option('outer', grants=[{'type': 'choice', 'choice': choice(bare, slug='inner')}])
        late = {'steps': [{'at': 3, 'choices': [choice(bare, slug='late')]}]}
        found = texts.check_missing([entry(choices=[choice(nested)], progression=late)])
        self.assertEqual({p.subject for p in found}, {'dnd-2024:rule:moss#inner.bare', 'dnd-2024:rule:moss#late.bare'})
        self.assertEqual(len(found), 8)

    def test_the_plugin_describes_the_options_of_a_species(self):
        plain = option()
        del plain['description']
        self.assertEqual(texts.check_missing([entry('species', choices=[choice(plain)])]), [])
        self.assertEqual(len(texts.check_missing([entry('feat', choices=[choice(plain)])])), 2)

    def test_an_exception_with_a_reason(self):
        rules, broken = exceptions.parse("- {check: missing, entry: 'dnd-2024:rule:moss', lang: de, reason: r}")
        found = texts.check_missing([entry(summary={'en': 'Moss.'})])
        self.assertEqual(broken + exceptions.apply(found, rules), [])


class Summaries(unittest.TestCase):
    def messages(self, en, de, **more):
        return [(p.lang, p.message) for p in texts.check_summaries([entry(summary=both(en, de), **more)])]

    def test_numbers_of_the_description(self):
        self.assertEqual(texts.check_summaries([entry()]), [])
        self.assertEqual(self.messages('Within 60 feet.', 'Innerhalb von 9 Metern.'),
                         [('en', 'the summary has numbers that neither the description nor the data has: 60')])

    def test_numbers_of_the_data(self):
        self.assertEqual(self.messages('AC 15 and 1d4.', 'RK 15 und 1W4.', data={'ac': 15, 'dice': '1d4'}), [])

    def test_dice_of_the_other_language(self):
        self.assertIn(('de', 'the summary has numbers that neither the description nor the data has: 2d8'),
                      self.messages('2d8 damage.', '2d8 Schaden.'))

    def test_dice_that_only_one_language_names(self):
        self.assertEqual(self.messages('2d8 damage.', 'Bewirkt Schaden.'),
                         [(None, 'the summaries name different dice')])

    def test_plain_text_in_one_line(self):
        for text in ('*Moss*', 'Moss\nLeaf', ' Moss', '[Moss](x)', '# Moss', 'Moss  Leaf'):
            with self.subTest(text):
                self.assertEqual(self.messages(text, 'Moos.'), [('en', 'the summary is not one line of plain text')])

    def test_length(self):
        self.assertEqual(self.messages('a' * 300, 'b' * 300), [])
        self.assertEqual(self.messages('a' * 301, 'Moos.'), [('en', 'the summary has 301 characters, more than 300')])

    def test_an_option_has_the_numbers_of_its_own_description(self):
        red = option(summary=both('Within 30 feet.', 'Innerhalb von 9 Metern.'))
        self.assertEqual(rows(texts.check_summaries([entry(choices=[choice(red)])])),
                         [('summary', 'dnd-2024:rule:moss#color.red', lang) for lang in ('en', 'de')])
        del red['description']
        self.assertEqual(texts.check_summaries([entry(choices=[choice(red)])]), [])


class Options(unittest.TestCase):
    def found(self, en, de):
        return rows(texts.check_options([entry(choices=[choice(option(description=both(en, de)))])]))

    def test_a_part_of_the_text_of_the_entry(self):
        self.assertEqual(self.found('2d8 damage.', '2W8 Schaden.'), [])

    def test_own_words_need_an_exception(self):
        self.assertEqual(self.found('It hurts.', '2W8 Schaden.'), [('own', 'dnd-2024:rule:moss#color.red', None)])

    def test_a_number_that_the_entry_does_not_have(self):
        self.assertEqual(self.found('It deals 3d8.', '2W8 Schaden.'),
                         [('own', 'dnd-2024:rule:moss#color.red', None), ('own', 'dnd-2024:rule:moss#color.red', 'en')])

    def test_the_money_and_the_spells_that_the_option_gives(self):
        spell = entry('spell', 'glow', name=both('Glow', 'Glimmen'))
        grants = [{'type': 'currency', 'currency': 'gp', 'amount': 75},
                  {'type': 'entry', 'entry': spell['id'], 'as': 'always-prepared'}]

        def found(en, de):
            owner = entry(description=both(en, de), choices=[choice(option(description=both(en, de), grants=grants))])
            return [(p.check, p.lang, p.message) for p in texts.check_options([owner, spell])]

        self.assertEqual(found('You have *Glow* and 75 GP.', 'Du hast *Glimmen* und 75 GM.'), [])
        self.assertEqual(found('You have *Glowing* and 75 GP.', 'Du hast *Glimmen* und 175 GM.'),
                         [('data', 'en', 'the description does not name Glow, which the option gives'),
                          ('data', 'de', 'the description does not name 75 GM, which the option gives')])


SPEAR = {
    'id': 'dnd-2024:weapon:pole', 'type': 'weapon', 'name': both('Pole', 'Stange'), 'tags': ['simple', 'melee'],
    'description': both(
        'Simple Melee weapon. It deals 1d6 Piercing damage, weighs 3 lb., and costs 1,500 GP. When thrown, it has a '
        'normal range of 25 feet and a long range of 60 feet.\n\n**Thrown (Range 25/60).** Throw it.\n\n'
        '**Versatile (1d8).** Two hands.\n\n**Mastery: Hum.** It hums.',
        'Einfache Nahkampfwaffe. Sie bewirkt 1W6 Stichschaden, wiegt 1,5 kg und kostet 1.500 GM. Geworfen hat sie eine '
        'Grundreichweite von 7,5 Metern und eine Maximalreichweite von 18 Metern.\n\n**Vielseitig (1W8):** Zwei Hände.'
        '\n\n**Wurfwaffe (Reichweite 7,5/18):** Wirf sie.\n\n**Beherrschung (Summen):** Sie summt.'),
    'rolls': [{'id': 'attack', 'damage': [{'dice': '1d6', 'damageType': 'piercing'}]}],
    'data': {'category': 'simple', 'properties': ['thrown', 'versatile'], 'mastery': 'hum',
             'range': {'normal': 25, 'long': 60}, 'versatileDice': '1d8', 'cost': {'amount': 1500, 'currency': 'gp'}}}
HUM = {'id': 'dnd-2024:rule:weapon-mastery-hum', 'type': 'rule', 'name': both('Mastery: Hum', 'Meisterung: Summen')}
MAIL = {
    'id': 'dnd-2024:armor:mail', 'type': 'armor', 'name': both('Mail', 'Panzer'),
    'description': both(
        'Heavy armor. Your base Armor Class is 16 while you wear it. It costs 75 GP.\n\nIf your Strength score is '
        'lower than 13, you are slow. You have Disadvantage on Dexterity (Stealth) checks while you wear it.',
        'Schwere Rüstung. Deine Basis-RK beträgt 16, solange du sie trägst. Sie kostet 75 GM.\n\nWenn dein Stärkewert '
        'niedriger als 13 ist, bist du langsam. Du bist bei Geschicklichkeitswürfen (Heimlichkeit) im Nachteil.'),
    'data': {'category': 'heavy', 'baseArmorClass': 16, 'strength': 13, 'stealthDisadvantage': True,
             'cost': {'amount': 75, 'currency': 'gp'}}}


class Facts(unittest.TestCase):
    def differences(self, item, **data):
        changed = copy.deepcopy(item)
        changed['data'].update(data)
        return [(p.lang, p.extra, p.missing) for p in texts.check_facts([changed, HUM], set())]

    def test_text_and_data_agree(self):
        self.assertEqual(self.differences(SPEAR), [])
        self.assertEqual(self.differences(MAIL), [])

    def test_each_field_of_a_weapon(self):
        for field, value, name in (('versatileDice', '1d10', 'versatile die'), ('category', 'martial', 'category'),
                                   ('properties', ['thrown'], 'properties'), ('mastery', 'buzz', 'mastery'),
                                   ('cost', {'amount': 15, 'currency': 'gp'}, 'cost')):
            with self.subTest(field):
                found = self.differences(SPEAR, **{field: value})
                self.assertEqual([lang for lang, *_ in found], ['en', 'de'])
                self.assertTrue(all(extra.startswith(name) for _, extra, _ in found))

    def test_range_in_the_sentence_and_at_the_property(self):
        self.assertEqual(self.differences(SPEAR, range={'normal': 20, 'long': 60}),
                         [('en', 'range 25/60', 'range 20/60'),
                          ('en', 'range of the property 25/60', 'range of the property 20/60'),
                          ('de', 'range 7,5/18', 'range 6/18'),
                          ('de', 'range of the property 7,5/18', 'range of the property 6/18')])

    def test_damage(self):
        other = copy.deepcopy(SPEAR)
        other['rolls'][0]['damage'][0]['dice'] = '1d4'
        self.assertEqual(self.differences(other), [('en', 'damage 1d6 Piercing damage', 'damage 1d4 Piercing damage'),
                                                   ('de', 'damage 1W6 Stichschaden', 'damage 1W4 Stichschaden')])

    def test_each_field_of_armor(self):
        for field, value, name in (('baseArmorClass', 17, 'Armor Class'), ('strength', 15, 'Strength'),
                                   ('stealthDisadvantage', False, 'Stealth'), ('armorClassBonus', 2, 'bonus'),
                                   ('cost', {'amount': 75, 'currency': 'sp'}, 'cost')):
            with self.subTest(field):
                found = self.differences(MAIL, **{field: value})
                self.assertEqual([lang for lang, *_ in found], ['en', 'de'])
                self.assertTrue(all(extra.startswith(name) for _, extra, _ in found))

    def test_dexterity_follows_the_category(self):
        self.assertIn(('en', 'Dexterity None', 'Dexterity plus your Dexterity modifier (maximum 2)'),
                      self.differences(MAIL, category='medium'))

    def test_the_cost_in_a_description_of_the_plugin(self):
        drum = {'id': 'dnd-2024:tool:tub', 'type': 'tool', 'data': {'cost': {'amount': 6, 'currency': 'gp'}},
                'description': both('A tub. It costs 6 GP.', 'Ein Bottich. Er kostet 5 GM.')}
        self.assertEqual([(p.lang, p.extra, p.missing) for p in texts.check_facts([drum], {drum['id']})],
                         [('de', 'cost 5 GM', 'cost 6 GM')])
        self.assertEqual(texts.check_facts([drum], set()), [])

    def test_the_ability_in_a_description_of_the_plugin(self):
        tub = {'id': 'dnd-2024:tool:tub', 'type': 'tool', 'data': {'ability': 'cha'},
               'description': both('You use Wisdom with it.\n\nCharisma.', 'Würfe damit führst du mit Charisma aus.')}
        self.assertEqual([(p.lang, p.extra, p.missing) for p in texts.check_facts([tub], {tub['id']})],
                         [('en', 'ability Wisdom', 'ability Charisma')])

    def test_the_ammunition(self):
        pebble = {'id': 'dnd-2024:item:pebble', 'type': 'item', 'name': both('Pebble', 'Kiesel')}
        bow = copy.deepcopy(SPEAR)
        bow['data'].update(properties=['ammunition'], ammunition=pebble['id'])
        bow['description'] = both('**Ammunition (Range 25/60; Pebble).** Load it.',
                                  '**Geschosse (Reichweite 7,5/18, Pfeil):** Lade sie.')
        found = texts.check_facts([bow, HUM, pebble], set())
        self.assertEqual([(p.lang, p.extra, p.missing) for p in found if 'ammunition' in p.extra],
                         [('de', 'ammunition Pfeil', 'ammunition Kiesel')])

    def test_incomplete_data_is_a_problem_of_the_entry(self):
        for item, field in ((SPEAR, 'mastery'), (SPEAR, 'rolls'), (SPEAR, 'category'), (MAIL, 'category')):
            with self.subTest(field):
                bare = copy.deepcopy(item)
                bare['data'].pop(field, None)
                if field == 'rolls':
                    bare['rolls'] = []
                found = texts.check_facts([bare, HUM], set())
                self.assertIn('damage None' if field == 'rolls' else f'{field} None', [p.missing for p in found])


if __name__ == '__main__':
    unittest.main()
