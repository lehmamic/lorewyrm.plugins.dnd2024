import type { Entry } from '@lorewyrm/plugin-api';

type TableFacts = { castingTime?: string; cr?: number; fly?: true; prerequisites?: Entry['prerequisites']; hasNote?: true; isRepeatable?: true };

const swappableFeatures = ['metamagic', 'eldritch-invocation'];

const isCandidate: Record<string, (entry: Entry) => boolean> = {
  class: () => true,
  feat: () => true,
  feature: ({ tags = [] }) => swappableFeatures.some((tag) => tags.includes(tag)),
  monster: ({ tags = [] }) => tags.includes('beast'),
  skill: () => true,
  spell: () => true,
  weapon: () => true,
};

function factsOf({ type, data, prerequisites }: Entry): TableFacts | undefined {
  const found = data as
    | { castingTime?: string; cr?: number; speed?: { fly?: number }; prerequisiteNote?: object; repeatable?: boolean }
    | undefined;
  if (prerequisites || found?.prerequisiteNote || found?.repeatable) {
    return {
      prerequisites,
      ...(found?.prerequisiteNote ? { hasNote: true } : {}),
      ...(found?.repeatable ? { isRepeatable: true } : {}),
    };
  }
  if (type === 'spell') {
    return found?.castingTime === 'Action' ? undefined : { castingTime: found?.castingTime };
  }
  return type === 'monster' ? { cr: found?.cr, ...(found?.speed?.fly ? { fly: true } : {}) } : undefined;
}

// Why: one line per entry, so that the engine of the server builds a row only for the types that a call needs.
function lineOf(entry: Entry): string {
  const facts = factsOf(entry);
  const slug = entry.id.split(':')[2]!;
  return `${slug}| ${(entry.tags ?? []).join(' ')} |${facts ? JSON.stringify(facts) : ''}`;
}

export function candidateTable(entries: readonly Entry[]): string {
  const types = Object.keys(isCandidate).map((type) => {
    const lines = entries
      .filter((entry) => entry.type === type && isCandidate[type]!(entry))
      .sort((left, right) => (left.id < right.id ? -1 : 1))
      .map(lineOf);
    return `  "${type}": ${JSON.stringify(lines.join('\n'))}`;
  });
  return `{\n${types.join(',\n')}\n}\n`;
}
