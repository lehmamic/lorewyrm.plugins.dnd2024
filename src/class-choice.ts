import {
  type CharacterDraft,
  type Choice,
  choiceKey,
  countRange,
  type Entry,
  type HostApiV1,
  type LocalizedText,
  meetsPrerequisite,
  type OptionLimit,
  type Prerequisite,
  type StepIssue,
  type StepOptions,
  type StepRequest,
} from '@lorewyrm/plugin-api';

import { pointBuyKey } from './ability-methods';
import { addedIds, candidateIds } from './candidates';
import type { ActiveCharacter, ClassData } from './character';
import { choiceLabel } from './choice-labels';
import { hasOpenScores } from './choice-rules';
import { type Kept, ownedAt, ownedOf } from './choices';
import { classLevel, classLevels, distinctClasses, isClassPick, levelUpWorkflow } from './class-levels';
import { requirementText } from './prerequisites';
import { abilityKeys } from './tables';
import { characterBefore } from './step-character';
import { characterBefore as characterWith } from './swaps';

type ChoiceState = NonNullable<StepOptions['states']>[string];
type OptionState = NonNullable<ChoiceState['options']>[string];

export const classKey = choiceKey(levelUpWorkflow, classLevels.choice);

const texts = {
  label: { en: 'Class', de: 'Klasse' },
  missing: { en: 'Class: choose which class gains the level.', de: 'Klasse: Wähle, welche Klasse die Stufe bekommt.' },
  unavailable: { en: 'Class: this class is not available.', de: 'Klasse: Diese Klasse ist nicht verfügbar.' },
  fixed: {
    en: 'You can no longer change your first class, because you chose a class for a later level.',
    de: 'Deine erste Klasse kannst du nicht mehr ändern, weil du für eine spätere Stufe eine Klasse gewählt hast.',
  },
  several: {
    en: 'The ability scores no longer allow levels in several classes. ',
    de: 'Die Attributswerte erlauben keine Stufen in mehreren Klassen mehr. ',
  },
  own: { en: 'Your classes', de: 'Deine Klassen' },
  added: { en: 'New classes', de: 'Neue Klassen' },
} satisfies Record<string, LocalizedText>;

function preselectedText(name: string, level: number): LocalizedText {
  return {
    en: `${name} is preselected and rises to level ${level}. Go on to the next step, or choose another class here.`,
    de: `${name} ist vorgewählt und steigt auf Stufe ${level}. Geh weiter zum nächsten Schritt oder wähle hier eine andere Klasse.`,
  };
}

function risingText(level: number): LocalizedText {
  return { en: `Rises from level ${level} to level ${level + 1}.`, de: `Steigt von Stufe ${level} auf Stufe ${level + 1}.` };
}

function addedText({ data }: Entry, find: ActiveCharacter['find'], host: HostApiV1): LocalizedText {
  const { hitDie, multiclass } = data as ClassData;
  const proficiencies = (multiclass?.grants ?? []).flatMap((grant) => {
    const entry = grant.type === 'entry' ? find(grant.entry) : undefined;
    return entry ? [host.localize(entry.name)] : [];
  });
  const picks = (multiclass?.choices ?? []).flatMap((choice) =>
    choice.type === 'pick' ? [`${host.localize(choiceLabel(choice))} (${countRange(choice.count).max})`] : [],
  );
  const gained = [...proficiencies, ...picks];
  const list = (die: string) => [die, ...gained].join(', ');
  return {
    en: `Gives as a further class: ${list(`Hit Die D${hitDie}`)}.`,
    de: `Gibt als weitere Klasse: ${list(`Trefferwürfel W${hitDie}`)}.`,
  };
}

function pickedIds({ choices }: CharacterDraft): readonly string[] {
  return choices[classKey]?.entries ?? [];
}

// Why: a level without a pick belongs to the first class. That is the class of a character who has only one, so nothing
// has to be picked, but with several classes the level would silently go to a class that the player may not mean.
export function lacksClassOfLevel({ character, classByLevel, level }: ActiveCharacter): boolean {
  return pickedIds(character).length === 0 && distinctClasses(classByLevel.slice(0, level - 1)).length > 1;
}

function prerequisitesOf({ data }: Entry): Prerequisite | undefined {
  return (data as ClassData | undefined)?.multiclass?.prerequisites;
}

function reasonAgainst(added: Entry, held: readonly Entry[], before: ActiveCharacter): LocalizedText | undefined {
  const owned = ownedOf(before, before.level);
  return requirementsOf(
    [added, ...held].filter((entry) => !meetsAll(prerequisitesOf(entry), owned)),
    before,
  );
}

function meetsAll(prerequisites: Prerequisite | undefined, owned: CharacterDraft): boolean {
  return !prerequisites || meetsPrerequisite(prerequisites, owned);
}

function requirementsOf(classes: readonly Entry[], { find }: ActiveCharacter): LocalizedText | undefined {
  const names = { find: (id: string) => find(id) ?? undefined };
  const unmet = classes.map((entry) => ({
    name: entry.name,
    text: requirementText({ prerequisites: prerequisitesOf(entry) }, names),
  }));
  const textIn = (language: 'en' | 'de') =>
    unmet.map(({ name, text }) => `${name[language] ?? name.en}: ${text[language]}`).join(' ');
  return unmet.length > 0 ? { en: textIn('en'), de: textIn('de') } : undefined;
}

function refusalOf(id: string, before: ActiveCharacter): LocalizedText | undefined {
  const held = distinctClasses(before.classByLevel);
  const entry = before.find(id);
  if (entry?.type !== 'class') {
    return texts.unavailable;
  }
  return held.some((other) => other.id === entry.id) ? undefined : reasonAgainst(entry, held, before);
}

function classChoice(held: readonly Entry[]): Choice {
  return {
    id: classLevels.choice,
    type: 'pick',
    label: texts.label,
    count: 1,
    from: classLevels.entries,
    ...(held.length === 1 ? { optional: true } : {}),
  };
}

function knownClasses(added: readonly string[], held: readonly Entry[], find: ActiveCharacter['find']): Entry[] {
  const known = [...candidateIds(classLevels.entries), ...added].flatMap((id) => find(id) ?? []);
  return [...new Map([...known, ...held].filter(({ type }) => type === 'class').map((entry) => [entry.id, entry])).values()];
}

export function classOptions(request: StepRequest, host: HostApiV1): StepOptions {
  const before = characterBefore(request, host);
  const { classByLevel, find } = before;
  const held = distinctClasses(classByLevel);
  const current = classByLevel.at(-1);
  const picked = pickedIds(request.character);
  const offered = addedIds(classLevels.entries, request.offered?.[classKey]);
  const classes = knownClasses([...offered, ...picked], held, find);
  const limits = classes.flatMap(({ id }): OptionLimit[] => {
    const reason = refusalOf(id, before);
    return reason ? [{ options: [id], max: 0, reason: host.localize(reason) }] : [];
  });
  const cardOf = (entry: Entry): OptionState =>
    held.some(({ id }) => id === entry.id)
      ? {
          group: { order: 1, label: host.localize(texts.own) },
          description: host.localize(risingText(classLevel(classByLevel, entry.id))),
          ...(held.length === 1 ? { recommended: true } : {}),
        }
      : {
          group: { order: 2, label: host.localize(texts.added) },
          description: host.localize(addedText(entry, find, host)),
        };
  const state: ChoiceState = {
    options: Object.fromEntries(classes.map((entry) => [entry.id, cardOf(entry)])),
    limits,
    ...(current && held.length === 1 && picked.length === 0
      ? { description: host.localize(preselectedText(host.localize(current.name), classByLevel.length + 1)) }
      : {}),
    ...(current && held.length > 1 ? { suggestion: { selection: { entries: [current.id] }, from: current.id } } : {}),
  };
  return { choices: [{ key: classKey, choice: classChoice(held) }], states: { [classKey]: state } };
}

export function lacksClassIssue(host: HostApiV1): StepIssue {
  return { code: 'missing', message: host.localize(texts.missing) };
}

export function classIssues(request: StepRequest, host: HostApiV1): StepIssue[] {
  const issue = (code: string, message: LocalizedText) => [{ code, choice: classKey, message: host.localize(message) }];
  const before = characterBefore(request, host);
  const [picked, ...others] = pickedIds(request.character);
  if (picked === undefined) {
    return distinctClasses(before.classByLevel).length > 1 ? issue('missing', texts.missing) : [];
  }
  if (others.length > 0) {
    return issue('count-mismatch', texts.missing);
  }
  const reason = refusalOf(picked, before);
  return reason ? issue('prerequisite-unmet', reason) : [];
}

function unmetClasses(active: ActiveCharacter): LocalizedText | undefined {
  const { character, classByLevel } = active;
  // Why: a value that the player set on the sheet can come from any time, so it breaks nothing here.
  const states = character.play?.overrides
    ? [active, { ...active, character: { ...character, play: { ...character.play, overrides: {} } } }]
    : [active];
  const classes = distinctClasses(classByLevel);
  const unmet = new Set<Entry>();
  for (const [index, added] of classes.entries()) {
    const level = classByLevel.indexOf(added);
    const held = classes.slice(0, index + 1);
    for (const entry of index === 0 ? [] : held) {
      const prerequisites = prerequisitesOf(entry);
      if (!states.some((one) => meetsAll(prerequisites, ownedAt(one, level)))) {
        unmet.add(entry);
      }
    }
  }
  return requirementsOf([...unmet], active);
}

/** The prerequisites that the character had to meet before each level that began a further class. */
export function severalClassesIssues(active: ActiveCharacter, kept: Kept | undefined, host: HostApiV1): StepIssue[] {
  if (distinctClasses(active.classByLevel).length < 2 || hasOpenScores(active)) {
    return [];
  }
  const reason = unmetClasses(active);
  if (!reason || (kept && hasSamePoints(active, kept) && unmetClasses(characterWith(active, kept))?.en === reason.en)) {
    return [];
  }
  const message = { en: texts.several.en + reason.en, de: texts.several.de + reason.de };
  return [{ code: 'prerequisite-unmet', message: host.localize(message) }];
}

// Why: bought scores are values of the character, which kept does not have, so only the points tell that they changed.
function hasSamePoints({ character }: ActiveCharacter, kept: Kept): boolean {
  const before = kept[pointBuyKey]?.spend ?? {};
  const now = character.choices[pointBuyKey]?.spend ?? {};
  return abilityKeys.every((ability) => (before[ability] ?? 0) === (now[ability] ?? 0));
}

// Why: a level that names its class keeps it, so another first class would become one more class of the character.
function fixedFirstClass({ find }: ActiveCharacter, kept: StepRequest['kept']): Entry | undefined {
  return kept && Object.keys(kept.choices).some(isClassPick)
    ? kept.entries.flatMap((id) => find(id) ?? []).find(({ type }) => type === 'class')
    : undefined;
}

export function firstClassOffer(
  { kept }: StepRequest,
  active: ActiveCharacter,
  host: HostApiV1,
): Pick<StepOptions, 'entries' | 'offer'> {
  const fixed = fixedFirstClass(active, kept);
  return fixed ? { entries: [fixed.id], offer: { description: host.localize(texts.fixed) } } : {};
}

export function firstClassIssues({ kept }: StepRequest, active: ActiveCharacter, host: HostApiV1): StepIssue[] {
  const fixed = fixedFirstClass(active, kept);
  return fixed && active.classByLevel[0]?.id !== fixed.id
    ? [{ code: 'first-class-fixed', message: host.localize(texts.fixed) }]
    : [];
}
