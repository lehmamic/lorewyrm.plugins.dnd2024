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
} from '@lorewyrm/plugin-api';

import {
  type ActiveCharacter,
  activeCharacter,
  type ActiveEntry,
  idsWithRole,
  maxScoreOf,
  progressionValues,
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
  taken?: readonly string[];
  pickedIn?: string;
};

type SharedStep = (pick: OfferedChoice, offer: OfferedChoice) => boolean;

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

export function proficiencyElsewhere(active: ActiveCharacter, key: string): (source: EntryOrigin) => boolean {
  const everySkill = sourcesOfEverySkill(active);
  return ({ from, role }) => from !== key && role === 'proficiency' && !everySkill.includes(from);
}

function isFromFeat(from: string): boolean {
  return from.split(':')[1] === 'feat';
}

function takenElsewhere(active: ActiveCharacter, key: string, choice: PickChoice, rules: ChoiceRule[]): string[] {
  if (choice.grantAs === 'cantrip') {
    // Why: a class and a feat may teach the same cantrip. The SRD has too few cleric cantrips to forbid it.
    return active.entries
      .filter(({ sources }) =>
        sources.some(({ from, role }) => from !== key && role === 'cantrip' && isFromFeat(from) === isFromFeat(key)),
      )
      .map(({ entry }) => entry.id);
  }
  if (choice.grantAs === 'proficiency') {
    const isElsewhere = proficiencyElsewhere(active, key);
    return active.entries.filter(({ sources }) => sources.some(isElsewhere)).map(({ entry }) => entry.id);
  }
  if (choice.grantAs) {
    const isFromSpellbook = rules.some(({ requiresRole }) => requiresRole === 'spellbook');
    return idsWithRole(
      active.entries,
      isFromSpellbook ? [choice.grantAs] : (exclusiveRoles[choice.grantAs] ?? []),
      key,
    );
  }
  const types = choice.from?.types ?? [];
  return active.entries
    .filter(({ entry, sources }) => exclusiveTypes.includes(entry.type) && sources.some(({ from }) => from !== key))
    .filter(({ entry }) => types.includes(entry.type) && !isRepeatable(entry))
    .map(({ entry }) => entry.id);
}

function requiredIds(active: ActiveCharacter, rules: ChoiceRule[]): string[] | undefined {
  const roles = rules.flatMap(({ fromRole, requiresRole }) => fromRole ?? requiresRole ?? []);
  if (roles.length === 0) {
    return undefined;
  }
  const rolls = rules.flatMap(({ requiresRoll }) => requiresRoll ?? []);
  const withRole = idsWithRole(active.entries, roles);
  return active.entries
    .filter(({ entry }) => withRole.includes(entry.id))
    .filter(({ entry }) => rolls.every((type) => entry.rolls?.some((roll) => roll.type === type)))
    .map(({ entry }) => entry.id);
}

function spellLevelTags(active: ActiveCharacter, owner: Entry): string[] | undefined {
  const highest =
    progressionValues(owner, active.level).maxSpellLevel ??
    Math.max(0, ...active.entries.map(({ entry }) => progressionValues(entry, active.level).maxSpellLevel ?? 0));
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
): { from: EntryFilter; isBlocked: boolean; taken: string[] } {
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
  const dropped = ids?.filter((id) => taken.includes(id)) ?? taken;
  return {
    taken: dropped.filter((id) => {
      const entry = active.find(id);
      return !!entry && matchesFilter(entry, matching);
    }),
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

function offerOf(active: ActiveCharacter, found: ActiveEntry, key: string, choice: Choice): OfferedChoice {
  const { entry, sources } = found;
  const source = entry.type === 'feat' ? sourceOfChoice(found, { key, choice }) : sources[0]!;
  const dependsOnProficiencies = rulesOf(entry, choice.id).some(
    ({ fromRole, requiresRole }) => fromRole === 'proficiency' || requiresRole === 'proficiency',
  );
  const step = stepOfChoice(choice, entry.type, active.find(source.root)?.type, dependsOnProficiencies);
  const pickedIn = entry.type === 'feat' ? { pickedIn: source.from } : {};
  const labelled = { ...choice, ...masteryChangeAt(choice, entry), label: labelOf(choice, found) };
  const maxScore = maxScoreOf(entry);
  if (labelled.type !== 'pick' || !labelled.from) {
    const scoreCap = maxScore === undefined ? {} : { maxScore };
    return { key, choice: labelled, step, isBlocked: false, ...pickedIn, ...scoreCap };
  }
  const { from, isBlocked, taken } = narrowedFilter(active, entry, key, labelled);
  return { key, choice: { ...labelled, from }, step, isBlocked, taken, ...pickedIn };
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

function afterTheirPicks(offers: readonly OfferedChoice[], isShownTogether: SharedStep): OfferedChoice[] {
  const byKey = new Map(offers.map((offer) => [offer.key, offer]));
  const below = new Map<string, OfferedChoice[]>();
  const tops: OfferedChoice[] = [];
  for (const offer of offers) {
    const pick = byKey.get(offer.pickedIn ?? '');
    if (pick && isShownTogether(pick, offer)) {
      below.set(pick.key, [...(below.get(pick.key) ?? []), offer]);
    } else {
      tops.push(offer);
    }
  }
  const placed = new Set<OfferedChoice>();
  const place = (offer: OfferedChoice): OfferedChoice[] => {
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
  isShownTogether: SharedStep = (pick, offer) => pick.step === offer.step,
): OfferedChoice[] {
  return afterTheirPicks(
    applicableChoices(active)
      .filter(({ choice }) => !isFreeLanguageChoice(choice))
      .map(({ found, key, choice }) => offerOf(active, found, key, choice)),
    isShownTogether,
  );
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
