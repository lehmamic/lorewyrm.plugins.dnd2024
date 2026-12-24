import { definePlugin } from '@lorewyrm/plugin-api';

import { validateChoices } from './choices';
import { describeRolls } from './describe';
import { describeOptions } from './describe-options';
import { describeStatblock } from './describe-statblock';
import { difficulty } from './difficulty';
import { readStatblock } from './read-statblock';
import { resolveRoll } from './rolls';
import { deriveStats } from './stats';
import { options, validateStep } from './workflow';

export default definePlugin({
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
