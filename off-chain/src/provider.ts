// Which hosted Blockfrost-compatible API to talk to, from the keys in the environment.
// Shared by the CLI (node.ts) and the web server (frontend/src/server/chain.ts), so both
// accept the same keys and reject the same mistakes. No Node-only code.
//
// Never log a returned `baseUrl` or `headers`: they carry the key.

export type HostedNetwork = "preview" | "preprod" | "mainnet";

export type HostedProvider =
  /** Demeter: the key is part of the host name. */
  | { kind: "demeter"; baseUrl: string; headers: Record<string, string> }
  /** blockfrost.io: the project id travels in a `project_id` header. */
  | { kind: "blockfrost"; baseUrl: string; headers: Record<string, string>; projectId: string };

export class ProviderConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderConfigError";
  }
}

const DEMETER_KEY = /^[A-Za-z0-9_-]{8,80}$/;
// A blockfrost.io project id names its network: "preprod" followed by 32 letters and digits.
const BLOCKFROST_PROJECT_ID = /^(mainnet|preprod|preview)([A-Za-z0-9]{32})$/;

/**
 * The hosted provider to use, or null when no key is set. A Demeter key wins when both are
 * set. Errors name the variable that is wrong, never its value.
 */
export function hostedProvider(
  network: HostedNetwork,
  keys: { demeterApiKey?: string; blockfrostProjectId?: string },
): HostedProvider | null {
  const demeter = (keys.demeterApiKey ?? "").trim();
  if (demeter !== "") {
    if (!DEMETER_KEY.test(demeter)) throw new ProviderConfigError("DEMETER_API_KEY has an unexpected format");
    return {
      kind: "demeter",
      baseUrl: `https://${demeter}.cardano-${network}.blockfrost-m1.dmtr.host/api/v0`,
      headers: {},
    };
  }

  const projectId = (keys.blockfrostProjectId ?? "").trim();
  if (projectId !== "") {
    const match = BLOCKFROST_PROJECT_ID.exec(projectId);
    if (match === null) throw new ProviderConfigError("BLOCKFROST_PROJECT_ID has an unexpected format");
    if (match[1] !== network) {
      throw new ProviderConfigError(
        `BLOCKFROST_PROJECT_ID belongs to ${match[1]}, but CARDANO_NETWORK is ${network}`,
      );
    }
    return {
      kind: "blockfrost",
      baseUrl: `https://cardano-${network}.blockfrost.io/api/v0`,
      headers: { project_id: projectId },
      projectId,
    };
  }

  return null;
}
