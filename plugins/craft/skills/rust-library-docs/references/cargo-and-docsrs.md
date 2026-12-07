# Cargo.toml, crate attributes and docs.rs

## `[package]`

`name` and `version` first, the rest in alphabetical order:

```toml
[package]
name = "mycrate"
version = "1.0.0"
authors = ["..."]
categories = ["rust-patterns", "no-std"]
description = "One line, shown in crates.io search results"
documentation = "https://docs.rs/mycrate"
edition = "2021"
keywords = ["keyword1", "keyword2"]
license = "MIT OR Apache-2.0"
repository = "https://github.com/OWNER/mycrate"
rust-version = "1.71"
```

- `documentation` is `https://docs.rs/<crate>`. A proc-macro helper crate that
  users never name points at its parent crate or leaves the key out.
- `homepage` is set only when there is a guide site apart from the repo and
  docs.rs.
- `readme` is left to auto-detection, unless crates.io gets its own file (see
  [readme-and-ci.md](./readme-and-ci.md#a-separate-readme-for-cratesio)).
- `exclude` keeps screenshots and benchmark charts out of the published
  tarball (`exclude = ["*.png"]`). The README and the crate docs link to them
  by absolute GitHub URL.

## `[package.metadata.docs.rs]`

What each line of the block in SKILL.md does:

- `targets = ["x86_64-unknown-linux-gnu"]`: docs.rs builds five targets when
  this is unset. One is enough unless the public API differs by platform.
- `--generate-link-to-definition`: names in the source view link to their
  definitions.
- `--generate-macro-expansion`: macro calls in the source view can be expanded
  in place.
- `--extern-html-root-url=std=https://doc.rust-lang.org` and the same for
  `core` and `alloc`: std links go to the stable std docs. docs.rs builds on
  nightly and would otherwise link into `/nightly/`.

docs.rs and `cargo docs-rs` put `-Zunstable-options --cfg=docsrs` in front of
these and `--extern-html-root-takes-precedence` after them.

### Features

1. Neither key set: docs.rs documents the default features. Right when the
   optional features add no public API.
2. `all-features = true`: when every feature only adds API, so that all of
   them together still describe the crate a user gets.
3. `features = [...]`: when some feature changes how an existing type behaves,
   or adds nothing public. List the ones that add API.

An API behind a custom `--cfg` instead of a feature needs the flag in both
`rustc-args` and `rustdoc-args`.

### Playground

`[package.metadata.playground]` with `features = [...]` turns on non-default
features in the Rust Playground. It only matters for a crate the Playground
carries.

## Crate attributes

After the crate docs in `src/lib.rs`:

```rust
#![doc(html_root_url = "https://docs.rs/mycrate/1.0.0")]
#![cfg_attr(docsrs, feature(doc_cfg), doc(auto_cfg = false))]
```

### `html_root_url`

When someone documents their own crate without its dependencies, links to this
crate's items go to this URL. It carries the exact released version and is
bumped with every release. Helper crates that users never name skip it.

### `doc_cfg` and `auto_cfg`

With `feature(doc_cfg)` on, nightly rustdoc labels every item with the
`#[cfg]` it sits under: "Available on crate feature `std` only". It does the
same for cfgs a user should never see. A probe that `build.rs` sets comes out
as "Available on non-`mycrate_no_core_error` only", and `#[cfg(docsrs)]` as
"Available on `docsrs` only".

- Only Cargo features in the crate's cfgs: `feature(doc_cfg)` alone is enough
  and nothing is labeled by hand.
- Build-script cfgs, `#[cfg(docsrs)]`, or cfg expressions that do not match
  the features a user picks (`any(feature = "full", feature = "derive")` on an
  item that should read "derive"): add `doc(auto_cfg = false)` and put
  `#[cfg_attr(docsrs, doc(cfg(feature = "...")))]` on each gated public item.

### `rustdoc_internals`

Needed for `doc(fake_variadic)` (see
[rustdoc-usability.md](./rustdoc-usability.md#tuple-impls)), and only under
`docsrs`:

```rust
#![cfg_attr(docsrs, feature(doc_cfg, rustdoc_internals))]
#![cfg_attr(docsrs, allow(internal_features))]
```

### Lints

- No `#![deny(rustdoc::...)]` in the source. A newer toolchain brings new
  lints, and the crate then fails to build for whoever works on it next. The
  CI doc job denies warnings instead.
- `#![deny(missing_docs)]` fits a crate where every public item has a contract
  to state. Leave it off where it would force a line onto fields and variants
  that explain themselves.
- Clippy's pedantic doc lints are allowed at the crate root where they get in
  the way of readable prose and short examples:
  ```rust
  #![allow(
      clippy::doc_markdown,
      clippy::missing_errors_doc,
      clippy::missing_panics_doc,
      clippy::needless_doctest_main,
  )]
  ```
  `clippy::test_attr_in_doctest` joins them in a crate whose docs show
  `#[test]` functions.

## The first paragraph is the page description

rustdoc builds `<meta name="description">` from the first paragraph of the
crate docs. A row of badges there turns into
`content="github crates-io docs-rs"`, which is what search results and link
previews then show. Where that matters, open with a sentence and leave the
badges out. docs.rs links the repo and crates.io from its own top bar.

## After a build

In the crate's `index.html`:

1. `<meta name="description">` says what the crate is.
2. std links go to `https://doc.rust-lang.org/...` without `/nightly/`.
3. Source pages have linked names and expandable macro calls.
4. No element with class `stab portability` names an internal cfg.
5. No "Re-exports" section and no `__private` module at the crate root.
