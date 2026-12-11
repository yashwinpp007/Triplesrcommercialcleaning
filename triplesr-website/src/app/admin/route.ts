import type { NextRequest } from "next/server";
import { adminAppHtml, adminLogo } from "@/admin/app.generated";
import {
  COOKIE, SESSION_SECONDS, adminPassword, clearFailures, createSession, isLocked,
  passwordMatches, recordFailure, sameOrigin, validSession,
} from "@/lib/admin-auth";

// Quotes and invoices app. The HTML is only ever sent to a signed-in admin.
function page(html: string, status = 200) {
  const nonce = btoa(crypto.randomUUID());
  return new Response(html.replaceAll("<script>", `<script nonce="${nonce}">`), {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
      "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
    },
  });
}

function loginPage(message: string, status = 200, form = true) {
  return page(`<!DOCTYPE html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Admin sign in · Triple SR</title>
<style>
*{box-sizing:border-box;margin:0}body{min-height:100vh;display:grid;place-items:center;padding:20px;background:#0b2a5b;font:15px/1.5 "Avenir Next","Segoe UI",Arial,sans-serif;color:#0f1d33}
main{width:100%;max-width:360px;background:#fff;border-radius:14px;padding:28px;border-top:6px solid #3b9c42}
img{display:block;width:100%;height:auto;margin-bottom:16px}h1{font-size:20px;color:#0b2a5b}p{color:#55647c;margin:4px 0 18px;font-size:14px}
label{display:block;font-weight:600;font-size:13px;margin-bottom:5px}
input,button{width:100%;font:inherit;border-radius:8px;padding:11px 12px;border:1px solid #c9d4e3}
button{margin-top:14px;background:#1e7b3c;border-color:#1e7b3c;color:#fff;font-weight:700;cursor:pointer}
</style></head><body><main><img src="${adminLogo}" alt="Triple SR Cleaning Services Pty Ltd"><h1>Admin</h1><p role="status">${message}</p>
${form ? `<form method="post" action="/admin"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required autofocus><button>Sign in</button></form>` : ""}
</main></body></html>`, status);
}

const NOT_SET_UP = "Admin access is not set up yet. Add an ADMIN_PASSWORD of at least 12 characters in the hosting settings, then redeploy.";

export async function GET(request: NextRequest) {
  const password = adminPassword();
  if (!password) return loginPage(NOT_SET_UP, 503, false);
  if (!validSession(request.cookies.get(COOKIE)?.value, password)) return loginPage("Sign in to manage quotes and invoices.");
  const logout = `<form method="post" action="/admin/logout"><button class="ghost">Sign out</button></form>`;
  const sync = `<script>window.TSR_SYNC="/admin/api"</script>`;
  return page(adminAppHtml.replace("<!--SIGN_OUT-->", logout).replace("<!--SYNC_CONFIG-->", sync));
}

export async function POST(request: NextRequest) {
  const password = adminPassword();
  if (!password) return loginPage(NOT_SET_UP, 503, false);
  if (!sameOrigin(request)) return loginPage("That request was blocked. Please sign in again.", 403);

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  if (isLocked(ip)) return loginPage("Too many attempts. Try again in 15 minutes.", 429);

  const input = (await request.formData().catch(() => null))?.get("password");
  if (typeof input !== "string" || !passwordMatches(input, password)) {
    recordFailure(ip);
    await new Promise((resolve) => setTimeout(resolve, 800));
    return loginPage("Wrong password.", 401);
  }

  clearFailures(ip);
  return new Response(null, {
    status: 303,
    headers: {
      Location: "/admin",
      "Set-Cookie": `${COOKIE}=${createSession(password)}; Path=/admin; Max-Age=${SESSION_SECONDS}; HttpOnly; Secure; SameSite=Strict`,
    },
  });
}
