import type { ReactNode } from "react";

import { EstelaProvider } from "@/lib/estela-context";

// The wallet-connected screens (home and payment links) share one provider. The public
// verification page lives outside this group: it needs no wallet.
export default function AppLayout({ children }: { children: ReactNode }) {
  return <EstelaProvider>{children}</EstelaProvider>;
}
