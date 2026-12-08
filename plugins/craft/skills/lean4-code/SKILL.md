---
name: lean4-code
description: "Use when editing .lean files, writing Lean 4 programs or proofs about them, debugging Lean 4 builds (type mismatch, sorry, failed to synthesize instance, axiom warnings, lake build errors, slow or memory-heavy elaboration), or writing Lean 4 metaprograms, DSLs, linters or FFI. Also trigger when the user asks for help with Lean 4, Lake or a lakefile. Do NOT trigger for Coq/Rocq, Agda, Isabelle, HOL4, Mizar, Idris, Megalodon, or other non-Lean theorem provers."
license: MIT
---

# Lean 4

Use this skill when you write or prove Lean 4 code: models of programs, state machines and parsers, theorems about them, and the build that checks them.

## Core Principles

**Build incrementally.** Lean's type checker is your test suite: if it compiles with no sorries and standard axioms only, the proof is sound.

**Respect scope.** Fill one sorry, its dependencies, a file, or everything, as the user asked. Ask if unclear.

**Preserve statements and signatures.** Theorem statements and type signatures are the file's contract. Do not change them unless the user asks; changing them can break callers or change what is proved. If a proof seems to need a statement change or a new axiom, stop and discuss first.

**Search the project before you prove.** A lemma you need often exists already in the project or in Lean core. Search with `rg` for the shape of the goal and for names of the definitions it mentions, and use `exact?` / `apply?` / `simp?` to find core lemmas.

## Quality Gate

A proof is complete when:
- `lake build` passes
- Zero sorries in the agreed scope
- Only standard axioms (`propext`, `Classical.choice`, `Quot.sound`)
- No statement changes without permission

Verification ladder: `lake env lean <path/to/File.lean>` file gate (run from the project root; it checks against built imports only, so after a change to an imported file rebuild that module first with `lake build <Module>`) → `lake build` project gate.

## File Handling

- Keep scratch experiments out of the repo: a temp file checked with `lake env lean`, never a scratch file in the repo root.
- Read source with the normal read and search tools (`rg`, line ranges). Do not write Python scripts just to read lines; keep scripts for real parsing or multi-file analysis.

## Type Class Patterns

`have` and `let` register a class-typed local for instance synthesis themselves; `haveI` / `letI` only differ by inlining the value. In a tactic proof of a proposition that inlining has no effect, so plain `have` is enough there. Keep `letI` for definitions where the instance value must stay visible. Before adding a local instance, check whether synthesis already succeeds.

`omit [Inst] in` removes an unused section instance from the declaration that follows it.

## Automation Tactics

Try in order (stop on first success):
`rfl` → `simp` → `decide` → `omega` → `exact?` → `apply?` → `grind`

`exact?` / `apply?` search the environment and can be slow. `grind` is powerful but may time out. See [grind-tactic](references/grind-tactic.md) for interactive use, annotations and simproc escalation, and [simp-reference](references/simp-reference.md) for choosing between `simp`, `simp only`, `dsimp` and simprocs.

## Common Fixes

See [compilation-errors](references/compilation-errors.md) for error-by-error guidance (type mismatch, unknown identifier, failed to synthesize, timeout, out of memory).

## Troubleshooting

- Fresh worktree or after `lake clean`: run one `lake build` before the first real check.
- Do not symlink another worktree's `.lake/build`; build in each worktree.
- Slow or memory-heavy elaboration: profile first ([profiling-workflows](references/profiling-workflows.md)), then see [performance-optimization](references/performance-optimization.md).

## References

**Errors:** [compilation-errors](references/compilation-errors.md) (read first for any build error)

**Tactics:** [tactics-reference](references/tactics-reference.md) (tactic lookup: grep `^### TacticName`), [tactic-patterns](references/tactic-patterns.md) (by goal shape), [grind-tactic](references/grind-tactic.md), [simp-reference](references/simp-reference.md) (simp normal forms, `@[simp]` hygiene, simprocs)

**Proofs:** [proof-templates](references/proof-templates.md) (induction, case analysis, well-founded recursion), [proof-refactoring](references/proof-refactoring.md) (splitting long proofs, extracting helpers), [proof-golfing](references/proof-golfing.md) and [proof-golfing-patterns](references/proof-golfing-patterns.md) (shorter, cheaper proofs after they compile)

**Build cost:** [performance-optimization](references/performance-optimization.md) (grep by symptom), [profiling-workflows](references/profiling-workflows.md)

**Metaprogramming:** [lean4-custom-syntax](references/lean4-custom-syntax.md) (notations, macros, elaborators, DSLs), [metaprogramming-patterns](references/metaprogramming-patterns.md) (MetaM / TacticM), [scaffold-dsl](references/scaffold-dsl.md) (DSL template), [linter-authoring](references/linter-authoring.md)

**Programs:** [json-patterns](references/json-patterns.md) (`json%` and `ToJson`), [ffi-interop](references/ffi-interop.md) (FFI, `@&`, init, symbol linkage), [compiler-internals](references/compiler-internals.md) (attributes, specialization, pipeline)
