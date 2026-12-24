import type { DamageRoll, Entry, Roll } from '@lorewyrm/plugin-api';

export type RecordedRead = { type: string; path: readonly string[] };

export type JsonSchema = {
  $ref?: string;
  $defs?: Record<string, JsonSchema>;
  const?: unknown;
  enum?: unknown[];
  description?: string;
  properties?: Record<string, JsonSchema>;
  additionalProperties?: JsonSchema | boolean;
  items?: JsonSchema;
  allOf?: JsonSchema[];
  anyOf?: JsonSchema[];
  if?: JsonSchema;
  then?: JsonSchema;
  else?: JsonSchema;
};

const item = '[]';
const everyKey = '*';
const unread = 'Not read by the plugin';

type Note = (path: readonly string[]) => void;

function recording<T>(value: T, path: readonly string[], note: Note, known = new WeakMap<object, object>()): T {
  if (typeof value !== 'object' || value === null) {
    return value;
  }
  const found = known.get(value);
  if (found) {
    return found as T;
  }
  const noted = new Set<string>();
  const noteOnce = (key: string) => {
    if (!noted.has(key)) {
      noted.add(key);
      note([...path, key]);
    }
  };
  const proxy = new Proxy<object>(value, {
    get(target, key, receiver) {
      const read: unknown = Reflect.get(target, key, receiver);
      if (typeof key === 'symbol') {
        return read;
      }
      if (Array.isArray(target)) {
        return /^\d+$/.test(key) ? recording(read, [...path, item], note, known) : read;
      }
      if (!Object.hasOwn(target, key) && key in Object.prototype) {
        return read;
      }
      noteOnce(key);
      return recording(read, [...path, key], note, known);
    },
    has(target, key) {
      if (typeof key === 'string' && !Array.isArray(target)) {
        noteOnce(key);
      }
      return Reflect.has(target, key);
    },
    getOwnPropertyDescriptor(target, key) {
      if (typeof key === 'string' && !Array.isArray(target)) {
        noteOnce(key);
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    ownKeys(target) {
      if (!Array.isArray(target)) {
        noteOnce(everyKey);
      }
      return Reflect.ownKeys(target);
    },
  });
  known.set(value, proxy);
  return proxy as T;
}

export function recordReads(entries: readonly Entry[]): { entries: Entry[]; reads: () => RecordedRead[] } {
  const reads = new Map<string, RecordedRead>();

  const recordingEntry = (entry: Entry): Entry => {
    const { type } = entry;
    const note: Note = (path) => reads.set(`${type} ${path.join('.')}`, { type, path });
    const dataAt = <T>(data: T | undefined, path: string[]) => recording(data ?? ({} as T), path, note);
    const damage = (roll: DamageRoll, path: string[]): DamageRoll => ({
      ...roll,
      data: dataAt(roll.data, [...path, 'data']),
    });
    const rollOf = (roll: Roll): Roll => {
      const path = ['rolls', item];
      const data = dataAt(roll.data, [...path, 'data']);
      return roll.type === 'attack' && roll.damage
        ? { ...roll, data, damage: roll.damage.map((part) => damage(part, [...path, 'damage', item])) }
        : { ...roll, data };
    };
    return {
      ...entry,
      data: dataAt(entry.data, ['data']),
      ...(entry.rolls ? { rolls: entry.rolls.map(rollOf) } : {}),
    };
  };

  return { entries: entries.map(recordingEntry), reads: () => [...reads.values()] };
}

function isForType(condition: JsonSchema | undefined, type: string): boolean {
  const wanted = condition?.properties?.type;
  return !wanted || wanted.const === type || (wanted.enum?.includes(type) ?? false);
}

function alternatives(root: JsonSchema, node: JsonSchema, type: string): JsonSchema[] {
  const referred = node.$ref ? root.$defs?.[node.$ref.replace('#/$defs/', '')] : undefined;
  const branches = [
    referred,
    ...(node.allOf ?? []),
    ...(node.anyOf ?? []),
    isForType(node.if, type) ? node.then : undefined,
    node.else,
  ];
  return [node, ...branches.flatMap((branch) => (branch ? alternatives(root, branch, type) : []))];
}

function isDescribed(root: JsonSchema, { type, path }: RecordedRead): boolean {
  let nodes = alternatives(root, root, type);
  for (const segment of path) {
    if (segment === everyKey) {
      return nodes.some((node) => node.additionalProperties !== undefined);
    }
    const next = nodes.flatMap((node) => {
      if (segment === item) {
        return node.items ? [node.items] : [];
      }
      const named = node.properties && Object.hasOwn(node.properties, segment) ? node.properties[segment] : undefined;
      const other = typeof node.additionalProperties === 'object' ? node.additionalProperties : undefined;
      const property = named ?? other;
      return property && !property.description?.startsWith(unread) ? [property] : [];
    });
    if (next.length === 0) {
      return false;
    }
    nodes = next.flatMap((node) => alternatives(root, node, type));
  }
  return true;
}

export function readName({ type, path }: RecordedRead): string {
  return `${type} ${path.join('.').replaceAll(`.${item}`, item)}`;
}

export function undescribedReads(schema: JsonSchema, reads: readonly RecordedRead[]): string[] {
  return reads
    .filter((read) => !isDescribed(schema, read))
    .map(readName)
    .sort();
}
