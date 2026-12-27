import type { Entry } from '@lorewyrm/plugin-api';

type Row = [id: string, tags: string, facts?: { castingTime?: string; cr?: number; fly?: true }];

const swappableFeatures = ['metamagic', 'eldritch-invocation'];

const isCandidate: Record<string, (entry: Entry) => boolean> = {
  feat: () => true,
  feature: ({ tags = [] }) => swappableFeatures.some((tag) => tags.includes(tag)),
  monster: ({ tags = [] }) => tags.includes('beast'),
  skill: () => true,
  spell: () => true,
  weapon: () => true,
};

function factsOf({ type, data }: Entry): Row[2] {
  const found = data as { castingTime?: string; cr?: number; speed?: { fly?: number } } | undefined;
  if (type === 'spell') {
    return found?.castingTime === 'Action' ? undefined : { castingTime: found?.castingTime };
  }
  return type === 'monster' ? { cr: found?.cr, ...(found?.speed?.fly ? { fly: true } : {}) } : undefined;
}

export function candidateTable(entries: readonly Entry[]): string {
  const types = Object.keys(isCandidate).map((type) => {
    const rows = entries
      .filter((entry) => entry.type === type && isCandidate[type]!(entry))
      .sort((left, right) => (left.id < right.id ? -1 : 1))
      .map((entry): string => {
        const facts = factsOf(entry);
        const row: Row = [entry.id, (entry.tags ?? []).join(' ')];
        return `    ${JSON.stringify(facts ? [...row, facts] : row)}`;
      });
    return `  "${type}": [\n${rows.join(',\n')}\n  ]`;
  });
  return `{\n${types.join(',\n')}\n}\n`;
}
