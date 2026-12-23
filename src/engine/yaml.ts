// Reads YAML and remembers on which line everything stands, so that a rule can be explained line by line.
// The parsing is js-yaml's, the same library the engine uses. It reports the start and end of every node.
import { loadAll, type State } from 'js-yaml';

export interface YamlNode {
  value: unknown;
  /** Counted from 0. */
  line: number;
  /** For a list: its items. For a map: its values by key. Both are empty for a YAML alias (*name). */
  items: YamlNode[];
  entries: Map<string, { line: number; node: YamlNode }>;
}

interface RawNode {
  value: unknown;
  line: number;
  children: RawNode[];
}

/** One node per document in the text. Throws js-yaml's own error for invalid text. */
export function parseYaml(text: string): YamlNode[] {
  const open: RawNode[] = [];
  const documents: RawNode[] = [];
  const listener = (type: 'open' | 'close', state: State) => {
    if (type === 'open') {
      open.push({ value: undefined, line: state.line, children: [] });
      return;
    }
    const node = open.pop()!;
    node.value = state.result;
    (open.at(-1)?.children ?? documents).push(node);
  };
  loadAll(text, null, { listener: (type, state) => listener(type, state) });
  return documents.map(toNode);
}

function toNode(raw: RawNode): YamlNode {
  const node: YamlNode = { value: raw.value, line: raw.line, items: [], entries: new Map() };
  if (Array.isArray(raw.value)) {
    node.items = raw.children.map(toNode);
  } else if (isMap(raw.value)) {
    // The children of a map are key, value, key, value. In {a, b: 1} the key a has no value.
    for (let i = 0; i < raw.children.length; i++) {
      const key = raw.children[i];
      const name = String(key.value);
      const value = raw.children[i + 1];
      if (!value || !Object.hasOwn(raw.value, name) || !Object.is(raw.value[name], value.value)) continue;
      node.entries.set(name, { line: key.line, node: toNode(value) });
      i++;
    }
  }
  return node;
}

export function isMap(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
