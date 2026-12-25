import {
  type CharacterDraft,
  type Choice,
  type ChoiceIssue,
  choiceKey,
  type ChoiceSelection,
  countRange,
  type Entry,
  type EntryFilter,
  type EntryOrigin,
  type HostApiV1,
  type LocalizedText,
  matchesFilter,
  meetsPrerequisite,
  type OpenChoice,
  type Prerequisite,
  type Roll,
} from '@lorewyrm/plugin-api';

import {
  type ActiveCharacter,
  activeCharacter,
  type ActiveEntry,
  holdersOf,
  idsWithRole,
  maxScoreOf,
  progressionValue,
} from './character';
import { choiceLabel } from './choice-labels';
import {
  type ChoiceStep,
  isFreeLanguageChoice,
  isUnpickableLanguage,
  type PickChoice,
  pickableLanguages,
  stepOfChoice,
} from './choice-steps';
import { isRepeatable, sourceOfChoice } from './repeated-feats';
import { assignedScores, prerequisiteValues, weaponTags } from './stats';
import { cantripInvocations, ruleEntryIds, skills } from './tables';

type ChoiceRule = {
  choice: string;
  fromRole?: string;
  requiresRole?: string;
  lacksRole?: string;
  requiresRoll?: string;
  minRangeFeet?: number;
  ifAlready?: string;
  onlyIf?: Prerequisite;
  change?: string;
};

export type OfferedChoice = {
  key: string;
  choice: Choice;
  step: ChoiceStep;
  isBlocked: boolean;
  maxScore?: number;
  isTaken?: (id: string) => boolean;
  pickedIn?: string;
};

type LocatedChoice = Pick<OfferedChoice, 'key' | 'choice' | 'step' | 'pickedIn'> & { found: ActiveEntry };

type SharedStep = (pick: LocatedChoice, offer: LocatedChoice) => boolean;

type OfferFilter = {
  isInStep?: (offer: LocatedChoice) => boolean;
  isShownTogether?: SharedStep;
  isOpen?: (offer: LocatedChoice) => boolean;
};

const exclusiveRoles: Record<string, string[]> = {
  expertise: ['expertise'],
  mastery: ['mastery'],
  spellbook: ['spellbook'],
  prepared: ['prepared', 'always-prepared'],
  'always-prepared': ['prepared', 'always-prepared'],
};

const exclusiveTypes = ['feat', 'feature', 'language', 'subclass'];

function rulesOf(entry: Entry, choiceId: string): ChoiceRule[] {
  const rules = (entry.data as { choiceRules?: ChoiceRule[] } | undefined)?.choiceRules ?? [];
  return rules.filter(({ choice }) => choice === choiceId);
}

export function asOwned(active: ActiveCharacter): CharacterDraft {
  return {
    ...active.character,
    level: active.level,
    values: prerequisiteValues(active),
    entries: active.entries.map(({ entry }) => ({ id: entry.id })),
  };
}

function sourcesOfEverySkill(active: ActiveCharacter): string[] {
  const proficiencies = active.entries
    .filter(({ entry }) => entry.type === 'skill')
    .flatMap(({ sources }) => sources.filter(({ role }) => role === 'proficiency').map(({ from }) => from));
  return [...new Set(proficiencies)].filter(
    (from) => proficiencies.filter((other) => other === from).length === Object.keys(skills).length,
  );
}

export function proficiencyElsewhere(
  active: ActiveCharacter,
  key: string,
): (source: Pick<EntryOrigin, 'from' | 'role'>) => boolean {
  const everySkill = sourcesOfEverySkill(active);
  return ({ from, role }) => from !== key && role === 'proficiency' && !everySkill.includes(from);
}

function isFromFeat(from: string): boolean {
  return from.split(':')[1] === 'feat';
}

function takenElsewhere(active: ActiveCharacter, key: string, choice: PickChoice, rules: ChoiceRule[]): string[] {
  if (choice.grantAs === 'cantrip') {
    // Why: a class and a feat may teach the same cantrip. The SRD has too few cleric cantrips to forbid it.
    return holdersOf(active.entries, ['cantrip'])
      .filter(({ froms }) => froms.some((from) => from !== key && isFromFeat(from) === isFromFeat(key)))
      .map(({ entry }) => entry.id);
  }
  if (choice.grantAs === 'proficiency') {
    const isElsewhere = proficiencyElsewhere(active, key);
    return holdersOf(active.entries, ['proficiency'])
      .filter(({ froms }) => froms.some((from) => isElsewhere({ from, role: 'proficiency' })))
      .map(({ entry }) => entry.id);
  }
  if (choice.grantAs) {
    const isFromSpellbook = rules.some(({ requiresRole }) => requiresRole === 'spellbook');
    return idsWithRole(
      active.entries,
      isFromSpellbook ? [choice.grantAs] : (exclusiveRoles[choice.grantAs] ?? []),
      key,
    );
  }
  const types = (choice.from?.types ?? []).filter((type) => exclusiveTypes.includes(type));
  return active.entries
    .filter(({ entry }) => types.includes(entry.type))
    .filter(({ entry, sources }) => !isRepeatable(entry) && sources.some(({ from }) => from !== key))
    .map(({ entry }) => entry.id);
}

function hasRollOfType(roll: Roll, type: string): boolean {
  return roll.type === type || (roll.type === 'attack' && !!roll.damage?.some((part) => part.type === type));
}

function rangeFeetOf(entry: Entry): number {
  return (entry.data as { rangeFeet?: number } | undefined)?.rangeFeet ?? 0;
}

function requiredIds(active: ActiveCharacter, rules: ChoiceRule[]): string[] | undefined {
  const roles = rules.flatMap(({ fromRole, requiresRole }) => fromRole ?? requiresRole ?? []);
  if (roles.length === 0) {
    return undefined;
  }
  const rolls = rules.flatMap(({ requiresRoll }) => requiresRoll ?? []);
  const minRange = Math.max(0, ...rules.map(({ minRangeFeet }) => minRangeFeet ?? 0));
  return holdersOf(active.entries, roles)
    .filter(({ entry }) => minRange === 0 || rangeFeetOf(entry) >= minRange)
    .filter(({ entry }) => rolls.every((type) => entry.rolls?.some((roll) => hasRollOfType(roll, type))))
    .map(({ entry }) => entry.id);
}

function spellLevelTags(active: ActiveCharacter, owner: Entry): string[] | undefined {
  const highest =
    progressionValue(owner, active.level, 'maxSpellLevel') ??
    Math.max(0, ...active.entries.map(({ entry }) => progressionValue(entry, active.level, 'maxSpellLevel') ?? 0));
  return highest > 0 ? Array.from({ length: highest }, (_, index) => `level-${index + 1}`) : undefined;
}

function hopelessPicks(active: ActiveCharacter, key: string, from: EntryFilter): string[] {
  if (!from.types?.includes('feature') || !from.tags?.includes('eldritch-invocation')) {
    return [];
  }
  const picked = active.character.choices[key]?.entries ?? [];
  return cantripInvocations.filter((id) => {
    const entry = picked.includes(id) ? null : active.find(id);
    return entry?.choices?.some(
      (choice) =>
        choice.type === 'pick' && narrowedFilter(active, entry, choiceKey(entry.id, choice.id), choice).isBlocked,
    );
  });
}

function narrowedFilter(
  active: ActiveCharacter,
  owner: Entry,
  key: string,
  choice: PickChoice,
): { from: EntryFilter; isBlocked: boolean; isTaken: (id: string) => boolean } {
  const from = choice.from ?? {};
  const types = from.types ?? [];
  const rules = rulesOf(owner, choice.id);
  const elsewhere = takenElsewhere(active, key, choice, rules).filter(
    (id) => !rules.some(({ ifAlready }) => ifAlready) || choice.grantAs !== 'proficiency' || !id.includes(':skill:'),
  );
  const taken = types.includes('language') ? [...elsewhere, ruleEntryIds.common] : elsewhere;
  const isWeapon = types.length === 1 && types[0] === 'weapon';
  const required = isWeapon ? undefined : requiredIds(active, rules);
  const fixed = [from.ids, required].filter((ids) => ids !== undefined);
  const ids = fixed.length > 0 ? fixed.reduce((left, right) => left.filter((id) => right.includes(id))) : undefined;
  const left = ids?.filter((id) => {
    const entry = active.find(id);
    return !taken.includes(id) && !(entry && isUnpickableLanguage(entry));
  });
  const hidden = [...taken, ...hopelessPicks(active, key, from)];
  const levels = from.tags?.includes('leveled') ? spellLevelTags(active, owner) : undefined;
  const proficient = isWeapon && rules.some(({ requiresRole }) => requiresRole) ? weaponTags(active) : undefined;
  const tagged = types.length === 1 && types[0] === 'language' ? pickableLanguages.anyTags : undefined;
  const anyTags = levels ?? proficient ?? from.anyTags ?? tagged;

  const { ids: _, anyTags: __, ...rest } = from;
  const matching = { ...rest, ...(anyTags ? { anyTags } : {}) };
  return {
    isTaken: (id) => {
      const entry = taken.includes(id) && (!ids || ids.includes(id)) ? active.find(id) : null;
      return !!entry && matchesFilter(entry, matching);
    },
    from: {
      ...rest,
      ...(anyTags ? { anyTags } : {}),
      ...(left && left.length > 0 ? { ids: left } : {}),
      ...(!left && hidden.length > 0 ? { exceptIds: hidden } : {}),
    },
    isBlocked: left?.length === 0,
  };
}

function isMasteryPick(choice: Choice): choice is PickChoice {
  return choice.type === 'pick' && choice.grantAs === 'mastery';
}

function labelOf(choice: Choice, { choices }: ActiveEntry): LocalizedText {
  const label = choiceLabel(choice);
  const level = /-(\d+)$/.exec(choice.id)?.[1];
  const isOneOfSeveral = choices.filter((found) => isMasteryPick(found.choice)).length > 1;
  if (!level || !isMasteryPick(choice) || !isOneOfSeveral) {
    return label;
  }
  return { en: `${label.en} (Level ${level})`, ...(label.de ? { de: `${label.de} (Stufe ${level})` } : {}) };
}

function masteryChangeAt(choice: Choice, entry: Entry): Pick<PickChoice, 'changeAt'> {
  const isChangeable = isMasteryPick(choice) && rulesOf(entry, choice.id).some(({ change }) => change === 'long-rest');
  return isChangeable ? { changeAt: ['long-rest'] } : {};
}

function located(active: ActiveCharacter, found: ActiveEntry, { key, choice }: OpenChoice): LocatedChoice {
  const { entry, sources } = found;
  const source = entry.type === 'feat' ? sourceOfChoice(found, { key, choice }) : sources[0]!;
  const dependsOnProficiencies = rulesOf(entry, choice.id).some(
    ({ fromRole, requiresRole }) => fromRole === 'proficiency' || requiresRole === 'proficiency',
  );
  const step = stepOfChoice(choice, entry.type, active.find(source.root)?.type, dependsOnProficiencies);
  return { found, key, choice, step, ...(entry.type === 'feat' ? { pickedIn: source.from } : {}) };
}

function offerOf(active: ActiveCharacter, { found, ...place }: LocatedChoice): OfferedChoice {
  const { entry } = found;
  const { key, choice } = place;
  const labelled = { ...choice, ...masteryChangeAt(choice, entry), label: labelOf(choice, found) };
  const maxScore = maxScoreOf(entry);
  if (labelled.type !== 'pick' || !labelled.from) {
    const scoreCap = maxScore === undefined ? {} : { maxScore };
    return { ...place, choice: labelled, isBlocked: false, ...scoreCap };
  }
  const { from, isBlocked, isTaken } = narrowedFilter(active, entry, key, labelled);
  return { ...place, choice: { ...labelled, from }, isBlocked, isTaken };
}

export function applicableChoices(active: ActiveCharacter): (OpenChoice & { found: ActiveEntry })[] {
  let owned: CharacterDraft | undefined;
  return active.entries.flatMap((found) =>
    found.choices
      .filter(({ key }) => !active.linkedKeys.has(key))
      .filter(({ choice }) =>
        rulesOf(found.entry, choice.id).every(
          ({ onlyIf }) => !onlyIf || meetsPrerequisite(onlyIf, (owned ??= asOwned(active))),
        ),
      )
      .map(({ key, choice }) => ({ found, key, choice })),
  );
}

function afterTheirPicks(offers: readonly LocatedChoice[], isShownTogether: SharedStep): LocatedChoice[] {
  const byKey = new Map(offers.map((offer) => [offer.key, offer]));
  const below = new Map<string, LocatedChoice[]>();
  const tops: LocatedChoice[] = [];
  for (const offer of offers) {
    const pick = byKey.get(offer.pickedIn ?? '');
    if (pick && isShownTogether(pick, offer)) {
      below.set(pick.key, [...(below.get(pick.key) ?? []), offer]);
    } else {
      tops.push(offer);
    }
  }
  const placed = new Set<LocatedChoice>();
  const place = (offer: LocatedChoice): LocatedChoice[] => {
    if (placed.has(offer)) {
      return [];
    }
    placed.add(offer);
    return [offer, ...(below.get(offer.key) ?? []).flatMap(place)];
  };
  const belowTops = tops.flatMap(place);
  const pickingEachOther = offers.flatMap(place);
  return [...belowTops, ...pickingEachOther];
}

export function offeredChoices(
  active: ActiveCharacter,
  {
    isInStep = () => true,
    isShownTogether = (pick, offer) => pick.step === offer.step,
    isOpen = () => true,
  }: OfferFilter = {},
): OfferedChoice[] {
  const inStep = applicableChoices(active)
    .filter(({ choice }) => !isFreeLanguageChoice(choice))
    .map(({ found, ...open }) => located(active, found, open))
    .filter(isInStep);
  return afterTheirPicks(inStep, isShownTogether)
    .filter(isOpen)
    .map((offer) => offerOf(active, offer));
}

function assignIssues(
  active: ActiveCharacter,
  { key, maxScore }: OfferedChoice,
  choice: Extract<Choice, { type: 'assign' }>,
  selection: ChoiceSelection,
): ChoiceIssue[] {
  const assigned = Object.entries(selection.assign ?? {});
  const amounts = assigned.map(([, amount]) => amount).sort((a, b) => b - a);
  const fits = choice.patterns.some((pattern) => [...pattern].sort((a, b) => b - a).join() === amounts.join());
  if (!fits || !assigned.every(([target]) => choice.targets.includes(target))) {
    return [{ choice: key, code: 'pattern-mismatch' }];
  }
  const scores = maxScore === undefined ? {} : assignedScores(active, maxScore);
  return maxScore !== undefined && assigned.some(([target]) => (scores[target] ?? 0) > maxScore)
    ? [{ choice: key, code: 'score-too-high', params: { max: maxScore } }]
    : [];
}

function pickIssues(
  active: ActiveCharacter,
  { key, choice }: OfferedChoice & { choice: PickChoice },
  selection: ChoiceSelection,
  owned: () => CharacterDraft,
): ChoiceIssue[] {
  const issues: ChoiceIssue[] = [];
  const entries = selection.entries ?? [];
  const options = selection.options ?? [];
  const { min, max } = countRange(choice.count);
  const picked = entries.length + options.length;
  if (picked < min || picked > max) {
    issues.push({ choice: key, code: 'count-mismatch', params: { min, max } });
  }
  const outside = [
    ...entries.filter((id, index) => {
      const entry = active.find(id);
      return (
        !choice.from ||
        !entry ||
        !matchesFilter(entry, choice.from) ||
        isUnpickableLanguage(entry) ||
        entries.indexOf(id) !== index
      );
    }),
    ...options.filter(
      (id, index) => !choice.options?.some((option) => option.id === id) || options.indexOf(id) !== index,
    ),
  ];
  if (outside.length > 0) {
    issues.push({ choice: key, code: 'not-allowed', params: { entries: outside.join(',') } });
  }
  const unmet = entries.filter((id) => {
    const prerequisites = active.find(id)?.prerequisites;
    return prerequisites && !outside.includes(id) && !meetsPrerequisite(prerequisites, owned());
  });
  if (unmet.length > 0) {
    issues.push({ choice: key, code: 'prerequisite-unmet', params: { entries: unmet.join(',') } });
  }
  return issues;
}

export function choiceIssues(active: ActiveCharacter, offered: readonly OfferedChoice[]): ChoiceIssue[] {
  let owned: CharacterDraft | undefined;
  return offered.flatMap((offer) => {
    const { key, choice } = offer;
    const selection = active.character.choices[key];
    const isOptional =
      ('optional' in choice && choice.optional) || (choice.type === 'pick' && countRange(choice.count).min === 0);
    if (!selection && isOptional) {
      return [];
    }
    if (offer.isBlocked) {
      return [{ choice: key, code: 'blocked' }];
    }
    if (!selection) {
      return [{ choice: key, code: 'missing' }];
    }
    if (choice.type === 'assign') {
      return assignIssues(active, offer, choice, selection);
    }
    return choice.type === 'pick'
      ? pickIssues(active, { ...offer, choice }, selection, () => (owned ??= asOwned(active)))
      : [];
  });
}

export function validateChoices(draft: CharacterDraft, host: HostApiV1): ChoiceIssue[] {
  const active = activeCharacter(draft, host);
  return choiceIssues(active, offeredChoices(active));
}
