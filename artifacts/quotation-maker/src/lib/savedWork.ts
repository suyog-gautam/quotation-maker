export type SavedWorkKind = "quotation" | "test-report";

export interface SavedWorkRecord<T> {
  id: string;
  title: string;
  summary: string;
  savedAt: string;
  data: T;
}

function storageKey(kind: SavedWorkKind) {
  return `quotation-maker:saved-work:${kind}:v1`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readSavedWork<T>(
  kind: SavedWorkKind,
  isData: (value: unknown) => value is T,
): SavedWorkRecord<T>[] {
  const stored = window.localStorage.getItem(storageKey(kind));
  if (stored === null) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(stored);
  } catch {
    throw new Error("Saved items could not be read because local storage data is invalid.");
  }

  if (!Array.isArray(parsed) || !parsed.every((item) =>
    isRecord(item) &&
    typeof item.id === "string" &&
    typeof item.title === "string" &&
    typeof item.summary === "string" &&
    typeof item.savedAt === "string" &&
    Number.isFinite(Date.parse(item.savedAt)) &&
    isData(item.data)
  )) {
    throw new Error("Saved items could not be read because their data format is invalid.");
  }

  return parsed as SavedWorkRecord<T>[];
}

export function saveWork<T>(
  kind: SavedWorkKind,
  record: Pick<SavedWorkRecord<T>, "title" | "summary" | "data">,
  isData: (value: unknown) => value is T,
): SavedWorkRecord<T>[] {
  const records = readSavedWork(kind, isData);
  const saved: SavedWorkRecord<T> = {
    ...record,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    savedAt: new Date().toISOString(),
  };
  const next = [saved, ...records];
  window.localStorage.setItem(storageKey(kind), JSON.stringify(next));
  return next;
}

export function deleteSavedWork<T>(
  kind: SavedWorkKind,
  id: string,
  isData: (value: unknown) => value is T,
): SavedWorkRecord<T>[] {
  const next = readSavedWork(kind, isData).filter((record) => record.id !== id);
  window.localStorage.setItem(storageKey(kind), JSON.stringify(next));
  return next;
}
