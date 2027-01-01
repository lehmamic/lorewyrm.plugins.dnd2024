import type { Choice, ChoiceOption, Entry, Grant, HostApiV1, LocalizedText, StepOptions } from '@lorewyrm/plugin-api';

import type { ActiveCharacter } from './character';
import { optionTexts } from './option-texts';
import { clamp, plainText } from './plain-text';
import { castingAbilityChoice } from './repeated-entries';
import { isSize, type Size, sizes, statblockTexts } from './statblock-texts';
import { isAbility, systemId, textsFor } from './tables';

type PickChoice = Extract<Choice, { type: 'pick' }>;
type ValueGrant = Extract<Grant, { type: 'value' }>;
type ChoiceState = NonNullable<StepOptions['states']>[string];

type ReplacementRule = {
  choice: string;
  option?: string;
  replace?: string;
  change?: string;
  from?: { tags?: string[] };
};

type SpeciesData = {
  breathWeapon?: { choice: string };
  linkedChoices?: { choice: string; sameAs: string }[];
  choiceRules?: ReplacementRule[];
};

type OneSize = Exclude<Size, 'small-or-medium'>;
type OptionTextRequest = { species: Entry; choice: PickChoice; option: ChoiceOption };

const stateLimit = 2000;
const resistancePrefix = 'resistance.';
const immunityPrefix = 'immunity.';
const traitHeading = /^\*{2,3}([^*]+?)[.:]\*{2,3}\s+([\s\S]+)$/;
const traitEnd = /^(?:#|\||\*{2,3}[^*]+(?:[.:]\*{2,3}|\*{2,3}[.:]?\s*(?:\n|$)))/;
const spaces: Record<OneSize, string> = {
  tiny: '2½',
  small: '5',
  medium: '5',
  large: '10',
  huge: '15',
  gargantuan: '20',
};

function dataOf(species: Entry): SpeciesData {
  return (species.data ?? {}) as SpeciesData;
}

function nameOf(id: string, host: HostApiV1): string | undefined {
  const entry = host.entries.get<Entry>(id);
  return entry ? host.localize(entry.name) : undefined;
}

function damageTypesOf(grants: readonly Grant[], host: HostApiV1, prefix = resistancePrefix): string[] {
  const { damage } = optionTexts(host.locale);
  return grants.flatMap((grant) => {
    if (grant.type !== 'value' || !grant.target.startsWith(prefix)) {
      return [];
    }
    const name = damage[grant.target.slice(prefix.length)];
    return name ? [name] : [];
  });
}

function amountText({ amount, mode = 'add' }: ValueGrant): string | undefined {
  switch (mode) {
    case 'max':
      return undefined;
    case 'add':
      return amount < 0 ? `${amount}` : `+${amount}`;
    default:
      return `${amount}`;
  }
}

function grantText(grant: Grant, host: HostApiV1): string | undefined {
  const texts = optionTexts(host.locale);
  if (grant.type === 'value') {
    const [kind, key = ''] = grant.target.split('.');
    if (kind === 'resistance') {
      const [name] = damageTypesOf([grant], host);
      return name && texts.resistance(name);
    }
    if (kind === 'immunity') {
      const [name] = damageTypesOf([grant], host, immunityPrefix);
      return name && texts.immunity(name);
    }
    if (kind === 'conditionImmunity') {
      const name = nameOf(`${systemId}:rule:${key}`, host);
      return name && texts.conditionImmunity(name);
    }
    const names = kind === 'senses' ? texts.senses : kind === 'speed' ? texts.speeds : undefined;
    const name = names?.[key];
    const amount = amountText(grant);
    return name && amount && `${name} ${texts.feet(amount)}`;
  }
  if (grant.type !== 'entry') {
    return undefined;
  }
  const name = nameOf(grant.entry, host);
  if (!name) {
    return undefined;
  }
  if (grant.as === 'cantrip') {
    return texts.asCantrip(name);
  }
  return isSpell(grant) ? texts.asSpell(name) : name;
}

function isSpell(grant: Grant): boolean {
  return grant.type === 'entry' && (grant.as === 'cantrip' || grant.entry.split(':')[1] === 'spell');
}

function grantsText(grants: readonly Grant[], host: HostApiV1): string | undefined {
  const found = grants.flatMap((grant) => grantText(grant, host) ?? []);
  return found.length > 0 ? found.join(', ').replace(/\.?$/, '.') : undefined;
}

type Trait = { heading: string; body: string; index: number };
type Description = { paragraphs: string[]; traits: Trait[] };

const descriptions = new WeakMap<LocalizedText, Map<string, Description>>();

function singleSpaced(text: string): string {
  return text.replace(/\s+/g, ' ');
}

// Why: a feat explains each of its choices with a paragraph, and the engine pays for each time that its text is split.
function paragraphsOf(text: LocalizedText, host: HostApiV1): Description {
  const known = descriptions.get(text) ?? new Map<string, Description>();
  descriptions.set(text, known);
  let found = known.get(host.locale);
  if (!found) {
    const paragraphs = host.localize(text).split(/\n{2,}/).map((paragraph) => paragraph.trim());
    const traits = paragraphs.flatMap((paragraph, index): Trait[] => {
      const [, heading, body] = traitHeading.exec(paragraph) ?? [];
      return heading && body ? [{ heading: singleSpaced(heading), body, index }] : [];
    });
    found = { paragraphs, traits };
    known.set(host.locale, found);
  }
  return found;
}

export function paragraphText(entry: Entry, label: LocalizedText, host: HostApiV1): string | undefined {
  if (!entry.description) {
    return undefined;
  }
  const headings = Object.values(label).map(singleSpaced);
  const { paragraphs, traits } = paragraphsOf(entry.description, host);
  for (const { heading, body, index } of traits) {
    if (headings.includes(heading) || headings.includes(heading.replace(/\s*\([^)]*\)$/, ''))) {
      const following = paragraphs.slice(index + 1);
      const end = following.findIndex((next) => traitEnd.test(next));
      return plainText([body, ...following.slice(0, end < 0 ? undefined : end)].join('\n'));
    }
  }
  return undefined;
}

function stepsOf(species: Entry) {
  return species.progression?.steps ?? [];
}

function levelOf(species: Entry, choiceId: string): number {
  return stepsOf(species).find(({ choices }) => choices?.some(({ id }) => id === choiceId))?.at ?? 1;
}

function laterLevels({ species, choice, option }: OptionTextRequest, host: HostApiV1): string[] {
  const linked = (dataOf(species).linkedChoices ?? [])
    .filter(({ sameAs }) => sameAs === choice.id)
    .map(({ choice: id }) => id);
  return [...stepsOf(species)]
    .sort((left, right) => left.at - right.at)
    .flatMap(({ at, choices }) =>
      (choices ?? []).flatMap((later) => {
        if (later.type !== 'pick' || !linked.includes(later.id)) {
          return [];
        }
        const grants = later.options?.find(({ id }) => id === option.id)?.grants ?? [];
        const text = grantsText(grants, host);
        return text ? [optionTexts(host.locale).fromLevel(at, text)] : [];
      }),
    );
}

function replacement({ species, choice, option }: OptionTextRequest, host: HostApiV1): string | undefined {
  const rule = dataOf(species).choiceRules?.find(
    (candidate) =>
      candidate.choice === choice.id &&
      candidate.option === option.id &&
      candidate.replace !== undefined &&
      candidate.change === 'long-rest',
  );
  const name = rule?.replace && nameOf(rule.replace, host);
  if (!name) {
    return undefined;
  }
  const list = rule.from?.tags?.flatMap((tag) => nameOf(`${species.id.split(':')[0]}:class:${tag}`, host) ?? [])[0];
  const isCantrip = (option.grants ?? []).some(
    (grant) => grant.type === 'entry' && grant.entry === rule.replace && grant.as === 'cantrip',
  );
  return optionTexts(host.locale).replaceAfterRest(name, isCantrip, list);
}

function sizeText(size: OneSize, host: HostApiV1): string {
  const steps = sizes.filter((candidate) => candidate !== 'small-or-medium');
  const larger = steps[Math.min(steps.indexOf(size) + 1, steps.length - 1)]!;
  return optionTexts(host.locale).sizeRules(spaces[size], statblockTexts(host.locale).sizes[larger]);
}

function derivedText(request: OptionTextRequest, host: HostApiV1): string | undefined {
  const { species, choice, option } = request;
  const texts = optionTexts(host.locale);
  const grants = option.grants ?? [];
  const level = levelOf(species, choice.id);
  const own = (option.label && paragraphText(species, option.label, host)) ?? grantsText(grants, host);
  const breathWeapon = dataOf(species).breathWeapon?.choice === choice.id ? damageTypesOf(grants, host) : [];
  const parts = [
    own && grants.some(isSpell) ? texts.fromLevel(level, own) : own,
    ...breathWeapon.map(texts.breathWeapon),
    ...laterLevels(request, host),
    replacement(request, host),
  ].filter((part) => part !== undefined);
  return parts.length > 0 ? parts.join(' ') : undefined;
}

export function speciesOptionText(request: OptionTextRequest, host: HostApiV1): string | undefined {
  const { choice, option } = request;
  if (option.description) {
    return undefined;
  }
  if (choice.id === 'size') {
    return isSize(option.id) && option.id !== 'small-or-medium' ? sizeText(option.id, host) : undefined;
  }
  if (choice.id === castingAbilityChoice) {
    return isAbility(option.id)
      ? optionTexts(host.locale).spellcastingWith(textsFor(host.locale).abilities[option.id].name)
      : undefined;
  }
  const text = derivedText(request, host);
  return text && clamp(text, stateLimit);
}

function choiceState(species: Entry, choice: PickChoice, host: HostApiV1): ChoiceState | undefined {
  if (choice.from) {
    return choice.grantAs === 'proficiency' && !choice.description
      ? { description: optionTexts(host.locale).becomesProficient }
      : undefined;
  }
  const options = (choice.options ?? []).flatMap((option) => {
    const description = speciesOptionText({ species, choice, option }, host);
    return description ? [[option.id, { description }] as const] : [];
  });
  return options.length > 0 ? { options: Object.fromEntries(options) } : undefined;
}

export function choiceStates(
  active: ActiveCharacter,
  offers: readonly { key: string; choice: Choice }[],
  host: HostApiV1,
): Pick<StepOptions, 'states'> {
  const species = active.entries.filter((found) => found.entry.type === 'species');
  const states = offers.flatMap(({ key, choice }) => {
    const owner = species.find(({ choices }) => choices.some((open) => open.key === key));
    const state = owner && choice.type === 'pick' ? choiceState(owner.entry, choice, host) : undefined;
    return state ? [[key, state] as const] : [];
  });
  return states.length > 0 ? { states: Object.fromEntries(states) } : {};
}
