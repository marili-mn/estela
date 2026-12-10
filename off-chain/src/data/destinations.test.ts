import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { parseDestinations, withFixedAmount, withoutRequirement } from "./destinations.js";

const file = JSON.parse(readFileSync("../data/destinations.json", "utf8"));

const clone = () => structuredClone(file);

describe("data/destinations.json", () => {
  it("is valid and keeps every record's official source", () => {
    const destinations = parseDestinations(file);
    expect(destinations.length).toBeGreaterThanOrEqual(40);
    for (const d of destinations) {
      expect(d.sources.length).toBeGreaterThan(0);
      expect(d.sources.every((s) => s.url.startsWith("https://"))).toBe(true);
    }
  });

  it("covers the three demo routes", () => {
    const ids = parseDestinations(file).map((d) => d.id);
    expect(ids).toContain("au-work-holiday-462");
    expect(ids).toContain("gb-student");
    expect(ids).toContain("pt-digital-nomad");
  });

  it("never shows an amount for an unverified record", () => {
    const unverified = parseDestinations(file).filter((d) => d.unverified);
    expect(unverified.length).toBeGreaterThan(0);
    expect(unverified.every((d) => d.requirement.amount === null)).toBe(true);
  });

  it("knows where an Argentine needs no proof of funds", () => {
    expect(withoutRequirement(parseDestinations(file)).length).toBeGreaterThan(0);
    expect(withFixedAmount(parseDestinations(file)).length).toBeGreaterThan(0);
  });
});

describe("destinations schema rejects broken data", () => {
  it("rejects a record without a source", () => {
    const bad = clone();
    bad.destinations[0].sources = [];
    expect(() => parseDestinations(bad)).toThrow(/official source/);
  });

  it("rejects a source that is not https", () => {
    const bad = clone();
    bad.destinations[0].sources[0].url = "http://example.org/visa";
    expect(() => parseDestinations(bad)).toThrow(/https/);
  });

  it("rejects an amount without a currency", () => {
    const bad = clone();
    const d = bad.destinations.find((x: { requirement: { amount: number | null } }) => x.requirement.amount !== null);
    d.requirement.currency = null;
    expect(() => parseDestinations(bad)).toThrow(/currency/);
  });

  it("rejects a negative or zero amount", () => {
    const bad = clone();
    const d = bad.destinations.find((x: { requirement: { amount: number | null } }) => x.requirement.amount !== null);
    d.requirement.amount = -5;
    expect(() => parseDestinations(bad)).toThrow();
  });

  it("rejects an unverified record that shows an amount", () => {
    const bad = clone();
    const d = bad.destinations.find((x: { unverified: boolean }) => x.unverified);
    d.requirement.amount = 1000;
    d.requirement.currency = "EUR";
    expect(() => parseDestinations(bad)).toThrow(/unverified/);
  });

  it("rejects duplicated ids", () => {
    const bad = clone();
    bad.destinations[1].id = bad.destinations[0].id;
    expect(() => parseDestinations(bad)).toThrow();
  });

  it("rejects an unknown requirement type", () => {
    const bad = clone();
    bad.destinations[0].requirement.type = "free_money";
    expect(() => parseDestinations(bad)).toThrow();
  });

  it("rejects a file of another version or with no destinations", () => {
    expect(() => parseDestinations({ ...file, schemaVersion: 2 })).toThrow();
    expect(() => parseDestinations({ ...file, destinations: [] })).toThrow();
    expect(() => parseDestinations(null)).toThrow();
  });
});
