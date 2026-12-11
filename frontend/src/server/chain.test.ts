import { afterEach, describe, expect, it, vi } from "vitest";

import { upstream } from "./chain";

const PROJECT = `preprod${"a1B2c3D4".repeat(4)}`;

function setEnv(values: Record<string, string>) {
  for (const name of ["DEMETER_API_KEY", "BLOCKFROST_PROJECT_ID", "INDEXER_URL", "CARDANO_NETWORK"]) {
    vi.stubEnv(name, values[name] ?? "");
  }
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("upstream", () => {
  it("uses a Demeter key in the host name", () => {
    setEnv({ DEMETER_API_KEY: "test-demeter-key", CARDANO_NETWORK: "preprod" });
    expect(upstream()).toEqual({
      baseUrl: "https://test-demeter-key.cardano-preprod.blockfrost-m1.dmtr.host/api/v0",
      headers: {},
    });
  });

  it("uses a blockfrost.io project id as a header", () => {
    setEnv({ BLOCKFROST_PROJECT_ID: PROJECT, CARDANO_NETWORK: "preprod" });
    expect(upstream()).toEqual({
      baseUrl: "https://cardano-preprod.blockfrost.io/api/v0",
      headers: { project_id: PROJECT },
      projectId: PROJECT,
    });
  });

  it("falls back to a local indexer without a key", () => {
    setEnv({ INDEXER_URL: "http://localhost:8080/api/v1/", CARDANO_NETWORK: "preprod" });
    expect(upstream()).toEqual({ baseUrl: "http://localhost:8080/api/v1", headers: {} });
  });

  it("refuses a project id for another network instead of calling it", () => {
    setEnv({ BLOCKFROST_PROJECT_ID: PROJECT, CARDANO_NETWORK: "mainnet" });
    expect(() => upstream()).toThrow(/belongs to preprod/);
  });

  it("says which keys to set when none is", () => {
    setEnv({ CARDANO_NETWORK: "preprod" });
    expect(() => upstream()).toThrow(/DEMETER_API_KEY or BLOCKFROST_PROJECT_ID/);
  });
});
