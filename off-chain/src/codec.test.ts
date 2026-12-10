import fc from "fast-check";
import { mConStr0, mConStr1, serializeData } from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import { getBundledValidators, hasBundledBlueprint } from "./blueprint.js";
import {
  decodeDepositDatum,
  decodePassDatum,
  encodeDepositDatum,
  encodePassDatum,
  encodeSettings,
  LABEL_REFERENCE,
  LABEL_USER,
  passNames,
} from "./codec.js";
import type { EstelaConfig, Route } from "./domain/types.js";
import { decodeSettingsDatum } from "./settings.js";

const hex = (bytes: number) => fc.uint8Array({ minLength: bytes, maxLength: bytes }).map((b) => Buffer.from(b).toString("hex"));

const route = fc.record({
  id: fc.stringMatching(/^[a-z]{2}-[a-z-]{3,20}$/),
  minAmount: fc.bigInt({ min: 0n, max: 10n ** 15n }),
  seasoningMs: fc.bigInt({ min: 0n, max: 10n ** 12n }),
  assetPolicy: hex(28),
  assetName: hex(4),
}) satisfies fc.Arbitrary<Route>;

const config = fc.record({
  paused: fc.boolean(),
  routes: fc.array(route, { maxLength: 4 }),
}) satisfies fc.Arbitrary<EstelaConfig>;

/** A Settings datum as the contracts-library stores it: current, next (None), next_apply (None). */
const settingsDatumCbor = (cfg: EstelaConfig) =>
  serializeData(mConStr0([encodeSettings(cfg), mConStr1([]), mConStr1([])]));

describe("Settings datum", () => {
  it("round-trips any config through CBOR", () => {
    fc.assert(
      fc.property(config, (cfg) => {
        const { state } = decodeSettingsDatum(settingsDatumCbor(cfg));
        expect(state.config).toEqual(cfg);
        expect(state.pending).toBeNull();
      }),
    );
  });

  it("rejects a value that is not an EstelaSettings record", () => {
    const wrong = serializeData(mConStr0([mConStr0([]), mConStr1([]), mConStr1([])]));
    expect(() => decodeSettingsDatum(wrong)).toThrow();
  });
});

describe("Deposit datum", () => {
  it("round-trips through CBOR", () => {
    fc.assert(
      fc.property(
        hex(28),
        fc.stringMatching(/^[a-z]{2}-[a-z-]{3,20}$/),
        fc.bigInt({ min: 0n, max: 10n ** 13n }),
        fc.bigInt({ min: 0n, max: 10n ** 13n }),
        (owner, routeId, lockStart, lockEnd) => {
          const datum = { owner, routeId, lockStart, lockEnd };
          expect(decodeDepositDatum(serializeData(encodeDepositDatum(datum)))).toEqual(datum);
        },
      ),
    );
  });
});

describe("Pass", () => {
  it("names both tokens after 28 bytes of the seed", () => {
    const names = passNames({ txHash: "ab".repeat(32), outputIndex: 7 });
    expect(names.id).toHaveLength(56);
    expect(names.id).toBe("ab".repeat(27) + "07");
    expect(names.reference).toBe(LABEL_REFERENCE + names.id);
    expect(names.user).toBe(LABEL_USER + names.id);
    // An asset name is at most 32 bytes.
    expect(names.reference.length / 2).toBeLessThanOrEqual(32);
  });

  it("gives different names to different seeds", () => {
    const a = passNames({ txHash: "ab".repeat(32), outputIndex: 0 });
    const b = passNames({ txHash: "ab".repeat(32), outputIndex: 1 });
    expect(a.id).not.toBe(b.id);
  });

  it("rejects an index that does not fit in a byte", () => {
    expect(() => passNames({ txHash: "ab".repeat(32), outputIndex: 256 })).toThrow();
  });

  it("round-trips the Pass datum through CBOR", () => {
    fc.assert(
      fc.property(
        hex(28),
        fc.stringMatching(/^[a-z]{2}-[a-z-]{3,20}$/),
        fc.bigInt({ min: 0n, max: 10n ** 15n }),
        fc.bigInt({ min: 0n, max: 10n ** 13n }),
        fc.bigInt({ min: 0n, max: 10n ** 13n }),
        (owner, routeId, amount, oldestStart, issuedAt) => {
          const facts = { owner, routeId, amount, oldestStart, issuedAt };
          expect(decodePassDatum(serializeData(encodePassDatum(facts)))).toEqual(facts);
        },
      ),
    );
  });
});

describe("Bundled blueprint", () => {
  it("contains the three validators", () => {
    expect(hasBundledBlueprint()).toBe(true);
    const validators = getBundledValidators();
    expect(validators.vault.length).toBeGreaterThan(100);
    expect(validators.pass.length).toBeGreaterThan(100);
    expect(validators.faucet.length).toBeGreaterThan(100);
    expect(new Set([validators.vault, validators.pass, validators.faucet]).size).toBe(3);
  });
});
