import { type CharacterDraft, type Choice, type ChoiceIssue, choiceKey, type LocalizedText } from '@lorewyrm/plugin-api';

import { createWorkflow } from './ability-methods';

type Alignment = { label: LocalizedText; summary: LocalizedText; description: LocalizedText };

export const alignmentKey = choiceKey(createWorkflow, 'alignment');

export const alignments: Record<string, Alignment> = {
  'lawful-good': {
    label: { en: 'Lawful Good', de: 'Rechtschaffen gut' },
    summary: { en: 'Does the right thing, as society expects it.', de: 'Tut das Richtige, wie es die Gesellschaft erwartet.' },
    description: {
      en: 'Lawful Good creatures endeavor to do the right thing as expected by society. Someone who fights injustice and protects the innocent without hesitation is probably Lawful Good.',
      de: 'Rechtschaffen gute Kreaturen bemühen sich, das Richtige zu tun, wie es von der Gesellschaft erwartet wird. Jemand, der gegen Ungerechtigkeit kämpft und Wehrlose ohne zu zögern beschützt, ist wahrscheinlich rechtschaffen gut.',
    },
  },
  'neutral-good': {
    label: { en: 'Neutral Good', de: 'Neutral gut' },
    summary: { en: 'Does their best within rules without feeling bound by them.', de: 'Tut nach Kräften das Beste, ohne sich an Regeln gebunden zu fühlen.' },
    description: {
      en: 'Neutral Good creatures do the best they can, working within rules but not feeling bound by them. A kindly person who helps others according to their needs is probably Neutral Good.',
      de: 'Neutral gute Kreaturen tun nach Kräften das Beste und agieren meist innerhalb der Regeln, fühlen sich aber nicht an sie gebunden. Eine freundliche Person, die anderen je nach deren Bedürfnissen hilft, ist wahrscheinlich neutral gut.',
    },
  },
  'chaotic-good': {
    label: { en: 'Chaotic Good', de: 'Chaotisch gut' },
    summary: { en: 'Follows their conscience, whatever others expect.', de: 'Folgt dem eigenen Gewissen, egal was andere erwarten.' },
    description: {
      en: 'Chaotic Good creatures act as their conscience directs with little regard for what others expect. A rebel who waylays a cruel baron’s tax collectors and uses the stolen money to help the poor is probably Chaotic Good.',
      de: 'Chaotisch gute Kreaturen handeln nur nach den Vorgaben ihres Gewissens und scheren sich kaum um die Erwartungen anderer. Ein Rebell, der die Steuereintreiber eines grausamen Barons überfällt und mit der Beute den Armen hilft, ist wahrscheinlich chaotisch gut.',
    },
  },
  'lawful-neutral': {
    label: { en: 'Lawful Neutral', de: 'Rechtschaffen neutral' },
    summary: { en: 'Follows law, tradition, or a personal code.', de: 'Hält sich an Gesetz, Tradition oder eigene Werte.' },
    description: {
      en: 'Lawful Neutral individuals act in accordance with law, tradition, or personal codes. Someone who follows a disciplined rule of life—and isn’t swayed either by the demands of those in need or by the temptations of evil—is probably Lawful Neutral.',
      de: 'Rechtschaffen neutrale Individuen halten sich an das Gesetz, an Traditionen und ihre eigenen Werte. Wer einen disziplinierten Lebensstil hat und weder den Anliegen Bedürftiger noch den Versuchungen des Bösen nachgibt, ist wahrscheinlich rechtschaffen neutral.',
    },
  },
  neutral: {
    label: { en: 'Neutral', de: 'Neutral' },
    summary: { en: 'Avoids moral questions and takes no side.', de: 'Meidet moralische Fragen und ergreift keine Partei.' },
    description: {
      en: 'Neutral is the alignment of those who prefer to avoid moral questions and don’t take sides, doing what seems best at the time. Someone who’s bored by moral debate is probably Neutral.',
      de: 'Neutral ist die Gesinnung derer, die moralische Fragen sowie Parteinahmen vermeiden. Sie tun stets das, was sie gerade für das Beste halten. Wer sich bei moralischen Debatten langweilt, der ist wahrscheinlich neutral.',
    },
  },
  'chaotic-neutral': {
    label: { en: 'Chaotic Neutral', de: 'Chaotisch neutral' },
    summary: { en: 'Follows their whims and values personal freedom above all.', de: 'Folgt den eigenen Launen und stellt die Freiheit über alles.' },
    description: {
      en: 'Chaotic Neutral creatures follow their whims, valuing their personal freedom above all else. A scoundrel who wanders the land living by their wits is probably Chaotic Neutral.',
      de: 'Chaotisch neutrale Kreaturen folgen ihren Launen und stellen ihre persönliche Freiheit über alles andere. Ein Gauner, der durchs Land zieht und von seiner Schläue lebt, ist wahrscheinlich chaotisch neutral.',
    },
  },
  'lawful-evil': {
    label: { en: 'Lawful Evil', de: 'Rechtschaffen böse' },
    summary: { en: 'Takes what they want within a code of tradition, loyalty, or order.', de: 'Nimmt sich, was er will, im Rahmen von Tradition, Loyalität und Gesetz.' },
    description: {
      en: 'Lawful Evil creatures methodically take what they want within the limits of a code of tradition, loyalty, or order. An aristocrat exploiting citizens while scheming for power is probably Lawful Evil.',
      de: 'Rechtschaffen böse Individuen nehmen sich methodisch, was sie wollen, bleiben dabei jedoch im Rahmen von Traditionen, Loyalität und dem Gesetz. Ein Adeliger, der seine Untertanen ausplündert und nach noch mehr Macht strebt, ist wahrscheinlich rechtschaffen böse.',
    },
  },
  'neutral-evil': {
    label: { en: 'Neutral Evil', de: 'Neutral böse' },
    summary: { en: 'Is untroubled by the harm their desires cause.', de: 'Schert sich nicht um das Leid, das die eigenen Wünsche anrichten.' },
    description: {
      en: 'Neutral Evil is the alignment of those who are untroubled by the harm they cause as they pursue their desires. A criminal who robs and murders as they please is probably Neutral Evil.',
      de: 'Neutral böse ist die Gesinnung derer, die sich nicht um das Leid scheren, das sie beim Verfolgen ihrer Wünsche anrichten. Ein Krimineller, der nach Belieben raubt und mordet, ist wahrscheinlich neutral böse.',
    },
  },
  'chaotic-evil': {
    label: { en: 'Chaotic Evil', de: 'Chaotisch böse' },
    summary: { en: 'Acts with arbitrary violence out of hatred or bloodlust.', de: 'Handelt mit brutaler Gewalt aus Hass oder Blutdurst.' },
    description: {
      en: 'Chaotic Evil creatures act with arbitrary violence, spurred by their hatred or bloodlust. A villain pursuing schemes of vengeance and havoc is probably Chaotic Evil.',
      de: 'Chaotisch böse Kreaturen handeln mit brutaler Gewalt, die von Hass oder Blutdurst befeuert wird. Ein Bösewicht, der es auf Rache und Zerstörung abgesehen hat, ist wahrscheinlich chaotisch böse.',
    },
  },
};

export const alignmentChoice: Choice = {
  id: 'alignment',
  type: 'pick',
  label: { en: 'Alignment', de: 'Gesinnung' },
  description: {
    en: 'The game assumes that player characters aren’t of an evil alignment. Check with your GM before making an evil character.',
    de: 'Im Spiel wird davon ausgegangen, dass Spielercharaktere keine böse Gesinnung haben. Besprich dich mit deinem SL, bevor du einen bösen Charakter erstellst.',
  },
  count: 1,
  options: Object.entries(alignments).map(([id, texts]) => ({ id, ...texts })),
};

function isAlignment(id: unknown): id is string {
  return typeof id === 'string' && Object.hasOwn(alignments, id);
}

// Why: a finished character that never picked one must stay changeable.
export function alignmentIssues({ choices }: CharacterDraft, kept: CharacterDraft['choices'] | undefined): ChoiceIssue[] {
  const picked = choices[alignmentKey]?.options ?? [];
  if (picked.length === 0) {
    return kept && !kept[alignmentKey] ? [] : [{ choice: alignmentKey, code: 'missing' }];
  }
  return picked.length === 1 && isAlignment(picked[0]) ? [] : [{ choice: alignmentKey, code: 'not-allowed' }];
}

type Details = { alignment?: unknown };

function typedAlignment({ data }: CharacterDraft): string | undefined {
  const stored = (data as { details?: Details } | undefined)?.details?.alignment;
  return typeof stored === 'string' && stored !== '' ? stored : undefined;
}

export function alignmentText(character: CharacterDraft): LocalizedText | undefined {
  const picked = character.choices[alignmentKey]?.options?.[0];
  const stored = isAlignment(picked) ? picked : typedAlignment(character);
  if (stored === undefined) {
    return undefined;
  }
  return isAlignment(stored) ? alignments[stored]!.label : { en: stored, de: stored };
}

export function withAlignmentChoice(character: CharacterDraft): CharacterDraft {
  const typed = typedAlignment(character);
  if (!isAlignment(typed) || character.choices[alignmentKey]) {
    return character;
  }
  const { alignment: _moved, ...details } = character.data!.details as Details;
  return {
    ...character,
    choices: { ...character.choices, [alignmentKey]: { options: [typed] } },
    data: { ...character.data, details },
  };
}
