/**
 * A small schema builder: one definition gives a TypeScript type, a runtime
 * check and a JSON Schema (for Claude's structured output, spec 4.2).
 *
 * No dependencies and relative imports only, so the Supabase Edge Functions
 * (Deno) can import the same files as the app.
 */

export type Issue = { path: string; message: string };

export type JsonSchema = { [key: string]: unknown };

export interface Schema<T> {
  /** Phantom field that carries the type; never set at runtime. */
  readonly _type?: T;
  readonly optional: boolean;
  check(value: unknown, path: string, issues: Issue[]): void;
  json(): JsonSchema;
}

export type Infer<S> = S extends Schema<infer T> ? T : never;

export type ParseResult<T> = { ok: true; value: T } | { ok: false; issues: Issue[] };

/** Check `value` against `schema`. Never throws. */
export function parse<T>(schema: Schema<T>, value: unknown): ParseResult<T> {
  const issues: Issue[] = [];
  schema.check(value, '$', issues);
  return issues.length === 0 ? { ok: true, value: value as T } : { ok: false, issues };
}

/** Like parse, but throws with every issue listed. For trusted data such as tests and fixtures. */
export function assertValid<T>(schema: Schema<T>, value: unknown, what = 'value'): T {
  const result = parse(schema, value);
  if (!result.ok) {
    throw new Error(`${what} is invalid: ${formatIssues(result.issues)}`);
  }
  return result.value;
}

export function formatIssues(issues: Issue[]): string {
  return issues.map((i) => `${i.path}: ${i.message}`).join('; ');
}

function make<T>(
  json: () => JsonSchema,
  check: (value: unknown, path: string, issues: Issue[]) => void,
  optional = false,
): Schema<T> {
  return { optional, check, json };
}

const typeName = (v: unknown) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);

export function str(opts: { min?: number; max?: number; pattern?: RegExp; trim?: boolean } = {}): Schema<string> {
  return make<string>(
    () => ({
      type: 'string',
      ...(opts.min !== undefined ? { minLength: opts.min } : {}),
      ...(opts.max !== undefined ? { maxLength: opts.max } : {}),
      ...(opts.pattern ? { pattern: opts.pattern.source } : {}),
    }),
    (v, path, issues) => {
      if (typeof v !== 'string') {
        issues.push({ path, message: `expected a string, got ${typeName(v)}` });
        return;
      }
      const len = opts.trim ? v.trim().length : v.length;
      if (opts.min !== undefined && len < opts.min) issues.push({ path, message: `shorter than ${opts.min}` });
      if (opts.max !== undefined && v.length > opts.max) issues.push({ path, message: `longer than ${opts.max}` });
      if (opts.pattern && !opts.pattern.test(v)) issues.push({ path, message: `does not match ${opts.pattern.source}` });
    },
  );
}

export function num(opts: { min?: number; max?: number; int?: boolean } = {}): Schema<number> {
  return make<number>(
    () => ({
      type: opts.int ? 'integer' : 'number',
      ...(opts.min !== undefined ? { minimum: opts.min } : {}),
      ...(opts.max !== undefined ? { maximum: opts.max } : {}),
    }),
    (v, path, issues) => {
      if (typeof v !== 'number' || !Number.isFinite(v)) {
        issues.push({ path, message: `expected a number, got ${typeName(v)}` });
        return;
      }
      if (opts.int && !Number.isInteger(v)) issues.push({ path, message: 'expected a whole number' });
      if (opts.min !== undefined && v < opts.min) issues.push({ path, message: `less than ${opts.min}` });
      if (opts.max !== undefined && v > opts.max) issues.push({ path, message: `more than ${opts.max}` });
    },
  );
}

export const int = (opts: { min?: number; max?: number } = {}) => num({ ...opts, int: true });

export function bool(): Schema<boolean> {
  return make<boolean>(
    () => ({ type: 'boolean' }),
    (v, path, issues) => {
      if (typeof v !== 'boolean') issues.push({ path, message: `expected true or false, got ${typeName(v)}` });
    },
  );
}

export function oneOf<const V extends readonly (string | number | boolean)[]>(values: V): Schema<V[number]> {
  return make<V[number]>(
    () => ({ enum: [...values] }),
    (v, path, issues) => {
      if (!values.includes(v as V[number])) {
        issues.push({ path, message: `expected one of ${values.join(', ')}, got ${JSON.stringify(v)}` });
      }
    },
  );
}

export function arr<T>(item: Schema<T>, opts: { min?: number; max?: number; unique?: boolean } = {}): Schema<T[]> {
  return make<T[]>(
    () => ({
      type: 'array',
      items: item.json(),
      ...(opts.min !== undefined ? { minItems: opts.min } : {}),
      ...(opts.max !== undefined ? { maxItems: opts.max } : {}),
      ...(opts.unique ? { uniqueItems: true } : {}),
    }),
    (v, path, issues) => {
      if (!Array.isArray(v)) {
        issues.push({ path, message: `expected an array, got ${typeName(v)}` });
        return;
      }
      if (opts.min !== undefined && v.length < opts.min) issues.push({ path, message: `fewer than ${opts.min} items` });
      if (opts.max !== undefined && v.length > opts.max) issues.push({ path, message: `more than ${opts.max} items` });
      if (opts.unique) {
        const seen = new Set(v.map((x) => JSON.stringify(x)));
        if (seen.size !== v.length) issues.push({ path, message: 'has duplicate items' });
      }
      v.forEach((x, i) => item.check(x, `${path}[${i}]`, issues));
    },
  );
}

/** Marks an object property as optional (it may be absent; it may not be undefined in JSON). */
export function opt<T>(inner: Schema<T>): Schema<T> & { optional: true } {
  return { ...inner, optional: true as const };
}

export function nullable<T>(inner: Schema<T>): Schema<T | null> {
  return make<T | null>(
    () => ({ anyOf: [inner.json(), { type: 'null' }] }),
    (v, path, issues) => {
      if (v !== null) inner.check(v, path, issues);
    },
  );
}

type Shape = Record<string, Schema<unknown>>;
type OptionalKeys<S extends Shape> = { [K in keyof S]: S[K] extends { optional: true } ? K : never }[keyof S];
type RequiredKeys<S extends Shape> = Exclude<keyof S, OptionalKeys<S>>;
type Simplify<T> = { [K in keyof T]: T[K] } & {};
export type ObjOf<S extends Shape> = Simplify<
  { [K in RequiredKeys<S>]: Infer<S[K]> } & { [K in OptionalKeys<S>]?: Infer<S[K]> }
>;

/** An object with exactly these keys: unknown keys are an issue (additionalProperties: false). */
export function obj<S extends Shape>(shape: S): Schema<ObjOf<S>> & { shape: S } {
  const schema = make<ObjOf<S>>(
    () => {
      const properties: Record<string, JsonSchema> = {};
      const required: string[] = [];
      for (const [k, s] of Object.entries(shape)) {
        properties[k] = s.json();
        if (!s.optional) required.push(k);
      }
      return { type: 'object', properties, required, additionalProperties: false };
    },
    (v, path, issues) => {
      if (typeof v !== 'object' || v === null || Array.isArray(v)) {
        issues.push({ path, message: `expected an object, got ${typeName(v)}` });
        return;
      }
      const rec = v as Record<string, unknown>;
      for (const [k, s] of Object.entries(shape)) {
        if (!(k in rec) || rec[k] === undefined) {
          if (!s.optional) issues.push({ path: `${path}.${k}`, message: 'is required' });
          continue;
        }
        s.check(rec[k], `${path}.${k}`, issues);
      }
      for (const k of Object.keys(rec)) {
        if (!(k in shape)) issues.push({ path: `${path}.${k}`, message: 'is not allowed' });
      }
    },
  );
  return { ...schema, shape };
}

/** A union of object schemas told apart by a literal `kind` property. */
export function tagged<K extends string, M extends Record<string, Schema<unknown>>>(
  key: K,
  members: M,
): Schema<{ [T in keyof M]: Infer<M[T]> }[keyof M]> {
  return make(
    () => ({ anyOf: Object.values(members).map((m) => m.json()) }),
    (v, path, issues) => {
      const tag = typeof v === 'object' && v !== null ? (v as Record<string, unknown>)[key] : undefined;
      const member = typeof tag === 'string' ? members[tag] : undefined;
      if (!member) {
        issues.push({ path: `${path}.${key}`, message: `expected one of ${Object.keys(members).join(', ')}` });
        return;
      }
      member.check(v, path, issues);
    },
  );
}

/** Either of two schemas (first match wins for the check). */
export function either<A, B>(a: Schema<A>, b: Schema<B>): Schema<A | B> {
  return make<A | B>(
    () => ({ anyOf: [a.json(), b.json()] }),
    (v, path, issues) => {
      const first: Issue[] = [];
      a.check(v, path, first);
      if (first.length === 0) return;
      const second: Issue[] = [];
      b.check(v, path, second);
      if (second.length === 0) return;
      issues.push(...(first.length <= second.length ? first : second));
    },
  );
}

/**
 * Adds rules that span fields. `rule` returns issue messages (relative paths
 * allowed as "field: message"); it runs only when the base check passes.
 */
export function refine<T>(base: Schema<T>, rule: (value: T) => string[]): Schema<T> {
  return {
    ...base,
    check(v, path, issues) {
      const own: Issue[] = [];
      base.check(v, path, own);
      if (own.length > 0) {
        issues.push(...own);
        return;
      }
      for (const message of rule(v as T)) issues.push({ path, message });
    },
  };
}

/** Any JSON value; a `refine` around the parent checks it. */
export function anyValue(): Schema<unknown> {
  return make<unknown>(
    () => ({}),
    () => {},
  );
}

// Shared formats.
export const isoDate = () => str({ pattern: /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/ });
export const isoTime = () => str({ pattern: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/ });
export const uuid = () => str({ pattern: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/ });
