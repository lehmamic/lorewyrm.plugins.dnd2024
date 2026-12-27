"""The finished book of the SRD pack against the outline of both PDFs (book_pdf.py). It never reads srd/book/.

Per chapter the headings are compared in order, with their levels, and the words below each heading. Table cells and
captions are compared as bags, because the PDF places wide tables where the page has room, and so are sidebars by
their title."""
import difflib
import json
import re
import unicodedata
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass, field

import book
import book_pdf
from problem import LANGS, Problem

PACK = 'compendium/dnd-2024-srd/pack.json'
LINK = re.compile(r'\[([^\]]*)\]\((?:[^()\s]|\([^()\s]*\))*\)')
TARGET = re.compile(r'\]\((entry|section):([^)\s]*)\)')
ENTRY_LABEL = re.compile(r'\[([^\]]*)\]\(entry:')
HEADING = re.compile(r'^(#{1,6})\s+(.*?)\s*$')
CAPTION = re.compile(r'^\*\*([^*]+)\*\*$')
SECTION_SIZE = 18
# The English PDF numbers the steps of a list with «1:», which is no list in Markdown.
STEP = re.compile(r'^(\*\*)?(\d+):(?= )', re.M)
PUNCTUATION = ' .,;:'
LIST = re.compile(r',\s*(?:(?:and|or|und|oder|sowie)\s+)?|\s+(?:and|or|und|oder|sowie)\s+')
QUOTE_LABEL = re.compile(r'\*\*[^*]+[.:]\*\* ')
SENTENCE_END = re.compile(r'(?<=[^\d][.!?]) (?=[A-ZÄÖÜ(])')
RANGE = re.compile(r'^(.+): [A-Z](?:–[A-Z])?$')


@dataclass
class Unit:
    title: str
    where: str
    level: int | None
    lines: list = field(default_factory=list)
    titles: tuple = ()
    links: Counter = field(default_factory=Counter)


def plain(text):
    return LINK.sub(r'\1', text).replace('\u2011', '-')


def is_note(line):
    """A footnote starts with its mark. A lone asterisk is one, a pair of them is emphasis."""
    return line.startswith(('†', '‡', '\\*')) or bool(re.match(r'\*[^*\s]', line)) and line.count('*') % 2 == 1


def split_body(markdown):
    """(running text and tables as Markdown, captions, footnotes). The PDF places a table and its footnotes where the
    page has room, so a footnote belongs to the table above it and not to the running text around it."""
    lines = [line.strip().removeprefix('>').strip() for line in markdown.split('\n')]
    body, captions, notes = [], Counter(), []
    below_table = False
    for i, line in enumerate(lines):
        caption = CAPTION.match(line)
        if below_table and is_note(line):
            notes.append(line)
        elif caption and next((x for x in lines[i + 1:] if x), '').startswith('|'):
            captions[book.fold(caption.group(1))] += 1
        else:
            body.append(line)
            below_table = line.startswith('|') or below_table and not line
    return '\n'.join(body), captions, notes


def book_units(chapter, lang, names):
    """A stat block inside the text of an entry has its name as a bold line: it is a heading here when the PDF has
    one of that name. It has no level."""
    title = chapter['title'][lang]
    units = [Unit(title, chapter['id'], 0)]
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
            units.append(Unit(heading, where, 1))
        elif not units[-1].lines:
            units[-1].where = where
        for source in section['text'].get(lang, '').split('\n'):
            line = plain(source)
            if found := HEADING.match(line):
                units.append(Unit(found.group(2), where, len(found.group(1))))
            elif (bold := CAPTION.match(line)) and book.fold(bold.group(1)) in names:
                units.append(Unit(bold.group(1), where, None))
            else:
                units[-1].lines.append(line)
                units[-1].links.update(book.fold(label.strip(PUNCTUATION)) for label in ENTRY_LABEL.findall(source))
    opened = []
    for unit in units:
        if unit.level is not None:
            opened = [other for other in opened if other.level < unit.level] + [unit]
        unit.titles = (*(other.title for other in opened), unit.title)
    return units


def pdf_units(chapter):
    """A list set in columns has two readings, across and down. A group of one stat block with its name is one heading
    in the book. The size of a heading comes with a flag, because «Traits» and the other parts of a stat block stand
    below a heading of the same size."""
    out = []
    for heading in chapter.headings:
        size = round(heading.size), not heading.in_stat_block
        if out and not out[-1][1] and book.fold(out[-1][0]) == book.fold(heading.title):
            size = max(size, out.pop()[3])
        readings = [STEP.sub(r'\2. \1', book_pdf.markdown(heading.parts, down).replace('\u2011', '-'))
                    for down in (False, True)] if heading.lines else []
        out.append((book_pdf.options.clean(heading.title), readings,
                    heading.page, size, heading.lines))
    return out


def in_order_of(headings, chapter, lang):
    """The classes of the German PDF are sorted by their German names, but the book has one order for both
    languages, the English one. So the headings of each class move to the place of its section."""
    order = [book.fold(section['title'][lang]) for section in chapter['sections']]
    head, groups = [], []
    for row in headings:
        if row[3][0] == SECTION_SIZE:
            groups.append([row])
        else:
            (groups[-1] if groups else head).append(row)
    groups.sort(key=lambda g: order.index(book.fold(g[0][0])) if book.fold(g[0][0]) in order else len(order))
    return head + [row for group in groups for row in group]


def note_words(tokens, notes):
    return Counter(' '.join(words(tokens, note)[0]) for note in notes)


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
    matcher = difflib.SequenceMatcher(None, theirs, ours, autojunk=False)
    extra, missing = [], []
    for tag, a, b, c, d in matcher.get_opcodes():
        if tag != 'equal':
            extra += [' '.join(theirs[a:b])] if b > a else []
            missing += [' '.join(ours[c:d])] if d > c else []
    return ' … '.join(extra), ' … '.join(missing)


def cells(counter):
    return ' '.join(sorted(counter.elements()))


def step(change):
    return 'deeper' if change > 0 else 'higher' if change < 0 else 'same'


def wrong_levels(pairs):
    """Each heading against the open headings above it: on the level of the last one of its size, else deeper than the
    nearest larger one. A smaller one before it below the same parent must not be higher."""
    opened = []
    for unit, (title, _, page, size, _) in pairs:
        if unit.level is None:
            continue
        smaller = None
        while opened and opened[-1][1] < size:
            smaller = opened.pop()[0]
        if opened:
            above, size_above = opened[-1]
            wanted, mine = 'same' if size == size_above else 'deeper', step(unit.level - above.level)
            if mine != wanted:
                yield unit, above, title, page, wanted, mine
            elif smaller and unit.level > smaller.level:
                yield unit, smaller, title, page, 'higher', 'deeper'
            if size == size_above:
                opened.pop()
        opened.append((unit, size))


def stem(text, lang):
    """Roughly the same for the singular, the plural and the inflected forms of a name."""
    def of(word):
        if lang == 'en':
            for end, singular in ((r'ies$', 'y'), (r'(?<=[lr])ves$', 'f'), (r'(?<=ss|sh|ch)es$', ''), (r'(?<=x)es$', ''),
                                  (r'(?<!s)s$', '')):
                word = re.sub(end, singular, word)
            return word
        word = unicodedata.normalize('NFD', word).replace('\u0308', '')
        return re.sub(r'(?<=...)(?:e[nrsm]?|n|s)$', '', word)
    return ' '.join(of(word.strip(PUNCTUATION)) for word in re.split(r'[\s-]+', book.fold(text)))


def emphasised_names(entries, aliases):
    """{lang: {stem of the name: {(entry id, whether the PDF sets it in bold)}}}"""
    bold = {'spell': False, 'magic-item': False, 'monster': True}
    known = {entry['id']: bold[entry['type']] for entry in entries if entry['type'] in bold}
    names = {}
    for lang in LANGS:
        names[lang] = {}
        written = [(entry['name'][lang], entry['id']) for entry in entries] + [*aliases[lang]['names'].items()]
        for name, entry in written:
            if entry in known:
                names[lang].setdefault(stem(name, lang), set()).add((entry, known[entry]))
    return names


def mentions(lines, unit, names, lang):
    """[(name, page)] that the PDF emphasises in these lines, without the names of the entry they belong to."""
    def ids(name, bold):
        return {entry for entry, is_bold in names.get(stem(name, lang), ()) if is_bold == bold}

    own = {entry for title in unit.titles for entry, _ in names.get(stem(book.CATEGORY.sub('', title), lang), ())}
    found = []
    for text, bold, page in book_pdf.emphasised(lines):
        text = text.strip(PUNCTUATION)
        found += [(name, page) for name in ([text] if ids(text, bold) else LIST.split(text))
                  if ids(name, bold) and not ids(name, bold) & own]
    return found


def without_link(places, units, names, lang):
    """(unit, name, page) of each mention without a link of that label. A table can stand at another heading of the
    chapter than in the PDF, so for a name that the book does not have here, a link that is left over there counts."""
    found = [(unit, mentions(lines, unit, names, lang)) for unit, lines in places]
    left_over = sum((unit.links for unit in units), Counter())
    left_over.subtract(book.fold(name) for _, here in found for name, _ in here)
    for unit, here in found:
        text, seen = book.fold('\n'.join(unit.lines)), Counter()
        for name, page in here:
            key = book.fold(name)
            seen[key] += 1
            if seen[key] <= unit.links[key]:
                continue
            printed = len(re.findall(rf'(?<!\w){re.escape(key)}(?!\w)', text))
            if seen[key] <= printed or left_over[key] < 0:
                yield unit, name, page


def check_chapter(ours, theirs, lang, tokens, names):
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
    places = []
    for key, box in boxes.items():
        if key not in found_boxes:
            report(ours['id'], f'the sidebar {box.title!r} of page {box.page} of the PDF is missing')
            continue
        unit = found_boxes[key][0]
        places.append((unit, box.lines))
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
        for title, _, page, *_ in headings[a:b]:
            where = flow[min(c, len(flow) - 1)].where
            report(where, f'the heading {title!r} of page {page} of the PDF is missing here or out of order',
                   title, '')
        for unit in flow[c:d]:
            report(unit.where, f'the heading {unit.title!r} is not at this place in the PDF', '', unit.title)

    for unit, above, title, page, yours, mine in wrong_levels(pairs):
        report(unit.where, f'the level of the heading {title!r} against {above.title!r} differs from page '
                           f'{page} of the PDF', f'{title}: {yours}', f'{title}: {mine}')

    places += [(unit, lines) for unit, (*_, lines) in pairs]
    for unit, name, page in without_link(places, units, names, lang):
        report(unit.where, f'{name!r} below {unit.title!r} has no link, but page {page} of the PDF emphasises it', name)

    captions, wanted = Counter(), Counter(book.fold(c.title) for c in theirs.captions)
    tables = []
    for unit, (title, readings, page, *_) in pairs:
        body, found, notes = split_body('\n'.join(unit.lines))
        captions += found
        mine, my_notes = words(tokens, body), note_words(tokens, notes)
        others = [split_body(reading) for reading in readings or ['']]
        prints = [(words(tokens, other), other_captions, note_words(tokens, other_notes))
                  for other, other_captions, other_notes in others]
        yours, other_captions, your_notes = next((p for p in prints if p[0] == mine),
                                                 next((p for p in prints if p[0][0] == mine[0]), prints[0]))
        wanted += other_captions
        if mine[0] != yours[0]:
            report(unit.where, f'the text below {unit.title!r} differs from page {page} of the PDF',
                   *differences(mine[0], yours[0]))
        if my_notes != your_notes:
            report(unit.where, f'the footnotes below {unit.title!r} differ from page {page} of the PDF',
                   cells(your_notes - my_notes), cells(my_notes - your_notes))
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


def check_outline(content, outlines, tokens, names=None):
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
                    problems += check_chapter(chapter, other, lang, tokens, (names or {}).get(lang, {}))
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
    text = re.sub(r'^#{1,6}(?=\s)', '#', plain(markdown), flags=re.M)
    return f'\n{text.strip()}\n'


def check_form(content):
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


def in_book(entry, description, book):
    if 'species' not in entry.get('data', {}):
        return normal(description).rstrip() in book
    return all(normal(part).strip() in book for part in description.split('\n\n'))


def whole_texts(content):
    return {lang: ''.join(normal(text) for _, other, text in texts(content) if other == lang) for lang in LANGS}


def outside(entries, whole):
    """(entry, the languages) of each description that is not a text of the book."""
    found = [(entry, [lang for lang, text in entry.get('description', {}).items()
                      if not in_book(entry, text, whole[lang])]) for entry in entries]
    return [(entry, langs) for entry, langs in found if langs]


def quotes(description):
    """The sentences of the paragraphs that start with a label in bold."""
    for paragraph in description.split('\n\n'):
        if label := QUOTE_LABEL.match(paragraph):
            yield from SENTENCE_END.split(paragraph[label.end():])


def check_entries(content, entries):
    """A description that is not a text of the book is written for the plugin and needs an exception with a reason. In
    it, the paragraphs with a label quote the SRD, so their sentences are in the book."""
    whole = whole_texts(content)
    folded = {lang: folded_plain(text) for lang, text in whole.items()}
    problems = []
    for entry, langs in outside(entries, whole):
        problems.append(Problem('own', entry['id'], None,
                                f'the description of the entry is not in the book ({", ".join(langs)})'))
        for lang in langs:
            text = plain(entry['description'][lang])
            problems += [Problem('book', entry['id'], lang, 'the label is not written like **Label.** or **Label:**', '',
                                 paragraph.split('\n')[0][:60])
                         for paragraph in text.split('\n\n')
                         if paragraph.startswith('**') and not QUOTE_LABEL.match(paragraph)]
            for sentence in quotes(text):
                if folded_plain(sentence).rstrip(PUNCTUATION) not in folded[lang]:
                    problems.append(Problem('book', entry['id'], lang, 'the quoted sentence is not in the book', '',
                                            sentence))
    return problems


def folded_plain(text):
    return book.fold(text.replace('*', ''))


def check_links(content, entries):
    ids = {e['id'] for e in entries}
    sections = {f'{c["id"]}/{s["id"]}' for c in content['chapters'] for s in c['sections']}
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


def own_texts(root, entries):
    content = load(root)
    return {entry['id'] for entry, _ in outside(entries, whole_texts(content))} if content else set()


def check(root, entries, paths, tokens):
    content = load(root)
    if content is None:
        return [Problem('book', PACK, None, 'has not exactly one book; `npm run check:srd` writes the pack first',
                        '', '')]
    aliases = json.loads((root / 'srd/book/aliases.json').read_text(encoding='utf-8'))
    return (check_form(content) + check_entries(content, entries) + check_links(content, entries)
            + check_outline(content, read_outlines(paths), tokens, emphasised_names(entries, aliases)))
