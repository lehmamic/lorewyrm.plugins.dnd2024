import Ajv2020 from 'ajv/dist/2020.js';

import apiSchema from '@lorewyrm/plugin-api/schema/v1.json' with { type: 'json' };

import plugin from '../system';

type Plugin = typeof plugin;
type HookName = keyof Plugin;

const answerTypes = {
  migrate: 'CharacterDraft',
  deriveStats: 'DerivedStats',
  resolveRoll: 'RollResult',
  validateChoices: 'ChoiceIssues',
  describeRolls: 'RollDescriptions',
  difficulty: 'DifficultyResult',
  options: 'StepOptions',
  validateStep: 'StepIssues',
  statblockChoices: 'StatblockChoices',
  readStatblock: 'StatblockData',
  describeStatblock: 'StatblockView',
  describeOptions: 'OptionDescriptions',
  crafting: 'CraftingRecipes',
  holding: 'HoldingAnswer',
  hazard: 'HazardAnswer',
} satisfies Record<HookName, string>;

const ajv = new Ajv2020({ strict: false });
ajv.addSchema(apiSchema, 'api');

function checked<K extends HookName>(name: K): Plugin[K] {
  const hook = plugin[name] as (...args: unknown[]) => unknown;
  const isAnswer = ajv.getSchema(`api#/$defs/${answerTypes[name]}`)!;
  const wrapped = (...args: unknown[]) => {
    const answer = hook(...args);
    if (!isAnswer(answer)) {
      const errors = ajv.errorsText(isAnswer.errors, { dataVar: name });
      throw new Error(`The answer of ${name} is no ${answerTypes[name]}: ${errors}`);
    }
    return answer;
  };
  return wrapped as Plugin[K];
}

/** The plugin with every hook checking its answer against the schema of the API, as the server does. */
export const checkedPlugin = Object.fromEntries(
  (Object.keys(answerTypes) as HookName[]).map((name) => [name, checked(name)]),
) as Plugin;
