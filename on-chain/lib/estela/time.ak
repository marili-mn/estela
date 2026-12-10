//// Validity-range helpers. Both bounds must be finite: an unbounded range would
//// let a transaction claim any time, so it fails closed.

use aiken/interval.{Finite}
use cardano/transaction.{ValidityRange}

/// Earliest time the transaction can be included at (the holder-unfavourable
/// bound when proving that enough time has passed).
pub fn lower(range: ValidityRange) -> Int {
  expect Finite(t) = range.lower_bound.bound_type
  t
}

/// Latest time the transaction can be included at.
pub fn upper(range: ValidityRange) -> Int {
  expect Finite(t) = range.upper_bound.bound_type
  t
}
