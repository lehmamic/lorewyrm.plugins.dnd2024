"""One SRD PDF as the check needs it: every entry by its key, and the running text."""
import re
from dataclasses import dataclass

import options
import pdf

SECTION_TYPES = ('spell', 'rule', 'magic-item', 'monster', 'class', 'subclass', 'feature', 'species', 'background',
                 'feat')
CATEGORY = re.compile(r' (?:\[[^\]]*\]|\((?:Aktion|Wirkungsbereich|Zustand|Gefahr|Haltung)\))$')


@dataclass(frozen=True)
class PdfEntry:
    name: str
    markdown: str
    page: int
    owner: str | None = None
    level: int = 0


@dataclass
class Book:
    entries: dict
    text: str


def name_key(name):
    """A name apart from case, quote style and the bracketed category of the rules."""
    return fold(CATEGORY.sub('', name))


def fold(text):
    for quote, plain in (('’', "'"), ('‘', "'"), ('“', '"'), ('”', '"'), ('„', '"'), ('«', '"'), ('»', '"')):
        text = text.replace(quote, plain)
    return pdf.squash(text).lower()


def key(kind, name, owner=None, level=0):
    feature = kind == 'feature'
    return kind, name_key(owner) if feature and owner else None, level if feature else 0, name_key(name)


def read(path, lang):
    lines = pdf.read_lines(path)
    pdf.learn(lines)
    entries = {}
    for e in pdf.segment(lines, lang):
        entries.setdefault(key(e.kind, e.name), PdfEntry(e.name, options.clean(e.markdown), e.page))
    for e in options.parse(lines, lang):
        entries.setdefault(key(e.kind, e.name, e.owner, e.level), PdfEntry(e.name, e.markdown, e.page, e.owner, e.level))
    text = pdf.dehyphenate('\n'.join(line.text for line in lines)).replace('\n', ' ')
    return Book(entries, fold(options.clean(text)))
