"""SRD 5.2.1 (CC-BY-4.0): entries of the official PDFs in srd/sources/ by section, as Markdown.

The PDF is read with PyMuPDF because the fonts tell headings, run-in labels and stat block parts apart, and
the span positions give the reading order of the two columns, which plain pdftotext output mixes up."""
import re
from dataclasses import dataclass, field
from functools import cached_property

SECTIONS = {
    'en': [('spell', 'Spell Descriptions'), ('rule', 'Rules Definitions'), ('magic-item', 'Magic Items A–Z'),
           ('monster', 'Monsters A–Z'), ('monster', 'Animals')],
    'de': [('spell', 'Beschreibungen der Zauber'), ('rule', 'Regeldefinitionen'),
           ('magic-item', 'Magische Gegenstände A–Z'), ('monster', 'Monster von A–Z'), ('monster', 'Tiere')],
}
ENTRY_SIZE = {'spell': 12.0, 'rule': 12.0, 'magic-item': 12.0, 'monster': 14.8}
FOOTER_Y = 750
# A table across both columns lands where the page has room, inside another entry: caption -> its entry.
WIDE_TABLES = {'Apparatus of the Crab Levers': 'Apparatus of the Crab',
               'Hebel des Apparats der Krabbe': 'Apparat der Krabbe'}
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


def read_lines(path):
    import pymupdf
    doc = pymupdf.open(path)
    lines = []
    for page in doc:
        mid = page.rect.width / 2
        buckets = {}
        for block in page.get_text('dict')['blocks']:
            for line in block.get('lines', []):
                if abs(line['dir'][1]) > 0.01:
                    continue
                col = 0 if line['bbox'][0] < mid - 10 else 1
                for s in line['spans']:
                    if not s['text'].strip() and not s['text']:
                        continue
                    y = s['origin'][1]
                    if y > FOOTER_Y:
                        continue
                    key = next((k for k in buckets if k[0] == col and abs(k[1] - y) < 3.2), None)
                    if key is None:
                        key = (col, y)
                        buckets[key] = []
                    buckets[key].append(Span(s['text'], s['font'], round(s['size'], 1), s['bbox'][0], s['bbox'][2]))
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
    return [x for x in lines if id(x) not in gone], taken


def segment(lines, lang):
    """Entries per kind. Headings that wrap onto a second line are joined."""
    markers = SECTIONS[lang]
    kind, current, out = None, None, []
    lines, tables = take_wide_tables(lines)
    for line in lines:
        if line.size >= 17.5 and line.font.startswith('GillSans-SemiBold'):
            hit = next((k for k, title in markers if squash(line.text) == title), None)
            if hit is not None or line.size >= 22.5:
                kind, current = hit, None
                continue
            if kind == 'monster':
                current = None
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


# ---------------------------------------------------------------- Markdown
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


def is_table_line(line):
    return line.font.startswith('GillSans') and line.size < 9.9 and not line.spans[0].text.rstrip().endswith(':') \
        and not any(s.font.startswith('Optima') or s.font.startswith('Cambria') for s in line.spans)


def is_label_line(line):
    return line.spans[0].font.startswith('GillSans-SemiBold') and line.spans[0].text.rstrip().endswith(':') \
        and line.size < 10.5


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


def lines_to_markdown(lines, hanging=False):
    """`hanging`: an indented line after a label line continues the label."""
    blocks, para, table, prev = [], [], [], None
    margin, right = {}, {}
    for line in lines:
        key = (line.page, line.col)
        margin[key] = min(margin.get(key, line.spans[0].x0), line.spans[0].x0)
        right[key] = max(right.get(key, line.spans[-1].x1), line.spans[-1].x1)

    def flush():
        nonlocal para, table
        if para:
            text = dehyphenate('\n'.join(para))
            text = re.sub(r'\s*\n\s*', ' ', text)
            text = re.sub(r'(?<!\*)(\*{1,3}) \1(?!\*)', ' ', text)
            blocks.append(re.sub(r'(\*+) ([.,;:)])', r'\1\2', text).strip())
            para = []
        if table:
            width = max(len(r) for r in table)
            rows = ['| ' + ' | '.join(r + [''] * (width - len(r))) + ' |' for r in table]
            blocks.append('\n'.join(rows[:1] + ['|' + '---|' * width] + rows[1:]))
            table = []

    for line in lines:
        text = line.text
        abilities = ABILITY_ROW.findall(text)
        if line.size < 7:
            continue
        if abilities and line.spans[0].font.endswith('SC700'):
            if para:
                flush()
            if not table:
                table.append(['', '', 'MOD', 'SAVE' if 'Str' in text or 'Int' in text else 'RW'])
            table.extend([[a, b, c, d] for a, b, c, d in abilities])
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
        if is_table_line(line):
            if para:
                flush()
            table.append(table_cells(line))
            prev = line
            continue
        if table:
            flush()
        gap = (line.y - prev.y) if prev is not None and prev.page == line.page and prev.col == line.col else 0
        run_in = line.spans[0].bold and bool(para) and (re.search(r'[.:)!?]\W*$', para[-1]) is not None or (
            line.spans[0].font.startswith('Optima-Bold') and not line.spans[0].italic))
        ended = bool(para) and re.search(r'[.:!?”]\W*$', para[-1]) is not None
        short = prev is not None and prev.page == line.page and prev.col == line.col \
            and right[(prev.page, prev.col)] - prev.spans[-1].x1 > 30
        indent = ended and (line.spans[0].x0 - margin[(line.page, line.col)] > 4 or short)
        new = not para or is_label_line(line) or (prev is not None and is_label_line(prev) and not (
                hanging and prev.col == line.col and line.spans[0].x0 - prev.spans[0].x0 > 4)) \
            or gap > 1.55 * line.size or run_in or indent
        if new:
            flush()
        para.append(styled(line.spans))
        prev = line
    flush()
    return '\n\n'.join(b for b in blocks if b)
