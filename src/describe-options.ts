import type {
  Choice,
  Entry,
  Grant,
  HostApiV1,
  LocalizedText,
  OptionDescription,
  OptionDescriptionRequest,
  OptionDescriptions,
} from '@lorewyrm/plugin-api';

import type { ClassData } from './character';
import { armorClassText, diceText, itemTexts } from './item-texts';
import { featCategories, optionTexts, schools } from './option-texts';
import { prerequisiteNoteOf, requirementText } from './prerequisites';
import { clamp, plainText } from './plain-text';
import { type Size, statblockTexts } from './statblock-texts';
import { type Ability, damageTypeText, isAbility, textsFor } from './tables';
import { weaponNotes } from './weapon-notes';

type Describer = { host: HostApiV1; texts: ReturnType<typeof optionTexts> };
type Fact = NonNullable<OptionDescription['facts']>[number];
type ClassEntryData = ClassData & { multiclass?: { prerequisites?: object } };
type ArmorData = Parameters<typeof armorClassText>[0] & { strength?: number; stealthDisadvantage?: boolean };
type SpellData = { level?: number; school?: string; concentration?: boolean; ritual?: boolean };

const subtitleLimit = 300;
const categoryLine = /^\*[^*]+\*\n+/;

function nameOf(id: string, { host }: Describer) {
  const entry = host.entries.get<Entry>(id);
  return entry ? host.localize(entry.name) : id.split(':').pop()!;
}

function abilityNames(keys: readonly string[], { host }: Describer) {
  const { abilities } = textsFor(host.locale);
  return keys.filter(isAbility).map((key: Ability) => abilities[key].name);
}

function listed(names: readonly string[], word: string) {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ${word} ${names.at(-1)}`;
}

function facts(rows: [label: string, text: string | undefined][]): Fact[] {
  return rows.flatMap(([label, text]) => (text ? [{ label, text }] : []));
}

function firstStep(entry: Entry) {
  return [...(entry.progression?.steps ?? [])].sort((left, right) => left.at - right.at)[0];
}

function grantedIds(grants: readonly Grant[] = [], role?: string) {
  return grants.flatMap((grant) => (grant.type === 'entry' && grant.as === role ? [grant.entry] : []));
}

function ofType(ids: readonly string[], type: string) {
  return ids.filter((id) => id.split(':')[1] === type);
}

function distinctFeatures(ids: readonly string[], describer: Describer) {
  const names = ids.map((id) => nameOf(id, describer));
  return ids.filter((_, index) => names.indexOf(names[index]!) === index);
}

function skillsToPick(choices: readonly Choice[] = [], describer: Describer) {
  const choice = choices.find(({ id }) => id === 'skills');
  if (choice?.type !== 'pick' || typeof choice.count !== 'number') {
    return undefined;
  }
  const ids = choice.from?.ids;
  return ids
    ? describer.texts.pick(choice.count, ids.map((id) => nameOf(id, describer)).join(', '))
    : describer.texts.pickAny(choice.count);
}

function describeClass(entry: Entry, describer: Describer): OptionDescription {
  const { host, texts } = describer;
  const data = (entry.data ?? {}) as ClassEntryData;
  const start = firstStep(entry);
  const proficiencies = ofType(grantedIds(start?.grants, 'proficiency'), 'proficiency');
  const features = distinctFeatures(ofType(grantedIds(start?.grants), 'feature'), describer);
  const primary = abilityNames(data.primaryAbilities ?? [], describer);
  const isEither = 'any' in (data.multiclass?.prerequisites ?? {});
  const hitDie = data.hitDie ? `${texts.die}${data.hitDie}` : undefined;
  const names = (wanted: (id: string) => boolean) =>
    proficiencies
      .filter(wanted)
      .map((id) => nameOf(id, describer))
      .join(', ') || texts.none;
  const isWeapon = (id: string) => id.includes('-weapons');
  const isArmor = (id: string) => id.endsWith('-armor') || id.endsWith(':shields');
  const subtitle = [
    hitDie,
    listed(primary, isEither ? texts.or : texts.and),
    data.spellcastingAbility ? texts.spells : undefined,
  ].filter(Boolean);

  return {
    ...(subtitle.length > 0 ? { subtitle: subtitle.join(' · ') } : {}),
    facts: facts([
      [texts.hitDie, hitDie],
      [texts.savingThrows, abilityNames(data.savingThrows ?? [], describer).join(', ')],
      [texts.skills, skillsToPick(start?.choices, describer)],
      [texts.weapons, names(isWeapon)],
      [texts.armor, names(isArmor)],
      [
        texts.spellcasting,
        data.spellcastingAbility && isAbility(data.spellcastingAbility)
          ? textsFor(host.locale).abilities[data.spellcastingAbility].name
          : undefined,
      ],
    ]),
    ...(features.length > 0 ? { features } : {}),
  };
}

function describeSubclass(entry: Entry, describer: Describer): OptionDescription {
  const start = firstStep(entry);
  const features = distinctFeatures(ofType(grantedIds(start?.grants), 'feature'), describer);
  return {
    ...(features.length > 0 ? { subtitle: features.map((id) => nameOf(id, describer)).join(', '), features } : {}),
  };
}

function describeBackground(entry: Entry, describer: Describer): OptionDescription {
  const { texts } = describer;
  const scores = entry.choices?.find(({ type }) => type === 'assign');
  const targets = scores?.type === 'assign' ? scores.targets : [];
  const proficiencies = grantedIds(entry.grants, 'proficiency');
  const feats = ofType(grantedIds(entry.grants), 'feat');
  const names = (ids: readonly string[]) => ids.map((id) => nameOf(id, describer)).join(', ');
  const feat = names(feats);
  const subtitle = [abilityNames(targets, describer).join(', '), feat].filter(Boolean);

  return {
    ...(subtitle.length > 0 ? { subtitle: subtitle.join(' · ') } : {}),
    facts: facts([
      [texts.abilityScores, abilityNames(targets, describer).join(', ')],
      [texts.originFeat, feat],
      [texts.skills, names(ofType(proficiencies, 'skill'))],
      [texts.tools, names(ofType(proficiencies, 'tool'))],
    ]),
    ...(feats.length > 0 ? { features: feats } : {}),
  };
}

function describeSpecies(entry: Entry, { host, texts }: Describer): OptionDescription {
  const { size } = (entry.data ?? {}) as { size?: Size | Size[] };
  const sizeNames = [size ?? []].flat().map((name) => statblockTexts(host.locale).sizes[name] ?? name);
  const amountOf = (target: string) => {
    const grant = entry.grants?.find((candidate) => candidate.type === 'value' && candidate.target === target);
    return grant?.type === 'value' ? texts.feet(grant.amount) : undefined;
  };
  const speed = amountOf('speed.walk');
  const sizes = listed(sizeNames, texts.or);
  const subtitle = [speed, sizes].filter(Boolean);

  return {
    ...(subtitle.length > 0 ? { subtitle: subtitle.join(' · ') } : {}),
    facts: facts([
      [texts.speed, speed],
      [texts.size, sizes],
      [texts.darkvision, amountOf('senses.darkvision')],
    ]),
  };
}

function describeSpell(entry: Entry, { host, texts }: Describer): OptionDescription {
  const { school, concentration, ritual } = (entry.data ?? {}) as SpellData;
  const subtitle = [
    school ? host.localize(schools[school]) || school : undefined,
    concentration ? texts.concentration : undefined,
    ritual ? texts.ritual : undefined,
  ].filter(Boolean);
  return subtitle.length > 0 ? { subtitle: subtitle.join(' · ') } : {};
}

function describeByAbility(entry: Entry, describer: Describer): OptionDescription {
  const { ability } = (entry.data ?? {}) as { ability?: string };
  const [subtitle] = abilityNames(ability ? [ability] : [], describer);
  return subtitle ? { subtitle } : {};
}

// Why: a card shows the subtitle beside the summary, and the summary of an SRD skill begins with the ability.
function describeSkill(entry: Entry, describer: Describer): OptionDescription {
  const described = describeByAbility(entry, describer);
  const summary = entry.summary ? describer.host.localize(entry.summary) : '';
  return described.subtitle && summary.startsWith(described.subtitle) ? {} : described;
}

function requirementOf(entry: Entry, { host }: Describer): string | undefined {
  const { prerequisites } = entry;
  const note = prerequisiteNoteOf(entry);
  return prerequisites || note
    ? host.localize(
        requirementText({ prerequisites, note }, { find: (id) => host.entries.get<Entry>(id) ?? undefined }),
      )
    : undefined;
}

function describeRequirement(entry: Entry, describer: Describer): OptionDescription {
  const requirement = requirementOf(entry, describer);
  return requirement
    ? { subtitle: clamp(requirement, subtitleLimit), facts: facts([[describer.texts.requirement, requirement]]) }
    : {};
}

function describeFeat(entry: Entry, describer: Describer): OptionDescription {
  const { host } = describer;
  const requirement = requirementOf(entry, describer);
  const { category } = (entry.data ?? {}) as { category?: string };
  // Why: a card shows the summary below the subtitle, and both say the same.
  const description = entry.description && !entry.summary ? host.localize(entry.description) : '';
  const subtitle = [
    category ? host.localize(featCategories[category]) : '',
    requirement,
    plainText(description.replace(categoryLine, '')),
  ]
    .filter(Boolean)
    .join(' · ');
  return subtitle
    ? {
        subtitle: clamp(subtitle, subtitleLimit),
        ...(requirement ? { facts: facts([[describer.texts.requirement, requirement]]) } : {}),
      }
    : {};
}

function describeLanguage(entry: Entry, { host }: Describer): OptionDescription {
  const { spokenBy } = (entry.data ?? {}) as { spokenBy?: LocalizedText };
  return spokenBy ? { subtitle: clamp(host.localize(spokenBy), subtitleLimit) } : {};
}

function describeWeapon(entry: Entry, { host }: Describer): OptionDescription {
  const attack = entry.rolls?.find(({ type }) => type === 'attack');
  const damage = attack?.type === 'attack' ? attack.damage?.[0] : undefined;
  const type = damage?.damageType && damageTypeText(textsFor(host.locale), damage.damageType);
  const dice = damage?.dice && diceText(damage.dice, host.locale);
  const subtitle = [[dice, type].filter(Boolean).join(' '), weaponNotes(entry, true, host)].filter(Boolean);
  return subtitle.length > 0 ? { subtitle: subtitle.join(' · ') } : {};
}

function describeArmor(entry: Entry, { host }: Describer): OptionDescription {
  const data = (entry.data ?? {}) as ArmorData;
  const texts = itemTexts(host.locale);
  const armorClass = armorClassText(data, host.locale);
  const subtitle = [
    armorClass && `${texts.armorClass} ${armorClass}`,
    data.strength === undefined ? undefined : texts.strength(data.strength),
    data.stealthDisadvantage ? texts.stealthDisadvantage : undefined,
  ].filter(Boolean);
  return subtitle.length > 0 ? { subtitle: subtitle.join(' · ') } : {};
}

const describers: Record<string, (entry: Entry, describer: Describer) => OptionDescription> = {
  class: describeClass,
  subclass: describeSubclass,
  background: describeBackground,
  species: describeSpecies,
  spell: describeSpell,
  skill: describeSkill,
  tool: describeByAbility,
  feat: describeFeat,
  feature: describeRequirement,
  language: describeLanguage,
  weapon: describeWeapon,
  armor: describeArmor,
};

export function describeOptions({ entries }: OptionDescriptionRequest, host: HostApiV1): OptionDescriptions {
  const describer = { host, texts: optionTexts(host.locale) };
  // Why: reading an entry costs memory, and a long list, such as magic items, can have nothing to describe.
  const found = entries.filter((id) => id.split(':')[1]! in describers).map((id) => host.entries.get<Entry>(id));
  return Object.fromEntries(
    found.flatMap((entry) => {
      const described = entry && describers[entry.type]?.(entry, describer);
      return described && Object.keys(described).length > 0 ? [[entry.id, described]] : [];
    }),
  );
}
