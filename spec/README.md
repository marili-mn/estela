# Protocol specification

This folder holds the **specification** of estela: what the protocol
does and why it is safe, written as plain text (Markdown) for people to read.
Nothing in it is executed or built.

Use it to design a change before writing validators, and to review changes
against: if the code and the spec disagree, one of them is wrong.

## Conventions

- One document per protocol or feature (e.g. `giftcard.md`). Add new ones next
  to it and list them below.
- Each document describes **actors**, **assets**, **validators** (parameters,
  datum, redeemer, and the rules they enforce), **transactions** (inputs,
  outputs, mint), and the **invariants** the protocol must keep.
- Keep the spec in step with the code: a pull request that changes a validator
  updates its spec in the same change.
- Formal, machine-checked specifications belong to the formal-methods
  component, not here. This folder is the human-readable source of intent.

## Documents

- [`estela.md`](estela.md): the Estela protocol (vault, Estela Pass, rules in Settings, Fuel).
- [`threat-model.md`](threat-model.md): threats and the tests that cover them.
- [`architecture.md`](architecture.md): components, decisions (ADRs) and design tokens.
- [`giftcard.md`](giftcard.md): the gift-card example shipped with the generated
  project. Kept as reference until Estela replaces it.
