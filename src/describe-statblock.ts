import type {
  Entry,
  HostApiV1,
  StatblockData,
  StatblockDescribeRequest,
  StatblockScores,
  StatblockView,
} from '@lorewyrm/plugin-api';

import { challengeRatingBonus, challengeRatingKey } from './challenge-rating';
import { formatModifier } from './expressions';
import { lineIds, sectionIds, type Size, statblockTexts } from './statblock-texts';
import { modifier } from './stats';
import { abilityKeys, skillId, skills, textsFor, xpByChallengeRating } from './tables';

type Row = { id: string; bonus: number };

function textOf(data: StatblockData, id: string) {
  const value = data[id];
  return typeof value === 'string' ? value.trim() : '';
}

function numberOf(data: StatblockData, id: string) {
  const value = data[id];
  return typeof value === 'number' ? value : undefined;
}

function signed(value: number) {
  return formatModifier(value) || '+0';
}

function scoresOf(data: StatblockData): StatblockScores {
  const value = data.abilities;
  return value !== undefined && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function rowsOf(data: StatblockData): Row[] {
  return Array.isArray(data.skills) ? data.skills.filter((row): row is Row => typeof row === 'object') : [];
}

export function describeStatblock({ data }: StatblockDescribeRequest, host: HostApiV1): StatblockView {
  const texts = statblockTexts(host.locale);
  const { abilities } = textsFor(host.locale);
  const scores = scoresOf(data);
  const saves: unknown[] = Array.isArray(data.saves) ? data.saves : [];
  const cr = challengeRatingKey(data.cr);
  const xp = cr === undefined ? undefined : xpByChallengeRating[cr];
  const rating = cr === 'none' ? texts.noChallengeRating : cr?.replace('-without-xp', '');
  const proficiencyBonus = challengeRatingBonus(xp === undefined ? undefined : cr);
  const modifierOf = (ability: string) => modifier(scores[ability]?.score ?? 10);
  const initiative = numberOf(data, 'initiative') ?? modifierOf('dex');
  const hp = numberOf(data, 'hp');
  const hpDice = textOf(data, 'hpDice').replace(/(\d)\s*[dw]\s*(?=\d)/gi, `$1${texts.dice}`);
  const grouped = (value: number) => String(value).replace(/\B(?=(\d{3})+$)/g, texts.thousands);
  const xpInLair = numberOf(data, 'xpInLair') ?? 0;
  const plainExperience = xp === undefined ? '' : `${grouped(xp)} ${texts.experience}`;
  const experience =
    xp !== undefined && xpInLair > xp ? texts.inLair(plainExperience, grouped(xpInLair)) : plainExperience;
  const skillName = (id: string) => {
    const entry = host.entries.get<Entry>(skillId(id));
    return entry ? host.localize(entry.name) : id;
  };
  const bonus = cr === 'none' ? '' : `; ${texts.proficiencyBonus} ${signed(proficiencyBonus)}`;
  const line = (id: (typeof lineIds)[number]): [string, string] => [texts.lines[id], textOf(data, id)];
  const facts: [label: string, value: string][] = [
    [texts.armorClass, textOf(data, 'acText') || String(numberOf(data, 'ac') ?? '')],
    [texts.initiative, `${signed(initiative)} (${10 + initiative})`],
    [texts.hitPoints, hp === undefined ? hpDice : hpDice ? `${hp} (${hpDice})` : String(hp)],
    line('speed'),
    [
      texts.skills,
      rowsOf(data)
        .map((row) => `${skillName(row.id)} ${signed(row.bonus)}`)
        .join(', '),
    ],
    ...lineIds.filter((id) => id !== 'speed').map(line),
    [texts.challengeRating, xp === undefined ? '' : `${rating} (${experience}${bonus})`],
  ];
  const subtitle = texts.subtitle(
    texts.sizes[textOf(data, 'size') as Size] ?? '',
    textOf(data, 'type'),
    textOf(data, 'alignment'),
  );

  return {
    ...(subtitle ? { subtitle } : {}),
    summary: xp === undefined ? subtitle : `${texts.challengeRating} ${rating} · ${experience}`,
    facts: facts.filter(([, value]) => value !== '').map(([label, value]) => ({ label, value })),
    scores: abilityKeys.flatMap((id) => {
      const score = scores[id]?.score;
      return score === undefined
        ? []
        : [
            {
              id,
              label: abilities[id].abbreviation,
              score,
              modifier: modifier(score),
              save: modifier(score) + (saves.includes(id) ? proficiencyBonus : 0),
            },
          ];
    }),
    sections: sectionIds.flatMap((id) => {
      const text = textOf(data, id);
      return text ? [{ id, label: texts.sections[id], text }] : [];
    }),
    values: {
      initiative,
      proficiencyBonus,
      ...(hp === undefined ? {} : { hitPoints: hp }),
      ...(xp === undefined ? {} : { xp }),
    },
    suggestions: {
      skills: Object.fromEntries(
        Object.entries(skills).map(([id, ability]) => [
          id,
          {
            proficient: modifierOf(ability) + proficiencyBonus,
            expert: modifierOf(ability) + 2 * proficiencyBonus,
          },
        ]),
      ),
    },
  };
}
