import { type NextRequest, NextResponse } from "next/server";

import { SESSION_COOKIE, type SessionPayload, unseal } from "@/server/session";

// Who is signed in (GET) and signing out (DELETE).

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = unseal<SessionPayload>(request.cookies.get(SESSION_COOKIE)?.value);
  // Not being signed in is a normal answer here, not an error.
  if (session === null) return NextResponse.json({ address: null }, { headers: { "Cache-Control": "no-store" } });
  return NextResponse.json({ address: session.addr }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.delete(SESSION_COOKIE);
  return response;
}
