import type { Entry, PluginPack } from '@dm-tool/system-api';
import { readPluginDirectory } from '@dm-tool/system-api/testing';

export const pack: PluginPack = readPluginDirectory(`${import.meta.dirname}/../..`).bundle.pack;
export const packEntries: Entry[] = pack.entries;
