import { BPS_DENOMINATOR } from "./money.js";
import { eligibleAt, passEligibility } from "./pass.js";
import type { Deposit, Route } from "./types.js";

// Readiness of a holder for a route: what the "Route" screen shows. Derived entirely
// from the holder's deposits and the route rule.

export type Waypoint =
  | { kind: "save"; missing: bigint }
  | { kind: "season"; at: bigint }
  | { kind: "pass" };

export type Readiness = {
  stage: "empty" | "saving" | "seasoning" | "cleared";
  /** Money in still-locked deposits for the route. */
  saved: bigint;
  /** Money that already counts for a Pass. */
  seasoned: bigint;
  required: bigint;
  /** 0..10000. Half from having saved enough, half from it having aged enough. */
  progressBps: number;
  /** When the Pass can be issued (POSIX ms), null if the current deposits cannot get there. */
  clearedAt: bigint | null;
  waypoints: Waypoint[];
};

const min = (a: bigint, b: bigint) => (a < b ? a : b);

export function readiness(
  deposits: readonly Deposit[],
  route: Route,
  owner: string,
  now: bigint,
): Readiness {
  const locked = deposits.filter(
    (d) => d.owner === owner && d.routeId === route.id && d.lockEnd > now,
  );
  const saved = locked.reduce((sum, d) => sum + d.amount, 0n);
  const { amount: seasoned } = passEligibility(locked, route, owner, now, now);
  const clearedAt = eligibleAt(locked, route, owner, now);
  const required = route.minAmount;

  const savedPart = required === 0n ? BPS_DENOMINATOR : (min(saved, required) * BPS_DENOMINATOR) / required;
  const seasonedPart =
    required === 0n ? BPS_DENOMINATOR : (min(seasoned, required) * BPS_DENOMINATOR) / required;
  const progressBps = Number((savedPart + seasonedPart) / 2n);

  let stage: Readiness["stage"];
  if (saved === 0n) stage = "empty";
  else if (seasoned >= required) stage = "cleared";
  else if (saved >= required) stage = "seasoning";
  else stage = "saving";

  const waypoints: Waypoint[] = [];
  if (saved < required) waypoints.push({ kind: "save", missing: required - saved });
  if (stage !== "cleared" && clearedAt !== null) waypoints.push({ kind: "season", at: clearedAt });
  waypoints.push({ kind: "pass" });

  return { stage, saved, seasoned, required, progressBps, clearedAt, waypoints };
}
