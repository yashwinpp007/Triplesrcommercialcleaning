import type { NextRequest } from "next/server";
import { COOKIE, sameOrigin } from "@/lib/admin-auth";

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return new Response("Blocked", { status: 403 });
  return new Response(null, {
    status: 303,
    headers: { Location: "/admin", "Set-Cookie": `${COOKIE}=; Path=/admin; Max-Age=0; HttpOnly; Secure; SameSite=Strict` },
  });
}
