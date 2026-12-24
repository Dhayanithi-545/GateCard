// gatecard-ai (GateCard): drafting and teaching helpers. Every result is an AI suggestion.

import { createHandler } from "../_shared/handler.ts";
import { HttpError } from "../_shared/errors.ts";
import * as v from "../_shared/validate.ts";
import { callChain, parseChain } from "../_shared/llm.ts";
import { cacheGet, cachePut, TTL } from "../_shared/cache.ts";
import { sha256Hex } from "../_shared/crypto.ts";
import { env, envInt } from "../_shared/env.ts";
import { perMinute } from "../_shared/ratelimit.ts";
import { TASK_TABLE, TASKS, type TaskName } from "./tasks.ts";

export const InputSchema = v.object({
  task: v.enumOf(TASKS),
  input: v.unknownValue(),
});

export const OutputSchema = v.object({
  task: v.enumOf(TASKS),
  result: v.unknownValue(),
}, { strict: false });

export function validateTaskInput(task: TaskName, input: unknown): unknown {
  const r = TASK_TABLE[task].input.parse(input, "input");
  if (!r.ok) throw new HttpError("bad_request", `Invalid input for ${task}: ${v.formatIssues(r.issues)}`, undefined, r.issues.slice(0, 10).map((i) => `${i.path}: ${i.message}`));
  return r.value;
}

export const handler = createHandler({
  name: "gatecard-ai",
  maxBodyBytes: 32_768,
  timeoutMs: 50_000,
  perIp: perMinute(envInt("GATECARD_AI_PER_MIN", 8), envInt("GATECARD_AI_BURST", 8)),
  dailyBudget: envInt("GATECARD_AI_DAILY_BUDGET", 300),
  input: InputSchema,
  output: OutputSchema,
  async run({ task, input }, ctx) {
    const t = TASK_TABLE[task];
    const clean = validateTaskInput(task, input);
    const key = await sha256Hex(`${task}|${JSON.stringify(clean)}`);
    const hit = await cacheGet<unknown>("gc_ai", key);
    if (hit !== null && t.output.parse(hit).ok) return { data: { task, result: hit }, cached: true };
    await ctx.chargeBudget();
    const res = await callChain(parseChain(env("GATECARD_AI_CHAIN"), ["groq", "gemini", "cloudflare"]), {
      system: t.system,
      user: t.user(clean),
      schema: t.output,
      schemaName: task.replace(/-/g, "_"),
      tier: t.tier,
      maxTokens: t.maxTokens,
      temperature: task === "quiz" || task === "explain-like-10" ? 0.4 : 0.3,
      timeoutMs: 30_000,
    });
    const result = t.post ? t.post(res.data) : res.data;
    await cachePut("gc_ai", key, result, TTL.week);
    return { data: { task, result }, provider: res.provider, model: res.model };
  },
});
