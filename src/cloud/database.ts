export type Scope = { user: string; source: string };

export type D1Statement = {
  bind(...values: (string | number | null)[]): D1Statement;
  run(): Promise<{ meta: { changes: number } }>;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
};

export type D1 = {
  prepare(sql: string): D1Statement;
  batch(statements: D1Statement[]): Promise<{ meta: { changes: number }; results: unknown[] }[]>;
};

export const localStudy = { user: "local", source: "anki" } satisfies Scope;
