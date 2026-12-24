import type { PluginManifest } from '@lorewyrm/plugin-api';

const releases = 'https://github.com/lehmamic/lorewyrm.plugins.dnd2024/releases/download';

export function releasedSchema(schema: object, { id, version }: PluginManifest): object {
  return { $id: `${releases}/${id}@${version}/data.schema.json`, ...schema };
}
