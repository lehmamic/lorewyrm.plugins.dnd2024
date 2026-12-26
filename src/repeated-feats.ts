import {
  addedSource,
  type CharacterDraft,
  type Choice,
  choiceKey,
  type Entry,
  type EntryOrigin,
  type OpenChoice,
  type TracedEntry,
} from '@lorewyrm/plugin-api';

export function isRepeatable(entry: Entry): boolean {
  const isMarked = (entry.data as { repeatable?: boolean } | undefined)?.repeatable === true;
  const choices: Choice[] = entry.choices ?? [];
  return isMarked && choices.length > 0 && choices.every(({ type }) => type === 'assign');
}

export function choicesPerPick(
  { entry, sources, choices }: Pick<TracedEntry, 'entry' | 'sources' | 'choices'>,
  selections: CharacterDraft['choices'],
): OpenChoice[] {
  if (!entry || !isRepeatable(entry)) {
    return choices;
  }
  const ownChoices = (pick: string): OpenChoice[] => {
    const [owner = '', pickId] = pick.split('#');
    return pickId === undefined
      ? []
      : (entry.choices ?? []).map((choice) => ({
          key: choiceKey(owner, `${pickId}-${choice.id}`),
          choice: { ...choice, feature: choice.feature ?? entry.id },
        }));
  };
  const picks = [...new Set(sources.map(({ from }) => from))];
  const hasOwnSelection = (pick: string) => ownChoices(pick).some(({ key }) => selections[key]);
  const sharing = picks.find((pick) => !hasOwnSelection(pick));
  return [...(sharing === undefined ? [] : choices), ...picks.filter((pick) => pick !== sharing).flatMap(ownChoices)];
}

export function sourceOfChoice(
  { sources, choices }: Pick<TracedEntry, 'sources' | 'choices'>,
  open: OpenChoice,
): EntryOrigin {
  const isOwnKey = ({ from }: EntryOrigin, { key, choice }: OpenChoice) => key === `${from}-${choice.id}`;
  const picked = sources.find((source) => isOwnKey(source, open));
  if (picked) {
    return picked;
  }
  const sharing = sources.filter((source) => !choices.some((other) => isOwnKey(source, other)));
  return sharing.find(({ from }) => from !== addedSource) ?? sharing[0] ?? sources[0]!;
}
