import { type CharacterDraft, definePlugin, type HostApiV1 } from '@lorewyrm/plugin-api';

import { activeCharacter } from './character';
import { validateChoices } from './choices';
import { describeRolls } from './describe';
import { describeOptions } from './describe-options';
import { describeStatblock } from './describe-statblock';
import { difficulty } from './difficulty';
import { mergeLanguagePicks } from './languages';
import { readStatblock } from './read-statblock';
import { resolveRoll } from './rolls';
import { deriveStats } from './stats';
import { options, validateStep } from './workflow';

function migrate(character: CharacterDraft, _fromVersion: string, host: HostApiV1): CharacterDraft {
  return mergeLanguagePicks(character, activeCharacter(character, host, { isTolerant: true }));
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
  readStatblock,
  describeStatblock,
  describeOptions,
});
