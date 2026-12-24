import copy
import unittest

import book_check
import book_pdf
import check
import pdf

HEAD = 'GillSans-SemiBold'
CELL = 'GillSans'


def line(text, y, size=10.0, font='Cambria', page=20):
    return pdf.Line(page, 0, y, [pdf.Span(text, font, size, 60.0, 60.0 + 4 * len(text))])


def row(left, right, y, font=CELL, size=9.5):
    return pdf.Line(20, 0, y, [pdf.Span(left, font, size, 60.0, 100.0), pdf.Span(right, font, size, 200.0, 240.0)])


def printed():
    return [
        line('Moss Lore', 50, 22.5, HEAD),
        line('Moss grows on old stones.', 80),
        line('Green Moss', 110, 18.0, HEAD),
        line('Green moss likes the shade.', 130),
        line('Wet Moss', 160, 14.0, HEAD),
        line('Wet moss holds water.', 180),
        row('Stone', 'Depth', 200, HEAD, 9.2),
        row('Slate', 'One inch', 212),
        row('Granite', 'Two inches', 224),
        line('Dry Moss', 260, 14.0, HEAD),
        line('Dry moss waits for rain.', 280),
    ]


TABLE = '| Stone | Depth |\n|---|---|\n| Slate | One inch |\n| Granite | Two inches |'
INTRO = 'Moss grows on old stones.'
GREEN = f'Green moss likes the shade.\n\n### Wet Moss\n\nWet moss holds water.\n\n{TABLE}\n\n### Dry Moss\n\n' \
        'Dry moss waits for rain.'


def section(slug, title, text):
    return {'id': slug, 'title': {'en': title, 'de': title}, 'text': {'en': text, 'de': text}}


def written():
    return {'chapters': [{'id': 'moss-lore', 'title': {'en': 'Moss Lore', 'de': 'Moss Lore'},
                          'sections': [section('introduction', 'Moss Lore', INTRO),
                                       section('green-moss', 'Green Moss', GREEN)]}]}


class OutlineTest(unittest.TestCase):
    def problems(self, content, lines=None):
        return book_check.check_outline(content, {'en': book_pdf.outline(lines or printed())}, check.tokens)

    def edited(self, old, new):
        content = written()
        text = content['chapters'][0]['sections'][1]['text']
        self.assertIn(old, text['en'])
        text['en'] = text['en'].replace(old, new)
        return self.problems(content)

    def assert_reported(self, problems, *words):
        report = '\n'.join(map(str, problems))
        self.assertTrue(problems)
        for word in ('[en]', *words):
            self.assertIn(word, report)

    def test_the_book_as_printed_has_no_problem(self):
        self.assertEqual(self.problems(written()), [])

    def test_links_are_read_as_their_label(self):
        self.assertEqual(self.edited('the shade', '[the shade](entry:dnd-2024:rule:shade)'), [])

    def test_a_footnote_may_stand_in_the_table_or_below_it(self):
        note = '*Ask before you pick it.'
        lines = printed()
        lines.insert(9, row(note, '', 236))
        lines[9].spans.pop()
        for old, new in (('Two inches |', f'Two inches |\n| {note} | |'), ('Two inches |', f'Two inches |\n\n{note}')):
            content = written()
            text = content['chapters'][0]['sections'][1]['text']
            text['en'] = text['en'].replace(old, new)
            self.assertEqual(self.problems(content, lines), [])
        self.assert_reported(self.problems(written(), lines), "'Wet Moss'", 'Ask')

    def test_a_removed_section(self):
        content = written()
        del content['chapters'][0]['sections'][1]
        self.assert_reported(self.problems(content), 'moss-lore', "'Green Moss'")

    def test_a_removed_heading(self):
        self.assert_reported(self.edited('### Dry Moss\n\n', ''), 'green-moss', "'Dry Moss'")

    def test_two_swapped_headings(self):
        content = written()
        text = content['chapters'][0]['sections'][1]['text']
        text['en'] = text['en'].replace('### Wet', '### Swap').replace('### Dry', '### Wet').replace('### Swap', '### Dry')
        self.assert_reported(self.problems(content), 'out of order')

    def test_a_removed_table_row(self):
        self.assert_reported(self.edited('\n| Slate | One inch |', ''), 'table cells', 'Slate')

    def test_a_changed_word(self):
        self.assert_reported(self.edited('holds water', 'holds sand'), "'Wet Moss'", 'sand', 'water')

    def test_a_missing_chapter(self):
        self.assert_reported(self.problems({'chapters': []}), 'Moss Lore')

    def test_a_line_of_the_pdf_that_no_block_takes(self):
        stray = line('A line before the first chapter.', 20)
        self.assert_reported(self.problems(written(), [stray, *printed()]), 'no block takes a line', 'before the first')


class ContentTest(unittest.TestCase):
    ENTRY = {'id': 'dnd-2024:rule:shade', 'description': {'en': 'Shade is *cool*.', 'de': 'Schatten ist *kühl*.'}}

    def content(self):
        content = written()
        for lang, text in self.ENTRY['description'].items():
            content['chapters'][0]['sections'][0]['text'][lang] += f'\n\n#### Shade\n\n{text}'
        return content

    def test_the_description_of_every_entry_is_in_both_languages(self):
        self.assertEqual(book_check.check_entries(self.content(), [self.ENTRY]), [])
        missing = book_check.check_entries(written(), [self.ENTRY])
        self.assertEqual([(p.subject, p.lang) for p in missing], [(self.ENTRY['id'], 'en'), (self.ENTRY['id'], 'de')])

    def test_links_to_what_does_not_exist(self):
        content = written()
        content['chapters'][0]['sections'][0]['text']['de'] = \
            '[a](entry:dnd-2024:rule:shade) [b](section:green-moss) [c](entry:dnd-2024:rule:sun) [d](section:red-moss)'
        found = book_check.check_links(content, [self.ENTRY])
        self.assertEqual([p.message.split()[2].rstrip(',') for p in found], ['entry:dnd-2024:rule:sun', 'section:red-moss'])

    def test_a_section_without_text_in_one_language(self):
        content = copy.deepcopy(written())
        content['chapters'][0]['sections'][1]['text']['de'] = ''
        found = book_check.check_form(content)
        self.assertEqual([(p.subject, p.lang) for p in found], [('moss-lore/green-moss', 'de')])


if __name__ == '__main__':
    unittest.main()
