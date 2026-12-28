import unittest
from fractions import Fraction

import weights


def both(en, de):
    return {'en': en, 'de': de}


def item(name=both('Glass Orb', 'Glaskugel'), text=both('It rolls.', 'Sie rollt.'), kind='item', slug='orb', **data):
    return {'id': f'dnd-2024:{kind}:{slug}', 'type': kind, 'name': name, 'description': text, 'data': data}


def table(name=both('Glass Orb', 'Glaskugel'), weight=both('3 lb.', '1,5 kg'), caption=both('Orbs', 'Kugeln')):
    return both(f'**{caption["en"]}**\n\n| Item | Weight | Cost |\n|---|---|---|\n| {name["en"]} | {weight["en"]} | 1 GP |',
                f'**{caption["de"]}**\n\n| Ding | Gewicht | Kosten |\n|---|---|---|\n| {name["de"]} | {weight["de"]} | 1 GM |')


SHARDS = both('| Type | Amount | Weight | Cost |\n|---|---|---|---|\n'
              '| Shards, Bow | 12 | 1½ lb. | 1,200 GP |\n| Shards, Fist | 6 | 2 lb. | 4 CP |',
              '| Typ | Anzahl | Gewicht | Kosten |\n|---|---|---|---|\n'
              '| Splitter (Bogen) | 12 | 0,75 kg | 1.200 GM |\n| Splitter (Faust) | 6 | 1 kg | 4 KM |')
SHARD_NAMES = {'en': {'names': {'Shards, Bow': 'dnd-2024:item:shard', 'Shards, Fist': 'dnd-2024:item:shard'}},
               'de': {'names': {'Splitter (Bogen)': 'dnd-2024:item:shard', 'Splitter (Faust)': 'dnd-2024:item:shard'}}}
NO_NAMES = {'en': {'names': {}}, 'de': {'names': {}}}
BOW = {'count': 12, 'weight': 1.5, 'cost': {'amount': 1200, 'currency': 'gp'}, 'for': both('Bow', 'Bogen')}
FIST = {'count': 6, 'weight': 2, 'cost': {'amount': 4, 'currency': 'cp'}, 'for': both('Fist', 'Faust')}


def faults(entry, book=None, names=None):
    chapters = {lang: [book[lang]] if book else [] for lang in ('en', 'de')}
    return [(p.check, p.lang, p.message.split(' (')[0], p.extra, p.missing)
            for p in weights.check([entry], chapters, names or NO_NAMES)]


class Pounds(unittest.TestCase):
    def test_written_weights(self):
        for text, lang, pounds in (('3 lb.', 'en', 3), ('58½ lb.', 'en', 58.5), ('1/4 lb.', 'en', .25),
                                   ('1,320 lb.', 'en', 1320), ('5 lb. (full)', 'en', 5), ('half a pound', 'en', .5),
                                   ('an ounce', 'en', .0625), ('2-pound', 'en', 2), ('29,25 kg', 'de', 58.5),
                                   ('125 g', 'de', .25), ('250 Gramm', 'de', .5), ('30 Gramm', 'de', .0625),
                                   ('zwei Kilogramm', 'de', 4), ('1.500 kg', 'de', 3000)):
            with self.subTest(text):
                self.assertEqual(weights.pounds(text, lang), Fraction(pounds))

    def test_no_weight_and_a_varying_one(self):
        self.assertEqual([weights.pounds(text, 'de') for text in ('—', '−', 'Variiert')], [None, None, 'varies'])

    def test_a_text_without_a_weight(self):
        self.assertRaises(ValueError, weights.pounds, 'heavy', 'en')


class Weights(unittest.TestCase):
    def test_a_row_of_a_table(self):
        self.assertEqual(faults(item(weight=3), table()), [])
        self.assertEqual(faults(item(weight=4), table()),
                         [('data', 'en', 'the weight differs', '3 lb.', '4 lb.'),
                          ('data', 'de', 'the weight differs', '3 lb.', '4 lb.')])

    def test_one_language_alone(self):
        self.assertEqual(faults(item(weight=3), table(weight=both('3 lb.', '2 kg'))),
                         [('data', 'de', 'the weight differs', '4 lb.', '3 lb.')])

    def test_a_row_without_a_weight(self):
        dash = table(weight=both('—', '−'))
        self.assertEqual(faults(item(), dash), [])
        self.assertEqual([fault[3:] for fault in faults(item(weight=3), dash)], [('no weight', '3 lb.')] * 2)
        self.assertEqual([fault[3:] for fault in faults(item(), table())], [('3 lb.', 'no weight')] * 2)

    def test_a_weight_that_no_text_has(self):
        self.assertEqual([fault[3:] for fault in faults(item(weight=3))], [('no weight', '3 lb.')] * 2)

    def test_a_varying_weight(self):
        varies = table(weight=both('Varies', 'Variiert'))
        self.assertEqual(faults(item(varies=True), varies), [])
        self.assertEqual([fault[3:] for fault in faults(item(), varies)], [('varies', 'no weight')] * 2)

    def test_a_table_name_of_the_aliases(self):
        names = {'en': {'names': {'Orbs: Round': 'dnd-2024:item:orb'}}, 'de': {'names': {'Kugeln: Rund': 'dnd-2024:item:orb'}}}
        self.assertEqual(faults(item(weight=3), table(both('Round', 'Rund')), names), [])
        self.assertEqual(len(faults(item(weight=4), table(both('Round', 'Rund')), names)), 2)

    def test_the_line_of_a_tool(self):
        line = both('**Ability:** Wisdom **Weight:** 5 lb.', '**Attribut:** Weisheit **Gewicht:** 2,5\xa0kg')
        self.assertEqual(faults(item(text=line, kind='tool', weight=5)), [])
        self.assertEqual(len(faults(item(text=line, kind='tool', weight=4))), 2)

    def test_the_variants_of_a_tool(self):
        line = both('**Variants:** Gong (3 GP, 4 lb.), glass orb (1 GP, 2 lb.)',
                    '**Varianten:** Glaskugel (1\xa0GM, 1\xa0kg), Gong (3 GM, 2 kg)')
        self.assertEqual(faults(item(weight=2, kind='tool'), line), [])
        self.assertEqual(len(faults(item(weight=3, kind='tool'), line)), 2)

    def test_the_sentence_of_a_description(self):
        for en, de, pounds in (('It weighs 2 lb. and costs 1 GP.', 'Sie wiegt 1 kg und kostet 1 GM.', 2),
                               ('It never sinks, weighing more than 2 pounds.', 'Mehr als ein Kilogramm zu wiegen fällt ihr leicht.', 2),
                               ('Hold this 5-pound orb.', 'Halte die 2,5 Kilogramm schweren Kugeln.', 5)):
            with self.subTest(en):
                self.assertEqual(faults(item(text=both(en, de), kind='magic-item', weight=pounds)), [])
                self.assertEqual(len(faults(item(text=both(en, de), kind='magic-item', weight=9))), 2)

    def test_what_an_item_holds_is_not_its_weight(self):
        text = both('It holds 30 pounds. Lift what weighs no more than 9 pounds.', 'Sie fasst 15 Kilogramm.')
        self.assertEqual(faults(item(text=text)), [])

    def test_only_items(self):
        self.assertEqual(faults(item(text=both('It weighs 2 lb.', 'Sie wiegt 1 kg.'), kind='rule')), [])


class Bundles(unittest.TestCase):
    def shard(self, *bundles, **data):
        return item(both('Shard', 'Splitter'), slug='shard', bundles=list(bundles), **data)

    def test_rows_of_two_bundles(self):
        self.assertEqual(faults(self.shard(BOW, FIST), SHARDS, SHARD_NAMES), [])
        messages = {fault[2] for fault in faults(self.shard(BOW, {**FIST, 'weight': 3}), SHARDS, SHARD_NAMES)}
        self.assertEqual(messages, {'the bundles differ'})

    def test_the_kinds_of_two_bundles(self):
        swapped = self.shard({**BOW, 'for': FIST['for']}, {**FIST, 'for': BOW['for']})
        self.assertEqual({fault[2] for fault in faults(swapped, SHARDS, SHARD_NAMES)}, {'the bundle is for something else'})

    def test_no_weight_of_one_piece_for_different_bundles(self):
        self.assertEqual({fault[2] for fault in faults(self.shard(BOW, FIST, weight=1), SHARDS, SHARD_NAMES)},
                         {'one piece has a weight, but the bundles differ'})

    def test_the_weight_of_one_piece_and_the_sentence_of_the_description(self):
        text = both('A purchase contains 12 pieces, which weigh 1½ lb. and cost 1,200 GP.',
                    'Beim Kauf erhältst du 12 Stück, die 0,75 kg wiegen und 1.200 GM kosten.')
        self.assertEqual(faults({**self.shard(BOW, weight=.125), 'description': text}), [])
        self.assertEqual({fault[2] for fault in faults({**self.shard(BOW, weight=.5), 'description': text})},
                         {'the weight of one piece differs'})
        self.assertEqual({fault[2] for fault in faults({**self.shard(weight=.125), 'description': text})},
                         {'the bundles differ'})


if __name__ == '__main__':
    unittest.main()
