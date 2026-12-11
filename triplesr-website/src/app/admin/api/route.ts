import type { NextRequest } from "next/server";
import { z } from "zod";
import { COOKIE, adminPassword, sameOrigin, validSession } from "@/lib/admin-auth";
import { deleteDoc, loadAll, saveDoc, saveSettings, storageReady, type Doc, type Result } from "@/lib/admin-store";

// Lives under /admin so the session cookie (Path=/admin) is sent with it.
const MAX_BYTES = 100_000;
const id = z.string().regex(/^[a-z0-9]{6,40}$/);
const base = z.number().int().min(0);
const docSchema = z.looseObject({ id, type: z.enum(["quote", "invoice"]), no: z.string().min(1).max(60), items: z.array(z.looseObject({})).max(500) });
const putSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("doc"), base, doc: docSchema }),
  z.object({ kind: z.literal("settings"), base, settings: z.record(z.string(), z.string().max(10_000)) }),
]);
const deleteSchema = z.object({ id, base });

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const reply = (r: Result) => (r.ok ? json({ v: r.v }) : json({ error: r.error }, 409));

function refuse(request: NextRequest, writing: boolean) {
  const password = adminPassword();
  if (!password || !validSession(request.cookies.get(COOKIE)?.value, password)) return json({ error: "signed-out" }, 401);
  if (writing && !sameOrigin(request)) return json({ error: "blocked" }, 403);
  if (!storageReady()) return json({ error: "no-storage" }, 503);
  return null;
}

async function body(request: NextRequest): Promise<{ raw: unknown } | null> {
  const text = await request.text();
  if (text.length > MAX_BYTES) return null;
  try {
    return { raw: JSON.parse(text) };
  } catch {
    return null;
  }
}

async function run(work: () => Promise<Response>) {
  try {
    return await work();
  } catch (error) {
    console.error("admin storage", error instanceof Error ? error.message : "unknown error");
    return json({ error: "storage-failed" }, 502);
  }
}

export async function GET(request: NextRequest) {
  return refuse(request, false) ?? run(async () => json(await loadAll()));
}

export async function PUT(request: NextRequest) {
  const refused = refuse(request, true);
  if (refused) return refused;
  const raw = await body(request);
  const parsed = putSchema.safeParse(raw?.raw);
  if (!parsed.success) return json({ error: "invalid" }, 400);
  const data = parsed.data;
  // Store the original object, not zod's copy, so key order (used to detect edits) is unchanged.
  const original = raw!.raw as { doc?: Doc; settings?: Record<string, unknown> };
  return run(async () => reply(data.kind === "doc" ? await saveDoc(original.doc!, data.base) : await saveSettings(original.settings!, data.base)));
}

export async function DELETE(request: NextRequest) {
  const refused = refuse(request, true);
  if (refused) return refused;
  const parsed = deleteSchema.safeParse((await body(request))?.raw);
  if (!parsed.success) return json({ error: "invalid" }, 400);
  return run(async () => reply(await deleteDoc(parsed.data.id, parsed.data.base)));
}
