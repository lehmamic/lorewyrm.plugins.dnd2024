"""The whole SRD PDF as the outline that the book has to have: chapters, their headings with the text below each one,
table captions and sidebars. It reads the PDF only, never srd/book/.

Unlike book.py it keeps every line: pdf.py reads the entries, this module reads everything, and a line that no block
takes is reported."""
import re
from dataclasses import dataclass, field, replace

import options
import pdf
from pdf import squash

CHAPTER_SIZE = 22.5
CAPTION_SIZE = 10.5
CONTENTS_LEADER = re.compile(r'\.{5,}')
LABEL_SIZE = 7
LABELS = re.compile(r'^(?:(?:MOD|SAVE|RW)\s*)+$')
FRONT_LIMIT = 10
FOOTNOTE_MARKS = ('†', '‡', '*')
CELL_SIZE = 9.5
BOX_FONT = 'ScalaSans'
HEAD_GAP = 14
# Sidebars are set in 9 pt, table cells larger.
SIDEBAR_SIZE = 9.1
CELL_EDGE = 4


@dataclass
class Heading:
    title: str
    size: float
    page: int
    lines: list = field(default_factory=list)


@dataclass
class Caption:
    title: str
    page: int


@dataclass
class Sidebar:
    title: str
    markdown: str
    page: int


@dataclass
class Chapter:
    title: str
    page: int
    headings: list = field(default_factory=list)
    captions: list = field(default_factory=list)
    sidebars: list = field(default_factory=list)


@dataclass
class Outline:
    chapters: list
    uncovered: list


def semibold(line):
    return line.spans[0].font.startswith('GillSans-SemiBold')


def heading_size(line):
    """The size of the heading that the line is, else None. Stat block parts such as «Traits» are not semibold."""
    if not line.spans[0].font.startswith('GillSans') or line.spans[0].font.endswith('-Bold-SC700'):
        return None
    if not all(s.font.startswith('GillSans') for s in line.spans if s.text.strip()):
        return None
    if line.size >= 11.5 or semibold(line) and line.size > 10.9:
        return line.size
    return None


def is_caption(line):
    return semibold(line) and abs(line.size - CAPTION_SIZE) < 0.3


def continues(first, second):
    """Whether the second line is the rest of a heading or caption that wraps."""
    return first.page == second.page and first.col == second.col and abs(first.size - second.size) < 0.3 \
        and 0 < second.y - first.y < 1.6 * first.size


def front_pages(lines):
    """The pages of the contents and the index of stat blocks, which the book leaves out."""
    return {line.page for line in lines if line.page <= FRONT_LIMIT and CONTENTS_LEADER.search(line.text)}


def is_cell(line):
    return pdf.is_table_line(line) and line.size > SIDEBAR_SIZE


def join_cells(lines):
    """The lines with the words joined that a table cell wraps at a hyphen, so that the parts do not end up in
    different rows."""
    lines = [replace(line, spans=[replace(span) for span in line.spans]) for line in lines]
    for i, line in enumerate(lines):
        if not is_cell(line):
            continue
        for k, span in enumerate(line.spans):
            stem = span.text.rstrip()
            if not stem.endswith(('-', '\xad', '\u2011')):
                continue
            below = next((x for x in lines[i + 1:i + 4] if x.page == line.page and x.col == line.col
                          and 0 < x.y - line.y < 16), None)
            if below is None or not is_cell(below):
                continue
            column = cell_start(line, k)
            for other in below.spans:
                if other.x0 < span.x1 + CELL_EDGE and other.x1 > column - CELL_EDGE \
                        and other.text.strip()[:1].islower():
                    word, _, rest = other.text.lstrip().partition(' ')
                    word = word.strip()
                    span.text = pdf.dehyphenate(f'{stem}\n{word}') if stem.endswith('-') else stem[:-1] + word
                    other.text = rest
                    break
    return [mark_cell(line) if is_head_row(line) else line for line in lines if line.text.strip()]


def cell_start(line, k):
    while k and line.spans[k].x0 - line.spans[k - 1].x1 <= 6:
        k -= 1
    return line.spans[k].x0


def keep_footnote_marks(lines):
    """A footnote mark in a table is set so small that it would be taken for a column label of a stat block."""
    for line in lines:
        for span in line.spans:
            if span.text.strip() in FOOTNOTE_MARKS and span.size < LABEL_SIZE:
                span.size = CELL_SIZE


def sidebar(lines, i):
    """(title, end, Markdown) of the box that starts at line i, else None."""
    found = options.sidebar(lines, i) if i + 1 < len(lines) else None
    if not found:
        return None
    title, end, markdown = found
    body = markdown.split('\n\n', 1)[1] if '\n\n' in markdown else ''
    # «Running a Monster» goes on in a second face, which the boxes of the entries do not have.
    rest = end
    while rest < len(lines) and lines[rest].font.startswith(BOX_FONT) \
            and (lines[rest].page, lines[rest].col) == (lines[i].page, lines[i].col):
        rest += 1
    if rest > end:
        body = f'{body}\n\n{pdf.lines_to_markdown(lines[end:rest])}'
    # A hanging indent makes every line a paragraph, also inside a word that goes on in the next line.
    return title, rest, options.clean(body.replace('\xad\n\n', '\xad'))


def head_rows(lines, i):
    """The lines of the table head that starts at line i, empty if none does. A head can take several lines."""
    end = i
    while end < len(lines) and is_cell(lines[end]) and semibold(lines[end]) and lines[end].size <= CELL_SIZE \
            and (lines[end].page, lines[end].col) == (lines[i].page, lines[i].col) \
            and (end == i or lines[end].y - lines[end - 1].y < HEAD_GAP):
        end += 1
    return range(i, end)


def repeated_lines(lines):
    return {k for k, line in enumerate(lines) if getattr(line, 'repeated', False)}


def mark_repeated_heads(lines):
    """The table heads that a table has again where it goes on in the next column or on the next page."""
    head, column, i = None, None, 0
    while i < len(lines):
        first, column = column != (lines[i].page, lines[i].col), (lines[i].page, lines[i].col)
        rows = head_rows(lines, i)
        if is_caption(lines[i]):
            head = None
        elif rows:
            text = ' '.join(lines[k].text for k in rows)
            if first and text == head:
                for k in rows:
                    lines[k].repeated = True
            head = text
        i += max(1, len(rows))


def outline(lines):
    front = front_pages(lines)
    lines = [line for line in lines if line.page not in front]
    keep_footnote_marks(lines)
    mark_repeated_heads(lines)
    chapters, heading, taken = [], None, set()
    previous = None
    i = 0
    while i < len(lines):
        line = lines[i]
        if line.size >= CHAPTER_SIZE and semibold(line):
            if previous and previous[0] == 'chapter' and continues(previous[1], line):
                chapters[-1].title = pdf.join_heading(chapters[-1].title, line.text)
                chapters[-1].headings[0].title = chapters[-1].title
            else:
                chapters.append(Chapter(squash(line.text), line.page))
                heading = Heading(squash(line.text), line.size, line.page)
                chapters[-1].headings.append(heading)
            previous = 'chapter', line
        elif not chapters:
            i += 1
            continue
        elif box := sidebar(lines, i):
            title, end, markdown = box
            chapters[-1].sidebars.append(Sidebar(title, options.clean(markdown), line.page))
            taken.update(range(i, end))
            previous = None
            i = end
            continue
        elif (size := heading_size(line)) is not None:
            if previous and previous[0] == 'heading' and continues(previous[1], line):
                heading.title = pdf.join_heading(heading.title, line.text)
            else:
                heading = Heading(squash(line.text), size, line.page)
                chapters[-1].headings.append(heading)
            previous = 'heading', line
        elif is_caption(line):
            if previous and previous[0] == 'caption' and continues(previous[1], line):
                chapters[-1].captions[-1].title = pdf.join_heading(chapters[-1].captions[-1].title, line.text)
            else:
                chapters[-1].captions.append(Caption(squash(line.text), line.page))
            previous = 'caption', line
        else:
            heading.lines.append(line)
            previous = None
        taken.add(i)
        i += 1
    uncovered = [line for k, line in enumerate(lines)
                 if k not in taken or line.size < LABEL_SIZE and not LABELS.match(line.text.strip())]
    return Outline(chapters, uncovered)


def read(path):
    lines = pdf.read_lines(path)
    pdf.learn(lines)
    return outline(lines)


def is_head_row(line):
    return line.size < CELL_SIZE and all('SemiBold' in s.font for s in line.spans)


def mark_cell(line):
    """pdf.py takes a small line that ends with a colon for a label. Here a table head and a cell that is not set
    bold stay part of their table: the zero width space keeps it there and options.clean removes it."""
    span = line.spans[0]
    if 'Bold' in span.font and not is_head_row(line) or not span.font.startswith('GillSans') or line.size <= SIDEBAR_SIZE \
            or not span.text.rstrip().endswith(':'):
        return line
    return replace(line, spans=[replace(span, text=span.text.rstrip() + '\u200b')] + line.spans[1:])


def markdown(lines, cells=False, tidy=False):
    """The lines as pdf.py reads them for the entries. `cells` keeps the cells that end with a colon in their table,
    `tidy` joins the words that cells wrap and drops the table heads that are repeated."""
    if tidy:
        lines = join_cells([line for k, line in enumerate(lines) if k not in repeated_lines(lines)])
    if cells:
        lines = [mark_cell(line) for line in lines]
    return options.clean(pdf.lines_to_markdown(lines)) if lines else ''
