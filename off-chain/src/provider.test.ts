import { describe, expect, it } from "vitest";

import { hostedProvider, ProviderConfigError } from "./provider.js";

const DEMETER = "test-demeter-key";
const PROJECT = `preprod${"a1B2c3D4".repeat(4)}`;

describe("hostedProvider", () => {
  it("returns null when no key is set", () => {
    expect(hostedProvider("preprod", {})).toBeNull();
    expect(hostedProvider("preprod", { demeterApiKey: "  ", blockfrostProjectId: "" })).toBeNull();
  });

  it("puts a Demeter key in the host name", () => {
    const provider = hostedProvider("preprod", { demeterApiKey: DEMETER });
    expect(provider).toEqual({
      kind: "demeter",
      baseUrl: `https://${DEMETER}.cardano-preprod.blockfrost-m1.dmtr.host/api/v0`,
      headers: {},
    });
  });

  it("sends a blockfrost.io project id as the project_id header", () => {
    const provider = hostedProvider("preprod", { blockfrostProjectId: PROJECT });
    expect(provider).toEqual({
      kind: "blockfrost",
      baseUrl: "https://cardano-preprod.blockfrost.io/api/v0",
      headers: { project_id: PROJECT },
      projectId: PROJECT,
    });
    // The key never ends up in the URL, where logs and errors could show it.
    expect(provider?.baseUrl).not.toContain(PROJECT);
  });

  it("prefers Demeter when both keys are set", () => {
    const provider = hostedProvider("preprod", { demeterApiKey: DEMETER, blockfrostProjectId: PROJECT });
    expect(provider?.kind).toBe("demeter");
  });

  it("refuses a project id from another network", () => {
    const mainnetId = `mainnet${"a1B2c3D4".repeat(4)}`;
    expect(() => hostedProvider("preprod", { blockfrostProjectId: mainnetId })).toThrow(
      /belongs to mainnet, but CARDANO_NETWORK is preprod/,
    );
  });

  it.each([
    ["too short", "preprod123"],
    ["unknown network", `testnet${"a1B2c3D4".repeat(4)}`],
    ["URL injection", `preprod${"a".repeat(31)}/`],
    ["header injection", `preprod${"a".repeat(30)}\r\nx`],
  ])("refuses a malformed project id (%s) without echoing it", (_, value) => {
    let error: unknown;
    try {
      hostedProvider("preprod", { blockfrostProjectId: value });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(ProviderConfigError);
    expect((error as Error).message).not.toContain(value);
  });

  it.each([
    ["a dot that would change the host", "abc.evil.example"],
    ["a slash", "abcdefgh/../x"],
    ["too long", "a".repeat(81)],
  ])("refuses a malformed Demeter key (%s)", (_, value) => {
    expect(() => hostedProvider("preprod", { demeterApiKey: value })).toThrow(ProviderConfigError);
  });
});
