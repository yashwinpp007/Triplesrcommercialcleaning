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
*{box-sizing:border-box;margin:0}
body{min-height:100vh;display:grid;place-items:center;padding:20px;overflow:hidden;background:radial-gradient(circle at 30% 20%,#12407a,#0b2a5b 45%,#050f27);font:15px/1.5 "Avenir Next","Segoe UI",Arial,sans-serif;color:#0f1d33}
.orb{position:fixed;width:46vmax;height:46vmax;border-radius:50%;filter:blur(70px);opacity:.5;animation:drift 16s ease-in-out infinite alternate;pointer-events:none}
.a{background:#0a7c8c;top:-18vmax;left:-12vmax}.b{background:#3b9c42;bottom:-22vmax;right:-14vmax;animation-delay:-7s}
main{position:relative;width:100%;max-width:390px;background:rgba(255,255,255,.97);border-radius:22px;padding:32px;overflow:hidden;box-shadow:0 40px 90px -30px rgba(0,0,0,.7);animation:rise .8s cubic-bezier(.22,1,.36,1) backwards}
main:before{content:"";position:absolute;left:0;right:0;top:0;height:5px;background:linear-gradient(90deg,#3b9c42,#0a7c8c,#38c6d9,#8fe0a0,#3b9c42);background-size:200% 100%;animation:flow 6s linear infinite}
main.shake{animation:shake .5s}
img{display:block;width:100%;height:auto;margin-bottom:18px}h1{font-size:21px;color:#0b2a5b}p{color:#55647c;margin:4px 0 20px;font-size:14px}
label{display:block;font-weight:600;font-size:13px;margin-bottom:6px}
.pw{position:relative}
input,button{width:100%;font:inherit;border-radius:12px;padding:13px 14px;border:1px solid #c9d4e3;transition:border-color .25s,box-shadow .25s,transform .2s}
input{background:#fbfcfe;padding-right:68px}input:focus{outline:0;border-color:#0a7c8c;box-shadow:0 0 0 4px rgba(10,124,140,.16)}
.peek{position:absolute;right:6px;top:50%;translate:0 -50%;width:auto;padding:6px 10px;border:0;background:none;color:#0a7c8c;font-size:12px;font-weight:700;cursor:pointer}
.go{position:relative;overflow:hidden;margin-top:16px;border:0;background:linear-gradient(135deg,#2f9447,#146b30);color:#fff;font-weight:700;cursor:pointer}
.go:hover{transform:translateY(-2px);box-shadow:0 14px 28px -12px rgba(30,123,60,.85)}.go:active{transform:scale(.98)}
.go:after{content:"";position:absolute;top:0;bottom:0;width:35%;left:-60%;transform:skewX(-20deg);background:linear-gradient(90deg,transparent,rgba(255,255,255,.4),transparent);animation:sheen 4s ease-in-out infinite}
.go.busy{opacity:.75;cursor:progress}.go.busy:before{content:"";display:inline-block;width:14px;height:14px;margin-right:8px;vertical-align:-2px;border:2px solid rgba(255,255,255,.4);border-top-color:#fff;border-radius:50%;animation:spin .7s linear infinite}
@keyframes rise{from{opacity:0;transform:translateY(34px) scale(.96)}}
@keyframes drift{to{transform:translate(9vmax,6vmax) scale(1.15)}}
@keyframes flow{to{background-position:-200% 0}}
@keyframes sheen{0%,55%{left:-60%}100%{left:140%}}
@keyframes spin{to{transform:rotate(1turn)}}
@keyframes shake{20%,60%{transform:translateX(-9px)}40%,80%{transform:translateX(9px)}}
@media (prefers-reduced-motion:reduce){*,*:before,*:after{animation:none!important;transition:none!important}}
</style></head><body><div class="orb a"></div><div class="orb b"></div><main${status === 401 || status === 429 ? ' class="shake"' : ""}><img src="${adminLogo}" alt="Triple SR Cleaning Services Pty Ltd"><h1>Admin</h1><p role="status">${message}</p>
${form ? `<form method="post" action="/admin"><label for="password">Password</label><div class="pw"><input id="password" name="password" type="password" autocomplete="current-password" required autofocus><button type="button" class="peek" aria-pressed="false">Show</button></div><button class="go">Sign in</button></form>
<script>const p=document.getElementById("password"),k=document.querySelector(".peek"),g=document.querySelector(".go");k.onclick=()=>{const s=p.type==="password";p.type=s?"text":"password";k.textContent=s?"Hide":"Show";k.setAttribute("aria-pressed",s)};p.form.onsubmit=()=>g.classList.add("busy");addEventListener("pageshow",()=>g.classList.remove("busy"))</script>` : ""}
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
