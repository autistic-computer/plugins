# README, crate docs and CI

## Why two texts

- Crate-doc examples need hidden `# ` setup lines, sometimes dozens of them.
  GitHub and crates.io print those lines.
- The README needs language-tagged fences, full URLs, a live CI badge and the
  license. The crate docs need intra-doc links, doctest fences and headings
  that feed the sidebar.
- Some sections belong on one side only. Comparisons, roadmaps and the license
  are README material. Compatibility notes, thread safety and pointers to
  items are crate-doc material.

The crate-doc examples run as doctests and the README's copies do not. When a
doctest fix changes code the reader sees, change the README too.

## README

### Title and badges

A library's title is its name or a few words on what it is. Under it:

```markdown
Crate Title
===========

[<img alt="github" src="https://img.shields.io/badge/github-OWNER/REPO-8da0cb?style=for-the-badge&labelColor=555555&logo=github" height="20">](https://github.com/OWNER/REPO)
[<img alt="crates.io" src="https://img.shields.io/crates/v/CRATE.svg?style=for-the-badge&color=fc8d62&logo=rust" height="20">](https://crates.io/crates/CRATE)
[<img alt="docs.rs" src="https://img.shields.io/badge/docs.rs-CRATE-66c2a5?style=for-the-badge&labelColor=555555&logo=docs.rs" height="20">](https://docs.rs/CRATE)
[<img alt="build status" src="https://img.shields.io/github/actions/workflow/status/OWNER/REPO/ci.yml?branch=main&style=for-the-badge" height="20">](https://github.com/OWNER/REPO/actions?query=branch%3Amain)
```

In the two static badges (`github-OWNER/REPO`, `docs.rs-CRATE`) a hyphen in
the name is written `--` and an underscore `__`. The crates.io badge takes the
name as it is.

A CLI crate's title is the command, and it has no docs.rs badge.

### Pitch and install

- One or two sentences on what the crate provides.
- A `[dependencies]` block with the major version (`"1.0"`, `"2"`, `"0.3"`),
  or `[dev-dependencies]` for a test tool. A CLI gets `## Installation` with
  `cargo install <crate>`.
- A `<br>` on its own line between major sections.
- Examples that show the API. No toy examples.

### MSRV

No "requires rustc 1.XX+" line. `rust-version` in `Cargo.toml` says it and
crates.io shows it. Two exceptions: a requirement Cargo cannot express, such
as a C++ standard, and a repo whose crates have different MSRVs, where each
gets an `img.shields.io/crates/msrv/<crate>.svg` badge.

### Sections

What comes after the pitch depends on the crate:

- Library: an example, a tour of the details with short snippets, no-std
  support.
- Macro: a working example, what it expands to, what it supports, caveats.
- Test tool: what a run looks like, `[dev-dependencies]`, usage,
  troubleshooting.
- CLI: what the output looks like, installation, options.
- Crate with a guide site: the link to the guide, then one end-to-end example.

Charts and screenshots are linked by absolute URL and kept out of the tarball.

### License footer

For a crate under `MIT OR Apache-2.0`. README only, never in the crate docs:

```markdown
<br>

#### License

<sup>
Licensed under either of <a href="LICENSE-APACHE">Apache License, Version
2.0</a> or <a href="LICENSE-MIT">MIT license</a> at your option.
</sup>

<br>

<sub>
Unless you explicitly state otherwise, any contribution intentionally submitted
for inclusion in this crate by you, as defined in the Apache-2.0 license, shall
be dual licensed as above, without any additional terms or conditions.
</sub>
```

### A separate README for crates.io

When the README uses things crates.io renders badly (`<details>` blocks,
badges in the title, Playground buttons), add a `crates-io.md` without them
and set `readme = "crates-io.md"`.

## From README to crate docs

1. Drop the title, since rustdoc prints the crate name, and drop the CI badge.
   Keep the other three as small static badges, or none (see
   [the page description](./cargo-and-docsrs.md#the-first-paragraph-is-the-page-description)):
   ```rust
   //! [![github]](https://github.com/OWNER/REPO)&ensp;[![crates-io]](https://crates.io/crates/CRATE)&ensp;[![docs-rs]](https://docs.rs/CRATE)
   //!
   //! [github]: https://img.shields.io/badge/github-8da0cb?style=for-the-badge&labelColor=555555&logo=github
   //! [crates-io]: https://img.shields.io/badge/crates.io-fc8d62?style=for-the-badge&labelColor=555555&logo=rust
   //! [docs-rs]: https://img.shields.io/badge/docs.rs-66c2a5?style=for-the-badge&labelColor=555555&logo=docs.rs
   //!
   //! <br>
   ```
2. Re-wrap to 80 columns including the `//! ` prefix.
3. `##` becomes `#` and `###` becomes `##`, so the sections appear in the
   sidebar.
4. A `rust` fence becomes a bare fence, or `no_run`, `compile_fail`,
   `should_panic`. An untagged shell block gets `sh` and compiler output gets
   `text` or `console`, or rustdoc compiles them as Rust.
5. Add the hidden `# ` lines each example needs to pass `cargo test --doc`.
6. Links to docs.rs and `doc.rust-lang.org` become intra-doc links
   (``[`Error`]``, `mod@parse`, `std::backtrace#environment-variables`).
   Repo-relative paths become absolute `https://github.com/...` URLs. Inside a
   raw HTML table, link relatively (`struct.Foo.html`).
7. Drop the plain `[dependencies]` block. Keep a TOML block only where it
   shows a feature or `default-features = false`.
8. Drop what is README-only: the license, comparisons, roadmaps, "getting
   help", Playground buttons, sections about sibling crates.
9. Add what is docs-only: compatibility notes, thread safety, platform limits.
   If the crate is mostly one macro or one type, keep the crate docs short and
   put the syntax and examples on that item, with a link to it.

## CI

The job in SKILL.md runs `cargo docs-rs`, which documents the library with the
crate's `[package.metadata.docs.rs]` settings, `DOCS_RS=1` and `--cfg=docsrs`.

- Workspace: one `cargo docs-rs -p <crate>` step per published member.
- Plain `cargo test` runs the doctests. A test job that passes `--tests` skips
  them, so one job has to run without it or run `cargo test --doc`. Jobs that
  repeat the tests over a feature matrix can pass `--tests` so the doctests
  run once.
- `cargo miri test` runs the doctests too. Where that is slow, pull requests
  pass `--tests` and pushes and the schedule run everything.
- A daily `schedule:` run catches a nightly that breaks the docs build before
  release day does.
- A guide site is built and published by its own workflow.
