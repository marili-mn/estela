#!/usr/bin/env bash
# Mutation check for the validators: break one rule at a time and make sure the test
# meant to guard it fails. A mutation that no test notices means the rule is untested.
# Restores every file afterwards. Exits non-zero if any mutation is missed.
set -u
cd "$(dirname "$0")/.."
status=0
# Always restore the validators, even on Ctrl-C or kill: keep pristine copies and put them back.
PRISTINE=$(mktemp -d)
cp validators/pass.ak validators/vault.ak "$PRISTINE"/
restore() { cp "$PRISTINE"/pass.ak "$PRISTINE"/vault.ak validators/; }
trap restore EXIT INT TERM HUP

run() { # file sed-expr label expected-test
  local f="$1" expr="$2" label="$3" expect="$4"
  sed -i "$expr" "$f"
  if cmp -s "$f" "$PRISTINE/$(basename $f)"; then echo "NOCHANGE  $label (sed did not match)"; status=1; return; fi
  out=$(aiken check 2>&1)
  failed=$(printf '%s\n' "$out" | node -e '
let s=require("fs").readFileSync(0,"utf8");const i=s.indexOf("\n{");
if(i<0){console.log("COMPILE-ERROR");process.exit(0)}
const j=JSON.parse(s.slice(i,s.lastIndexOf("}")+1));
const f=[];for(const m of j.modules)for(const t of m.tests)if(t.status!=="pass")f.push(t.title);
console.log(f.join(","))')
  cp "$PRISTINE/$(basename $f)" "$f"
  if printf '%s' "$failed" | grep -q "$expect"; then echo "CAUGHT    $label -> $failed"; else status=1; echo "MISSED    $label (expected $expect) got: [$failed]"; fi
}

P=validators/pass.ak
V=validators/vault.ak
run $P 's/^\(\s*\)!config.pause,/\1True,/' "pass: drop pause check" pass_when_paused_fails
run $P 's/^\(\s*\)list.has(self.extra_signatories, owner),/\1True,/' "pass: drop signature check" pass_unsigned_fails
run $P 's/amount >= route.min_amount,/True,/' "pass: drop min amount" pass_low_amount_fails
run $P 's/lower - deposit.lock_start >= route.seasoning_ms/True/' "pass: drop seasoning" pass_too_early_fails
run $P 's/deposit.lock_end >= upper/True/' "pass: drop still-locked check" pass_unlocked_deposit_fails
run $P 's/^\(\s*\)datum == expected,/\1True,/' "pass: drop datum equality" pass_tampered_datum_fails
run $P 's/^\(\s*\)list.any(self.inputs, fn(input) { input.output_reference == seed }),/\1True,/' "pass: drop seed input check" pass_without_seed_input_fails
run $P 's/list.length(minted) == 2,/True,/' "pass: drop mint count" pass_mints_extra_fails
run $P 's/deposit.owner == owner \&\& //' "pass: count foreign owners" pass_foreign_deposit_fails
run $P 's/ == 1 {$/ >= 0 {/' "pass: accept deposits without token" pass_fake_deposit_fails
run $V 's/datum.lock_start >= time.upper(self.validity_range),/True,/' "vault: allow backdating" deposit_backdated_fails
run $V 's/time.lower(self.validity_range) >= deposit.lock_end,/True,/' "vault: allow early withdraw" vault_withdraw_early_fails
run $V 's/^\(\s*\)list.has(self.extra_signatories, deposit.owner),/\1True,/' "vault: drop owner signature" vault_withdraw_by_stranger_fails
run $V 's/== -vault_inputs,/== -1,/' "vault: one burn for many inputs" vault_two_inputs_one_burn_fails
run $V 's/quantity_of(self.mint, hash, deposit_token) == -vault_inputs,/True,/' "vault: no burn on withdraw" vault_withdraw_keeps_token_fails
run $V 's/deposit.reference_script == None,/True,/' "vault: allow reference script" deposit_reference_script_fails
exit $status
