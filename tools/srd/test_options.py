import unittest

import options
from pdf import Line, Span

HEAD, BODY, SMALL = 'GillSans-SemiBold', 'Cambria', 'GillSans'


class Page:
    def __init__(self):
        self.lines, self.y = [], 0

    def add(self, text, size=10.0, font=BODY, x=60, col=0, gap=12):
        self.y += gap
        self.lines.append(Line(1, col, self.y, [Span(text, font, size, x, x + 5 * len(text))]))
        return self

    def head(self, text, size):
        return self.add(text, size, HEAD, gap=20)


def parse(page, lang='en'):
    return {(e.kind, e.name): e for e in options.parse(page.lines, lang)}


class Classes(unittest.TestCase):
    def test_subclasses_and_features(self):
        page = Page().head('Classes', 24).head('Barbarian', 18).head('Barbarian Class Features', 14) \
            .head('Level 1: Rage', 12).add('You rage.').head('Barbarian Subclass:', 14).head('Path of the Berserker', 14) \
            .add('A wild path.').head('Level 3: Frenzy', 12).add('You are frenzied.') \
            .head('Level 10: Intimidating', 12).head('Presence', 12).add('You scare others.') \
            .head('Cleric', 18).head('Cleric Subclass: Life Domain', 14).add('A kind domain.')
        found = parse(page)
        self.assertEqual(found['feature', 'Frenzy'].markdown, 'You are frenzied.')
        self.assertEqual((found['feature', 'Frenzy'].owner, found['feature', 'Frenzy'].level), ('Path of the Berserker', 3))
        self.assertEqual(found['feature', 'Rage'].owner, 'Barbarian')
        self.assertEqual(found['feature', 'Intimidating Presence'].level, 10)
        self.assertEqual(found['subclass', 'Life Domain'].owner, 'Cleric')

    def test_german_levels(self):
        page = Page().head('Klassen', 24).head('Barbar', 18).head('Klassenmerkmale des Barbaren', 14) \
            .head('3. Stufe: Raserei', 12).add('Du rast.')
        self.assertEqual(parse(page, 'de')['feature', 'Raserei'].level, 3)


class Floats(unittest.TestCase):
    def origins(self):
        return Page().head('Character Origins', 24).head('Species Descriptions', 14)

    def test_wide_table_goes_to_its_species(self):
        page = self.origins().head('Human', 12).add('You are human.').head('Fiendish Legacies', 10.5)
        for left, middle, right in (('Legacy', 'Level 1', 'Level 3'), ('Abyssal', 'You resist.', 'Ray'), (None, 'You know.', None)):
            page.y += 12
            spans = [Span(t, SMALL, 9.5, x, x + 30) for t, x in ((left, 60), (middle, 120)) if t]
            page.lines.append(Line(1, 0, page.y, spans))
            if right:
                page.lines.append(Line(1, 1, page.y, [Span(right, SMALL, 9.5, 330, 360)]))
        page.head('Tiefling', 12).add('You have a legacy.')
        found = parse(page)
        self.assertEqual(found['species', 'Human'].markdown, 'You are human.')
        self.assertIn('| Abyssal | You resist. You know. | Ray |', found['species', 'Tiefling'].markdown)

    def test_sidebar_leaves_the_feature_whole(self):
        page = Page().head('Classes', 24).head('Wizard', 18).head('Wizard Class Features', 14) \
            .head('Level 1: Spellcasting', 12).add('You cast.').head('Level 1: Arcane Recovery', 12).add('You recover') \
            .add('Expanding and Replacing a Spellbook', 11, 'GillSans-Bold-SC700', 70) \
            .add('You may find spells', 9, SMALL, 70).add('and copy them.', 9, SMALL, 70).add('magic quickly.', x=313, col=1)
        found = parse(page)
        self.assertEqual(found['feature', 'Arcane Recovery'].markdown, 'You recover magic quickly.')
        self.assertTrue(found['feature', 'Spellcasting'].markdown.endswith('You may find spells and copy them.'))

    def test_unknown_sidebar(self):
        page = Page().head('Classes', 24).head('Wizard', 18).add('Moon Lore', 11, 'GillSans-Bold-SC700').add('x', 9, SMALL)
        with self.assertRaisesRegex(ValueError, 'Moon Lore'):
            parse(page)


class Text(unittest.TestCase):
    def test_hanging_label(self):
        page = Page().head('Character Origins', 24).head('Species Descriptions', 14).head('Moleling', 12)
        page.add('Size:', 10, HEAD)
        page.lines[-1].spans.append(Span('Small (about 2 feet', SMALL, 10, 90, 180))
        page.add('tall), chosen later', 10, SMALL, 68).add('Speed:', 10, HEAD)
        self.assertEqual(parse(page)['species', 'Moleling'].markdown,
                         '**Size:** Small (about 2 feet tall), chosen later\n\n**Speed:**')

    def test_bullets(self):
        self.assertEqual(options.clean('• Gain A. • Gain B.\n\n• Gain C.'), '- Gain A.\n- Gain B.\n- Gain C.')

    def test_clean(self):
        self.assertEqual(options.clean('Magier\xad zauber, Abstam\u2011 mungslinie, W20\u2011Pru\u0308fung, *Scroll* , x'),
                         'Magierzauber, Abstammungslinie, W20-Prüfung, *Scroll*, x')


if __name__ == '__main__':
    unittest.main()
