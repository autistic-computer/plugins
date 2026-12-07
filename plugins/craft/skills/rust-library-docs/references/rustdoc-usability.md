# What rustdoc shows

## Modules

The public module tree is for the reader of docs.rs. It does not have to match
the files.

1. A small crate has no public modules. The code is split over private `mod`
   files and everything public is re-exported from `src/lib.rs`, so the whole
   API is on one page.
2. A large API keeps related types at the root under a shared prefix (`Expr`,
   `ExprArray` ... `ExprYield`, `Item`, `ItemConst` ... `ItemUse`) instead of
   `crate::expr::Array`. The index is alphabetical, so the prefix groups them.
   Public modules are for separate subsystems whose names would collide with
   the root or flood it (`parse`, `token`, `visit`).
3. Secondary traits, marker types and iterator structs go in a module of
   their own, whose docs open by saying so:
   ```rust
   //! Less used details of `Foo` and `Bar`.
   //!
   //! The types themselves are exposed at the crate root.
   ```
4. A module that has public items only with a feature is public only with
   that feature, and stays private otherwise so the root re-exports keep
   working:
   ```rust
   #[cfg(feature = "std")]
   #[cfg_attr(docsrs, doc(cfg(feature = "std")))]
   pub mod ser;
   #[cfg(not(feature = "std"))]
   mod ser;
   ```

## Re-exports

- `#[doc(inline)]` on a root re-export of a main item from a public module or
  from a dependency. The item is then listed under Structs, Traits or
  Functions with its summary, and there is no "Re-exports" section. A
  re-export from a private module is inlined without the attribute.
- `#[doc(no_inline)]` on an alias kept for compatibility
  (`pub use my_macro as legacy_macro;`), on a pointer from a detail module
  back to a root type, and on a re-export from std
  (`pub use std::error::Error as StdError;`).

## Features

- Which label an item gets is decided as described in
  [cargo-and-docsrs.md](./cargo-and-docsrs.md#doc_cfg-and-auto_cfg).
- Add a sentence about a feature only where the label is not the whole story:
  a type available under feature A or B whose methods mostly need B, or a
  feature that changes behavior.
- List the crate's features as a short bulleted list
  (`- **derive** *(enabled by default)*: ...`) or a `# No-std support` section
  with a `Cargo.toml` block. No feature tables.

## Hiding what is not API

### Macro support code

What a macro's expansion calls lives in one module, with `#[doc(hidden)]` on
the module and on every item in it:

```rust
#[doc(hidden)]
pub mod __private {
    #[doc(hidden)]
    pub use crate::private::*;
}
```

Putting the patch version in the name (`__private21`) stops anyone outside
from relying on it, since the name changes with every release. It costs a
build script that writes the module with `CARGO_PKG_VERSION_PATCH` in its
name, and a macro crate that is pinned to the same version.

### Sealed traits

1. The supertrait is `Sealed`, in a private module
   (`mod private { pub trait Sealed {} }`), with no methods and no supertraits.
2. The second paragraph of the public trait's docs says it is sealed and
   cannot be implemented outside the crate.
3. Helper methods on the public trait that users should not call are
   `#[doc(hidden)]`.

### Tuple impls

A trait implemented by macro for tuples of every length up to N shows N impls.
With `rustdoc_internals` on (see
[cargo-and-docsrs.md](./cargo-and-docsrs.md#rustdoc_internals)), mark the
impls for lengths 2 to N `#[cfg_attr(docsrs, doc(hidden))]` and the one-tuple
impl like this:

```rust
#[cfg_attr(docsrs, doc(fake_variadic))]
#[cfg_attr(
    docsrs,
    doc = "This trait is implemented for tuples up to 16 items long."
)]
impl<T> MyTrait for (T,)
where
    T: MyTrait,
{
    // ...
}
```

rustdoc then shows a single `impl<T> MyTrait for (T₁, T₂, …, Tₙ)`.

### Signatures for docs only

- A `macro_rules!` with simple arms under `#[cfg(doc)]` and the real ones
  under `#[cfg(not(doc))]` (see
  [docstrings-and-doctests.md](./docstrings-and-doctests.md#docs-on-macros)).
- A function that has to return a named helper type can show
  `-> impl Iterator<Item = T>` on docs.rs: one copy of the function with each
  return type, under `#[cfg(docsrs)]` and `#[cfg(not(docsrs))]`. `docsrs` is
  set only when rustdoc documents this crate, never when rustc compiles it,
  so the same body has to fit both.
- `#[cfg_attr(not(doc), repr(transparent))]` keeps a layout the crate does not
  promise off the page.

### Method order

Several `impl<T: Bound> Foo<T>` blocks spread related methods over the page.
One `impl<T> Foo<T>` with `where` clauses on the methods keeps `unwrap_or`
next to `unwrap_or_default`.

## Formatting

- A `<br>` on its own line between the badges, the intro and each major
  heading.
- rustdoc's warning box, with blank lines inside so the Markdown renders:
  ```rust
  /// <div class="warning">
  ///
  /// Warning text with [`intra-doc links`] here.
  ///
  /// </div>
  ```
- `<details><summary>...</summary> ... </details>` for an IDE workaround or a
  long edge case most readers skip.
- Pick the lightest form that carries the content:
  - `console` blocks one after another for outputs (`{}`, `{:#}`, `{:?}`);
  - a bulleted list with `&ensp;⟶&ensp;` for "this attribute means that code";
  - a pipe table for a small matrix;
  - a raw HTML `<table>` only when a cell needs markup a pipe table cannot
    hold. Links inside it are relative (`struct.X.html`).
- A `text` block with `^` and `~` underlines to point at spans of tokens.
- `"--extend-css=path/to.css"` in `rustdoc-args` for a crate-wide change in
  how items render that nothing else can express. Generate the stylesheet.
- A crate that builds C or C++ skips that in `build.rs` when
  `DOCS_RS` is set. rustdoc does not link.

## When to add a guide site

rustdoc is enough for a large Rust library as long as what needs explaining
hangs on a module, type or trait. Full projects go in `examples/` and the docs
link to them on GitHub.

A separate guide (an mdBook) is for:

- a macro or attribute language with no Rust items to put the docs on;
- an API in another language as well, or several build systems;
- a model that takes chapters to explain, or several audiences.

With a guide, rustdoc does not repeat it:

1. `homepage` in `Cargo.toml` is the guide.
2. The crate docs point to it near the top.
3. Item docs link to the page and anchor that covers them.
4. The macro's compile errors for unsupported syntax carry the guide URL.
