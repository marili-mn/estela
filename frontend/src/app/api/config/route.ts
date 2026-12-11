import { NextResponse } from "next/server";

import { loadDeployment, loadDestinations, loadFxRates } from "@/server/deployment";

// Public, non-secret configuration of the deployment: the network, how to find the Settings
// instance, the official records of every destination, which of them have a rule on chain, and
// the reference exchange rates used to show requirements in US dollars.

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const deployment = await loadDeployment();
    const destinations = await loadDestinations();
    const fx = await loadFxRates();
    const routeIds = deployment.routeIds.filter((id) => destinations.some((d) => d.id === id));
    return NextResponse.json(
      { network: deployment.network, settings: deployment.settings, destinations, routeIds, fx },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    // The detail stays in the server log; the browser gets a plain sentence.
    console.error("config:", error);
    return NextResponse.json(
      { error: "Estela is not configured on this server yet." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
