import unittest

import pdf


def line(y, *spans):
    return pdf.Line(1, 0, y, [pdf.Span(t, f, 10.0, x, x + 5 * len(t)) for t, f, x in spans])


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
                 at(70, 1, 'Legs retract.', 'GillSans', 9.2)]
        found = {e.name: [x.text for x in e.lines] for e in pdf.segment(lines, 'en')}
        self.assertEqual(found['Armor of Resistance'], ['You have Resistance.'])
        self.assertEqual(found['Apparatus of the Crab'],
                         ['It has levers.', 'Apparatus of the Crab Levers', '1 Legs extend.', 'Legs retract.'])


if __name__ == '__main__':
    unittest.main()
