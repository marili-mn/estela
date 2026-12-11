import { averageMonthly, deriveScripts, incomeHistory, monthlyIncome, settingsRefFor } from "estela-off-chain";

import { type IncomeData, IncomeView } from "@/components/IncomeView";
import { networkName, serverProvider } from "@/server/chain";
import { loadDeployment } from "@/server/deployment";
import { guardedRead, TtlCache } from "@/server/public-read";

// Public income proof. The only input is the address in the URL; every payment is read from the
// chain on the server, so the page cannot be made to show income the chain does not have.

export const dynamic = "force-dynamic";
export const metadata = { title: "Income proof · Estela", robots: { index: false } };

const cache = new TtlCache<IncomeData>(60_000);

async function read(address: string): Promise<IncomeData> {
  const network = networkName();
  const pattern = network === "mainnet" ? /^addr1[a-z0-9]{50,120}$/ : /^addr_test1[a-z0-9]{50,120}$/;
  if (!pattern.test(address)) return { status: "invalid" };
  try {
    const deployment = await loadDeployment();
    const networkId = deployment.network === "mainnet" ? 1 : 0;
    const scripts = deriveScripts(settingsRefFor(deployment.settings, networkId), networkId);
    const provider = serverProvider();
    const [payments, block] = await Promise.all([
      incomeHistory(provider, scripts, address, 40),
      provider.get("blocks/latest") as Promise<{ time: number }>,
    ]);
    const months = monthlyIncome(payments, block.time * 1000, 3);
    return {
      status: "found",
      address,
      months: months.map((m) => ({ month: m.month, total: m.total.toString(), count: m.count })),
      average: averageMonthly(months).toString(),
      payments: payments.slice(0, 20).map((p) => ({ txHash: p.txHash, time: p.time, total: p.total.toString(), saved: p.saved.toString() })),
    };
  } catch (error) {
    // The detail stays in the server log: provider errors can carry the provider URL.
    console.error("income:", error instanceof Error ? error.name : "error");
    return { status: "unavailable" };
  }
}

export default async function IncomePage({ params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  const data = await guardedRead(cache, address, () => read(address), (d) => d.status !== "unavailable");
  return <IncomeView network={networkName()} data={data ?? { status: "unavailable" }} />;
}
