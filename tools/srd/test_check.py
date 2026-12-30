import hashlib
import json
import tempfile
import unittest
from pathlib import Path

import book
import check
import exceptions
from problem import Problem


def entry(kind, slug, en, de=None, text=None, data=None, **more):
    out = {'id': f'dnd-2024:{kind}:{slug}', 'type': kind, 'name': {'en': en, 'de': de or en}, 'data': data or {}, **more}
    if text:
        out['description'] = {'en': text[0], 'de': text[1]}
    return out


def books(*rows, text=('', '')):
    out = {'en': book.Book({}, book.fold(text[0])), 'de': book.Book({}, book.fold(text[1]))}
    for kind, en, de, en_text, de_text, *where in rows:
        owners, level = where or ((None, None), 0)
        for lang, name, markdown, owner in (('en', en, en_text, owners[0]), ('de', de, de_text, owners[1])):
            out[lang].entries[book.key(kind, name, owner, level)] = book.PdfEntry(name, markdown, 1, owner, level)
    return out


def rule(en_text='Roll 1d6.', de_text='Würfle 1W6.'):
    return entry('rule', 'moss', 'Moss', 'Moos', (en_text, de_text))


MOSS = books(('rule', 'Moss [Hazard]', 'Moos (Gefahr)', 'Roll 1d6.', 'Würfle 1W6.'))


def block(lang, save='+1', hit_dice=None):
    ac, hp, cr = check.STAT_LABELS[lang]
    rows = '\n'.join(f'| {label} | 12 | +1 | {save} |' for label in check.ABILITIES[lang])
    dice = hit_dice or ('2d8 + 2' if lang == 'en' else '2W8+2')
    return f'**{ac}** 13 **Initiative** −1 (9)\n\n**{hp}** 11 ({dice})\n\n|  |  | MOD | SAVE |\n|---|---|---|---|\n' \
           f'{rows}\n\n**{cr}** 1/4 (XP 50)'


def monster(**data):
    stats = {'score': 12, 'mod': 1, 'save': 1}
    return entry('monster', 'imp', 'Imp', text=(block('en'), block('de')), data={
        'ac': 13, 'initiative': -1, 'hp': 11, 'hpDice': '2d8+2', 'cr': 0.25,
        'abilities': {key: dict(stats) for key in check.ABILITY_KEYS}, **data})


def spirit(armor=('13 + 2', '13 + 2'), xp=0):
    ratings = ('**CR** None (XP 0)', '**HG** Keiner (EP 0)')
    texts = [block(lang).replace('** 13 **', f'** {ac} **').rsplit('\n\n', 1)[0] + f'\n\n{rating}'
             for lang, ac, rating in zip(check.LANGS, armor, ratings)]
    out = monster(xp=xp)
    del out['data']['ac'], out['data']['cr']
    return {**out, 'id': 'dnd-2024:monster:moss-spirit', 'name': {'en': 'Moss Spirit', 'de': 'Moosgeist'},
            'description': dict(zip(check.LANGS, texts))}


def summoning(creature):
    texts = [f'{intro}\n\n**{creature["name"][lang]}**\n\n{creature["description"][lang]}'
             for lang, intro in zip(check.LANGS, ('Call it.', 'Rufe ihn.'))]
    return entry('spell', 'call-moss', 'Call Moss', 'Moos rufen', texts)


def subjects(problems):
    return [p.subject for p in problems]


class Lists(unittest.TestCase):
    names = {'rules': ['Moss [Hazard]'], 'features': ['Wizard/1/Spellcasting'], 'classes': ['Wizard']}
    wizard = entry('class', 'wizard', 'Wizard', 'Magier')
    casting = entry('feature', 'wizard-spellcasting', 'Spellcasting', data={'class': 'wizard', 'level': 1})

    def test_every_name_has_an_entry_and_every_entry_a_name(self):
        shared = entry('feature', 'spellcasting', 'Spellcasting', data={'prerequisiteOnly': True})
        self.assertEqual(check.check_lists([rule(), self.wizard, self.casting, shared], self.names), [])

    def test_missing_and_unlisted(self):
        other = entry('rule', 'fern', 'Fern')
        self.assertEqual(subjects(check.check_lists([self.wizard, self.casting, other], self.names)),
                         ['dnd-2024:rule:fern', 'rules/Moss [Hazard]'])

    def test_feature_is_keyed_by_owner_and_level(self):
        late = entry('feature', 'wizard-spellcasting', 'Spellcasting', data={'class': 'wizard', 'level': 2})
        self.assertEqual(subjects(check.check_lists([rule(), self.wizard, late], self.names)),
                         ['dnd-2024:feature:wizard-spellcasting', 'features/Wizard/1/Spellcasting'])

    def test_split_feat_needs_all_its_lists(self):
        feats = [entry('feat', f'magic-initiate-{c}', f'Magic Initiate ({c.title()})') for c in ('cleric', 'druid')]
        self.assertEqual(subjects(check.check_lists(feats, {'feats': ['Magic Initiate']})), ['feats/Magic Initiate'])

    def test_heading_without_entry(self):
        self.assertEqual(check.check_headings([rule()], MOSS), [])
        found = books(('rule', 'Moss [Hazard]', 'Moos (Gefahr)', '', ''), ('rule', 'Fern [Hazard]', 'Farn (Gefahr)', '', ''),
                      ('feature', 'Moss Lore', 'Mooskunde', '', '', ('Wizard', 'Magier'), 3))
        problems = check.check_headings([rule()], found)
        self.assertEqual([(p.check, p.lang, p.subject) for p in problems],
                         [('list', 'en', 'rule/Fern [Hazard]'), ('list', 'en', 'feature/Wizard/3/Moss Lore'),
                          ('list', 'de', 'rule/Farn (Gefahr)'), ('list', 'de', 'feature/Magier/3/Mooskunde')])


class Texts(unittest.TestCase):
    def test_markdown_and_layout_do_not_count(self):
        found = books(('rule', 'Moss', 'Moos', '**Roll**  1d6.\n\n| a b | c |\n|---|---|', 'Würfle 1W6.'))
        self.assertEqual(check.check_texts([rule('Roll 1d6.\n\n| c |\n|---|\n| b a |')], found), [])

    def test_changed_word_and_sign(self):
        problem = check.check_texts([rule('Roll −1d6.')], MOSS)[0]
        self.assertEqual((problem.check, problem.lang, problem.extra, problem.missing), ('text', 'en', '', '−'))
        problem = check.check_texts([rule(de_text='Werfe 1W6.')], MOSS)[0]
        self.assertEqual((problem.lang, problem.extra, problem.missing), ('de', 'Würfle', 'Werfe'))

    def test_table_cells_are_counted(self):
        found = books(('rule', 'Moss', 'Moos', '| 2 | 2 |', 'Würfle 1W6.'))
        problem = check.check_texts([rule('| 2 | 3 |')], found)[0]
        self.assertEqual((problem.extra, problem.missing), ('[table] 2', '[table] 3'))

    def test_paragraphs_are_those_of_the_page(self):
        found = books(('rule', 'Moss', 'Moos', 'It grows. It sleeps.\n\nRoll:\n- Stone\n- Leaf\n\nIt ends.', 'Würfle 1W6.'))

        def differences(text):
            return [(p.lang, p.extra, p.missing) for p in check.check_texts([rule(text)], found)]
        self.assertEqual(differences('It grows. It sleeps.\n\nRoll:\n\n- Stone\n- Leaf\n\nIt ends.'), [])
        self.assertEqual(differences('It grows.\n\nIt sleeps.\n\nRoll:\n\n- Stone\n- Leaf\n\nIt ends.'),
                         [('en', '', 'It sleeps. Roll:')])
        self.assertEqual(differences('It grows. It sleeps. Roll:\n\n- Stone\n- Leaf It ends.'),
                         [('en', 'Roll: Stone Leaf It … It ends.', '')])
        self.assertEqual(differences('It grows. It sleeps.\n\nRoll:\n\n• Stone • Leaf\n\nIt ends.'),
                         [('en', 'Stone Leaf It ends. … Leaf It ends.', '')])

    def test_list_that_the_page_prints_in_columns_without_bullets(self):
        found = books(('rule', 'Moss', 'Moos', 'Roll:\n\nStone Leaf', 'Würfle 1W6.'))
        self.assertEqual(check.check_texts([rule('Roll:\n\n- Stone\n- Leaf')], found), [])

    def test_broken_word_and_type_without_section(self):
        self.assertIn('U+00AD', check.check_texts([rule(de_text='Wür\u00adfle 1W6.')], MOSS)[0].message)
        item = entry('item', 'rope', 'Rope', text=('A rope.', 'Ein Seil.'))
        self.assertEqual(check.check_texts([item], MOSS), [])


class Names(unittest.TestCase):
    def test_heading_without_its_category(self):
        self.assertEqual(check.check_names([rule()], MOSS), [])

    def test_wrong_german_name(self):
        wrong = entry('rule', 'moss', 'Moss', 'Farn')
        self.assertEqual([(p.check, p.lang) for p in check.check_names([wrong], MOSS)], [('name', 'de')])

    def test_names_and_roll_labels_occur_in_the_text(self):
        found = books(text=('a rope and a swing', 'ein Seil und ein Schwung'))
        rope = entry('item', 'rope', 'Rope', 'Seil', rolls=[{'id': 'hit', 'label': {'en': 'Swing', 'de': 'Schwung'}}])
        self.assertEqual(check.check_names([rope], found), [])
        rope = entry('item', 'rope', 'Rope', 'Sei', rolls=[{'id': 'hit', 'label': {'en': 'Swung', 'de': 'Schwung'}}])
        self.assertEqual([p.lang for p in check.check_names([rope], found)], ['de', 'en'])

    def test_feature_pairs_with_its_owner_and_level(self):
        wizard = entry('class', 'wizard', 'Wizard', 'Magier')
        casting = entry('feature', 'wizard-spellcasting', 'Spellcasting', 'Zauberwirken',
                        data={'class': 'wizard', 'level': 1})
        found = books(('class', 'Wizard', 'Magier', '', ''),
                      ('feature', 'Spellcasting', 'Zauberwirken', '', '', ('Wizard', 'Magier'), 1))
        self.assertEqual(check.check_names([wizard, casting], found), [])
        casting['data']['level'] = 3
        self.assertEqual(len(check.check_names([wizard, casting], found)), 2)


class Headings(unittest.TestCase):
    pinned = "- {check: heading, entry: 'dnd-2024:rule:moss', lang: de, reason: r, extra: Mops (Gefahr), missing: Moos}"

    def problems(self, entries, heading='Mops', pinned=pinned):
        found = books(('rule', 'Moss [Hazard]', f'{heading} (Gefahr)', 'Roll 1d6.', 'Würfle 1W6.'))
        rules, broken = exceptions.parse(pinned)
        check.name_other_headings(entries, found, rules)
        problems = check.check_headings(entries, found) + check.check_names(entries, found) + check.check_texts(entries, found)
        return [p.check for p in broken + exceptions.apply(problems, rules)]

    def test_another_heading_needs_the_exception(self):
        self.assertEqual(self.problems([rule()]), [])
        self.assertEqual(self.problems([rule()], pinned=''), ['list', 'name'])

    def test_the_text_below_it_is_still_compared(self):
        self.assertEqual(self.problems([rule(de_text='Würfle 1W8.')]), ['text'])

    def test_the_exception_pins_the_heading_and_the_name(self):
        self.assertEqual(self.problems([rule()], heading='Farn'), ['list', 'name', 'exception'])
        self.assertEqual(self.problems([entry('rule', 'moss', 'Moss', 'Flechte', ('Roll 1d6.', 'Würfle 1W6.'))]),
                         ['heading', 'exception'])

    def test_an_exception_that_is_not_needed(self):
        self.assertEqual(self.problems([rule()], heading='Moos'), ['exception'])

    def test_the_heading_of_another_entry(self):
        other = entry('rule', 'pug', 'Pug', 'Mops', ('Roll 1d6.', 'Würfle 1W6.'))
        self.assertIn('name', self.problems([rule(), other]))


class Traits(unittest.TestCase):
    species = entry('species', 'moth', 'Moth', 'Motte', (
        '**Size:** Small\n\n***Wings.*** You have wings.\n\nThey are grey.\n\n***Glow.*** You glow.',
        '**Größe:** Klein\n\n***Leuchten:*** Du leuchtest.\n\n***Flügel:*** Du hast Flügel.\n\nSie sind grau.'))

    def trait(self, slug, en, de, text):
        return entry('feature', f'moth-{slug}', en, de, text, data={'species': 'moth'})

    def traits(self):
        return [self.trait('wings', 'Wings', 'Flügel',
                           ('You have wings.\n\nThey are grey.', 'Du hast Flügel.\n\nSie sind grau.')),
                self.trait('glow', 'Glow', 'Leuchten', ('You glow.', 'Du leuchtest.'))]

    def differences(self, *traits):
        return [(p.subject, p.lang, p.extra, p.missing) for p in check.check_traits([self.species, *traits])]

    def test_blocks_of_the_text_in_any_order(self):
        self.assertEqual(self.differences(*self.traits()), [])

    def test_changed_trait_in_one_language(self):
        wings, glow = self.traits()
        glow['description']['de'] = 'Du strahlst.'
        self.assertEqual(self.differences(wings, glow),
                         [('dnd-2024:species:moth', 'de', 'Leuchten: Du leuchtest.', 'Leuchten: Du strahlst.')])

    def test_name_that_is_not_the_heading(self):
        wings, glow = self.traits()
        glow['name']['en'] = 'Shine'
        self.assertEqual(self.differences(wings, glow),
                         [('dnd-2024:species:moth', 'en', 'Glow: You glow.', 'Shine: You glow.')])

    def test_missing_trait(self):
        self.assertEqual(self.differences(self.traits()[0]),
                         [('dnd-2024:species:moth', 'en', 'Glow: You glow.', ''),
                          ('dnd-2024:species:moth', 'de', 'Leuchten: Du leuchtest.', '')])

    def test_doubled_trait(self):
        wings, glow = self.traits()
        self.assertEqual(self.differences(wings, glow, glow),
                         [('dnd-2024:species:moth', 'en', '', 'Glow: You glow.'),
                          ('dnd-2024:species:moth', 'de', '', 'Leuchten: Du leuchtest.')])

    def test_trait_of_no_species(self):
        stray = entry('feature', 'fern-glow', 'Glow', data={'species': 'fern'})
        self.assertEqual([p.subject for p in check.check_traits([stray])], ['dnd-2024:feature:fern-glow'])

    def test_traits_need_no_name_in_the_lists(self):
        self.assertEqual(check.check_lists(self.traits(), {}), [])


class SplitFeats(unittest.TestCase):
    def test_name_is_the_heading_and_the_class(self):
        cleric = entry('class', 'cleric', 'Cleric', 'Kleriker')
        feat = entry('feat', 'magic-initiate-cleric', 'Magic Initiate (Cleric)', 'Eingeweiht (Kleriker)')
        found = books(('class', 'Cleric', 'Kleriker', '', ''), ('feat', 'Magic Initiate', 'Eingeweiht', '', ''))
        self.assertEqual(check.check_names([cleric, feat], found), [])
        feat['name']['de'] = 'Eingeweiht (Druide)'
        self.assertEqual([p.lang for p in check.check_names([cleric, feat], found)], ['de'])


class Pairing(unittest.TestCase):
    def test_same_dice(self):
        self.assertEqual(check.check_pairing([rule('Roll a d6 and 2d8.', 'Würfle mit 1W6 und 2W8.')]), [])

    def test_other_dice(self):
        problem = check.check_pairing([rule(de_text='Würfle 1W8.')])[0]
        self.assertEqual((problem.extra, problem.missing), ('1d6', '1d8'))

    def test_other_head(self):
        self.assertEqual(check.check_pairing([monster()]), [])
        other = monster()
        other['description']['de'] = block('de').replace('**RK** 13', '**RK** 14')
        self.assertIn('heads differ', check.check_pairing([other])[0].message)


class Spells(unittest.TestCase):
    en = ('*Illusion Cantrip (Bard)*', '**Casting Time:** Action', '**Range:** Touch', '**Component:** V',
          '**Duration:** 1 minute', 'Moss grows. Its range: far.')
    de = ('*Zaubertrick der Illusion (Barde)*', '**Zeitaufwand:** Aktion', '**Reichweite:** Berührung',
          '**Komponenten:** V, G', '**Wirkungsdauer:** 1 Minute', 'Moos wächst.')

    def langs(self, en, de):
        return [p.lang for p in check.check_spells([entry('spell', 'moss', 'Moss', text=(en, de)), rule()])]

    def test_each_detail_is_a_paragraph(self):
        self.assertEqual(self.langs('\n\n'.join(self.en), '\n\n'.join(self.de)), [])

    def test_glued_details(self):
        good = '\n\n'.join(self.en)
        for at in range(4):
            for glue in (' ', '\n'):
                glued = '\n\n'.join(self.de[:at + 1]) + glue + '\n\n'.join(self.de[at + 1:])
                with self.subTest(glued=glued):
                    self.assertEqual(self.langs(good, glued), ['de'])

    def test_glued_details_without_bold_and_missing_ones(self):
        good = '\n\n'.join(self.de)
        self.assertEqual(self.langs('\n\n'.join(self.en).replace('Touch', 'Touch Components: V'), good), ['en'])
        self.assertEqual(self.langs(self.en[0], good), ['en'])


class Data(unittest.TestCase):
    def test_data_agrees_with_the_text(self):
        self.assertEqual(check.check_data([monster()]), [])

    def test_data_differs(self):
        found = check.check_data([monster(cr=1)])
        self.assertEqual([(p.lang, p.extra, p.missing) for p in found],
                         [('en', 'cr 0.25', 'cr 1'), ('de', 'cr 0.25', 'cr 1')])

    def test_missing_ability_row(self):
        short = monster()
        short['description']['de'] = block('de').replace('| Wei |', '| Wie |')
        self.assertEqual([(p.lang, p.missing) for p in check.check_data([short])], [('de', 'wis row')])


class EmbeddedStatblocks(unittest.TestCase):
    owner = summoning(spirit())
    found = books(('spell', 'Call Moss', 'Moos rufen', owner['description']['en'], owner['description']['de']),
                  text=('Moss Spirit', 'Moosgeist'))

    def test_the_text_of_the_spell_is_enough(self):
        entries = [spirit(), self.owner]
        self.assertEqual(check.check_lists(entries, {'spells': ['Call Moss']}), [])
        self.assertEqual(check.check_names(entries, self.found), [])
        self.assertEqual(check.check_data(entries), [])

    def test_a_monster_that_no_spell_prints_needs_a_name_and_numbers(self):
        lone = [spirit()]
        self.assertEqual(subjects(check.check_lists(lone, {})), [lone[0]['id']])
        self.assertIn(lone[0]['id'], subjects(check.check_names(lone, self.found)))
        self.assertEqual({p.message.split()[0] for p in check.check_data(lone)}, {'ac', 'cr'})

    def test_another_text_in_one_language(self):
        changed = spirit(armor=('13 + 2', '13 + 3'))
        self.assertEqual(subjects(check.check_lists([changed, self.owner], {'spells': ['Call Moss']})), [changed['id']])

    def test_a_number_that_the_text_does_not_have(self):
        wrong = spirit(xp=50)
        wrong['data']['ac'] = 13
        self.assertEqual([(p.extra, p.missing) for p in check.check_data([wrong, self.owner]) if p.lang == 'en'],
                         [('ac None', 'ac 13'), ('xp 0', 'xp 50')])

    def test_a_link_is_no_word(self):
        text = self.owner['description']['en'].replace('Call it.', 'Call **[it](entry:dnd-2024:monster:moss-spirit)**.')
        linked = {**self.owner, 'description': {**self.owner['description'], 'en': text}}
        self.assertEqual(check.check_texts([linked], self.found), [])


class Sources(unittest.TestCase):
    def test_only_the_srd(self):
        self.assertEqual(check.check_source([entry('rule', 'moss', 'Moss', sources=[{'source': 'srd-5-2-1'}])]), [])
        self.assertEqual(len(check.check_source([entry('rule', 'moss', 'Moss', sources=[{'source': 'own-notes'}],
                                                       variants=[])])), 2)

    def test_references(self):
        moss = entry('rule', 'moss', 'Moss', grants=[{'entry': 'dnd-2024:rule:moss#part'}])
        self.assertEqual(check.check_references([moss]), [])
        moss['grants'].append({'entry': 'dnd-2024:rule:fern'})
        self.assertIn('dnd-2024:rule:fern', check.check_references([moss])[0].message)

    def test_random_table_gives_a_variant_of_the_pack(self):
        rows = [{'when': 1, 'results': [{'entry': 'dnd-2024:rule:moss-wet'}]}]
        moss = entry('table', 'moss', 'Moss', rollTable={'dice': '1d1', 'rows': rows})
        self.assertEqual(check.check_references([moss], {'dnd-2024:rule:moss-wet'}), [])
        self.assertEqual(len(check.check_references([moss])), 1)
        other = entry('rule', 'fern', 'Fern', grants=[{'entry': 'dnd-2024:rule:moss-wet'}])
        self.assertEqual(len(check.check_references([other], {'dnd-2024:rule:moss-wet'})), 1)

    def test_former_ids(self):
        moss = entry('rule', 'moss', 'Moss', replaces=['dnd-2024:rule:fern'])
        self.assertEqual(check.check_references([moss]), [])
        problems = check.check_references([moss, entry('rule', 'fern', 'Fern')])
        self.assertEqual([p.message for p in problems], ['replaces dnd-2024:rule:fern, which is still an entry'])


class Files(unittest.TestCase):
    attribution = 'From the “SRD”, available at https://example.org/srd. Under the License, available at https://example.org/by.'
    linked = 'From the "SRD", available at [example.org](https://example.org/srd). Under the [License](https://example.org/by).'

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        for lang in ('en', 'de'):
            self.write(f'srd/sources/{lang}/a.pdf', lang)
            self.write(f'srd/sources/{lang}/source.yaml', f'file: a.pdf\nattribution: >-\n  {self.attribution}\n'
                                                          f'sha256: {hashlib.sha256(lang.encode()).hexdigest()}\n')
        self.write('README.md', self.attribution)
        self.write('srd/LICENSE.md', f'# License\n\n{self.attribution}\n')
        self.write('pack.json', json.dumps({'attribution': {'en': self.linked}}))

    def write(self, path, text):
        (self.root / path).parent.mkdir(parents=True, exist_ok=True)
        (self.root / path).write_text(text, encoding='utf-8')

    def test_attribution(self):
        self.assertEqual(check.check_attribution(self.root), [])
        self.write('README.md', self.attribution.replace('License', 'Licence'))
        self.assertEqual(subjects(check.check_attribution(self.root)), ['README.md'])

    def test_entries(self):
        self.write('srd/rule.json', json.dumps([rule()]))
        self.assertEqual(subjects(check.check_found(check.load_entries(self.root))), ['srd/entries'])
        self.write('srd/entries/rule.json', json.dumps([rule()]))
        self.assertEqual(check.load_entries(self.root), [rule()])
        self.assertEqual(check.check_found(check.load_entries(self.root)), [])

    def test_checksum(self):
        self.assertEqual(check.check_checksums(self.root), [])
        self.write('srd/sources/de/a.pdf', 'other')
        self.assertEqual(subjects(check.check_checksums(self.root)), ['srd/sources/de/a.pdf'])


class Words(unittest.TestCase):
    def test_an_escaped_footnote_mark_is_the_mark(self):
        self.assertEqual(check.tokens('\\*Ask first.'), check.tokens('*Ask first.'))

    def test_the_rules_drawn_beside_a_spanning_head_are_no_words(self):
        plain = check.tokens('| Moss per Level | — |')
        self.assertEqual(check.tokens('| ——Moss per Level—— | — |'), plain)
        self.assertEqual(check.tokens('| ———Moss per Level ——— | — |'), plain)

    def test_a_single_dash_is_an_empty_cell(self):
        self.assertIsNotNone(check.difference('| Moss | |', '| Moss | — |'))

    def test_a_word_in_a_table_cell(self):
        for changed in ('| Moss | Dry |', '| Moss | |', '| Moss | Wet wet |'):
            with self.subTest(changed):
                self.assertIsNotNone(check.difference(changed, '| Moss | Wet |'))


class Exceptions(unittest.TestCase):
    problem = Problem('text', 'dnd-2024:rule:moss', 'en', 'differs', 'a', '')
    pinned = "- {check: text, entry: 'dnd-2024:rule:moss', lang: en, reason: r, extra: a, missing: ''}"

    def apply(self, text, *problems):
        rules, broken = exceptions.parse(text)
        return broken + exceptions.apply(list(problems), rules)

    def test_used(self):
        self.assertEqual(self.apply(self.pinned, self.problem), [])
        rows = "- {check: list, pattern: 'features/.+/Epic Boon', reason: r}"
        self.assertEqual(self.apply(rows, Problem('list', 'features/Bard/19/Epic Boon', None, 'm')), [])

    def test_unused(self):
        self.assertEqual([p.check for p in self.apply(self.pinned)], ['exception'])

    def test_difference_changed(self):
        changed = Problem('text', 'dnd-2024:rule:moss', 'en', 'differs', 'a b', '')
        self.assertEqual([p.check for p in self.apply(self.pinned, changed)], ['text', 'exception'])

    def test_malformed(self):
        for item in ('{check: list, name: a}', '{check: lists, name: a, reason: r}',
                     '{check: list, name: a, reason: r, note: x}', '{check: list, reason: r}',
                     '{check: list, name: a, entry: b, reason: r}', '{check: text, entry: a, reason: r}',
                     '{check: list, name: a, reason: r, extra: x}'):
            with self.subTest(item):
                self.assertEqual([p.check for p in self.apply(f'- {item}')], ['exception'])


if __name__ == '__main__':
    unittest.main()
