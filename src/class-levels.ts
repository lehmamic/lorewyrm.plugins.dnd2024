import {
  type CharacterDraft,
  choiceKey,
  type Entry,
  type EntryLevels,
  type FindEntry,
  type TracedEntry,
} from '@lorewyrm/plugin-api';

export const levelUpWorkflow = 'level-up';

/** What `entryLevels` of the workflow in pack.json declares. */
export const classLevels: EntryLevels = {
  workflow: levelUpWorkflow,
  choice: 'class',
  entries: { types: ['class'] },
  later: { withoutRoles: ['proficiency'], withoutChoices: ['equipment'], data: 'multiclass' },
};

/** The declaration, unless all the levels of the character belong to one class without it. */
export function levelsFor(
  { entries, additions = [], choices }: CharacterDraft,
  find: FindEntry,
): EntryLevels | undefined {
  let first: string | undefined;
  // Why: with a declaration the API visits every entry twice, which the engine of the server pays for.
  const isSecond = (id: string) => {
    const entry = find(id);
    if (entry?.type !== 'class') {
      return false;
    }
    first ??= entry.id;
    return entry.id !== first;
  };
  for (const key in choices) {
    if (!key.includes(':') && choices[key]!.entries?.some((id) => key.startsWith(levelUpWorkflow) || isSecond(id))) {
      return classLevels;
    }
  }
  const isSecondOwned = ({ id }: { id: string }) => isSecond(id);
  return entries.some(isSecondOwned) || additions.some(isSecondOwned) ? classLevels : undefined;
}

const runningKey = choiceKey(levelUpWorkflow, classLevels.choice);

type Choices = CharacterDraft['choices'];

/** The class of every level of the character. */
export type ClassTimeline = readonly Entry[];

/** The level that an entry follows. Only with several classes, classId names the class of that level. */
export type Leveled = { level: number; classId?: string };

function pickKey(level: number): string {
  return choiceKey(`${levelUpWorkflow}@${level}`, classLevels.choice);
}

export function runningClass(choices: Choices): Choices {
  const selection = choices[runningKey];
  return selection ? { [runningKey]: selection } : {};
}

export function withoutRunningClass(character: CharacterDraft): CharacterDraft {
  if (!character.choices[runningKey]) {
    return character;
  }
  const { [runningKey]: _, ...choices } = character.choices;
  return { ...character, choices };
}

const maxLevel = 20;

// Why: the API counts every pick, also one of a level that the character does not have.
export function withoutLaterClasses(character: CharacterDraft, level: number): CharacterDraft {
  let { choices } = character;
  for (let at = choices[runningKey] ? level : level + 1; at <= maxLevel; at++) {
    const key = pickKey(at);
    if (choices[key]) {
      const { [key]: _, ...others } = choices;
      choices = others;
    }
  }
  return { ...character, choices };
}

export function classesOf(
  { choices }: CharacterDraft,
  level: number,
  traced: readonly TracedEntry[],
  find: FindEntry,
): { byLevel: ClassTimeline; unknownIds: string[] } {
  const picks: (Entry | undefined)[] = [];
  const counts = new Map<string, number>();
  const unknownIds: string[] = [];
  for (let at = 1; at <= level; at++) {
    const id = ((at === level ? choices[runningKey] : undefined) ?? choices[pickKey(at)])?.entries?.[0];
    const entry = id === undefined ? undefined : (find(id) ?? undefined);
    if (id !== undefined && !entry) {
      unknownIds.push(id);
    }
    if (entry) {
      counts.set(entry.id, (counts.get(entry.id) ?? 0) + 1);
    }
    picks.push(entry);
  }
  const first = traced.find(
    (found) => found.entry?.type === 'class' && found.level > (counts.get(found.entry.id) ?? 0),
  )?.entry;
  return { byLevel: picks.flatMap((entry) => entry ?? first ?? []), unknownIds };
}

export function distinctClasses(byLevel: ClassTimeline): Entry[] {
  return byLevel.filter((entry, index) => index === 0 || byLevel.findIndex(({ id }) => id === entry.id) === index);
}

export function classLevel(byLevel: ClassTimeline, classId: string): number {
  return byLevel.filter(({ id }) => id === classId).length;
}

/** The level of the character at which a class had this level. */
export function characterLevelAt(byLevel: ClassTimeline, classId: string | undefined, level: number): number {
  if (classId === undefined) {
    return level;
  }
  let count = 0;
  for (let index = 0; index < byLevel.length; index++) {
    count += byLevel[index]!.id === classId ? 1 : 0;
    if (count === level) {
      return index + 1;
    }
  }
  return level;
}

const followingTypes: readonly string[] = ['class', 'subclass', 'feature'];

/**
 * The level that conditions and formulas of an entry mean. Classes and what comes through them have the level of the
 * class. Everything else, such as a feat that a class gives, has the level of the character.
 */
export function levelsOfEntries(
  traced: readonly TracedEntry[],
  byLevel: ClassTimeline,
  level: number,
): (id: string) => Leveled {
  const ofCharacter: Leveled = { level };
  if (distinctClasses(byLevel).length < 2) {
    return () => ofCharacter;
  }
  const known = new Map<string, Leveled>();
  const following: TracedEntry[] = [];
  for (const found of traced) {
    if (found.entry && followingTypes.includes(found.entry.type)) {
      following.push(found);
    } else {
      known.set(found.id, ofCharacter);
    }
  }
  // Why: entries can give each other, so the levels go up until none changes.
  let isSettled = false;
  while (!isSettled) {
    isSettled = true;
    for (const found of following) {
      const leveled = leveledBy(found, byLevel, known, ofCharacter);
      if (leveled && leveled.level !== known.get(found.id)?.level) {
        known.set(found.id, leveled);
        isSettled = false;
      }
    }
  }
  return (id) => known.get(id) ?? ofCharacter;
}

function leveledBy(
  { entry, sources }: TracedEntry,
  byLevel: ClassTimeline,
  known: ReadonlyMap<string, Leveled>,
  ofCharacter: Leveled,
): Leveled | undefined {
  if (entry?.type === 'class') {
    return { level: classLevel(byLevel, entry.id), classId: entry.id };
  }
  let highest: Leveled | undefined;
  for (const source of sources) {
    const end = source.from.indexOf('#');
    const owner = end < 0 ? source.from : source.from.slice(0, end);
    const leveled = owner.includes(':') ? known.get(owner) : ofCharacter;
    if (leveled && (!highest || leveled.level > highest.level)) {
      highest = leveled;
    }
  }
  return highest;
}
