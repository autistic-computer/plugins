# Performance Optimization in Lean 4

Advanced patterns for preventing elaboration timeouts and type-checking performance issues.

**When to use this reference:**
- Hitting WHNF (Weak Head Normal Form) timeouts
- `isDefEq` timeouts during type-checking
- Elaboration taking 500k+ heartbeats even on simple goals
- Build times exploding on proofs involving polymorphic combinators

---

## Quick Reference

| Problem | Pattern | Expected Improvement |
|---------|---------|---------------------|
| `isDefEq` timeout on complex functions | Pattern 1: Pin type parameters | 5-10min → <30sec |
| Elaboration timeouts in polymorphic code | Pattern 1: `@[irreducible]` + explicit params | Build success vs timeout |
| Nested lemma applications timeout | Pattern 2: Break into focused helpers | Timeout → compiles |
| Theorem declaration itself times out | Pattern 3: Monomorphization | Timeout → 15s build |

### Common Fixes by Tactic Type

| Slow Tactic | Problem | Fix |
|-------------|---------|-----|
| `simp [*]` or `simp` | Broad simp set | `simp only [lemma1, lemma2]` |
| `exact?` / `apply?` | Searching all lemmas | Replace with explicit lemma |
| `ring` / `linarith` | Large expression | Break into smaller `have` blocks |
| `aesop` | Deep search | Provide explicit proof or narrow config |
| `decide` / `native_decide` | Large computation | Manual proof or cache result |

---

## Pattern 1: Irreducible Wrappers for Complex Functions

### Problem

When polymorphic goals contain complex function expressions, Lean's type checker tries to unfold them to solve polymorphic parameters (typeclass instances). This causes WHNF and `isDefEq` timeouts.

### Solution: Irreducible Wrapper Pattern

1. Wrap the expensive expression in an `@[irreducible] def` with its type parameters explicit. `@[irreducible]` prevents definitional unfolding but allows `rw` for manual expansion.
2. Prove the facts you need about the wrapper as ordinary lemmas. They are cheap to elaborate because the wrapper no longer unfolds.
3. Use the wrapper and its lemmas in the code that timed out.

---

## Supporting Techniques

### Technique 1: Always Pin Polymorphic Parameters

**Problem:** Type inference on polymorphic parameters triggers expensive searches. Pass them as named arguments (`(α := Nat)`) so inference has nothing to search for.

### Technique 2: Use `rw` Not `simp` for Irreducible Definitions

**Problem:** `simp` cannot unfold `@[irreducible]` definitions.

```lean
-- ❌ BAD: simp can't unfold @[irreducible]
have : blockAvg f X 0 n = blockAvgFrozen f X n := by
  simp [blockAvgFrozen]  -- Error: simp made no progress

-- ✅ GOOD: rw explicitly unfolds
have : blockAvg f X 0 n = blockAvgFrozen f X n := by
  rw [blockAvgFrozen]
```

**Why:** `rw` uses the defining equation directly; `simp` respects `@[irreducible]` attribute.

### Technique 3: Pre-prove Facts, Don't Recompute

**Problem:** Reproving the same fact triggers expensive elaboration each time. Prove it once as a lemma and reuse it.

**Benefit:** One slow elaboration → many fast reuses.

### Technique 4: Use Let-Bindings for Complex Terms

**Problem:** Lean re-elaborates complex function expressions multiple times. Bind the expression once with `let` and refer to the binding.

**Why:** `let` creates a single binding that's reused definitionally.

---

## Pattern 2: Break Nested Lemma Applications into Focused Helpers

### Problem

Nested applications of the same lemma in a single proof cause deterministic elaboration timeouts, even when each individual application is fast.

**Example that times out:**
```lean
-- ❌ TIMEOUT: Nested applications of geometric_lemma
have result : complex_property := by
  have h1 := geometric_lemma ...
  have h2 := geometric_lemma ...  -- Uses h1
  have h3 := geometric_lemma ...  -- Uses h2
  calc ...  -- Combines h1, h2, h3
    -- Deterministic timeout at 200k heartbeats!
```

**Root cause:** Unification/type-checking complexity compounds with nesting, even though each application is individually simple.

### Solution: One Lemma Application Per Helper

```lean
-- ✅ NO TIMEOUT: Break into focused helpers
have helper1 : intermediate_fact1 := by
  exact geometric_lemma ...  -- One application

have helper2 : intermediate_fact2 := by
  exact geometric_lemma ...  -- One application

have helper3 : intermediate_fact3 := by
  exact geometric_lemma ...  -- One application

have result : complex_property := by
  calc ...
    _ = ... := by rw [helper1]
    _ = ... := by rw [helper2, helper3]
```

**Key principles:**
1. **One complex lemma call per helper** - avoid nesting multiple applications
2. **Meaningful names** - `angle_DBH_eq_DBA`, not `h1`, `h2`, `h3`
3. **Final proof is simple rewrite chain** - just combine the helpers
4. **Each helper independently verifiable** - reduces unification complexity

### Why This Works

Breaking into smaller proofs:
- Reduces complexity of each unification problem
- Allows Lean to cache intermediate results
- Makes each step independently type-checkable
- Avoids compounding elaboration cost

### When to Apply

- Proof uses same complex lemma 3+ times
- "Deterministic timeout" during compilation
- Timeout disappears when you `sorry` intermediate steps

---

## Pattern 3: Monomorphization to Eliminate Instance Synthesis

### Problem

When theorem declarations with heavy type parameters timeout, the issue is often **instance synthesis at declaration time**, not the proof body. Generic types with many typeclass constraints cause Lean to synthesize instances for every combination of parameters.

### Solution: Specialize to Concrete Types

Define an alias for the concrete type, then state the theorem on that type instead of on the generic parameters.

### Key Benefits

**Instance synthesis:** Eliminated - concrete type has all instances pre-computed
**Compilation:** Theorem declaration instant, build completes in 15s
**Code reduction:** 25 parameters → 12 parameters (296 lines saved in proof body)

### When to Monomorphize

**✅ Monomorphize when:**
- Theorem declaration itself times out (instance synthesis problem)
- >15 type parameters with heavy typeclass constraints
- Proof >800 lines in deep context

**❌ Keep generic when:**
- Proof <500 lines and compiles quickly
- Genuinely polymorphic result (works for any field, any dimension)
- No instance synthesis issues

### Progressive Simplification Metrics

Track these to validate monomorphization success:

```lean
-- Before monomorphization:
-- Parameters: 25 (20 type classes + 5 concrete)
-- Compilation: Timeout (>1000s) or >400k heartbeats
-- Lines: 1146 with ~300 lines of parametric machinery
-- Sorries: 13 (scattered, poorly documented)

-- After monomorphization:
-- Parameters: 12 (all concrete points + hypotheses)
-- Compilation: 15 seconds
-- Lines: 850 (296 lines removed = -20%)
-- Sorries: 11 (categorized, documented with strategies)
```

### The Golden Rule

**Specialize first, prove it works, then consider generalization.** Don't pay the abstraction tax upfront when working with concrete objects.

---

## When to Use Pattern 1

Apply irreducible wrappers when you see:

1. **WHNF timeouts** in goals containing polymorphic combinators
2. **`isDefEq` timeouts** during type-checking of complex function expressions
3. **Repeated expensive computations**
4. **Elaboration heartbeat warnings** (>100k heartbeats) on seemingly simple goals
5. **Build timeouts** that disappear when you `sorry` specific proofs

**Common polymorphic culprits:**
- Complex dependent type combinators

---

## What NOT to Do

**❌ Don't mark helper lemmas as irreducible** - only the main wrapper:
```lean
-- ❌ WRONG
@[irreducible]
lemma blockAvgFrozen_measurable ... := ...

-- ✅ CORRECT
lemma blockAvgFrozen_measurable ... := ...  -- Normal lemma
```

**❌ Don't use `simp` on irreducible defs** - use `rw` instead:
```lean
-- ❌ WRONG
simp [blockAvgFrozen]  -- Makes no progress

-- ✅ CORRECT
rw [blockAvgFrozen]
```

**❌ Don't skip pinning type parameters** - always explicit

**❌ Don't put irreducible wrapper in a section with `variable`** - use explicit params

---

## Expected Results

When this pattern is applied correctly:

| Metric | Before | After |
|--------|--------|-------|
| **Elaboration heartbeats** | 500k+ (timeout) | <10k (fast) |
| **Build time** | 5-10min (timeout) | <30sec (success) |
| **Proof lines** | 28 lines inline | 8 lines (reusing lemmas) |
| **Maintainability** | Low (repeated logic) | High (reusable lemmas) |

---

## Analogy to Other Languages

This pattern is the Lean 4 equivalent of:
- **C++:** `extern template` (preventing unwanted template instantiation)
- **Haskell:** `NOINLINE` pragma (preventing unwanted inlining)
- **Rust:** `#[inline(never)]` (controlling inlining for compile times)

The goal is the same: **control compilation cost by preventing unwanted expansion**.

---

## Related Patterns

- **[compilation-errors.md](compilation-errors.md)** - Fixing timeout errors (Error 2)

---

## Advanced: When Irreducible Isn't Enough

If `@[irreducible]` still causes timeouts, consider:

1. **Split into smaller wrappers:** Multiple frozen pieces instead of one large one
2. **Use `abbrev` for simple aliases:** When you want transparency but controlled unfolding
3. **Provide explicit type annotations:** Help Lean avoid searches
4. **Reduce polymorphism:** Sometimes monomorphic wrappers are faster

**Example of splitting:**
```lean
-- Instead of one complex frozen function:
@[irreducible]
def complexFrozen := fun ω ↦ f (g (h (X ω)))

-- Split into parts:
@[irreducible] def frozenH (X : Ω → α) : Ω → β := fun ω ↦ h (X ω)
@[irreducible] def frozenG (Y : Ω → β) : Ω → γ := fun ω ↦ g (Y ω)
@[irreducible] def frozenF (Z : Ω → γ) : Ω → ℝ := fun ω ↦ f (Z ω)

-- Compose:
def complexFrozen := frozenF (frozenG (frozenH X))
```

---

## Debugging Elaboration Performance

### Trace-Based Debugging

Use Lean's built-in tracing:

**See elaboration heartbeats:**
```lean
set_option trace.profiler true in
theorem my_theorem := by
  -- Shows heartbeat count for each tactic
```

**Find expensive `isDefEq` checks:**
```lean
set_option trace.Meta.isDefEq true in
theorem my_theorem := by
  -- Shows all definitional equality checks
```

**Increase limit temporarily (debugging only):**
```lean
set_option maxHeartbeats 1000000 in  -- 10x normal
theorem my_theorem := by
  -- This is a WORKAROUND not a fix!
  -- Use irreducible wrappers instead
```

**Remember:** Increasing `maxHeartbeats` is a **band-aid**. The real fix is preventing unwanted unfolding with `@[irreducible]`.
