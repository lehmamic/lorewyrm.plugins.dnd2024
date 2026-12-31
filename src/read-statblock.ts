import type { HostApiV1, StatblockData, StatblockReadRequest } from '@lorewyrm/plugin-api';

import { challengeRatingKey } from './challenge-rating';
import { type StatblockValues, withPicks } from './statblock-choices';
import {
  fieldByLabel,
  lineByLabel,
  lineIds,
  sectionByHeading,
  sizes,
  withoutLeadingSize,
  withoutSizeLimit,
} from './statblock-texts';
import { modifier } from './stats';
import { abilityKeys, skills, xpByChallengeRating } from './tables';

type Values = Record<string, unknown>;

type Description = { subtitle: string; labels: [label: string, value: string][]; sections: Record<string, string> };

const labelPattern = /\*\*([^*\n]{1,40}?):?\*\*[ \t]*((?:[^*\s]|\*(?![*\s]))(?:[^*\n]|\*(?!\*))*)/g;

function isValues(value: unknown): value is Values {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function integer(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) ? value : undefined;
}

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

const ratingWithoutXp: Record<string, string> = { '': 'none', '0': '0-without-xp' };

function inWords(value: string | undefined) {
  return value && /\p{L}{2}/u.test(value) ? value : undefined;
}

function readLabels(block: string): [string, string][] | undefined {
  const lines = block.split('\n').map((line) => line.trim());
  if (lines.some((line) => line.replace(labelPattern, '').trim() !== '')) {
    return undefined;
  }
  return lines.flatMap((line) =>
    [...line.matchAll(labelPattern)].map((match): [string, string] => [match[1]!.trim(), match[2]!.trim()]),
  );
}

function isAbilityTable(block: string) {
  return block.split('\n').every((line) => line.trim().startsWith('|'));
}

function paragraphsOf(description: string) {
  return description
    .split(/\n[ \t]*\n/)
    .map((block) => block.trim())
    .filter(Boolean);
}

function beforeSeparator(description = '') {
  const paragraphs = paragraphsOf(description);
  const end = paragraphs.indexOf('---');
  return end === -1 ? description : paragraphs.slice(0, end).join('\n\n');
}

function readDescription(description: string): Description {
  const blocks = paragraphsOf(description);
  const result: Description = { subtitle: '', labels: [], sections: {} };
  const append = (section: string, block: string) => {
    result.sections[section] = result.sections[section] ? `${result.sections[section]}\n\n${block}` : block;
  };

  let index = 0;
  if (blocks.length > 1 && !blocks[0]!.includes('\n') && !readLabels(blocks[0]!) && readLabels(blocks[1]!)) {
    result.subtitle = blocks[0]!.replace(/^\*+|\*+$/g, '');
    index = 1;
  }

  let section = '';
  for (const block of blocks.slice(index)) {
    const heading = /^#{2,6}\s+(.+)$/.exec(block);
    const labels = section ? undefined : readLabels(block);
    if (heading) {
      const title = heading[1]!.replace(/\*/g, '').trim();
      const known = sectionByHeading.get(title.toLowerCase());
      section = known ?? 'traits';
      if (!known) {
        append(section, `**${title}**`);
      }
    } else if (labels) {
      result.labels.push(...labels);
    } else if (section || result.labels.length === 0 || !isAbilityTable(block)) {
      section ||= 'traits';
      append(section, block);
    }
  }
  return result;
}

function readAbilities(data: StatblockValues) {
  if (!isValues(data.abilities)) {
    return {};
  }
  const declaredSaves = isValues(data.saves) ? data.saves : {};
  const abilities: Record<string, { score: number }> = {};
  const saves: string[] = [];
  for (const key of abilityKeys) {
    const ability = data.abilities[key];
    const values = isValues(ability) ? ability : { score: ability };
    const score = integer(values.score);
    if (score === undefined) {
      continue;
    }
    abilities[key] = { score };
    const save = integer(values.save) ?? integer(declaredSaves[key]);
    if (save !== undefined && save !== (integer(values.mod) ?? modifier(score))) {
      saves.push(key);
    }
  }
  return { abilities, saves };
}

function readSize(size: unknown) {
  const candidates = (Array.isArray(size) ? size : [size]).map((value) => text(value).toLowerCase());
  if (candidates.length > 2) {
    return undefined;
  }
  const id =
    candidates.length === 2 && candidates.includes('small') && candidates.includes('medium')
      ? 'small-or-medium'
      : candidates[0]!;
  return (sizes as readonly string[]).includes(id) ? id : undefined;
}

function readTypeLine(subtitle: string, data: StatblockValues) {
  const comma = subtitle.lastIndexOf(',');
  const end = comma > subtitle.lastIndexOf(')') ? comma : subtitle.length;
  const subtypes = Array.isArray(data.subtypes) ? data.subtypes.map(text).filter(Boolean).join(', ') : '';
  const type = text(data.creatureType);
  const line = subtitle.slice(0, end);
  const isSizeOpen = Array.isArray(data.size) && readSize(data.size) === undefined;
  const named = isSizeOpen ? line : withoutLeadingSize(withoutSizeLimit(line));
  return {
    type: named.trim() || (type && subtypes ? `${type} (${subtypes})` : type),
    alignment: subtitle.slice(end + 1).trim() || text(data.alignment),
  };
}

function readRanges(value: unknown) {
  if (!isValues(value)) {
    return text(value);
  }
  const title = (key: string) => key.charAt(0).toUpperCase() + key.slice(1);
  return Object.entries(value)
    .flatMap(([key, range]) => {
      const distance = integer(range);
      if (distance === undefined) {
        return [];
      }
      return key === 'passivePerception'
        ? [`Passive Perception ${distance}`]
        : [`${key === 'walk' ? '' : `${title(key)} `}${distance} ft.${key === 'fly' && value.hover ? ' (hover)' : ''}`];
    })
    .join(', ');
}

export function readStatblock(request: StatblockReadRequest, host: HostApiV1): StatblockData {
  const { description: source, data } = withPicks({ ...request, description: beforeSeparator(request.description) }, host);
  const description = readDescription(source);
  const { abilities, saves } = readAbilities(data);
  const dexterity = abilities?.dex?.score;
  const initiative = integer(data.initiative);
  const ac = integer(data.ac);
  const hp = integer(data.hp);
  const rating = challengeRatingKey(data.cr);
  const cr = data.xp === 0 ? (ratingWithoutXp[rating ?? ''] ?? rating) : rating;
  const facts = new Map<string, string>();
  const lines = new Map<string, string>();
  const unread: string[] = [];
  for (const [label, value] of description.labels) {
    const line = lineByLabel.get(label.toLowerCase());
    const fact = fieldByLabel.get(label.toLowerCase());
    if (line) {
      lines.set(line, value);
    } else if (fact) {
      facts.set(fact, value);
    } else {
      unread.push(`**${label}** ${value}`);
    }
  }
  const [, bonusLabel, bonus] = /(PB|ÜB) ([^\d+].*)\)$/.exec(facts.get('cr') ?? '') ?? [];
  if (bonusLabel) {
    unread.push(`**${bonusLabel}** ${bonus}`);
  }
  const traits = [...unread, description.sections.traits].filter(Boolean).join('\n\n');
  const skillBonuses = isValues(data.skills) ? data.skills : {};

  const values: Record<string, StatblockData[string] | undefined> = {
    size: readSize(data.size),
    ...readTypeLine(description.subtitle, data),
    ac,
    acText: ac === undefined ? inWords(facts.get('ac')) : undefined,
    initiative: initiative !== undefined && initiative !== modifier(dexterity ?? 10) ? initiative : undefined,
    hp,
    hpDice: text(data.hpDice) || (hp === undefined ? inWords(facts.get('hp')) : undefined),
    abilities,
    saves,
    skills: Object.keys(skills).flatMap((id) => {
      const bonus = integer(skillBonuses[id]);
      return bonus === undefined ? [] : [{ id, bonus }];
    }),
    ...Object.fromEntries(lineIds.map((id) => [id, lines.get(id) ?? readRanges(data[id])])),
    cr: cr !== undefined && cr in xpByChallengeRating ? cr : undefined,
    xpInLair: integer(data.xpInLair),
    ...description.sections,
    traits,
  };
  return Object.fromEntries(
    Object.entries(values).filter(
      (entry): entry is [string, StatblockData[string]] =>
        entry[1] !== undefined && entry[1] !== '' && !(Array.isArray(entry[1]) && entry[1].length === 0),
    ),
  );
}
