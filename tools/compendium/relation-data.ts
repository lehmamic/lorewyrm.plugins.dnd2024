import type { Entry, Prerequisite } from '@lorewyrm/plugin-api';

type Data = Record<string, unknown>;
type EntryGrant = { entry: string; as?: string };
type Threat = { severity: string; minLevel: number; maxLevel: number };

const abilities: readonly string[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const headings: Readonly<Record<string, RegExp>> = {
  spell: /^\*[^*\n]+\*\n\n/,
  feat: /^\*[^*\n]+\*\n\n/,
  curse: /^\*\*\*[^*\n]+\*\*\* /,
};

const slugOf = (id: string) => id.slice(id.lastIndexOf(':') + 1);

const isEntryGrant = (value: object): value is EntryGrant =>
  'type' in value && value.type === 'entry' && 'entry' in value && typeof value.entry === 'string';

function entryGrantsIn(value: unknown): EntryGrant[] {
  if (!value || typeof value !== 'object') return [];
  return isEntryGrant(value) ? [value] : Object.values(value).flatMap(entryGrantsIn);
}

const grantsOf = ({ grants, choices, progression }: Entry) => entryGrantsIn([grants, choices, progression]);

function alwaysPrepared(subclass: Entry, find: (id: string) => Entry | undefined): string[] {
  const spells = new Set<string>();
  const seen = new Set<string>();
  const visit = (entry: Entry) => {
    for (const grant of grantsOf(entry)) {
      const granted = find(grant.entry);
      if (granted?.type === 'spell' && grant.as === 'always-prepared') spells.add(granted.id);
      if (granted?.type === 'feature' && !seen.has(granted.id)) {
        seen.add(granted.id);
        visit(granted);
      }
    }
  };
  visit(subclass);
  return [...spells];
}

function prerequisiteKey(prerequisite: Prerequisite): string | undefined {
  if ('has' in prerequisite) {
    return prerequisite.has.includes(':feature:') ? `${slugOf(prerequisite.has)}-feature` : undefined;
  }
  if ('value' in prerequisite) {
    const { value, min } = prerequisite;
    return value === 'level' || abilities.includes(value) ? `${value}-${min}` : undefined;
  }
  if (!('any' in prerequisite)) return undefined;
  const options = prerequisite.any.flatMap((option) =>
    'value' in option && abilities.includes(option.value) ? [option] : [],
  );
  const [first] = options;
  if (!first || options.length !== prerequisite.any.length || options.some(({ min }) => min !== first.min)) {
    return undefined;
  }
  return `${options.map(({ value }) => value).join('-or-')}-${first.min}`;
}

function prerequisiteKeys(prerequisite: Prerequisite | undefined): string[] {
  if (!prerequisite) return [];
  if ('all' in prerequisite) return prerequisite.all.flatMap(prerequisiteKeys);
  const key = prerequisiteKey(prerequisite);
  return key ? [key] : [];
}

const listed = (key: string, values: string[]): Data => (values.length ? { [key]: values } : {});

function derivedData(entry: Entry, find: (id: string) => Entry | undefined): Data {
  const data = (entry.data ?? {}) as { mastery?: string; attunementBy?: string | Data; threats?: Threat[] };
  switch (entry.type) {
    case 'subclass':
      return listed('alwaysPrepared', alwaysPrepared(entry, find));
    case 'feat':
      return listed('prerequisites', prerequisiteKeys(entry.prerequisites));
    case 'background': {
      const grants = entryGrantsIn(entry.grants);
      const proficiencies = (type: string) =>
        grants.filter((grant) => grant.as === 'proficiency' && find(grant.entry)?.type === type).map((grant) => grant.entry);
      const feat = grants.find((grant) => find(grant.entry)?.type === 'feat')?.entry;
      return {
        ...(feat ? { feat } : {}),
        ...listed('skills', proficiencies('skill')),
        ...listed('tools', proficiencies('tool')),
      };
    }
    case 'weapon':
      return data.mastery ? { masteryRule: `weapon-mastery-${data.mastery}` } : {};
    case 'magic-item': {
      const keys = typeof data.attunementBy === 'object' ? Object.keys(data.attunementBy) : [];
      return listed('attunementClasses', keys.filter((key) => key.includes(':class:')));
    }
    case 'trap': {
      const threats = data.threats ?? [];
      return {
        ...listed('severity', [...new Set(threats.map(({ severity }) => severity))]),
        ...listed('levels', threats.map(({ minLevel, maxLevel }) => `${minLevel}-${maxLevel}`)),
      };
    }
    default:
      return {};
  }
}

function withoutHeading(entry: Entry): Entry {
  const { type, description } = entry;
  const heading = headings[type];
  if (!heading || !description) return entry;
  const texts = Object.entries(description).map(([locale, text]) => [locale, text.replace(heading, '')]);
  return { ...entry, description: Object.fromEntries(texts) as typeof description };
}

const levelTableTexts = {
  en: { title: 'Features by Level', level: 'Level', features: 'Features' },
  de: { title: 'Merkmale nach Stufe', level: 'Stufe', features: 'Merkmale' },
};

function featuresByLevel(owner: Entry, entries: readonly Entry[]): [level: number, features: Entry[]][] {
  const slug = slugOf(owner.id);
  const levels = new Map<number, Entry[]>();
  for (const feature of entries) {
    if (feature.type !== 'feature') continue;
    const data = (feature.data ?? {}) as { class?: string; subclass?: string; level?: number };
    const isOwned = owner.type === 'class' ? data.class === slug && !data.subclass : data.subclass === slug;
    if (data.level && isOwned) {
      levels.set(data.level, [...(levels.get(data.level) ?? []), feature]);
    }
  }
  return [...levels].sort(([left], [right]) => left - right);
}

function withLevelTable(entry: Entry, entries: readonly Entry[]): Entry {
  const { type, description } = entry;
  if ((type !== 'class' && type !== 'subclass') || !description) return entry;
  const levels = featuresByLevel(entry, entries);
  if (!levels.length) return entry;
  const tableIn = (locale: 'en' | 'de') => {
    const { title, level, features } = levelTableTexts[locale];
    const rows = levels.map(([at, granted]) => {
      const links = granted.map(({ id, name }) => `[${name[locale] ?? name.en}](entry:${id})`);
      return `| ${at} | ${links.join(', ')} |`;
    });
    return [`**${title}**`, '', `| ${level} | ${features} |`, '|---|---|', ...rows].join('\n');
  };
  const { en, de } = description;
  return {
    ...entry,
    description: { en: `${en}\n\n${tableIn('en')}`, ...(de ? { de: `${de}\n\n${tableIn('de')}` } : {}) },
  };
}

function withLevelTag(entry: Entry): Entry {
  const { level } = (entry.data ?? {}) as { level?: number };
  return entry.type === 'feature' && level ? { ...entry, tags: [...(entry.tags ?? []), `level-${level}`] } : entry;
}

export function withRelationData(entries: readonly Entry[]): Entry[] {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  return entries.map((entry) => {
    const derived = derivedData(entry, (id) => byId.get(id));
    const related = Object.keys(derived).length ? { ...entry, data: { ...entry.data, ...derived } } : entry;
    return withLevelTag(withLevelTable(withoutHeading(related), entries));
  });
}
