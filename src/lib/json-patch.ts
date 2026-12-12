// Applies a JSON Patch (RFC 6902), as structured component and activity
// deltas carry. It returns a new value and leaves the one given alone.
import type { JsonPatchOperation } from './api-types.ts';

type Container = Record<string, unknown> | unknown[];

const parsePointer = (pointer: string) =>
  pointer === ''
    ? []
    : pointer
        .slice(1)
        .split('/')
        .map((token) => token.replace(/~1/g, '/').replace(/~0/g, '~'));

function get(document: unknown, tokens: string[]): unknown {
  return tokens.reduce<unknown>(
    (node, token) => (node as Record<string, unknown> | undefined)?.[token],
    document,
  );
}

/** The container a path ends in, and the last token, in a copy. */
function parentOf(document: unknown, tokens: string[]) {
  const root = structuredClone(document) as Container;
  let node: Container = root;
  for (const token of tokens.slice(0, -1)) {
    const next = (node as Record<string, unknown>)[token];
    if (typeof next !== 'object' || next === null) {
      throw new Error(`No ${token} in the document`);
    }
    node = next as Container;
  }
  return { root, parent: node, key: tokens.at(-1)! };
}

function add(document: unknown, tokens: string[], value: unknown): unknown {
  if (tokens.length === 0) return structuredClone(value);
  const { root, parent, key } = parentOf(document, tokens);
  if (Array.isArray(parent)) {
    const index = key === '-' ? parent.length : Number(key);
    parent.splice(index, 0, structuredClone(value));
  } else {
    parent[key] = structuredClone(value);
  }
  return root;
}

function remove(document: unknown, tokens: string[]): unknown {
  const { root, parent, key } = parentOf(document, tokens);
  if (Array.isArray(parent)) parent.splice(Number(key), 1);
  else delete parent[key];
  return root;
}

/** Where a move or copy takes its value from, which the operation must say. */
function fromOf(operation: JsonPatchOperation) {
  if (operation.from === undefined) {
    throw new Error(`A ${operation.op} operation needs a from`);
  }
  return parsePointer(operation.from);
}

export function applyPatch(
  document: unknown,
  operations: JsonPatchOperation[],
): unknown {
  return operations.reduce((doc, operation) => {
    const path = parsePointer(operation.path);
    switch (operation.op) {
      case 'add':
        return add(doc, path, operation.value);
      case 'remove':
        return remove(doc, path);
      case 'replace':
        return add(remove(doc, path), path, operation.value);
      case 'move': {
        const from = fromOf(operation);
        return add(remove(doc, from), path, get(doc, from));
      }
      case 'copy':
        return add(doc, path, get(doc, fromOf(operation)));
      case 'test':
        if (
          JSON.stringify(get(doc, path)) !== JSON.stringify(operation.value)
        ) {
          throw new Error(`Test failed at ${operation.path}`);
        }
        return doc;
    }
  }, document);
}
