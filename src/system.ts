import { type CharacterDraft, definePlugin, type HostApiV1 } from '@lorewyrm/plugin-api';

import { withAlignmentChoice } from './alignments';
import { holding } from './bastion';
import { activeCharacter } from './character';
import { validateChoices, withInitialPicks, withKeptDoubles, withKeptPicks } from './choices';
import { crafting } from './crafting';
import { describeRolls } from './describe';
import { describeOptions } from './describe-options';
import { describeStatblock } from './describe-statblock';
import { difficulty } from './difficulty';
import { hazard } from './hazards';
import { withOwnKeysOfPicks } from './repeated-entries';
import { splitLanguagePicks } from './languages';
import { readStatblock } from './read-statblock';
import { resolveRoll } from './rolls';
import { statblockChoices } from './statblock-choices';
import { deriveStats } from './stats';
import { options, validateStep } from './workflow';

function migrate(character: CharacterDraft, _fromVersion: string, host: HostApiV1): CharacterDraft {
  const stored = withOwnKeysOfPicks(character, activeCharacter(character, host, { isTolerant: true }).entries);
  const active = activeCharacter(stored, host, { isTolerant: true });
  const migrated = withKeptDoubles(withInitialPicks(splitLanguagePicks(stored, active), active), active);
  return withAlignmentChoice(withKeptPicks(migrated, active));
}

export default definePlugin({
  migrate,
  deriveStats,
  resolveRoll,
  validateChoices,
  describeRolls,
  difficulty,
  options,
  validateStep,
  statblockChoices,
  readStatblock,
  describeStatblock,
  describeOptions,
  crafting,
  holding,
  hazard,
});
