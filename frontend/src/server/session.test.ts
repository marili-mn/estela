import { describe, expect, it } from "vitest";

import { readSession, seal, unseal } from "./session";

const later = () => Math.floor(Date.now() / 1000) + 60;
const addr = `addr_test1${"q".repeat(98)}`;

describe("sealed tokens", () => {
  it("round-trips a token of the same kind", () => {
    const token = seal("session", { addr, exp: later() });
    expect(readSession(token)?.addr).toBe(addr);
  });

  it("never accepts a challenge (which anyone can get) as a session", () => {
    const challenge = seal("challenge", { nonce: "00", issuedAt: "now", host: "x", exp: later() });
    expect(unseal("session", challenge)).toBeNull();
    expect(readSession(challenge)).toBeNull();
  });

  it("rejects a session without a valid address", () => {
    expect(readSession(seal("session", { exp: later() }))).toBeNull();
    expect(readSession(seal("session", { addr: "not-an-address", exp: later() }))).toBeNull();
  });

  it("rejects a tampered or expired token", () => {
    const token = seal("session", { addr, exp: later() });
    const [body, tag] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ addr: `addr_test1${"z".repeat(98)}`, exp: later(), typ: "session" })).toString("base64url");
    expect(readSession(`${forged}.${tag}`)).toBeNull();
    expect(readSession(`${body}.${tag}x`)).toBeNull();
    expect(readSession(seal("session", { addr, exp: Math.floor(Date.now() / 1000) - 1 }))).toBeNull();
  });
});
