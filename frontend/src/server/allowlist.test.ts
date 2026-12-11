import { describe, expect, it } from "vitest";

import { cleanQuery, decide, RateLimiter } from "./allowlist.js";

const none = new URLSearchParams();
const addr = "addr_test1qz2h60uqaj53h3wl6ru25fs9ec74lclzy0rs9k5fl0duh4rqjx0czl76x34rksq0yy5tgye5d3f6s9kn6tklwr922m9sa28jp3";
const unit = "ab".repeat(30);

describe("provider proxy allowlist", () => {
  it("lets through the read endpoints the wallet library needs", () => {
    for (const path of [
      ["blocks", "latest"],
      ["genesis"],
      ["epochs", "latest", "parameters"],
      ["addresses", addr, "utxos"],
      ["addresses", addr, "utxos", unit],
      ["addresses", addr, "transactions"],
      ["txs", "cd".repeat(32)],
      ["txs", "cd".repeat(32), "utxos"],
      ["assets", unit],
      ["scripts", "ef".repeat(28), "cbor"],
    ]) {
      expect(decide("GET", path, none).ok, path.join("/")).toBe(true);
    }
  });

  it("lets through transaction submit, and only by POST", () => {
    expect(decide("POST", ["tx", "submit"], none).ok).toBe(true);
    expect(decide("GET", ["tx", "submit"], none).ok).toBe(false);
  });

  it("refuses everything else", () => {
    for (const [method, path] of [
      ["GET", ["accounts", "stake_test1abc"]],
      ["GET", ["metrics"]],
      ["DELETE", ["blocks", "latest"]],
      ["PUT", ["tx", "submit"]],
      ["POST", ["blocks", "latest"]],
      ["GET", ["addresses", "not-an-address", "utxos"]],
    ] as const) {
      expect(decide(method, path, none).ok, `${method} ${path.join("/")}`).toBe(false);
    }
  });

  it("refuses path tricks", () => {
    for (const path of [["blocks", "..", "latest"], ["", "genesis"], ["blocks", "latest?x=1"], ["blocks%2Flatest"], ["blocks", "latest", "x", "y", "z", "w", "v"]]) {
      expect(decide("GET", path, none).ok, path.join("/")).toBe(false);
    }
  });

  it("forwards only plain paging parameters", () => {
    expect(cleanQuery(new URLSearchParams("page=2&count=50&order=desc&secret=1&project_id=abc"))).toBe(
      "?page=2&count=50&order=desc",
    );
    expect(cleanQuery(new URLSearchParams("page=../x&order=sideways"))).toBe("");
    expect(cleanQuery(none)).toBe("");
  });
});

describe("rate limiter", () => {
  it("allows up to the limit per window, then refuses", () => {
    const limiter = new RateLimiter(3, 1_000);
    expect([1, 2, 3, 4].map(() => limiter.allow("ip", 0))).toEqual([true, true, true, false]);
  });

  it("counts clients separately and resets after the window", () => {
    const limiter = new RateLimiter(1, 1_000);
    expect(limiter.allow("a", 0)).toBe(true);
    expect(limiter.allow("b", 0)).toBe(true);
    expect(limiter.allow("a", 10)).toBe(false);
    expect(limiter.allow("a", 1_001)).toBe(true);
  });
});
