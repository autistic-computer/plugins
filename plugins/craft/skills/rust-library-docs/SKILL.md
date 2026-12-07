---
name: rust-library-docs
description: >-
  How to document a published Rust library: the README, the crate docs in
  src/lib.rs, item docs, doctests, Cargo.toml and docs.rs settings, and the CI
  job that checks the docs.rs build. Use when writing or auditing any of these
  for a crate that ships on crates.io.
---

# Rust library docs

For a crate with users outside its repo. Where a repo's AGENTS.md fixes
something this skill also covers, such as the README header, AGENTS.md wins
and the rest of this skill still applies.

A crate has two front pages. `README.md` is what GitHub and crates.io show to
someone deciding whether to use it. The `//!` docs in `src/lib.rs` are what
docs.rs shows to someone already using it, and they run as tests.

## Rules

1. Write the README and the crate docs by hand, as two texts. No
   `#![doc = include_str!("../README.md")]` and no README generator. One shared
   file cannot hide doctest setup (GitHub prints `# ` lines as written), cannot
   use intra-doc links, and puts badges and the license on docs.rs.
2. Every Rust example in public docs compiles under `cargo test --doc`. No
   `ignore`. Hidden lines carry the setup, so the reader sees only what the
   example is about.
3. The rustdoc front page lists what a user needs and nothing else: the main
   types at the crate root, internal modules private, macro support code
   hidden.
4. CI builds the docs the way docs.rs does, on nightly, with warnings as
   errors. No `#![deny(rustdoc::...)]` in the source.
5. Prose wraps at 80 columns, counting the `//! ` or `/// ` prefix. Links are
   reference-style, defined right under the paragraph that uses them.

## Steps

### 1. Cargo.toml

Every published crate, workspace members included:

```toml
[package.metadata.docs.rs]
targets = ["x86_64-unknown-linux-gnu"]
rustdoc-args = [
    "--generate-link-to-definition",
    "--generate-macro-expansion",
    "--extern-html-root-url=core=https://doc.rust-lang.org",
    "--extern-html-root-url=alloc=https://doc.rust-lang.org",
    "--extern-html-root-url=std=https://doc.rust-lang.org",
]
```

- Add `"--extern-html-root-url=proc_macro=https://doc.rust-lang.org"` when the
  public API names `proc_macro` types.
- Leave out `-Zunstable-options` and `--cfg=docsrs`. docs.rs and
  `cargo docs-rs` add both.
- docs.rs documents the default features unless told otherwise. Set
  `all-features = true` only when every feature adds API and none changes what
  is already there. Otherwise list the ones that add API in `features = [...]`.
- `[package]` keys are `name`, `version`, then alphabetical. The MSRV goes in
  `rust-version`, not in the README. `homepage` is only for a separate guide
  site.

What each line does, and the other keys:
[cargo-and-docsrs.md](./references/cargo-and-docsrs.md).

### 2. Crate attributes

Right under the crate docs in `src/lib.rs`:

```rust
#![doc(html_root_url = "https://docs.rs/<crate>/<version>")]
```

The version is the exact release and changes with every bump.

A crate with feature-gated public API also gets:

```rust
#![cfg_attr(docsrs, feature(doc_cfg))]
```

With that alone, rustdoc labels each item with every `#[cfg]` it sits under.
That is right when the only cfgs are Cargo features. If `build.rs` sets cfgs
or the code uses `#[cfg(docsrs)]`, those names show up on docs.rs as well.
Then turn the automatic labels off and label the gated public items by hand:

```rust
#![cfg_attr(docsrs, feature(doc_cfg), doc(auto_cfg = false))]

#[cfg(feature = "std")]
#[cfg_attr(docsrs, doc(cfg(feature = "std")))]
pub mod ser;
```

### 3. README, then crate docs

The README has a title, four badges (repo, crates.io, docs.rs, CI), one or two
sentences on what the crate provides, the `[dependencies]` line, the main
examples and the license footer.

The crate docs start from the README text and change it:

- Drop the title, the CI badge, the license, the plain `[dependencies]` block,
  comparisons with other crates and roadmaps.
- `##` becomes `#`, so rustdoc lists the sections in the sidebar.
- A `rust` fence becomes a bare fence and gains hidden `# ` setup lines. Shell
  and output blocks get `sh`, `console` or `text` so rustdoc does not compile
  them.
- Links to docs.rs and std become intra-doc links. Repo-relative links become
  absolute GitHub URLs.
- Add what only a user of the API needs: compatibility notes, thread safety,
  platform limits, pointers to the items that hold the detail.

When a doctest fix changes code the reader sees, make the same change in the
README.

Templates and the full list of changes:
[readme-and-ci.md](./references/readme-and-ci.md).

### 4. What rustdoc shows

- A small crate has no public modules: private `mod` files, everything
  re-exported at the root.
- A large crate keeps its main types at the root under shared prefixes
  (`ExprArray`, `ExprCall`, ...) so the alphabetical index groups them. Public
  modules are for separate subsystems and for rarely used detail.
- `#[doc(inline)]` goes on a root re-export from a public module or another
  crate, so the item gets its own entry instead of a line under "Re-exports".
- Macro support code lives in `#[doc(hidden)] pub mod __private`, with
  `#[doc(hidden)]` on each item inside as well.
- Methods that belong together stay in one `impl` block, with `where` clauses
  on the methods, so rustdoc lists them side by side.

More: [rustdoc-usability.md](./references/rustdoc-usability.md).

### 5. Item docs and doctests

- Spend the words where readers land: the crate root, the main types, macros,
  anything with surprising behavior. Repetitive items get one line. Fields and
  variants that explain themselves get nothing.
- The first line is one sentence ending with a period. It is what the index
  tables show.
- Headings start at `#`. `# Example` is singular, and a short method drops the
  heading and shows the code right after the description. No `# Note` heading.
- An example that cannot compile as written is still a doctest: wrap the part
  that cannot compile in a hidden `stringify!`, stub what is missing in hidden
  lines, or mark it `compile_fail` and show the compiler's error after it.

Every pattern, with code:
[docstrings-and-doctests.md](./references/docstrings-and-doctests.md).

### 6. Check

The CI job:

```yaml
  doc:
    name: Documentation
    runs-on: ubuntu-latest
    timeout-minutes: 45
    env:
      RUSTDOCFLAGS: -Dwarnings
    steps:
      - uses: actions/checkout@v7
      - uses: dtolnay/rust-toolchain@nightly
      - uses: dtolnay/install@cargo-docs-rs
      - run: cargo docs-rs
```

Locally, before calling a docs change done:

```sh
cargo test --doc
RUSTDOCFLAGS=-Dwarnings cargo +nightly docs-rs
```

`cargo install cargo-docs-rs` provides the second command. It documents for
the first target in `[package.metadata.docs.rs]`. On any other host that
target has to be installed for nightly
(`rustup target add --toolchain nightly x86_64-unknown-linux-gnu`) and the
pages land under `target/<target>/doc` instead of `target/doc`.

Then open the crate's `index.html` and the main item pages. None of these
should be there: a `# ` line in an example, a "Re-exports" section, an
"Available on" note that names an internal cfg, a std link into `/nightly/`.
