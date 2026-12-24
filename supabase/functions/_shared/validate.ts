// Tiny dependency-free schema validator.
// One schema definition gives us (a) runtime validation of requests and model
// output and (b) a JSON Schema for provider "structured output" modes.
// Kept dependency-free so every function bundles into one paste-able file.

export type Issue = { path: string; message: string };
export type Result<T> = { ok: true; value: T } | { ok: false; issues: Issue[] };

export interface Schema<T> {
  readonly kind: string;
  parse(input: unknown, path?: string): Result<T>;
  /** JSON Schema compatible with OpenAI/Groq strict mode (all keys required, no extras). */
  jsonSchema(): Record<string, unknown>;
}

export type Infer<S> = S extends Schema<infer T> ? T : never;

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = (path: string, message: string): Result<never> => ({ ok: false, issues: [{ path: path || "$", message }] });

type StrOpts = { min?: number; max?: number; pattern?: RegExp; trim?: boolean };

export function string(opts: StrOpts = {}): Schema<string> {
  const { min = 0, max = 10_000, pattern, trim = true } = opts;
  return {
    kind: "string",
    parse(input, path = "") {
      if (typeof input !== "string") return fail(path, "expected string");
      const v = trim ? input.trim() : input;
      if (v.length < min) return fail(path, `must be at least ${min} characters`);
      if (v.length > max) return fail(path, `must be at most ${max} characters`);
      if (pattern && !pattern.test(v)) return fail(path, "has an invalid format");
      return ok(v);
    },
    jsonSchema: () => ({ type: "string" }),
  };
}

type NumOpts = { min?: number; max?: number; int?: boolean };

export function number(opts: NumOpts = {}): Schema<number> {
  const { min = -Number.MAX_VALUE, max = Number.MAX_VALUE, int = false } = opts;
  return {
    kind: "number",
    parse(input, path = "") {
      let v = input;
      // Models sometimes emit numbers as strings ("12.5"); accept plain numeric strings only.
      if (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim())) v = Number(v.trim());
      if (typeof v !== "number" || !Number.isFinite(v)) return fail(path, "expected finite number");
      if (int && !Number.isInteger(v)) return fail(path, "expected integer");
      if (v < min) return fail(path, `must be >= ${min}`);
      if (v > max) return fail(path, `must be <= ${max}`);
      return ok(v);
    },
    jsonSchema: () => ({ type: int ? "integer" : "number" }),
  };
}

export function boolean(): Schema<boolean> {
  return {
    kind: "boolean",
    parse: (input, path = "") => (typeof input === "boolean" ? ok(input) : fail(path, "expected boolean")),
    jsonSchema: () => ({ type: "boolean" }),
  };
}

export function enumOf<const T extends readonly string[]>(values: T): Schema<T[number]> {
  return {
    kind: "enum",
    parse(input, path = "") {
      if (typeof input === "string") {
        const v = input.trim();
        if ((values as readonly string[]).includes(v)) return ok(v as T[number]);
        const lower = v.toLowerCase();
        const hit = values.find((x) => x.toLowerCase() === lower);
        if (hit) return ok(hit as T[number]);
      }
      return fail(path, `expected one of: ${values.join(", ")}`);
    },
    jsonSchema: () => ({ type: "string", enum: [...values] }),
  };
}

export function nullable<T>(inner: Schema<T>): Schema<T | null> {
  return {
    kind: "nullable",
    parse(input, path = "") {
      if (input === null || input === undefined) return ok(null);
      return inner.parse(input, path);
    },
    jsonSchema() {
      const s = inner.jsonSchema();
      if (typeof s.type === "string") return { ...s, type: [s.type, "null"], ...(s.enum ? { enum: [...(s.enum as unknown[]), null] } : {}) };
      return { anyOf: [s, { type: "null" }] };
    },
  };
}

type ArrOpts = { min?: number; max?: number; /** drop invalid items instead of failing (for model output) */ lenient?: boolean };

export function array<T>(item: Schema<T>, opts: ArrOpts = {}): Schema<T[]> {
  const { min = 0, max = 100, lenient = false } = opts;
  return {
    kind: "array",
    parse(input, path = "") {
      if (!Array.isArray(input)) return fail(path, "expected array");
      const out: T[] = [];
      const issues: Issue[] = [];
      input.forEach((v, i) => {
        const r = item.parse(v, `${path}[${i}]`);
        if (r.ok) out.push(r.value);
        else if (!lenient) issues.push(...r.issues);
      });
      if (issues.length) return { ok: false, issues };
      // Model output: silently truncate overly long arrays rather than fail.
      const value = lenient ? out.slice(0, max) : out;
      if (value.length < min) return fail(path, `must contain at least ${min} items`);
      if (value.length > max) return fail(path, `must contain at most ${max} items`);
      return ok(value);
    },
    jsonSchema: () => ({ type: "array", items: item.jsonSchema() }),
  };
}

type Shape = Record<string, Schema<unknown>>;
type ObjOut<S extends Shape> = { [K in keyof S]: Infer<S[K]> };

/** Object schema. Unknown keys are rejected for requests (strict) and stripped for model output. */
export function object<S extends Shape>(shape: S, opts: { strict?: boolean; optional?: (keyof S)[] } = {}): Schema<ObjOut<S>> {
  const { strict = true, optional = [] } = opts;
  return {
    kind: "object",
    parse(input, path = "") {
      if (typeof input !== "object" || input === null || Array.isArray(input)) return fail(path, "expected object");
      const rec = input as Record<string, unknown>;
      const issues: Issue[] = [];
      if (strict) {
        for (const k of Object.keys(rec)) if (!(k in shape)) issues.push({ path: path ? `${path}.${k}` : k, message: "unknown field" });
      }
      const out: Record<string, unknown> = {};
      for (const [k, s] of Object.entries(shape)) {
        const v = rec[k];
        if (v === undefined && optional.includes(k as keyof S)) continue;
        const r = s.parse(v, path ? `${path}.${k}` : k);
        if (r.ok) out[k] = r.value;
        else issues.push(...r.issues);
      }
      return issues.length ? { ok: false, issues } : ok(out as ObjOut<S>);
    },
    jsonSchema: () => ({
      type: "object",
      properties: Object.fromEntries(Object.entries(shape).map(([k, s]) => [k, s.jsonSchema()])),
      required: Object.keys(shape),
      additionalProperties: false,
    }),
  };
}

/** Accepts any JSON value (validated later, e.g. per task). */
export function unknownValue(): Schema<unknown> {
  return {
    kind: "unknown",
    parse: (input, path = "") => (input === undefined ? fail(path, "is required") : ok(input)),
    jsonSchema: () => ({}),
  };
}

/** Custom refinement on top of a schema. */
export function refine<T>(inner: Schema<T>, check: (v: T) => string | null): Schema<T> {
  return {
    kind: inner.kind,
    parse(input, path = "") {
      const r = inner.parse(input, path);
      if (!r.ok) return r;
      const msg = check(r.value);
      return msg ? fail(path, msg) : r;
    },
    jsonSchema: () => inner.jsonSchema(),
  };
}

export function formatIssues(issues: Issue[], limit = 5): string {
  return issues.slice(0, limit).map((i) => `${i.path}: ${i.message}`).join("; ");
}
