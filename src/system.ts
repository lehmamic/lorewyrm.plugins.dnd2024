import {
  type AssignChoice,
  type CharacterDraft,
  type ChoiceIssue,
  choiceKey,
  countRange,
  definePlugin,
  type Entry,
  type HostApiV1,
  type RollRequest,
  type RollResult,
} from '@dm-tool/system-api';

const abilityKeys = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;

type ClassData = { hitDie: number; savingThrows: string[] };
type ArmorData = {
  category: 'light' | 'medium' | 'heavy' | 'shield';
  baseArmorClass?: number;
  armorClassBonus?: number;
};

function modifier(score: number) {
  return Math.floor((score - 10) / 2);
}

function proficiencyBonus(level: number) {
  return 2 + Math.floor((level - 1) / 4);
}

function requireEntry(host: HostApiV1, id: string): Entry {
  const entry = host.entries.get<Entry>(id);
  if (!entry) {
    throw new Error(`Unknown entry ${id}`);
  }
  return entry;
}

function characterEntries(character: CharacterDraft, host: HostApiV1) {
  return character.entries.map((owned) => ({ owned, entry: requireEntry(host, owned.id) }));
}

function classOf(character: CharacterDraft, host: HostApiV1) {
  const found = characterEntries(character, host).find(({ entry }) => entry.type === 'class');
  if (!found) {
    throw new Error('The character has no class.');
  }
  return found.entry.data as ClassData;
}

function assignChoices(entry: Entry) {
  return (entry.choices ?? []).filter((choice): choice is AssignChoice & { id: string } => choice.type === 'assign');
}

function abilityScores(character: CharacterDraft, host: HostApiV1) {
  const scores: Record<string, number> = {};
  for (const key of abilityKeys) {
    scores[key] = character.values[key] ?? 10;
  }
  for (const { entry } of characterEntries(character, host)) {
    for (const choice of assignChoices(entry)) {
      const assigned = character.choices[choiceKey(entry.id, choice.id)]?.assign ?? {};
      for (const [target, amount] of Object.entries(assigned)) {
        scores[target] = (scores[target] ?? 10) + amount;
      }
    }
  }
  return scores;
}

function hitPoints(level: number, classData: ClassData, conModifier: number) {
  let total = Math.max(1, classData.hitDie + conModifier);
  for (let current = 2; current <= level; current++) {
    total += Math.max(1, classData.hitDie / 2 + 1 + conModifier);
  }
  return total;
}

function armorClass(character: CharacterDraft, host: HostApiV1, dexModifier: number) {
  const equipped = characterEntries(character, host)
    .filter(({ owned, entry }) => owned.as === 'equipped' && entry.type === 'armor')
    .map(({ entry }) => entry.data as ArmorData);
  const armor = equipped.find((data) => data.category !== 'shield');
  let value = 10 + dexModifier;
  if (armor?.category === 'light') {
    value = armor.baseArmorClass! + dexModifier;
  } else if (armor?.category === 'medium') {
    value = armor.baseArmorClass! + Math.min(dexModifier, 2);
  } else if (armor?.category === 'heavy') {
    value = armor.baseArmorClass!;
  }
  for (const shield of equipped.filter((data) => data.category === 'shield')) {
    value += shield.armorClassBonus ?? 0;
  }
  return value;
}

function d20(host: HostApiV1, advantage: unknown) {
  const expression = advantage === 'advantage' ? '2d20kh1' : advantage === 'disadvantage' ? '2d20kl1' : '1d20';
  return host.dice.roll(expression);
}

function rollD20(
  request: RollRequest,
  host: HostApiV1,
  difficulty: number | undefined,
  proficient: boolean,
): RollResult {
  const character = request.character;
  if (!character) {
    throw new Error(`A ${request.roll.type} roll needs a character.`);
  }
  const stat = ('stat' in request.roll ? request.roll.stat : undefined) ?? 'str';
  const scores = abilityScores(character, host);
  const roll = d20(host, request.options?.advantage);
  const natural = roll.kept[0]!;
  const total =
    natural +
    modifier(scores[stat] ?? 10) +
    (proficient ? proficiencyBonus(character.level ?? 1) : 0) +
    (request.roll.bonus ?? 0);
  let outcome: RollResult['outcome'] = difficulty === undefined ? null : total >= difficulty ? 'success' : 'failure';
  if (request.roll.type === 'attack' && natural === 20) {
    outcome = 'critical-success';
  } else if (request.roll.type === 'attack' && natural === 1) {
    outcome = 'critical-failure';
  }
  return { type: request.roll.type, total, dice: roll.dice, outcome, details: { natural } };
}

export default definePlugin({
  deriveStats(character, host) {
    const classData = classOf(character, host);
    const level = character.level ?? 1;
    const scores = abilityScores(character, host);
    const values: Record<string, number> = {};
    for (const key of abilityKeys) {
      values[key] = scores[key]!;
      values[`${key}Modifier`] = modifier(scores[key]!);
    }
    values.proficiencyBonus = proficiencyBonus(level);
    values.armorClass = armorClass(character, host, values.dexModifier!);
    return {
      values,
      resources: { hitPoints: { max: hitPoints(level, classData, values.conModifier!) } },
    };
  },

  resolveRoll(request, host) {
    const roll = request.roll;
    if (roll.type === 'attack') {
      return rollD20(request, host, request.target?.armorClass, roll.proficient === true);
    }
    if (roll.type === 'save') {
      const proficient = classOf(request.character!, host).savingThrows.includes(roll.stat);
      return rollD20(request, host, roll.difficulty ?? request.target?.difficulty, proficient);
    }
    if (roll.type === 'damage') {
      const result = host.dice.roll(roll.dice);
      return { type: 'damage', total: Math.max(0, result.total), dice: result.dice, outcome: null };
    }
    throw new Error(`Unknown roll type ${roll.type}`);
  },

  validateChoices(draft, host) {
    const issues: ChoiceIssue[] = [];
    for (const { entry } of characterEntries(draft, host)) {
      for (const choice of entry.choices ?? []) {
        const key = choiceKey(entry.id, choice.id);
        const selection = draft.choices[key];
        if (!selection) {
          if (!('optional' in choice && choice.optional)) {
            issues.push({ choice: key, code: 'missing' });
          }
          continue;
        }
        if (choice.type === 'assign') {
          const assigned = Object.entries(selection.assign ?? {});
          const outside = assigned.filter(([target]) => !choice.targets.includes(target));
          const amounts = assigned.map(([, amount]) => amount).sort((a, b) => b - a);
          const fits = choice.patterns.some(
            (pattern) =>
              pattern.length === amounts.length &&
              [...pattern].sort((a, b) => b - a).every((amount, index) => amount === amounts[index]),
          );
          if (outside.length > 0 || !fits) {
            issues.push({ choice: key, code: 'pattern-mismatch' });
          }
        }
        if (choice.type === 'pick') {
          const picked = (selection.options ?? []).length + (selection.entries ?? []).length;
          const range = countRange(choice.count);
          if (picked < range.min || picked > range.max) {
            issues.push({ choice: key, code: 'count-mismatch', params: { min: range.min, max: range.max } });
          }
        }
      }
    }
    return issues;
  },
});
