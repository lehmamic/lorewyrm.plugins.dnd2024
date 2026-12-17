import { definePlugin } from '@dm-tool/system-api';

import { validateChoices } from './choices';
import { describeRolls } from './describe';
import { difficulty } from './difficulty';
import { resolveRoll } from './rolls';
import { deriveStats } from './stats';

export default definePlugin({ deriveStats, resolveRoll, validateChoices, describeRolls, difficulty });
