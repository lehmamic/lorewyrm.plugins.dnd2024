import unittest
from itertools import accumulate, pairwise

import pdf


LEFT, RIGHT = 63, 313


def line(y, *spans, col=0):
    edge = (LEFT, RIGHT)[col]
    return pdf.Line(1, col, y, [pdf.Span(t, f, 10.0, edge + x, edge + x + 5 * len(t)) for t, f, x in spans])


def text(*rows, col=0):
    return [line(12 * i, (words, 'Cambria', x), col=col) for i, (x, words) in enumerate(rows)]


class Markdown(unittest.TestCase):
    def test_run_in_heading_starts_a_paragraph_and_hyphens_join(self):
        lines = [line(10, ('The fire burns every-', 'Cambria', 0)),
                 line(22, ('thing.', 'Cambria', 0)),
                 line(34, ('Cantrip Upgrade.', 'Cambria-BoldItalic', 0), ('The damage grows.', 'Cambria', 90))]
        pdf.VOCAB.add('everything')
        self.assertEqual(pdf.lines_to_markdown(lines),
                         'The fire burns everything.\n\n***Cantrip Upgrade.*** The damage grows.')

    def test_hyphen_before_a_conjunction_stays(self):
        lines = [line(10, ('Hieb-, Stich-', 'Cambria', 0)), line(22, ('oder Wuchtschaden.', 'Cambria', 0))]
        self.assertEqual(pdf.lines_to_markdown(lines), 'Hieb-, Stich- oder Wuchtschaden.')

    def test_indented_line_after_a_semicolon_continues_the_paragraph(self):
        lines = [line(10, ('Senses', 'Optima-Bold', 0), ('Mossfeel 30 ft.;', 'Optima-Regular', 35)),
                 line(22, ('Passive Mosswit 11', 'Optima-Regular', 8))]
        self.assertEqual(pdf.lines_to_markdown(lines), '**Senses** Mossfeel 30 ft.; Passive Mosswit 11')

    def test_short_line_does_not_end_a_paragraph(self):
        lines = text((0, 'The moss sees everything in the wide cave.'), (0, 'It sleeps.'), (0, 'Spores wake it.'))
        self.assertEqual(pdf.lines_to_markdown(lines),
                         'The moss sees everything in the wide cave. It sleeps. Spores wake it.')

    def test_indented_line_starts_a_paragraph(self):
        lines = text((0, 'The moss sleeps in'), (0, 'the cave.'), (8, 'Spores wake it.'), (8, 'It grows.'))
        self.assertEqual(pdf.lines_to_markdown(lines), 'The moss sleeps in the cave.\n\nSpores wake it.\n\nIt grows.')

    def test_space_in_front_of_a_line_indents_it(self):
        def spaced(y, words):
            starts = [LEFT, LEFT + 8, *(LEFT + 8 + 5 * i for i in range(1, len(words)))]
            return pdf.Line(1, 0, y, [pdf.Span(' ' + words, 'Cambria', 10.0, LEFT, starts[-1] + 5,
                                               tuple((x, x + 5) for x in starts))])
        self.assertEqual(pdf.lines_to_markdown([*text((0, 'The moss sleeps.')), spaced(12, 'Spores wake it.')]),
                         'The moss sleeps.\n\nSpores wake it.')

    def test_hanging_text_of_a_label_is_one_paragraph(self):
        label = line(0, ('Grey Moss.', 'Cambria-Bold', 0), ('It sleeps.', 'Cambria', 60))
        hanging = [line(12, ('It wakes.', 'Cambria', 8)), line(24, ('It grows.', 'Cambria', 8))]
        self.assertEqual(pdf.lines_to_markdown([label, *hanging]), '**Grey Moss.** It sleeps. It wakes. It grows.')
        after = text((0, 'The cave is'), (0, 'wet.'), col=1)
        self.assertEqual(pdf.lines_to_markdown([label, *hanging, *after]),
                         '**Grey Moss.** It sleeps. It wakes. It grows.\n\nThe cave is wet.')

    def test_bold_name_at_the_start_of_a_line_is_no_label(self):
        lines = [line(0, ('Bite.', 'Optima-BoldItalic', 0), ('The victim rises as a', 'Optima-Regular', 30)),
                 line(12, ('Moss Shade', 'Optima-Bold', 0), ('at dusk.', 'Optima-Regular', 60))]
        self.assertEqual(pdf.lines_to_markdown(lines), '***Bite.*** The victim rises as a **Moss Shade** at dusk.')

    def test_bold_name_after_a_colon_is_no_label(self):
        lines = [line(0, ('Choose a shape:', 'Cambria', 0)),
                 line(12, ('Moss Shade', 'Cambria-Bold', 0), ('or stone.', 'Cambria', 60)),
                 line(24, ('Size.', 'Cambria-Bold', 0), ('It is small.', 'Cambria', 60))]
        self.assertEqual(pdf.lines_to_markdown(lines), 'Choose a shape: **Moss Shade** or stone.\n\n**Size.** It is small.')

    def test_labels_of_stats_start_a_line(self):
        lines = [line(0, ('HP', 'Optima-Bold', 0), ('7', 'Optima-Regular', 30)),
                 line(12, ('Speed', 'Optima-Bold', 0), ('5 ft.', 'Optima-Regular', 60))]
        self.assertEqual(pdf.lines_to_markdown(lines), '**HP** 7\n\n**Speed** 5 ft.')

    def test_details_of_a_spell_in_the_font_of_the_text_start_a_line(self):
        for labels in (('Casting Time:', 'Range:', 'Component:', 'Duration:'),
                       ('Zeitaufwand: ', 'Reichweite: ', 'Komponenten: ', 'Wirkungsdauer: ')):
            lines = [line(12 * i, (label, 'Cambria-Bold', 0), ('moss', 'Cambria', 80)) for i, label in enumerate(labels)]
            self.assertEqual(pdf.lines_to_markdown([*lines, line(54, ('The moss grows.', 'Cambria', 0))]),
                             '\n\n'.join([*(f'**{label.strip()}** moss' for label in labels), 'The moss grows.']))

    def test_sentence_that_starts_with_a_label_of_a_spell_stays_whole(self):
        pdf.VOCAB.add('mossgrowth')
        lines = [line(0, ('Duration: ', 'Cambria-Bold', 0), ('Some caves have moss-', 'Cambria', 50)),
                 line(12, ('growth all year.', 'Cambria', 0))]
        self.assertEqual(pdf.lines_to_markdown(lines), '**Duration:** Some caves have mossgrowth all year.')

    def test_each_bullet_is_a_paragraph_with_hanging_text(self):
        lines = text((0, 'The moss eats:'), (0, '• Stones'), (0, '• Wet leaves.'), (11, 'It likes them.'), (0, 'It sleeps.'))
        self.assertEqual(pdf.lines_to_markdown(lines),
                         'The moss eats:\n\n• Stones\n\n• Wet leaves. It likes them.\n\nIt sleeps.')

    def test_ability_rows_become_a_table(self):
        lines = [pdf.Line(1, 0, 10, [pdf.Span('S', 'GillSans-SemiBold-SC700', 9.8, 0, 5),
                                     pdf.Span('tr', 'GillSans-SemiBold-SC700', 6.8, 5, 10),
                                     pdf.Span('21 +5 +5', 'GillSans', 9.8, 20, 60)])]
        self.assertEqual(pdf.lines_to_markdown(lines), '|  |  | MOD | SAVE |\n|---|---|---|---|\n| Str | 21 | +5 | +5 |')

    def test_row_at_the_foot_of_a_page_belongs_to_the_body(self):
        self.assertGreater(pdf.FOOTER_Y, 748)
        self.assertLess(pdf.FOOTER_Y, 755)

    def test_ability_row_without_space_and_sign(self):
        self.assertEqual(pdf.ABILITY_ROW.findall('Str5 −3 −3 Int 6 −2 2'),
                         [('Str', '5', '−3', '−3'), ('Int', '6', '−2', '2')])


class Tables(unittest.TestCase):
    HEAD, CELL = ('GillSans-SemiBold', 9.2), ('GillSans', 9.5)

    def row(self, y, *cells, style=CELL, col=0):
        spans = []
        for x, text in cells:
            ends = list(accumulate((2 if c == ' ' else 5 for c in text), initial=x))
            spans.append(pdf.Span(text, *style, x, ends[-1], tuple(pairwise(ends))))
        return pdf.Line(1, col, y, spans)

    def table(self, *lines):
        return pdf.lines_to_markdown(list(lines))

    def test_wrapped_cells_stay_in_their_row(self):
        pdf.VOCAB.add('direction')
        self.assertEqual(self.table(
            self.row(0, (0, '1d4'), (40, 'Moss'), style=self.HEAD),
            self.row(15, (0, '1'), (40, 'It grows in the direc-')),
            self.row(27.5, (40, 'tion of the sun/')),
            self.row(40, (40, 'moon. Roll again:')),
            self.row(52.5, (40, 'it dries.')),
            self.row(67.5, (0, '2–4'), (40, 'It rests.'))),
            '| 1d4 | Moss |\n|---|---|\n'
            '| 1 | It grows in the direction of the sun/moon. Roll again: it dries. |\n| 2–4 | It rests. |')

    def test_a_label_inside_a_row_does_not_end_the_table(self):
        self.assertEqual(self.table(
            self.row(0, (0, '1d4'), (40, 'Moss'), style=self.HEAD),
            self.row(15, (0, '1'), (40, 'Green. Failed Save: Damp. Success-')),
            self.row(27.5, (40, 'ful Save:'), (85, 'Dry.'), style=('GillSans-Italic', 9.5)),
            self.row(42.5, (0, '2'), (40, 'Grey.'))),
            '| 1d4 | Moss |\n|---|---|\n| 1 | Green. Failed Save: Damp. Successful Save: Dry. |\n| 2 | Grey. |')

    def test_a_head_of_several_lines_and_cells_that_the_pdf_writes_in_one_piece(self):
        self.assertEqual(self.table(
            self.row(0, (40, 'Known'), style=self.HEAD),
            self.row(10.7, (0, 'Moss'), (40, 'Forms   Cost'), style=self.HEAD),
            self.row(25.5, (0, 'Green'), (40, '4'), (70, '1 GP')),
            self.row(40.5, (0, 'Grey'), (40, '10          2 GP'))),
            '| Moss | Known Forms | Cost |\n|---|---|---|\n| Green | 4 | 1 GP |\n| Grey | 10 | 2 GP |')

    def test_the_head_in_the_next_column_is_not_a_row_and_another_head_is_another_table(self):
        self.assertEqual(self.table(
            self.row(700, (0, 'Moss'), (40, 'Cost'), style=self.HEAD),
            self.row(715, (0, 'Green'), (40, '1 GP')),
            self.row(50, (300, 'Moss'), (340, 'Cost'), style=self.HEAD, col=1),
            self.row(65, (300, 'Grey'), (340, '2 GP'), col=1),
            self.row(85, (300, 'Fern'), (340, 'Cost'), style=self.HEAD, col=1),
            self.row(100, (300, 'Tall'), (340, '3 GP'), col=1)),
            '| Moss | Cost |\n|---|---|\n| Green | 1 GP |\n| Grey | 2 GP |\n\n| Fern | Cost |\n|---|---|\n| Tall | 3 GP |')

    def test_the_name_of_a_group_does_not_join_the_columns(self):
        self.assertEqual(self.table(
            self.row(0, (0, 'Moss'), (40, 'Cost'), style=self.HEAD),
            self.row(15, (0, 'Everything that is wet')),
            self.row(30, (0, 'Green'), (40, '1 GP'))),
            '| Moss | Cost |\n|---|---|\n| Everything that is wet |  |\n| Green | 1 GP |')

    def test_a_line_without_first_cell_belongs_to_the_row_above(self):
        pdf.VOCAB.add('secrecy')
        self.assertEqual(self.table(
            self.row(0, (0, 'Skills'), (40, 'Moss, Secre-')),
            self.row(14.4, (40, 'cy')),
            self.row(29.4, (0, 'Tools'), (40, 'None'))),
            '| Skills | Moss, Secrecy |\n|---|---|\n| Tools | None |')

    def test_a_head_that_is_wider_than_its_column(self):
        self.assertEqual(self.table(
            self.row(0, (0, 'Moss'), (45, 'Depth-DC'), style=self.HEAD),
            self.row(15, (0, 'Green moss'), (60, '10')),
            self.row(30, (0, 'Grey moss'), (60, '15'))),
            '| Moss | Depth-DC |\n|---|---|\n| Green moss | 10 |\n| Grey moss | 15 |')

    def test_footnotes_stand_below_the_table(self):
        small = 'GillSans', 8.0
        self.assertEqual(self.table(
            self.row(0, (0, 'Moss*'), (40, 'Cost'), style=self.HEAD),
            self.row(15, (0, 'Green'), (40, '1 GP')),
            self.row(32, (0, '*Ask before you pick'), style=small),
            self.row(41, (0, 'it.'), style=small)),
            '| Moss* | Cost |\n|---|---|\n| Green | 1 GP |\n\n*Ask before you pick it.')


class Fractions(unittest.TestCase):
    def test_a_fraction_of_one_glyph(self):
        wide, none = (0, 5), (5, 5)
        self.assertEqual(pdf.join_fractions('11/2 cups', (wide, wide, none, none) + (wide,) * 5),
                         ('1½ cups', (wide, wide) + (wide,) * 5))

    def test_a_fraction_of_three_glyphs(self):
        self.assertEqual(pdf.join_fractions('11/2', ((0, 5),) * 4), ('11/2', ((0, 5),) * 4))


class Headings(unittest.TestCase):
    def names(self, *headings):
        lines = [pdf.Line(1, 0, 10, [pdf.Span('Magic Items A–Z', 'GillSans-SemiBold', 18.0, 40, 90)])]
        for i, spans in enumerate(headings):
            lines.append(pdf.Line(1, 0, 20 + 12 * i, [pdf.Span(t, f, 12.0, 40 + 20 * k, 60 + 20 * k)
                                                      for k, (t, f) in enumerate(spans)]))
        return [e.name for e in pdf.segment(lines, 'en')]

    def test_blank_span_in_another_font(self):
        bold = 'GillSans-SemiBold'
        self.assertEqual(self.names([('Moss', bold), (' ', 'GillSans-BoldItalic'), ('Ring', bold)]), ['Moss Ring'])

    def test_wrap_after_a_hyphen(self):
        bold = 'GillSans-SemiBold'
        self.assertEqual(self.names([('Bowl of Moss-', bold)], [('Command', bold)]), ['Bowl of Moss-Command'])
        self.assertEqual(self.names([('Near-', bold)], [('and Far', bold)]), ['Near- and Far'])


class Groups(unittest.TestCase):
    def test_entries_stand_below_the_heading_of_their_group_until_the_next_section(self):
        rows = [('Toolbox', 18.0), ('Poison', 18.0), ('Moss Poison', 12.0), ('Sample Poisons', 14.0),
                ('Moss Ooze (5 GP)', 12.0), ('Slime Ooze (6 GP)', 12.0), ('Traps', 18.0), ('Net of Moss', 12.0)]
        lines = [pdf.Line(1, 0, 20 * i + below, [pdf.Span(words, font, height, 40, 90)])
                 for i, (heading, size) in enumerate(rows)
                 for below, words, font, height in ((0, heading, 'GillSans-SemiBold', size), (10, 'It is wet.', 'Cambria', 10.0))]
        self.assertEqual([(e.kind, e.name) for e in pdf.segment(lines, 'en')],
                         [('poison', 'Moss Ooze (5 GP)'), ('poison', 'Slime Ooze (6 GP)')])


class WideTables(unittest.TestCase):
    def test_table_goes_back_to_its_entry(self):
        def at(y, col, text, font, size):
            return pdf.Line(1, col, y, [pdf.Span(text, font, size, 40, 90)])
        lines = [at(10, 0, 'Magic Items A–Z', 'GillSans-SemiBold', 18.0),
                 at(20, 0, 'Apparatus of the Crab', 'GillSans-SemiBold', 12.0),
                 at(30, 0, 'It has levers.', 'Cambria', 10.0),
                 at(40, 1, 'Armor of Resistance', 'GillSans-SemiBold', 12.0),
                 at(50, 1, 'You have Resistance.', 'Cambria', 10.0),
                 at(60, 0, 'Apparatus of the Crab Levers', 'GillSans-SemiBold', 10.5),
                 at(70, 0, '1 Legs extend.', 'GillSans', 9.2),
                 pdf.Line(1, 1, 70, [pdf.Span('Legs retract.', 'GillSans', 9.2, 330, 400)])]
        found = {e.name: [x.text for x in e.lines] for e in pdf.segment(lines, 'en')}
        self.assertEqual(found['Armor of Resistance'], ['You have Resistance.'])
        self.assertEqual(found['Apparatus of the Crab'],
                         ['It has levers.', 'Apparatus of the Crab Levers', '1 Legs extend. Legs retract.'])


if __name__ == '__main__':
    unittest.main()
