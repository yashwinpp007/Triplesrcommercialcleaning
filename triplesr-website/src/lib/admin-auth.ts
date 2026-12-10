import { createHash, createHmac, timingSafeEqual } from "node:crypto";

// Single-admin password gate for /admin. The password lives only in the ADMIN_PASSWORD env var.
export const COOKIE = "tsr_admin";
export const SESSION_SECONDS = 12 * 60 * 60;
const MIN_PASSWORD = 12;
const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60 * 1000;

const sha = (v: string) => createHash("sha256").update(v).digest();

/** The configured password, or null when unset or too short (the admin area then stays closed). */
export function adminPassword() {
  const p = process.env.ADMIN_PASSWORD ?? "";
  return p.length >= MIN_PASSWORD ? p : null;
}

export const passwordMatches = (input: string, password: string) => timingSafeEqual(sha(input), sha(password));

// Signed with a key derived from the password, so changing the password signs everyone out.
const sign = (expires: string, password: string) =>
  createHmac("sha256", sha(`tsr-admin-session:${password}`)).update(expires).digest("base64url");

export function createSession(password: string) {
  const expires = String(Date.now() + SESSION_SECONDS * 1000);
  return `${expires}.${sign(expires, password)}`;
}

export function validSession(token: string | undefined, password: string) {
  const [expires, mac] = (token ?? "").split(".");
  if (!expires || !mac || !(Number(expires) > Date.now())) return false;
  return timingSafeEqual(sha(mac), sha(sign(expires, password)));
}

// Best-effort brute-force limit (per server instance). A long password is the real protection.
const failures = new Map<string, { count: number; reset: number }>();
export function isLocked(ip: string) {
  const f = failures.get(ip);
  return !!f && f.reset > Date.now() && f.count >= MAX_FAILURES;
}
export function recordFailure(ip: string) {
  const f = failures.get(ip);
  if (f && f.reset > Date.now()) f.count++;
  else failures.set(ip, { count: 1, reset: Date.now() + WINDOW_MS });
}
export const clearFailures = (ip: string) => failures.delete(ip);

/** Rejects cross-site form posts. */
export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  try {
    return !!origin && !!host && new URL(origin).host === host;
  } catch {
    return false;
  }
}
