from dataclasses import dataclass

LANGS = ('en', 'de')
PINNED = ('text', 'heading', 'pairing', 'data', 'book', 'save', 'statblock')
UNPINNED = ('list', 'name', 'source', 'reference', 'attribution', 'checksum', 'missing', 'summary', 'own')


@dataclass(frozen=True)
class Problem:
    check: str
    subject: str
    lang: str | None
    message: str
    extra: str | None = None
    missing: str | None = None

    def __str__(self):
        lang = f' [{self.lang}]' if self.lang else ''
        pins = '' if self.extra is None else f'\n    extra: {self.extra!r}\n    missing: {self.missing!r}'
        return f'{self.check}: {self.subject}{lang}: {self.message}{pins}'
