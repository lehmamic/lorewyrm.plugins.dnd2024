"""Classes, subclasses, features, species, backgrounds and feats of the SRD 5.2.1 PDFs, with their text as Markdown.

Headings decide: the size gives the level, the section the kind. The class tables are left out of the text (the pack
has them as a progression), the core traits table is rebuilt from the positions of its two columns."""
import re
import unicodedata
from dataclasses import dataclass, field
from functools import cached_property

import pdf
from pdf import squash

CHAPTERS = {'en': {'Classes': 'class', 'Character Origins': 'origin', 'Feats': 'feat'},
            'de': {'Klassen': 'class', 'Charakterherkunft': 'origin', 'Talente': 'feat'}}
ORIGINS = {'Background Descriptions': 'background', 'Species Descriptions': 'species',
           'Beschreibungen der Hintergründe': 'background', 'Beschreibungen der Spezies': 'species'}
FEAT_GROUP = re.compile(r'^(?:(?:Origin|General|Fighting Style|Epic Boon) Feats|Herkunftstalente|Allgemeine Talente|'
                        r'Kampfstil-Talente|Epische-Gabe-Talente)$')
SUBCLASS = re.compile(r'^(?:.+ Subclass|.+-Unterklasse):\s*(.*)$')
BECOMING = re.compile(r'^(?:Becoming an? |Eine? .* werden)')
OPTIONS = re.compile(r'^(?:Metamagic Options|Eldritch Invocation Options|Metamagie-Optionen|.*Anrufungs?-?[Oo]ptionen|'
                     r'Optionen für .*)$')
LEVEL = re.compile(r'^(?:Level (\d+)|(\d+)\. Stufe): (.+)$')
# The layout puts these where there is room on the page, often inside another entry: title -> (kind, owner, name).
SIDEBARS = {'Expanding and Replacing a Spellbook': ('feature', 'Wizard', 'Spellcasting'),
            'Das Zauberbuch erweitern oder ersetzen': ('feature', 'Magier', 'Zauberwirken'),
            'Breaking Your Oath': ('class', None, 'Paladin'), 'Deinen Schwur brechen': ('class', None, 'Paladin')}
WIDE_TABLES = {'Elven Lineages': ('species', None, 'Elf'), 'Elfische Abstammungen': ('species', None, 'Elf'),
               'Fiendish Legacies': ('species', None, 'Tiefling'), 'Unholdisches Erbe': ('species', None, 'Tiefling')}
CLASS_TABLE_ROWS = 18
VALUE_COLUMN = 90
ROW_GAP = 13.8


def clean(text):
    """Composed umlauts, bullets as Markdown lists, words joined where the PDF breaks them with a soft or non-breaking hyphen."""
    text = unicodedata.normalize('NFC', text).replace('\u200b', '')
    text = re.sub(r'\xad(?: (?=[a-zäöüß]))?', '', text)
    text = re.sub(r'\s*• ', '\n- ', text).strip()
    text = re.sub(r'(?<=[^\W\d_])\u2011 (?=[a-zäöüß])', '', text).replace('\u2011', '-')
    return re.sub(r'(?<=\w)(\*{1,3}) (?=[,.;:)])', r'\1', text)


@dataclass
class OptionEntry:
    kind: str
    name: str
    page: int
    owner: str = None
    level: int = 0
    lines: list = field(default_factory=list)
    traits: list = field(default_factory=list)
    floats: list = field(default_factory=list)

    @cached_property
    def markdown(self):
        parts = [traits_table(self.traits)] if self.traits else []
        return clean('\n\n'.join(parts + [text for text in [with_headings(self.lines)] if text] + self.floats))


def is_head(line, size):
    return pdf.is_heading(line, size)


def drop_class_tables(lines):
    """Without the runs of table lines long enough to be a half of a class table, and the caption before them."""
    out, i = [], 0
    while i < len(lines):
        j = i
        while j < len(lines) and lines[j].size < 9.9 and lines[j].font.startswith('GillSans') \
                and (lines[j].page, lines[j].col) == (lines[i].page, lines[i].col):
            j += 1
        rows = sum(1 for x in lines[i:j] if re.match(r'^[+\d—–]', x.text))
        if rows >= CLASS_TABLE_ROWS:
            if out and is_head(out[-1], 10.5):
                out.pop()
            i = j
        elif j > i:
            out += lines[i:j]
            i = j
        else:
            out.append(lines[i])
            i += 1
    return out


def sidebar(lines, i):
    """(title, end, Markdown) of the sidebar that starts at line i, else None. Its body is small GillSans."""
    if not lines[i].font.endswith('Bold-SC700') or not 10.5 < lines[i].size < 11.5:
        return None
    title, j = lines[i].text, i + 1
    while lines[j].font.endswith('Bold-SC700'):
        title += ' ' + lines[j].text
        j += 1
    edge, paragraphs = lines[i].spans[0].x0, []
    while j < len(lines) and lines[j].font.startswith('GillSans') and lines[j].size < 9.3 \
            and (lines[j].page, lines[j].col) == (lines[i].page, lines[i].col):
        if not paragraphs or lines[j].spans[0].x0 - edge > 4:
            paragraphs.append([])
        paragraphs[-1].append(pdf.styled(lines[j].spans))
        j += 1
    text = '\n\n'.join(squash(pdf.dehyphenate('\n'.join(p)).replace('\n', ' ')) for p in paragraphs)
    return squash(title), j, f'#### {squash(title)}\n\n{text}'


def wide_table(lines, i):
    """(lines, Markdown) of the table across both columns whose caption is line i."""
    caption, edges = lines[i], None
    rows = [x for x in lines[i + 1:] if x.page == caption.page and x.col == 0]
    end = next((k for k, x in enumerate(rows) if not x.font.startswith('GillSans') or x.size > 9.9), len(rows))
    rows = rows[:end]
    right = [x for x in lines if x.page == caption.page and x.col == 1 and x.font.startswith('GillSans') and x.size < 9.9
             and any(abs(x.y - r.y) < 2 for r in rows)]
    grid = []
    for row in rows:
        cells = [[row.spans[0]]]
        for s in row.spans[1:]:
            if len(cells) == 1 and (edges is None or s.x0 >= edges - 2):
                cells.append([s])
            else:
                cells[-1].append(s)
        edges = edges or cells[1][0].x0
        same = next((x for x in right if abs(x.y - row.y) < 2), None)
        if same is None and row.spans[0].x0 >= edges - 2:
            grid[-1][1] += ' ' + pdf.join_spans(row.spans)
        else:
            grid.append([pdf.join_spans(c) for c in cells] + pdf.table_cells(same))
    grid = [[squash(clean(c)) for c in r] for r in grid]
    table = ['| ' + ' | '.join(r) + ' |' for r in grid]
    return rows + right, f'**{caption.text}**\n\n' + '\n'.join([table[0], '|---|---|---|---|'] + table[1:])


def take_floats(lines):
    """(lines without floats, [(target, Markdown)])."""
    out, floats, gone, i = [], [], set(), 0
    while i < len(lines):
        box = sidebar(lines, i)
        title = squash(lines[i].text)
        if box:
            if box[0] not in SIDEBARS:
                raise ValueError(f'SRD page {lines[i].page}: unknown sidebar {box[0]}')
            floats.append((SIDEBARS[box[0]], box[2]))
            i = box[1]
            continue
        if title in WIDE_TABLES and is_head(lines[i], 10.5):
            taken, markdown = wide_table(lines, i)
            floats.append((WIDE_TABLES[title], markdown))
            gone |= {id(x) for x in taken} | {id(lines[i])}
        out.append(lines[i])
        i += 1
    return [x for x in out if id(x) not in gone], floats


def parse(lines, lang):
    chapters, chapter = {}, None
    for line in lines:
        if line.size >= 22.5 and line.font.startswith('GillSans-SemiBold'):
            chapter = CHAPTERS[lang].get(squash(line.text))
        elif chapter:
            chapters.setdefault(chapter, []).append(line)
    floats = []
    for name, found in chapters.items():
        chapters[name], more = take_floats(found)
        floats += more
    entries = (classes(drop_class_tables(chapters.get('class', [])))
               + listed(chapters.get('origin', []), lambda t, kind: ORIGINS.get(t))
               + listed(chapters.get('feat', []), lambda t, kind: 'feat' if FEAT_GROUP.match(t) else None))
    for e in entries:
        e.name, e.owner = clean(e.name), e.owner and clean(e.owner)
    for target, markdown in floats:
        next(e for e in entries if (e.kind, None if e.kind == 'class' else e.owner, e.name) == target).floats.append(markdown)
    return entries


def listed(lines, kind_of):
    """12 pt entries below 14 pt sections."""
    out, kind, current = [], None, None
    for line in lines:
        text = squash(line.text)
        if line.size >= 13.4 and line.font.startswith('GillSans-SemiBold'):
            kind, current = kind_of(text, kind), None
        elif kind and is_head(line, 12):
            if current is not None and not current.lines:
                current.name = pdf.join_heading(current.name, text)
            else:
                current = OptionEntry(kind, text, line.page)
                out.append(current)
        elif current is not None:
            current.lines.append(line)
    return out


def classes(lines):
    out = []
    cls = owner = current = None
    mode = previous = None
    for line in lines:
        text = squash(line.text)
        if is_head(line, 18):
            cls = owner = current = OptionEntry('class', text, line.page)
            out.append(cls)
            mode = 'traits'
        elif cls is None:
            continue
        elif is_head(line, 14):
            m = SUBCLASS.match(text)
            if m:
                owner = current = OptionEntry('subclass', m.group(1), line.page, cls.name)
                out.append(owner)
                mode = 'features'
            elif previous == 'subclass' and owner.kind == 'subclass':
                owner.name = pdf.join_heading(owner.name, text)
            elif previous == 'section':
                continue
            elif BECOMING.match(text):
                cls.lines.append(line)
                current, mode = cls, 'class'
            elif OPTIONS.match(text):
                owner, current, mode = cls, None, 'options'
            else:
                owner, current, mode = cls, None, 'features'
                if not re.search(r'Class Features|Klassenmerkmale', text):
                    mode = None
            previous = 'subclass' if owner.kind == 'subclass' else 'section'
            continue
        elif mode == 'traits':
            if not is_head(line, 10.5):
                cls.traits.append(line)
        elif is_head(line, 12) and mode in ('features', 'options'):
            m = LEVEL.match(text)
            if mode == 'features' and m:
                current = OptionEntry('feature', m.group(3), line.page, owner.name, int(m.group(1) or m.group(2)))
                out.append(current)
            elif current is not None and current.kind == 'feature' and not current.lines:
                current.name = pdf.join_heading(current.name, text)
            elif mode == 'options':
                current = OptionEntry('feature', text, line.page, owner.name)
                out.append(current)
            else:
                raise ValueError(f'SRD page {line.page}: unknown heading {text}')
        elif current is not None:
            current.lines.append(line)
        previous = None
    return out


def traits_table(lines):
    """The core traits table: labels in the left column, values in the right one. A row starts at a label after a
    gap; labels and values wrap independently."""
    left = {}
    for line in lines:
        key = (line.page, line.col)
        left[key] = min(left.get(key, line.spans[0].x0), line.spans[0].x0)
    rows, previous = [], None
    for line in lines:
        edge = left[(line.page, line.col)] + VALUE_COLUMN
        label = pdf.join_spans([s for s in line.spans if s.x0 < edge and s.text.strip()])
        value = pdf.join_spans([s for s in line.spans if s.x0 >= edge and s.text.strip()])
        near = previous is not None and (previous.page, previous.col) == (line.page, line.col) \
            and line.y - previous.y < ROW_GAP
        if label and not (rows and near):
            rows.append([[label], [value]])
        elif rows:
            rows[-1][0] += [label] if label else []
            rows[-1][1] += [value]
        previous = line
    cells = [[squash(pdf.dehyphenate('\n'.join(t for t in part if t)).replace('\n', ' ')) for part in row] for row in rows]
    return '\n'.join(['|  |  |', '|---|---|'] + [f'| {a} | {b} |' for a, b in cells])


def with_headings(lines):
    """Markdown of the lines; headings inside an entry (in a class or a species) become Markdown headings."""
    blocks, part = [], []
    for line in lines + [None]:
        if line is None or is_head(line, 14) or is_head(line, 12):
            if part:
                blocks.append(pdf.lines_to_markdown(part, hanging=True))
            part = []
            if line is not None:
                blocks.append('#### ' + squash(line.text))
        else:
            part.append(line)
    return '\n\n'.join(b for b in blocks if b)
