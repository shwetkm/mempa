import type { Book, Collection, DerivedInsight, LivingThemeSynthesis } from '../types/mempa';
import { getBookCollectionIds } from './coach';

export type LivingThemeGroup = {
  theme: string;
  synthesis?: LivingThemeSynthesis | null;
  insights: DerivedInsight[];
  appliedCount: number;
  sourceBooks: Array<{ id: string; title: string }>;
  latestAt: string;
};

/**
 * Resolves a collection ID up to its top-level root Collection name so subcollections
 * roll up cleanly into ~5–12 durable Living Themes instead of fragmenting.
 */
function resolveRootCollectionName(
  collectionId: string,
  colById: Map<string, Collection>,
): string | null {
  let curr = colById.get(collectionId);
  let guard = 0;
  while (curr && curr.parentId && guard < 6) {
    const parent = colById.get(curr.parentId);
    if (!parent) break;
    curr = parent;
    guard += 1;
  }
  return curr?.name?.trim() || null;
}

export function resolveBookPrimaryTheme(book: Book, collections: Collection[]): string {
  const colById = new Map(collections.map((c) => [c.id, c]));
  const colIds = getBookCollectionIds(book);
  for (const cid of colIds) {
    const rootName = resolveRootCollectionName(cid, colById);
    if (rootName) return rootName;
  }
  if (book.category && book.category.trim()) {
    return book.category.trim();
  }
  return 'Core Ideas';
}

export function resolveInsightTheme(
  insight: Pick<DerivedInsight, 'theme' | 'sourceBookIds'>,
  books: Book[],
  collections: Collection[],
): string {
  if (insight.theme && insight.theme.trim()) {
    return insight.theme.trim();
  }
  const bookById = new Map(books.map((b) => [b.id, b]));
  for (const bid of insight.sourceBookIds || []) {
    const book = bookById.get(bid);
    if (!book) continue;
    return resolveBookPrimaryTheme(book, collections);
  }
  return 'Core Ideas';
}

export function buildLivingThemes(params: {
  derivedInsights: DerivedInsight[];
  livingThemeSyntheses?: Record<string, LivingThemeSynthesis>;
  books: Book[];
  collections: Collection[];
}): LivingThemeGroup[] {
  const { derivedInsights, livingThemeSyntheses = {}, books, collections } = params;
  const bookById = new Map(books.map((b) => [b.id, b]));
  const groups = new Map<
    string,
    {
      theme: string;
      synthesis?: LivingThemeSynthesis | null;
      insights: DerivedInsight[];
      appliedCount: number;
      sourceMap: Map<string, string>;
      latestAt: string;
    }
  >();

  // 1. Seed from auto-evolved Living Theme Syntheses first (even before manual insight synthesis!)
  for (const [rawKey, syn] of Object.entries(livingThemeSyntheses || {})) {
    if (!syn?.currentUnderstanding) continue;
    const label = (syn.theme || rawKey).trim();
    const key = label.toLowerCase();
    const sourceMap = new Map<string, string>();
    (syn.sourceBookIds || []).forEach((bid, idx) => {
      const title = syn.sourceBookTitles?.[idx] || bookById.get(bid)?.title;
      if (title) sourceMap.set(bid, title);
    });
    groups.set(key, {
      theme: label,
      synthesis: syn,
      insights: [],
      appliedCount: 0,
      sourceMap,
      latestAt: syn.updatedAt || new Date().toISOString(),
    });
  }

  // 2. Fold in persisted Derived Insights under matching Living Themes
  for (const ins of derivedInsights) {
    const label = resolveInsightTheme(ins, books, collections);
    const key = label.toLowerCase();
    let bucket = groups.get(key);
    if (!bucket) {
      bucket = {
        theme: label,
        synthesis: livingThemeSyntheses[key] || null,
        insights: [],
        appliedCount: 0,
        sourceMap: new Map(),
        latestAt: ins.updatedAt || ins.createdAt,
      };
      groups.set(key, bucket);
    }
    bucket.insights.push(ins);
    if (ins.applied) bucket.appliedCount += 1;
    const stamp = ins.updatedAt || ins.createdAt;
    if (Date.parse(stamp) > Date.parse(bucket.latestAt)) {
      bucket.latestAt = stamp;
    }
    (ins.sourceBookIds || []).forEach((bid, idx) => {
      const title = ins.sourceBookTitles?.[idx] || bookById.get(bid)?.title;
      if (title && !bucket!.sourceMap.has(bid)) {
        bucket!.sourceMap.set(bid, title);
      }
    });
  }

  return Array.from(groups.values())
    .map((g) => ({
      theme: g.theme,
      synthesis: g.synthesis,
      insights: g.insights,
      appliedCount: g.appliedCount,
      sourceBooks: Array.from(g.sourceMap.entries()).map(([id, title]) => ({ id, title })),
      latestAt: g.latestAt,
    }))
    .sort((a, b) => {
      const weightA = a.insights.length + (a.synthesis ? 2 : 0) + (a.synthesis?.evolutionLog?.length || 0);
      const weightB = b.insights.length + (b.synthesis ? 2 : 0) + (b.synthesis?.evolutionLog?.length || 0);
      if (weightB !== weightA) return weightB - weightA;
      return Date.parse(b.latestAt) - Date.parse(a.latestAt);
    });
}
