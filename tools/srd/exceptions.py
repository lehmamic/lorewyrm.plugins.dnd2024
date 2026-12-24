"""Known differences from srd/exceptions.yaml. An exception that no problem needs is a problem itself."""
import re
from dataclasses import dataclass

import yaml

from problem import LANGS, PINNED, UNPINNED, Problem

TARGETS = ('entry', 'name', 'pattern')
KEYS = {'check', 'reason', 'lang', 'extra', 'missing', *TARGETS}


@dataclass(frozen=True)
class Rule:
    check: str
    target: str
    subject: str
    lang: str | None
    extra: str | None
    missing: str | None

    def allows(self, problem):
        if (problem.check, problem.lang, problem.extra, problem.missing) != (self.check, self.lang, self.extra,
                                                                             self.missing):
            return False
        if self.target == 'pattern':
            return re.fullmatch(self.subject, problem.subject) is not None
        return problem.subject == self.subject


def fault(item):
    if not isinstance(item, dict):
        return 'is not a mapping'
    if unknown := sorted(map(str, set(item) - KEYS)):
        return f'has the unknown key {", ".join(unknown)}'
    check = item.get('check')
    if check not in PINNED + UNPINNED:
        return f'has the unknown check {check!r}'
    targets = [t for t in TARGETS if t in item]
    if len(targets) != 1 or not isinstance(item[targets[0]], str):
        return f'needs exactly one of {", ".join(TARGETS)} as text'
    if not isinstance(item.get('reason'), str) or not item['reason'].strip():
        return 'has no reason'
    if 'lang' in item and item['lang'] not in LANGS:
        return f'has the unknown lang {item["lang"]!r}'
    pins = [k for k in ('extra', 'missing') if k in item]
    if check in PINNED and (len(pins) != 2 or not all(isinstance(item[k], str) for k in pins)):
        return f'needs extra and missing as text, because a {check} exception pins the difference'
    if check in UNPINNED and pins:
        return f'must not have extra or missing, a {check} problem has no difference'
    if targets[0] == 'pattern':
        try:
            re.compile(item['pattern'])
        except re.error as error:
            return f'has a broken pattern: {error}'
    return None


def parse(text):
    """(rules, problems) of the YAML text."""
    try:
        items = yaml.safe_load(text) or []
    except yaml.YAMLError as error:
        return [], [Problem('exception', 'srd/exceptions.yaml', None, f'is not YAML: {error}')]
    if not isinstance(items, list):
        return [], [Problem('exception', 'srd/exceptions.yaml', None, 'is not a list')]
    rules, problems = [], []
    for number, item in enumerate(items, 1):
        if message := fault(item):
            problems.append(Problem('exception', f'srd/exceptions.yaml item {number}', None, message))
            continue
        target = next(t for t in TARGETS if t in item)
        rules.append(Rule(item['check'], target, item[target], item.get('lang'), item.get('extra'), item.get('missing')))
    return rules, problems


def apply(problems, rules):
    used, left = set(), []
    for problem in problems:
        allowing = [rule for rule in rules if rule.allows(problem)]
        used.update(allowing)
        if not allowing:
            left.append(problem)
    for rule in rules:
        if rule not in used:
            left.append(Problem('exception', rule.subject, rule.lang,
                                f'the {rule.check} exception is not needed or its pinned difference changed'))
    return left
