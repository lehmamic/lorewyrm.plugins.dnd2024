"""The finished book of the SRD pack against the outline of both PDFs (book_pdf.py). It never reads srd/book/.

Per chapter the headings are compared in order and the words below each heading. Table cells and captions are
compared as bags, because the PDF places wide tables where the page has room, and so are sidebars by their title."""
import difflib
import json
import re
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass, field
from itertools import groupby

import book
import book_pdf
from problem import LANGS, Problem

PACK = 'compendium/dnd-2024-srd/pack.json'
LINK = re.compile(r'\[([^\]]*)\]\((?:[^()\s]|\([^()\s]*\))*\)')
TARGET = re.compile(r'\]\((entry|section):([^)\s]*)\)')
HEADING = re.compile(r'^#{1,6}\s+(.*?)\s*$')
CAPTION = re.compile(r'^\*\*([^*]+)\*\*$')
SECTION_SIZE = 18
NOTE = re.compile(r'\|\s*(?:[†‡]|\*(?=[A-ZÄÖÜ]))')
# A section that holds a range of initial letters, such as «Spell Descriptions: A–C».
RANGE = re.compile(r'^(.+): [A-Z](?:–[A-Z])?$')


@dataclass
class Unit:
    title: str
    where: str
    lines: list = field(default_factory=list)


def plain(text):
    return LINK.sub(r'\1', text).replace('\u2011', '-')


def is_note(row):
    """A table row with text in its first cell only."""
    first, *rest = row.strip().removeprefix('|').removesuffix('|').split('|')
    return bool(first.strip()) and not any(cell.strip() for cell in rest)


def unwrap_notes(lines):
    """The footnotes at the end of a table are running text. The reader keeps them in the table, the book may set
    them below it."""
    out = []
    for is_table, group in groupby(lines, lambda line: line.startswith('|')):
        rows = list(group)
        if is_table and len(rows) > 1:
            data = [rows[0], *rows[2:]]
            start = len(data)
            while start and is_note(data[start - 1]):
                start -= 1
            start = next((i for i in range(start, len(data)) if NOTE.match(data[i])), len(data))
            if start < len(data):
                rows = (rows[:start + 1] if start else []) + [row.strip('| ') for row in data[start:]]
        out += rows
    return out


def split_body(markdown):
    """(running text and tables as Markdown, captions)"""
    lines = unwrap_notes([line.strip().removeprefix('>').strip() for line in markdown.split('\n')])
    body, captions = [], Counter()
    for i, line in enumerate(lines):
        caption = CAPTION.match(line)
        if caption and next((x for x in lines[i + 1:] if x), '').startswith('|'):
            captions[book.fold(caption.group(1))] += 1
        else:
            body.append(line)
    return '\n'.join(body), captions


def book_units(chapter, lang, names):
    """The text of a chapter of the book, cut at its headings and at the titles of its sections. A stat block inside
    the text of an entry has its name as a bold line: it is a heading here when the PDF has one of that name."""
    title = chapter['title'][lang]
    units = [Unit(title, chapter['id'])]
    base = None
    for section in chapter['sections']:
        where = f'{chapter["id"]}/{section["id"]}'
        heading = section['title'][lang]
        ranged = RANGE.match(heading)
        if ranged:
            heading = None if ranged.group(1) in (base, title) else ranged.group(1)
            base = ranged.group(1)
        elif heading == title:
            heading = None
        if heading:
            units.append(Unit(heading, where))
        elif not units[-1].lines:
            units[-1].where = where
        for line in plain(section['text'].get(lang, '')).split('\n'):
            found = HEADING.match(line)
            if not found and (bold := CAPTION.match(line)) and book.fold(bold.group(1)) in names:
                found = bold
            if found:
                units.append(Unit(found.group(1), where))
            else:
                units[-1].lines.append(line)
    return units


def pdf_units(chapter):
    """(title, readings, page, size) per heading. The readings are the ways to take the tables below it
    (book_pdf.markdown): the first is the best, the others are how the entry texts have them. A group of one stat
    block with its name is one heading in the book."""
    out = []
    for heading in chapter.headings:
        if out and not out[-1][1] and book.fold(out[-1][0]) == book.fold(heading.title):
            out.pop()
        readings = [book_pdf.markdown(heading.lines, cells, tidy).replace('\u2011', '-')
                    for tidy in (True, False) for cells in (False, True)]
        out.append((book_pdf.options.clean(heading.title), readings if heading.lines else [], heading.page,
                    round(heading.size)))
    return out


def in_order_of(headings, chapter, lang):
    """The classes of the German PDF are sorted by their German names, but the book has one order for both
    languages, the English one. So the headings of each class move to the place of its section."""
    order = [book.fold(section['title'][lang]) for section in chapter['sections']]
    head, groups = [], []
    for row in headings:
        if row[3] == SECTION_SIZE:
            groups.append([row])
        else:
            (groups[-1] if groups else head).append(row)
    groups.sort(key=lambda g: order.index(book.fold(g[0][0])) if book.fold(g[0][0]) in order else len(order))
    return head + [row for group in groups for row in group]


def words(tokens, markdown):
    """The words of the Markdown, with the parts of a hyphenated word joined: a line of the PDF that ends at a
    hyphen does not say whether the hyphen belongs to the word."""
    prose, table = tokens(markdown)
    joined = []
    for token in prose:
        if len(joined) > 1 and joined[-1] == '-' and joined[-2].isalnum() and token.isalnum():
            joined[-2:] = [joined[-2] + token]
        else:
            joined.append(token)
    return joined, table


def differences(ours, theirs):
    """(what only the PDF has, what only the book has) of two lists of words."""
    matcher = difflib.SequenceMatcher(None, theirs, ours, autojunk=False)
    extra, missing = [], []
    for tag, a, b, c, d in matcher.get_opcodes():
        if tag != 'equal':
            extra += [' '.join(theirs[a:b])] if b > a else []
            missing += [' '.join(ours[c:d])] if d > c else []
    return ' … '.join(extra), ' … '.join(missing)


def cells(counter):
    return ' '.join(sorted(counter.elements()))


def check_chapter(ours, theirs, lang, tokens):
    """`ours` the chapter of the book, `theirs` the chapter of the outline."""
    problems = []

    def report(where, message, extra='', missing=''):
        problems.append(Problem('book', where, lang, message, extra, missing))

    headings = pdf_units(theirs)
    if lang == 'de' and ours['id'] == 'classes':
        headings = in_order_of(headings, ours, lang)
    captions_of_pdf = {book.fold(c.title) for c in theirs.captions}
    units = book_units(ours, lang, {book.fold(t) for t, *_ in headings} - captions_of_pdf)
    boxes = {book.fold(box.title): box for box in theirs.sidebars}
    found_boxes = {}
    flow = []
    for unit in units:
        key = book.fold(unit.title)
        if key not in boxes:
            flow.append(unit)
            continue
        end = next((i for i, line in enumerate(unit.lines) if CAPTION.match(line) or line.startswith('|')),
                   len(unit.lines))
        if flow:
            flow[-1].lines += unit.lines[end:]
        unit.lines = unit.lines[:end]
        found_boxes.setdefault(key, []).append(unit)
    for key, box in boxes.items():
        if key not in found_boxes:
            report(ours['id'], f'the sidebar {box.title!r} of page {box.page} of the PDF is missing')
            continue
        unit = found_boxes[key][0]
        mine = words(tokens, split_body('\n'.join(unit.lines))[0])
        yours = words(tokens, box.markdown.replace('\u2011', '-'))
        if len(found_boxes[key]) > 1 or mine != yours:
            report(unit.where, f'the sidebar {box.title!r} differs from page {box.page} of the PDF',
                   *differences(mine[0], yours[0]))

    matcher = difflib.SequenceMatcher(None, [book.fold(t) for t, *_ in headings], [book.fold(u.title) for u in flow],
                                      autojunk=False)
    pairs = []
    for tag, a, b, c, d in matcher.get_opcodes():
        if tag == 'equal':
            pairs += zip(flow[c:d], headings[a:b])
            continue
        for title, _, page, _ in headings[a:b]:
            where = flow[min(c, len(flow) - 1)].where
            report(where, f'the heading {title!r} of page {page} of the PDF is missing here or out of order',
                   title, '')
        for unit in flow[c:d]:
            report(unit.where, f'the heading {unit.title!r} is not at this place in the PDF', '', unit.title)

    captions, wanted = Counter(), Counter(book.fold(c.title) for c in theirs.captions)
    tables = []
    for unit, (title, readings, page, _) in pairs:
        body, found = split_body('\n'.join(unit.lines))
        captions += found
        mine = words(tokens, body)
        found = [split_body(reading) for reading in readings or ['']]
        others = [(words(tokens, other), other_captions) for other, other_captions in found]
        yours, other_captions = next((o for o in others if o[0] == mine),
                                     next((o for o in others if o[0][0] == mine[0]), others[0]))
        wanted += other_captions
        if mine[0] != yours[0]:
            report(unit.where, f'the text below {unit.title!r} differs from page {page} of the PDF',
                   *differences(mine[0], yours[0]))
        tables.append((unit, page, mine[1], yours[1]))
    matched = {id(unit) for unit, _ in pairs}
    for unit in flow:
        if id(unit) not in matched:
            captions += split_body('\n'.join(unit.lines))[1]

    mine_all, yours_all = (sum((t[k] for t in tables), Counter()) for k in (2, 3))
    extra, missing = yours_all - mine_all, mine_all - yours_all
    for unit, page, mine, yours in tables:
        here = (yours - mine) & extra, (mine - yours) & missing
        if any(here):
            extra, missing = extra - here[0], missing - here[1]
            report(unit.where, f'the table cells below {unit.title!r} differ from page {page} of the PDF',
                   *map(cells, here))
    if captions != wanted:
        report(ours['id'], 'the table captions differ', cells(wanted - captions), cells(captions - wanted))
    return problems


def check_outline(content, outlines, tokens):
    """The chapters, headings, text and tables of the book against the outline of the PDF of each language."""
    problems = []
    for lang, outline in outlines.items():
        for line in outline.uncovered:
            problems.append(Problem('book', 'pdf', lang, f'no block takes a line of page {line.page} of the PDF',
                                    line.text, ''))
        theirs = [book.fold(book_pdf.options.clean(c.title)) for c in outline.chapters]
        ours = [book.fold(c['title'].get(lang, '')) for c in content['chapters']]
        matcher = difflib.SequenceMatcher(None, theirs, ours, autojunk=False)
        for tag, a, b, c, d in matcher.get_opcodes():
            if tag == 'equal':
                for chapter, other in zip(content['chapters'][c:d], outline.chapters[a:b]):
                    problems += check_chapter(chapter, other, lang, tokens)
                continue
            for chapter in outline.chapters[a:b]:
                problems.append(Problem('book', chapter.title, lang, 'the chapter is missing here or out of order',
                                        chapter.title, ''))
            for chapter in content['chapters'][c:d]:
                problems.append(Problem('book', chapter['id'], lang, 'the chapter is not at this place in the PDF',
                                        '', chapter['title'].get(lang, '')))
    return problems


def texts(content):
    for chapter in content['chapters']:
        for section in chapter['sections']:
            for lang in LANGS:
                yield f'{chapter["id"]}/{section["id"]}', lang, section['text'].get(lang, '')


def normal(markdown):
    """Without links and heading levels, which the build changes when it puts an entry into the book."""
    text = re.sub(r'^#{1,6}(?=\s)', '#', plain(markdown), flags=re.M)
    return f'\n{text.strip()}\n'


def check_form(content):
    """Both languages everywhere."""
    problems = []
    for chapter in content['chapters']:
        for lang in LANGS:
            if not chapter['title'].get(lang, '').strip():
                problems.append(Problem('book', chapter['id'], lang, 'the chapter has no title', '', ''))
            for section in chapter['sections']:
                where = f'{chapter["id"]}/{section["id"]}'
                if not section['title'].get(lang, '').strip() or not section['text'].get(lang, '').strip():
                    problems.append(Problem('book', where, lang, 'the section has no title or no text', '', ''))
                if section.get('untranslated'):
                    problems.append(Problem('book', where, lang, 'the section is marked untranslated', '', ''))
    return problems


def check_entries(content, entries):
    """Every description of an entry is in the book, as the entry has it."""
    whole = {lang: ''.join(normal(text) for _, other, text in texts(content) if other == lang) for lang in LANGS}
    problems = []
    for entry in entries:
        for lang in LANGS:
            description = entry.get('description', {}).get(lang)
            if description and normal(description).rstrip() not in whole[lang]:
                problems.append(Problem('book', entry['id'], lang, 'the description of the entry is not in the book',
                                        '', ''))
    return problems


def check_links(content, entries):
    ids = {e['id'] for e in entries}
    sections = {s['id'] for c in content['chapters'] for s in c['sections']} \
        | {f'{c["id"]}/{s["id"]}' for c in content['chapters'] for s in c['sections']}
    problems = []
    for where, lang, text in texts(content):
        for kind, target in TARGET.findall(text):
            if target not in (ids if kind == 'entry' else sections):
                problems.append(Problem('reference', where, lang, f'links to {kind}:{target}, which does not exist'))
    return problems


def read_outlines(paths):
    with ProcessPoolExecutor(len(paths)) as pool:
        return dict(zip(paths, pool.map(book_pdf.read, [str(path) for path in paths.values()])))


def load(root):
    path = root / PACK
    if not path.is_file():
        return None
    books = json.loads(path.read_text(encoding='utf-8')).get('books', [])
    return books[0] if len(books) == 1 else None


def check(root, entries, paths, tokens):
    """`paths` the PDF of each language, `tokens` the split of Markdown into words that the entry texts use."""
    content = load(root)
    if content is None:
        return [Problem('book', PACK, None, 'has not exactly one book; `npm run check:srd` writes the pack first',
                        '', '')]
    return (check_form(content) + check_entries(content, entries) + check_links(content, entries)
            + check_outline(content, read_outlines(paths), tokens))
