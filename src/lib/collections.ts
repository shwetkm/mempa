import type { Book, Collection } from '../types/mempa';
import { getBookCollectionIds } from './coach';

export type CollectionTreeNode = {
  collection: Collection;
  depth: number;
  directCount: number;
  totalCount: number;
  children: CollectionTreeNode[];
};

/**
 * Returns [rootId, ...all nested descendant collection IDs] safely (cycle-proof).
 */
export function getDescendantCollectionIds(
  collections: Collection[],
  rootId: string,
): Set<string> {
  const result = new Set<string>([rootId]);
  let added = true;
  while (added) {
    added = false;
    for (const c of collections) {
      if (c.parentId && result.has(c.parentId) && !result.has(c.id)) {
        result.add(c.id);
        added = true;
      }
    }
  }
  return result;
}

/**
 * Returns breadcrumb trail from root collection down to `collectionId`.
 */
export function getCollectionBreadcrumb(
  collections: Collection[],
  collectionId?: string | null,
): Collection[] {
  if (!collectionId) return [];
  const byId = new Map(collections.map((c) => [c.id, c]));
  const trail: Collection[] = [];
  const visited = new Set<string>();
  let curr = byId.get(collectionId);
  while (curr && !visited.has(curr.id)) {
    visited.add(curr.id);
    trail.unshift(curr);
    curr = curr.parentId ? byId.get(curr.parentId) : undefined;
  }
  return trail;
}

/**
 * Formats full nested path like "Decision & Mind / Behavioral Science".
 */
export function getCollectionPathLabel(
  collections: Collection[],
  collectionId?: string | null,
): string {
  const trail = getCollectionBreadcrumb(collections, collectionId);
  return trail.map((c) => c.name).join(' / ');
}

/**
 * Builds nested CollectionTreeNode[] with recursive item counts.
 */
export function buildCollectionTree(
  collections: Collection[],
  books: Book[],
): CollectionTreeNode[] {
  const validIds = new Set(collections.map((c) => c.id));
  const byParent = new Map<string, Collection[]>();

  for (const col of collections) {
    const parentKey = col.parentId && validIds.has(col.parentId) ? col.parentId : '__root__';
    const arr = byParent.get(parentKey) || [];
    arr.push(col);
    byParent.set(parentKey, arr);
  }

  const directItemsByCol = new Map<string, Set<string>>();
  for (const book of books) {
    for (const cid of getBookCollectionIds(book)) {
      if (validIds.has(cid)) {
        const set = directItemsByCol.get(cid) || new Set<string>();
        set.add(book.id);
        directItemsByCol.set(cid, set);
      }
    }
  }

  const visited = new Set<string>();
  const collectItemIds = (colId: string, childNodes: CollectionTreeNode[]): Set<string> => {
    const merged = new Set<string>(directItemsByCol.get(colId) || []);
    const walk = (nodes: CollectionTreeNode[]) => {
      for (const n of nodes) {
        for (const id of directItemsByCol.get(n.collection.id) || []) merged.add(id);
        walk(n.children);
      }
    };
    walk(childNodes);
    return merged;
  };

  const buildLevel = (parentKey: string, depth: number): CollectionTreeNode[] => {
    const list = byParent.get(parentKey) || [];
    return list
      .filter((col) => !visited.has(col.id))
      .map((col) => {
        visited.add(col.id);
        const children = buildLevel(col.id, depth + 1);
        const directCount = (directItemsByCol.get(col.id) || new Set()).size;
        const totalCount = collectItemIds(col.id, children).size;
        return { collection: col, depth, directCount, totalCount, children };
      });
  };

  return buildLevel('__root__', 0);
}

/**
 * Flattens collection tree in display order for <select> dropdowns.
 */
export function flattenCollectionOptions(
  collections: Collection[],
  books: Book[],
): Array<{ id: string; label: string; depth: number }> {
  const tree = buildCollectionTree(collections, books);
  const out: Array<{ id: string; label: string; depth: number }> = [];
  const walk = (nodes: CollectionTreeNode[], prefix: string) => {
    for (const node of nodes) {
      const path = prefix ? `${prefix} / ${node.collection.name}` : node.collection.name;
      out.push({ id: node.collection.id, label: path, depth: node.depth });
      walk(node.children, path);
    }
  };
  walk(tree, '');
  return out;
}
