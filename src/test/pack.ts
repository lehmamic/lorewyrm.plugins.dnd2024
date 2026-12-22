import type { Entry, PluginPack } from '@lorewyrm/plugin-api';
import { readPluginDirectory } from '@lorewyrm/plugin-api/testing';

export const pack: PluginPack = readPluginDirectory(`${import.meta.dirname}/../..`).bundle.pack;
export const packEntries: Entry[] = pack.entries;
