"""SRD 5.2.1 (CC-BY-4.0): entries of the official PDFs in srd/sources/ by section, as Markdown.

The PDF is read with PyMuPDF because the fonts tell headings, run-in labels and stat block parts apart, and
the span positions give the reading order of the two columns, which plain pdftotext output mixes up."""
import re
from dataclasses import dataclass, field, replace
from functools import cached_property
from itertools import groupby, pairwise

import heads

SECTIONS = {
    'en': [('spell', 'Spell Descriptions'), ('rule', 'Rules Definitions'), ('magic-item', 'Magic Items A–Z'),
           ('monster', 'Monsters A–Z'), ('monster', 'Animals')],
    'de': [('spell', 'Beschreibungen der Zauber'), ('rule', 'Regeldefinitionen'),
           ('magic-item', 'Magische Gegenstände A–Z'), ('monster', 'Monster von A–Z'), ('monster', 'Tiere')],
}
# Headings inside a section, of any size, below which its entries stand until the next section.
GROUPS = {
    'en': {'Example Contagions': 'contagion', 'Environmental Effects': 'environmental-effect',
           'Sample Poisons': 'poison', 'Example Traps': 'trap'},
    'de': {'Beispiele für Krankheiten': 'contagion', 'Umgebungseffekte': 'environmental-effect',
           'Beispielgifte': 'poison', 'Beispielfallen': 'trap'},
}
ENTRY_SIZE = {'contagion': 12.0, 'environmental-effect': 14.0, 'poison': 12.0, 'trap': 12.0, 'spell': 12.0, 'rule': 12.0, 'magic-item': 12.0, 'monster': 14.8}
FOOTER_Y = 750
# Where the text of the left and the right column starts on every page. A line that starts further right is indented.
COLUMN_X = (63, 313)
INDENT = 4
# A table across both columns lands where the page has room, inside another entry: caption -> its entry.
WIDE_TABLES = {'Apparatus of the Crab Levers': 'Apparatus of the Crab',
               'Hebel des Apparats der Krabbe': 'Apparat der Krabbe'}
# The lines of one table row are closer than two rows, and the columns of a table are at least this far apart.
ROW_GAP = 13.3
COLUMN_GAP = 3.3
FOOTNOTE_MARKS = ('†', '‡', '*')
FOOTNOTE_SIZE = 8.5
# One spell prints its casting time, range, components and duration in the font of the running text.
SPELL_LABEL = re.compile('(?:' + '|'.join(label for labels in heads.SPELL_LABELS.values() for label in labels) + '):')
ABILITY_ROW = re.compile(r'([A-ZÄÖÜ][a-zäöü]{1,2})\s*(\d+)\s+([+−–-]\d+)\s+([+−–-]?\d+)')


def squash(text):
    return re.sub(r'\s+', ' ', text.replace('\xa0', ' ')).strip()


@dataclass
class Span:
    text: str
    font: str
    size: float
    x0: float
    x1: float
    chars: tuple = ()

    def words(self):
        if not self.chars:
            return [(self.x0, self.x1, self.text)]
        return [(self.chars[m.start()][0], self.chars[m.end() - 1][1], m.group())
                for m in re.finditer(r'\S+', self.text)]

    def cut(self, x):
        k = next((m.start() for m, (x0, x1, _) in zip(re.finditer(r'\S+', self.text), self.words()) if x0 + x1 > 2 * x),
                 len(self.text))
        return [replace(self, text=self.text[a:b], x0=self.chars[a][0], x1=self.chars[b - 1][1], chars=self.chars[a:b])
                for a, b in ((0, k), (k, len(self.text))) if a < b]

    @property
    def bold(self):
        return 'Bold' in self.font or 'SemiBold' in self.font

    @property
    def italic(self):
        return 'Italic' in self.font


@dataclass
class Line:
    page: int
    col: int
    y: float
    spans: list = field(default_factory=list)

    @property
    def text(self):
        return join_spans(self.spans)

    @property
    def size(self):
        return max(s.size for s in self.spans)

    @property
    def x0(self):
        """Where the first word starts: the English PDF indents a paragraph with a space."""
        return next((x0 for s in self.spans for x0, _, text in s.words() if text.strip()), self.spans[0].x0)

    @property
    def depth(self):
        return self.x0 - COLUMN_X[self.col]

    @property
    def font(self):
        return self.spans[0].font


def join_spans(spans):
    out = ''
    prev = None
    for s in spans:
        t = s.text
        if prev is not None and out and not out[-1].isspace() and not t[:1].isspace():
            if s.x0 - prev.x1 > 0.18 * min(s.size, prev.size):
                out += ' '
        out += t
        prev = s
    return re.sub(r'[ \t]+', ' ', out).strip()


FRACTIONS = {'1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾'}


def join_fractions(text, chars):
    """A fraction that is one glyph in the font comes as three characters, of which only the first one has a width."""
    for m in reversed(list(re.finditer(r'\d/\d', text))):
        a, b = m.span()
        if m.group() in FRACTIONS and all(x1 - x0 < 0.01 for x0, x1 in chars[a + 1:b]):
            text = text[:a] + FRACTIONS[m.group()] + text[b:]
            chars = chars[:a + 1] + chars[b:]
    return text, chars


def read_lines(path):
    import pymupdf
    doc = pymupdf.open(path)
    lines = []
    for page in doc:
        mid = page.rect.width / 2
        buckets = {}
        for block in page.get_text('rawdict')['blocks']:
            for line in block.get('lines', []):
                if abs(line['dir'][1]) > 0.01:
                    continue
                col = 0 if line['bbox'][0] < mid - 10 else 1
                for s in line['spans']:
                    if not s['chars']:
                        continue
                    text, chars = join_fractions(''.join(c['c'] for c in s['chars']),
                                                 tuple((c['bbox'][0], c['bbox'][2]) for c in s['chars']))
                    y = s['origin'][1]
                    if y > FOOTER_Y:
                        continue
                    key = next((k for k in buckets if k[0] == col and abs(k[1] - y) < 3.2), None)
                    if key is None:
                        key = (col, y)
                        buckets[key] = []
                    buckets[key].append(Span(text, s['font'], round(s['size'], 1), s['bbox'][0], s['bbox'][2],
                                             chars))
        for (col, y), spans in sorted(buckets.items()):
            spans.sort(key=lambda s: s.x0)
            while spans and not spans[0].text.strip():
                spans.pop(0)
            if not spans:
                continue
            line = Line(page.number + 1, col, y, spans)
            if line.text:
                lines.append(line)
    return lines


@dataclass
class SrdEntry:
    kind: str
    name: str
    page: int
    lines: list

    @cached_property
    def markdown(self):
        return lines_to_markdown(self.lines)


def is_heading(line, size):
    return line.spans[0].font.startswith('GillSans-SemiBold') and abs(line.size - size) < 0.6 \
        and all(s.font.startswith('GillSans-SemiBold') for s in line.spans if s.text.strip())


def join_heading(first, second):
    """The two lines of a heading that wraps. A hyphen before a capital joins one word, before «und» it stands alone."""
    gap = '' if re.search(r'\w-$', first) and second[:1].isupper() else ' '
    return squash(first + gap + second)


def take_wide_tables(lines):
    """(lines without the wide tables, {entry name: lines of its table})"""
    taken = {}
    for caption in lines:
        owner = WIDE_TABLES.get(squash(caption.text))
        if owner and caption.font.startswith('GillSans-SemiBold') and caption.size < 11:
            taken[owner] = [x for x in lines if x.page == caption.page and x.y > caption.y - 1
                            and x.font.startswith('GillSans') and x.size < 11]
    gone = {id(x) for table in taken.values() for x in table}
    return [x for x in lines if id(x) not in gone], {owner: across(table) for owner, table in taken.items()}


def across(lines):
    out = []
    for line in sorted(lines, key=lambda x: (x.y, x.col)):
        if out and abs(line.y - out[-1].y) < 2:
            out[-1] = replace(out[-1], spans=out[-1].spans + line.spans)
        else:
            out.append(replace(line, col=0))
    return out


def segment(lines, lang):
    markers = SECTIONS[lang]
    kind, current, out = None, None, []
    lines, tables = take_wide_tables(lines)
    for line in lines:
        if group := is_heading(line, line.size) and GROUPS[lang].get(squash(line.text)):
            kind, current = group, None
            continue
        if line.size >= 17.5 and line.font.startswith('GillSans-SemiBold'):
            hit = next((k for k, title in markers if squash(line.text) == title), None)
            if hit is not None or line.size >= 22.5:
                kind, current = hit, None
                continue
            if kind == 'monster':
                current = None
                continue
            if kind in GROUPS[lang].values():
                kind, current = None, None
                continue
        if kind is None:
            continue
        if is_heading(line, ENTRY_SIZE[kind]):
            if current is not None and not current.lines and current.page == line.page:
                current.name = join_heading(current.name, line.text)
                continue
            current = SrdEntry(kind, squash(line.text), line.page, [])
            out.append(current)
        elif current is not None:
            current.lines.append(line)
    for entry in out:
        entry.lines += tables.get(entry.name, [])
    return out


def styled(spans):
    out, run, style = [], [], None
    for s in spans + [None]:
        st = None if s is None else (s.bold, s.italic)
        if s is None or (run and st != style):
            text = join_spans(run)
            mark = {(True, True): '***', (True, False): '**', (False, True): '*'}.get(style, '')
            if text:
                out.append(f'{mark}{text}{mark}' if mark else text)
            run = []
        if s is not None:
            run.append(s)
            style = st
    return ' '.join(out)


def is_head_row(line):
    return line.font.startswith('GillSans') and line.size < 9.6 and all('SemiBold' in s.font for s in line.spans if s.text.strip())


def is_table_line(line):
    """A bold start with a colon is a label («Trigger:»), unless it is set in the small type of a table head."""
    span = line.spans[0]
    label = span.bold and span.text.rstrip().endswith(':') and not (is_head_row(line) and line.size < 9.4)
    return line.font.startswith('GillSans') and line.size < 9.9 and not label \
        and not any(s.font.startswith('Optima') or s.font.startswith('Cambria') for s in line.spans)


def is_label_line(line):
    return line.spans[0].font.startswith(('GillSans-SemiBold', 'GillSans-Bold')) and line.spans[0].text.rstrip().endswith(':') \
        and line.size < 10.5


def is_spell_detail(line):
    return line.spans[0].font == 'Cambria-Bold' and SPELL_LABEL.fullmatch(line.spans[0].text.strip()) is not None


def is_name(line):
    """Bold text in a sentence, such as the name of a monster. A label ends with a sign."""
    return line.font == 'Cambria-Bold' and re.match(r'\*\*[^*]*[^*.:]\*\*', styled(line.spans)) is not None


def is_stat(text):
    return re.match(r'\*\*(?!\*)', text) is not None


def table_cells(line):
    cells, cur = [], [line.spans[0]]
    for s in line.spans[1:]:
        if s.x0 - cur[-1].x1 > 6:
            cells.append(cur)
            cur = [s]
        else:
            cur.append(s)
    cells.append(cur)
    return [join_spans(c) for c in cells]


VOCAB = set()
WORD = re.compile(r"[\wäöüÄÖÜß’'-]+")


def learn(lines):
    for line in lines:
        VOCAB.update(w.lower().strip('-') for w in WORD.findall(line.text))


CONJUNCTIONS = ('und', 'oder')


def dehyphenate(text):
    def join(m):
        left, m1, m2, right = m.group(1), m.group(2), m.group(3), m.group(4)
        lw = re.search(r"[\wäöüÄÖÜß’'-]*$", left).group()
        rw = re.match(r"[\wäöüÄÖÜß’']*", right).group()
        hyphen = not rw[:1].islower() or (f'{lw}-{rw}'.lower() in VOCAB and f'{lw}{rw}'.lower() not in VOCAB) \
            or (any(c.isdigit() for c in lw) and f'{lw}{rw}'.lower() not in VOCAB)
        if right in CONJUNCTIONS:
            return f'{left}-{m1} {m2}{right}'
        marks = '' if m1 == m2 else m1 + m2
        return left + ('-' if hyphen else '') + marks + right
    return re.sub(r"([\wäöüÄÖÜß’'-]+)-(\*{0,3})\n(\*{0,3})(\w+)", join, text)


def follows(previous, line, gap):
    return (previous.page, previous.col) == (line.page, line.col) and 0 < line.y - previous.y < gap


def continues_row(table, line):
    """Whether the line belongs to the last row of the table, also when it looks like a label («Failed Save:»)."""
    return bool(table) and follows(table[-1], line, ROW_GAP) and line.font.startswith('GillSans') \
        and FOOTNOTE_SIZE < line.size < 9.9


def is_head(row):
    return all(map(is_head_row, row))


def cut_points(rows):
    """The x between the columns: where no word of any line stands. A row with one text across the whole table,
    such as the name of a group, does not count, and neither does a head that is wider than its column."""
    edge = min(line.spans[0].x0 for row in rows for line in row)

    def spans_all(row):
        return all(len(table_cells(line)) == 1 and line.spans[0].x0 - edge < COLUMN_GAP for line in row)

    def gaps(chosen):
        words = sorted((x0, x1) for row in chosen for line in row for span in line.spans
                       for x0, x1, text in span.words() if text.strip())
        found, end = [], words[0][1]
        for x0, x1 in words:
            if x0 - end >= COLUMN_GAP:
                found.append((end + x0) / 2)
            end = max(end, x1)
        return found

    whole = [row for row in rows if not spans_all(row)] or rows
    body = [row for row in whole if not is_head(row)] or rows
    return max(gaps(rows), gaps(whole), gaps(body), key=len)


def crosses(row, cuts):
    return any(x0 < x + COLUMN_GAP / 2 and x1 > x - COLUMN_GAP / 2
               for line in row for span in line.spans for x0, x1, _ in span.words() for x in cuts)


def split_line(line, cuts):
    parts = line.spans
    for x in cuts:
        parts = [part for span in parts for part in (span.cut(x) if span.chars and span.x0 < x < span.x1 else [span])]
    parts = [span for span in parts if span.text.strip()]
    return [[span for span in parts if low <= sum(span.words()[0][:2]) / 2 < high]
            for low, high in pairwise([float('-inf'), *cuts, float('inf')])]


def join_wrapped(texts):
    return re.sub(r'\s*\n\s*', ' ', re.sub(r'(?<=\w/)\n', '', dehyphenate('\n'.join(texts))))


def row_cells(row, cuts):
    cells = [[] for _ in range(len(cuts) + 1)]
    for line in row:
        for cell, spans in zip(cells, split_line(line, cuts)):
            if spans:
                cell.append(join_spans(spans))
    return [join_wrapped(cell) for cell in cells]


def table_rows(lines):
    out = []
    for _, group in groupby(lines, lambda line: (line.page, line.col)):
        rows = []
        for line in group:
            if rows and continues_row(rows[-1], line):
                rows[-1].append(line)
            else:
                rows.append([line])
        cuts = cut_points(rows)
        for k, row in enumerate(rows):
            starts = k == 0 or not cuts or any(span.words()[0][0] < cuts[0] for line in row for span in line.spans
                                               if span.text.strip())
            if not starts:
                rows[k] = rows[k - 1] + row
                out.pop()
            head = is_head(rows[k])
            out.append((k == 0, head, row_cells(rows[k], [] if not head and crosses(rows[k], cuts) else cuts)))
    return out


def tables_to_markdown(lines):
    """A table that goes on in the next column has its head there again."""
    tables = []
    for first, is_head, cells in table_rows(lines):
        if is_head and tables and first and cells == tables[-1][0]:
            continue
        if not tables or is_head:
            tables.append([])
        tables[-1].append(cells)
    blocks = []
    for table in tables:
        width = max(len(row) for row in table)
        rows = ['| ' + ' | '.join(row + [''] * (width - len(row))) + ' |' for row in table]
        blocks.append('\n'.join(rows[:1] + ['|' + '---|' * width] + rows[1:]))
    return blocks


def footnotes(lines):
    notes = []
    for line in lines:
        if not notes or line.text.startswith(FOOTNOTE_MARKS):
            notes.append([])
        notes[-1].append(line.text)
    return [join_wrapped(note) for note in notes]


def lines_to_markdown(lines, hanging=False):
    """`hanging`: an indented line after a label line continues the label."""
    blocks, para, abilities, table, notes, prev = [], [], [], [], [], None
    text_depth, hangs = 0, False

    def flush():
        nonlocal para, abilities, table, notes
        if para:
            text = dehyphenate('\n'.join(para))
            text = re.sub(r'\s*\n\s*', ' ', text)
            text = re.sub(r'(?<!\*)(\*{1,3}) \1(?!\*)', ' ', text)
            blocks.append(re.sub(r'(\*+) ([.,;:)])', r'\1\2', text).strip())
            para = []
        if abilities:
            head = ['', '', 'MOD', 'SAVE' if abilities[0][0] in ('Str', 'Int') else 'RW']
            rows = ['| ' + ' | '.join(row) + ' |' for row in [head, *abilities]]
            blocks.append('\n'.join([rows[0], '|---|---|---|---|', *rows[1:]]))
            abilities = []
        if table:
            blocks.extend(tables_to_markdown(table))
            table = []
        if notes:
            blocks.extend(footnotes(notes))
            notes = []

    for line in lines:
        text = line.text
        found = ABILITY_ROW.findall(text)
        if line.size < 7:
            continue
        if found and line.spans[0].font.endswith('SC700'):
            if not abilities:
                flush()
            abilities.extend(found)
            prev = line
            continue
        if line.font.startswith('GillSans') and not line.font.startswith('GillSans-SemiBold') \
                and abs(line.size - 12) < 0.6:
            flush()
            blocks.append('### ' + text)
            prev = line
            continue
        if is_table_line(line) and para and prev is not None and is_label_line(prev) and len(table_cells(line)) == 1:
            para.append(styled(line.spans))
            continue
        if table and line.size < FOOTNOTE_SIZE or notes and follows(notes[-1], line, ROW_GAP):
            notes.append(line)
            prev = line
            continue
        if is_table_line(line) or continues_row(table, line):
            if not table or notes:
                flush()
            table.append(line)
            prev = line
            continue
        if abilities or table:
            flush()
        gap = (line.y - prev.y) if prev is not None and prev.page == line.page and prev.col == line.col else 0
        first = line.spans[0]
        run_in = first.bold and bool(para) and (
            re.search(r'[.:)!?]\W*$', para[-1]) is not None and not is_name(line)
            or first.font.startswith('Optima-Bold') and not first.italic and is_stat(para[0]))
        bullet = text.startswith('•')
        if hangs and len(para) == 1:
            text_depth = line.depth
        indent = abs(line.depth - text_depth) > INDENT
        new = not para or is_label_line(line) or is_spell_detail(line) or (prev is not None and is_label_line(prev) and not (
                hanging and prev.col == line.col and line.spans[0].x0 - prev.spans[0].x0 > 4)) \
            or gap > 1.55 * line.size or run_in or bullet or indent
        if new:
            flush()
            text_depth, hangs = 0, bullet or line.spans[0].bold and line.depth < INDENT
        para.append(styled(line.spans))
        prev = line
    flush()
    return '\n\n'.join(b for b in blocks if b)
