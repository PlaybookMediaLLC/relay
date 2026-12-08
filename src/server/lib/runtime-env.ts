import { z } from "zod";
import {
  isEveryAppAuthMode,
  isHostedAuthMode,
  usesBetterAuth,
} from "@/lib/auth-mode";

let workersEnvPromise: Promise<Record<string, unknown> | null> | null = null;

export async function getOptionalEnvValue(
  name: string,
): Promise<string | undefined> {
  return getEnvValueSync((await getWorkersEnv()) ?? {}, name);
}

/**
 * Sync variant for callers that already hold an env record (e.g. a Durable
 * Object's `this.env`, needed because Think's `getModel()` hook is sync).
 * Same policy as the async form: process.env first (where local `.env.local`
 * secrets land in dev), skipping empty strings, then the given env.
 */
export function getEnvValueSync(
  // `object` so interface-typed envs (e.g. Cloudflare.Env) are accepted
  // without a cast.
  env: object,
  name: string,
): string | undefined {
  const processValue =
    typeof process !== "undefined" ? process.env?.[name] : undefined;
  if (processValue) {
    return processValue;
  }
  const value: unknown = Reflect.get(env, name);
  return typeof value === "string" && value !== "" ? value : undefined;
}

export async function getRequiredEnvValue(name: string): Promise<string> {
  const value = await getOptionalEnvValue(name);
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export async function isHostedServerAuthMode(): Promise<boolean> {
  return isHostedAuthMode(await getOptionalEnvValue("AUTH_MODE"));
}

export async function isEveryAppServerAuthMode(): Promise<boolean> {
  return isEveryAppAuthMode(await getOptionalEnvValue("AUTH_MODE"));
}

export async function usesBetterAuthServer(): Promise<boolean> {
  return usesBetterAuth(await getOptionalEnvValue("AUTH_MODE"));
}

export async function getWorkersEnv(): Promise<Record<string, unknown> | null> {
  if (!workersEnvPromise) {
    workersEnvPromise = loadWorkersEnv();
  }
  return workersEnvPromise;
}

async function loadWorkersEnv(): Promise<Record<string, unknown> | null> {
  try {
    const workersModule = await import("cloudflare:workers");
    return isRecord(workersModule.env) ? workersModule.env : null;
  } catch {
    return null;
  }
}

const runtimeEnvSchema = z.object({
  AUTH_MODE: z
    .enum(["hosted", "cloudflare_access", "local_noauth", "everyapp"])
    .optional(),
  DATABASE_PROVIDER: z.enum(["d1", "postgres"]).optional(),
});

export type ValidatedRuntimeEnv = z.infer<typeof runtimeEnvSchema>;

export function parseRuntimeEnv(env: object): ValidatedRuntimeEnv {
  const raw = {
    AUTH_MODE: getEnvValueSync(env, "AUTH_MODE"),
    DATABASE_PROVIDER: getEnvValueSync(env, "DATABASE_PROVIDER"),
  };
  const parsed = runtimeEnvSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `Invalid runtime environment configuration: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`,
    );
  }
  return parsed.data;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
