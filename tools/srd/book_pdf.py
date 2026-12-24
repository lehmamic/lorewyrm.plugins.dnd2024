"""The whole SRD PDF as the outline that the book has to have: chapters, their headings with the text below each one,
table captions and sidebars. It reads the PDF only, never srd/book/.

Unlike book.py it keeps every line: pdf.py reads the entries, this module reads everything, and a line that no block
takes is reported."""
import re
from dataclasses import dataclass, field
from itertools import groupby

import options
import pdf
from pdf import squash

CHAPTER_SIZE = 22.5
CAPTION_SIZE = 10.5
CONTENTS_LEADER = re.compile(r'\.{5,}')
LABEL_SIZE = 7
LABELS = re.compile(r'^(?:(?:MOD|SAVE|RW)\s*)+$')
FRONT_LIMIT = 10
CELL_SIZE = 9.5
BOX_FONT = 'ScalaSans'


@dataclass
class Heading:
    title: str
    size: float
    page: int
    parts: list = field(default_factory=lambda: [[]])

    @property
    def lines(self):
        return [line for part in self.parts for line in part]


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


def keep_footnote_marks(lines):
    """A footnote mark in a table is set so small that it would be taken for a column label of a stat block."""
    for line in lines:
        for span in line.spans:
            if span.text.strip() in pdf.FOOTNOTE_MARKS and span.size < LABEL_SIZE:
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


def outline(lines):
    front = front_pages(lines)
    lines = [line for line in lines if line.page not in front]
    keep_footnote_marks(lines)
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
                heading.parts.append([])
            previous = 'caption', line
        else:
            heading.parts[-1].append(line)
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


def list_columns(lines):
    """The items of a list that is set in columns, one column after the other, or None when the lines are no such list.
    A bold term with its meaning is one item."""
    cuts = pdf.cut_points([[line] for line in lines])
    pieces = [[span for span in line.spans if span.text.strip()] for line in lines]
    if any(span.font.startswith('GillSans-SemiBold') for spans in pieces for span in spans):
        starts = [span.x0 for spans in pieces for span in spans if span.bold]
        cuts = [x for k, x in enumerate(cuts) if any(x <= start < (cuts + [float('inf')])[k + 1] for start in starts)]
    if len(lines) < 2 or not cuts:
        return None
    rows = [pdf.split_line(line, cuts) for line in lines]
    items = []
    for column in zip(*rows):
        items.append([])
        for spans in column:
            if spans and items[-1] and (spans[0].bold or not any(s.bold for row in column for s in row)):
                items.append([])
            items[-1] += [pdf.join_spans(spans)] if spans else []
    return '\n\n'.join('- ' + pdf.join_wrapped(item) for item in items if item)


def is_list_line(line):
    return line.font.startswith('GillSans') and 9.4 < line.size < 10.1 and not pdf.is_head_row(line) \
        and not pdf.is_label_line(line)


def markdown(parts, down=False):
    """The lines as pdf.py reads them for the entries. A list set in columns is read across them, with `down` one
    column after the other."""
    blocks = []
    for part in parts:
        rest = []
        for is_list, group in groupby(part, lambda line: down and is_list_line(line) and (line.page, line.col)):
            lines = list(group)
            if is_list and (items := list_columns(lines)):
                blocks += [pdf.lines_to_markdown(rest), items]
                rest = []
            else:
                rest += lines
        blocks.append(pdf.lines_to_markdown(rest))
    return options.clean('\n\n'.join(block for block in blocks if block))
