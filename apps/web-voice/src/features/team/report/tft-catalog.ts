import type { TftCatalogEntry, TftCatalogRef } from './tft-report-types';

/** Trims and collapses inner whitespace; the casing the person typed is kept. */
export function normalizeName(value: string) {
  return value.replace(/\s+/g, ' ').trim();
}

/** Comparison key: normalized and case-insensitive (Indonesian locale). */
export function nameKey(value: string) {
  return normalizeName(value).toLocaleLowerCase('id-ID');
}

/** The entry with exactly this normalized name, if any. */
export function findExact<T extends { name: string }>(items: readonly T[], value: string) {
  const key = nameKey(value);
  return key ? items.find((item) => nameKey(item.name) === key) : undefined;
}

function distance(a: string, b: string) {
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let previous = row[0] ?? 0;
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const above = row[j] ?? 0;
      row[j] = Math.min(
        above + 1,
        (row[j - 1] ?? 0) + 1,
        previous + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      previous = above;
    }
  }
  return row[b.length] ?? 0;
}

/** Close but not containing the query: shared word, or a small typo. */
function isSimilar(entryKey: string, query: string) {
  if (query.length < 3) return false;
  const words = query.split(' ').filter((word) => word.length >= 3);
  if (entryKey.split(' ').some((word) => words.includes(word))) return true;
  return distance(entryKey, query) <= Math.max(1, Math.floor(query.length / 5));
}

export type CatalogSearch<T> = {
  /** Entries whose name contains the query. */
  matches: T[];
  /** Entries that look like what was typed, shown before creating a new one. */
  similar: T[];
  /** The exact normalized match, if the typed name already exists. */
  exact: T | undefined;
};

/** Splits catalog entries for a typed query. An empty query matches everything. */
export function searchCatalog<T extends { name: string }>(
  items: readonly T[],
  query: string,
): CatalogSearch<T> {
  const key = nameKey(query);
  if (!key) return { matches: [...items], similar: [], exact: undefined };
  const matches: T[] = [];
  const similar: T[] = [];
  for (const item of items) {
    const itemKey = nameKey(item.name);
    if (itemKey.includes(key)) matches.push(item);
    else if (isSimilar(itemKey, key)) similar.push(item);
  }
  matches.sort(
    (a, b) => Number(!nameKey(a.name).startsWith(key)) - Number(!nameKey(b.name).startsWith(key)),
  );
  return { matches, similar, exact: findExact(items, query) };
}

/** Catalog entries plus the pending (not yet accepted) values, without duplicates. */
export function withPending(
  entries: readonly TftCatalogEntry[],
  pending: readonly TftCatalogRef[],
) {
  const options: TftCatalogRef[] = entries.map(({ id, name }) => ({ id, name }));
  for (const item of pending)
    if (item.id === null && !findExact(options, item.name)) options.push(item);
  return options;
}

export function sameRef(a: TftCatalogRef, b: TftCatalogRef) {
  return a.id !== null || b.id !== null ? a.id === b.id : nameKey(a.name) === nameKey(b.name);
}

/**
 * The quick-access topics: the current user's most used topics for this
 * activity, then the approved defaults in their set order, without duplicates.
 * Ties keep the approved order, then the catalog order.
 */
export function rankQuickTopics(
  entries: readonly TftCatalogEntry[],
  usage: Readonly<Record<string, number>>,
  count = 5,
) {
  const used = entries
    .map((entry, index) => ({ entry, index, uses: usage[entry.id] ?? 0 }))
    .filter((item) => item.uses > 0)
    .sort((a, b) => b.uses - a.uses || a.index - b.index)
    .map((item) => item.entry);
  const result: TftCatalogEntry[] = [];
  for (const entry of [...used, ...entries.filter((item) => item.approved)]) {
    if (result.length >= count) break;
    if (!result.some((item) => item.id === entry.id)) result.push(entry);
  }
  return result;
}
