import type { Entry, PluginPack } from '@lorewyrm/plugin-api';
import { readPluginDirectory } from '@lorewyrm/plugin-api/testing';

const { bundle, compendium } = readPluginDirectory(`${import.meta.dirname}/../..`);

export const pack: PluginPack = bundle.pack;
export const packEntries: Entry[] = compendium;
