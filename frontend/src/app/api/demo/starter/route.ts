import { type NextRequest, NextResponse } from "next/server";

import { clientKey } from "@/server/public-read";
import { readSession, SESSION_COOKIE, securityLog } from "@/server/session";
import { grantStarter } from "@/server/starter";

// Starter test ADA for the signed-in account (test network only). The address is the one the
// session cookie proves; nothing in the request body can choose where the funds go.

export const dynamic = "force-dynamic";

const STATUS = { sent: 200, enough: 200, limited: 429, unavailable: 404 } as const;

export async function POST(request: NextRequest) {
  const session = readSession(request.cookies.get(SESSION_COOKIE)?.value);
  if (session === null) {
    return NextResponse.json({ error: "sign in first" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  try {
    const result = await grantStarter(session.addr, clientKey(request.headers));
    if (result.status === "limited") securityLog("starter_refused", "rate limit");
    return NextResponse.json(result, { status: STATUS[result.status], headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    // Never echo the error: it can name the provider URL or the funder's outputs.
    console.error("starter:", error instanceof Error ? error.name : "error");
    return NextResponse.json({ status: "failed" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
