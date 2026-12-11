// Shared storage for /admin, on Upstash Redis over its REST API (no SDK needed).
// Writes use a version number so two devices can never silently overwrite each other.

const url = () => process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const token = () => process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
export const storageReady = () => !!(url() && token());

const DOCS = "tsr:docs"; // hash: id -> document JSON
const NUMBERS = "tsr:numbers"; // hash: "quote:TSR-Q-0001" -> id, keeps numbers unique
const SETTINGS = "tsr:settings";

async function redis<T = unknown>(...command: (string | number)[]): Promise<T> {
  const response = await fetch(url()!, {
    method: "POST",
    headers: { Authorization: `Bearer ${token()}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
    cache: "no-store",
  });
  const body = (await response.json().catch(() => ({}))) as { result?: T; error?: string };
  if (!response.ok || body.error) throw new Error(`Storage error ${response.status}`);
  return body.result as T;
}

export type Doc = Record<string, unknown> & { id: string; type: "quote" | "invoice"; no: string; v?: number };
export type Result = { ok: true; v: number } | { ok: false; error: "conflict" | "number-taken" };

const parse = <T>(json: string | null): T | null => (json ? (JSON.parse(json) as T) : null);
const numberKey = (d: Doc) => `${d.type}:${d.no.trim().toUpperCase()}`;
const getDoc = async (id: string) => parse<Doc>(await redis<string | null>("HGET", DOCS, id));

// Only one writer can claim a given next version. Claims expire so a crashed request cannot block forever.
const claimKey = (id: string, version: number) => `tsr:claim:${id}:${version}`;
const claim = async (id: string, version: number) => (await redis("SET", claimKey(id, version), "1", "NX", "EX", 30)) === "OK";

export async function loadAll() {
  const [docs, settings] = await Promise.all([redis<string[]>("HVALS", DOCS), redis<string | null>("GET", SETTINGS)]);
  return { docs: docs.map((d) => JSON.parse(d) as Doc), settings: parse<Record<string, unknown>>(settings) };
}

/** `base` is the version the device last saw (0 for a new document). */
export async function saveDoc(doc: Doc, base: number): Promise<Result> {
  const current = await getDoc(doc.id);
  if ((current?.v ?? 0) !== base || !(await claim(doc.id, base + 1))) return { ok: false, error: "conflict" };

  const key = numberKey(doc);
  if (!(await redis<number>("HSETNX", NUMBERS, key, doc.id)) && (await redis("HGET", NUMBERS, key)) !== doc.id) {
    await redis("DEL", claimKey(doc.id, base + 1));
    return { ok: false, error: "number-taken" };
  }
  await redis("HSET", DOCS, doc.id, JSON.stringify({ ...doc, v: base + 1 }));
  if (current && numberKey(current) !== key) await redis("HDEL", NUMBERS, numberKey(current));
  return { ok: true, v: base + 1 };
}

export async function deleteDoc(id: string, base: number): Promise<Result> {
  const current = await getDoc(id);
  if (!current) return { ok: true, v: 0 };
  if (current.v !== base || !(await claim(id, base + 1))) return { ok: false, error: "conflict" };
  await redis("HDEL", DOCS, id);
  await redis("HDEL", NUMBERS, numberKey(current));
  return { ok: true, v: 0 };
}

export async function saveSettings(settings: Record<string, unknown>, base: number): Promise<Result> {
  const current = parse<{ v: number }>(await redis<string | null>("GET", SETTINGS));
  if ((current?.v ?? 0) !== base || !(await claim("settings", base + 1))) return { ok: false, error: "conflict" };
  await redis("SET", SETTINGS, JSON.stringify({ ...settings, v: base + 1 }));
  return { ok: true, v: base + 1 };
}
