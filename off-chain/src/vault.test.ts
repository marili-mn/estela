import { describe, expect, it } from "vitest";

import {
  newRecoveryWords,
  normalizeWords,
  openVault,
  parseSealedVault,
  passwordProblem,
  sealWords,
  unknownWords,
  VAULT_ITERATIONS,
  validRecoveryWords,
  VaultError,
} from "./vault.js";

// Fewer iterations than the real vault, so the suite stays fast; the default is checked apart.
const FAST = 100_000;
const ADDRESS = `addr_test1${"q".repeat(98)}`;
const PASSWORD = "correct horse battery";

describe("recovery words", () => {
  it("makes 24 valid words, different every time", () => {
    const a = newRecoveryWords();
    expect(a).toHaveLength(24);
    expect(validRecoveryWords(a)).toBe(true);
    expect(newRecoveryWords()).not.toEqual(a);
  });

  it("refuses a phrase with a broken checksum or the wrong length", () => {
    const words = newRecoveryWords();
    const swapped = [...words.slice(0, 23), words[23] === "abandon" ? "zoo" : "abandon"];
    expect(validRecoveryWords(swapped)).toBe(false);
    expect(validRecoveryWords(words.slice(0, 12))).toBe(false);
    expect(validRecoveryWords([...words.slice(0, 23), "notaword"])).toBe(false);
  });

  it("reads words as people paste them", () => {
    expect(normalizeWords("  Abandon\n\tABILITY  able ")).toEqual(["abandon", "ability", "able"]);
    // Numbered, with punctuation, a non-breaking space and an accent added by autocorrect.
    expect(normalizeWords("1. inform, 2) Output;\u00a03 - b\u00e9ef\n4.ball")).toEqual(["inform", "output", "beef", "ball"]);
  });

  it("reads back a numbered copy of the words as the same phrase", () => {
    const words = newRecoveryWords();
    const numbered = words.map((w, i) => `${i + 1}. ${w.toUpperCase()}`).join("\n");
    expect(normalizeWords(numbered)).toEqual(words);
    expect(validRecoveryWords(normalizeWords(numbered))).toBe(true);
  });

  it("points at a word that is not on the list", () => {
    const words = newRecoveryWords();
    const typo = [...words];
    typo[6] = "abandn";
    expect(unknownWords(typo)).toEqual([{ position: 7, word: "abandn" }]);
    expect(unknownWords(words)).toEqual([]);
  });
});

describe("passwordProblem", () => {
  it("asks for at least 10 characters", () => {
    expect(passwordProblem("short")).toBe("short");
    expect(passwordProblem("ten chars!")).toBeNull();
  });
});

describe("vault", () => {
  it("uses the OWASP iteration count by default", () => {
    expect(VAULT_ITERATIONS).toBeGreaterThanOrEqual(600_000);
  });

  it("gives the words back with the right password", async () => {
    const words = newRecoveryWords();
    const vault = await sealWords(words, PASSWORD, ADDRESS, FAST);
    expect(await openVault(vault, PASSWORD)).toEqual(words);
  });

  it("never stores the words or the password in clear", async () => {
    const words = newRecoveryWords();
    const vault = await sealWords(words, PASSWORD, ADDRESS, FAST);
    const text = JSON.stringify(vault);
    // Single words are not checked: the BIP-39 list holds words such as "address" and
    // "salt", which are also this format's field names.
    expect(text).not.toContain(words.join(" "));
    expect(text).not.toContain(words.slice(0, 3).join(" "));
    expect(text).not.toContain(PASSWORD);
    const sealed = new TextDecoder("utf-8", { fatal: false }).decode(Uint8Array.from(atob(vault.data), (c) => c.charCodeAt(0)));
    expect(sealed).not.toContain(words.slice(0, 2).join(" "));
  });

  it("refuses a wrong password", async () => {
    const vault = await sealWords(newRecoveryWords(), PASSWORD, ADDRESS, FAST);
    await expect(openVault(vault, "correct horse battery!")).rejects.toEqual(new VaultError("password"));
  });

  it("refuses a vault whose encrypted data was changed", async () => {
    const vault = await sealWords(newRecoveryWords(), PASSWORD, ADDRESS, FAST);
    const bytes = Uint8Array.from(atob(vault.data), (c) => c.charCodeAt(0));
    bytes[0] = bytes[0]! ^ 1;
    const changed = { ...vault, data: btoa(String.fromCharCode(...bytes)) };
    await expect(openVault(changed, PASSWORD)).rejects.toBeInstanceOf(VaultError);
  });

  it("uses a new salt and IV each time", async () => {
    const words = newRecoveryWords();
    const a = await sealWords(words, PASSWORD, ADDRESS, FAST);
    const b = await sealWords(words, PASSWORD, ADDRESS, FAST);
    expect(a.salt).not.toBe(b.salt);
    expect(a.iv).not.toBe(b.iv);
    expect(a.data).not.toBe(b.data);
  });

  it("refuses to seal a short password or invalid words", async () => {
    await expect(sealWords(newRecoveryWords(), "short", ADDRESS, FAST)).rejects.toEqual(new VaultError("password"));
    await expect(sealWords(["abandon"], PASSWORD, ADDRESS, FAST)).rejects.toEqual(new VaultError("words"));
  });

  it("reads back only a well-formed stored vault", async () => {
    const vault = await sealWords(newRecoveryWords(), PASSWORD, ADDRESS, FAST);
    expect(parseSealedVault(JSON.parse(JSON.stringify(vault)))).toEqual(vault);
    expect(parseSealedVault({ ...vault, iterations: 10 })).toBeNull();
    expect(parseSealedVault({ ...vault, address: "not an address" })).toBeNull();
    expect(parseSealedVault("garbage")).toBeNull();
  });
});
