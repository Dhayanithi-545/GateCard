// Environment access, overridable in tests.

let override: Record<string, string | undefined> | null = null;

/** Tests: replace the environment with a fixed map (null restores Deno.env). */
export function setEnvForTests(map: Record<string, string | undefined> | null): void {
  override = map;
}

export function env(name: string): string | undefined {
  if (override) return override[name];
  try {
    const v = Deno.env.get(name);
    return v === undefined || v === "" ? undefined : v;
  } catch {
    return undefined;
  }
}

export function envInt(name: string, fallback: number): number {
  const v = env(name);
  const n = v === undefined ? NaN : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function envBool(name: string, fallback: boolean): boolean {
  const v = env(name)?.toLowerCase();
  if (v === undefined) return fallback;
  return v === "1" || v === "true" || v === "yes" || v === "on";
}

/**
 * Key pool: NAME, NAME_2, NAME_3 ... NAME_9. Empty values are skipped.
 * Values are never logged or returned to clients.
 */
export function keyPool(name: string): string[] {
  const out: string[] = [];
  const first = env(name);
  if (first) out.push(first);
  for (let i = 2; i <= 9; i++) {
    const v = env(`${name}_${i}`);
    if (v) out.push(v);
  }
  return [...new Set(out)];
}
