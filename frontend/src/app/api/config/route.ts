import { NextResponse } from "next/server";

import { loadDeployment, loadDestinations } from "@/server/deployment";

// Public, non-secret configuration of the deployment: the network, how to find the Settings
// instance and the official records of the routes on offer.

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const deployment = await loadDeployment();
    const destinations = await loadDestinations(deployment.routeIds);
    return NextResponse.json(
      { network: deployment.network, settings: deployment.settings, destinations },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "configuration error";
    return NextResponse.json({ error: message }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
