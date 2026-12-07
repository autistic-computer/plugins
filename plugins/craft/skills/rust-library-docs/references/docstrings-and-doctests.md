# Item docs and doctests

## First lines

rustdoc shows the first paragraph of an item's docs in the index tables, so
write it for someone scanning a table.

- One sentence, short enough for a table row, ending with a period even when
  it is a noun phrase (`/// A Rust expression.`). A first line that is only
  code has no period (`` /// `Result<T, Error>` ``).
- Keep one grammatical mood within a type, trait or file. Imperative
  (`Parse...`, `Return...`) suits free functions and macros. Third person
  (`Parses...`, `Returns...`) suits the methods of a type. `Returns true if...`
  suits `is_*`, and ``If the `Value` is an Object, returns...`` suits `as_*`.
- A variant or syntax type shows what it stands for:
  ``/// A closure expression: `|a, b| a + b`.``
- An item that is a twist on another says so: ``Same as `X`, but ...``
- A sealed trait says what it provides, then in a second paragraph that it is
  sealed and cannot be implemented outside the crate.

## Headings

- Headings in `//!` and `///` start at `#`. rustdoc lowers them to fit the
  page.
- `# Example`, singular. `# Examples` is for a section of several named
  examples.
- A short method has no heading: the code block follows the description.
- No `# Note` heading. A note is a sentence that starts `*Note:*`. A real
  hazard goes in `<div class="warning">`.
- Order for a fallible function: prose, `# Example`, `# Errors`. For a macro,
  the rules it follows (`# Syntax`, `# Hygiene`, `# Panics`) come before the
  example. A counterexample or "see also" comes after it.
- `# Panics` and `# Safety` appear when the contract is not obvious. Every
  public `unsafe fn` has `# Safety`.
- In long crate or macro docs, a `<br>` before each major heading spaces the
  page out.

## Doctests without `ignore`

A bare fence is a Rust doctest. `no_run` is for code that compiles but cannot
run in a test, `compile_fail` for code that must not compile, `should_panic`
for a documented panic. Everything that is not Rust gets `text`, `console`,
`toml` or `sh`.

When an example cannot compile the way the reader should see it, one of the
following keeps it a doctest.

### An ellipsis or an attribute that cannot compile

A hidden `stringify!` swallows it:

````rust
/// ```
/// # const IGNORE: &str = stringify! {
/// #[proc_macro_derive(MyMacro)]
/// # };
/// pub fn my_macro(input: TokenStream) -> TokenStream {
///     # const _: &str = stringify! {
///     ...
///     # };
///     # unimplemented!()
/// }
/// ```
````

Inside an enum, where a `const` is not allowed, the ellipsis hides in a
discriminant:

````rust
/// ```
/// #[derive(Error, Debug)]
/// enum MyError {
///     #[error("limit exceeded")]
///     LimitExceeded,
///     # #[error("...")]
///     # More = (stringify! {
///     ...
///     # }, 1).1,
/// }
/// ```
````

### An ellipsis among fields or variants

A hidden block comment:

````rust
/// ```
/// pub enum MyError {
///     # /*
///     ...
///     # */
///     Other(String),
/// }
/// ```
````

### An ellipsis among match arms

````rust
/// ```
/// match expr {
///     Expr::Array(e) => { /* ... */ }
#[cfg_attr(not(doctest), doc = "    ...")]
///     Expr::Yield(e) => { /* ... */ }
/// }
/// ```
````

rustdoc sets `cfg(doctest)` while it collects tests, so the line is on the
page and not in the test. The string holds the indentation as it should
render, without the space that follows `///`. In `//!` docs the attribute is
written `#![cfg_attr(...)]`.

### An example that needs nightly

````rust
/// ```
#[cfg_attr(not(my_nightly_cfg), doc = "# _ = stringify! {")]
/// #![feature(some_nightly_feature)]
/// // assertions
#[cfg_attr(not(my_nightly_cfg), doc = "# };")]
/// ```
````

`my_nightly_cfg` is a cfg the build script sets when the feature is available.
With it the doctest runs. Without it the body sits inside `stringify!` and
only has to tokenize.

### I/O

Return before it happens:

````rust
/// ```
/// fn main() -> mycrate::Result<()> {
///     # return Ok(());
///     let data = std::fs::read_to_string("config.json")?;
///     # let _ = data;
///     Ok(())
/// }
/// ```
````

Or, when the visible `main` returns `()`, close it early and put the body in a
function nobody calls:

````rust
/// ```
/// fn main() {
/// # }
/// # fn fake_main() {
///     let u = read_from_file("test.json").unwrap();
///     println!("{:#?}", u);
/// }
/// ```
````

A `#[test]` function can sit in a bare doctest, but it is parsed and then
dropped, so nothing in its body is checked. That is enough to show the shape
of a test and no more.

### A dependency the crate does not have

A hidden stub module stands in for it, in place of a dev-dependency that
exists only for the docs:

````rust
/// ```
/// # mod serde_json {
/// #     pub fn from_str<T>(_: &str) -> std::io::Result<T> { unimplemented!() }
/// # }
/// let cfg: Config = serde_json::from_str(&raw)?;
/// ```
````

A macro that reads a compile-time variable the doctest does not have, such as
`env!("CARGO_BIN_NAME")`, is shadowed by a hidden `# macro_rules! env { ... }`.

### `proc_macro` imports

`proc_macro` is not available in a doctest. The reader sees it and the test
compiles against `proc_macro2`:

````rust
/// ```
/// # #[cfg(any())]
/// extern crate proc_macro;
/// # extern crate proc_macro2;
/// # #[cfg(any())]
/// use proc_macro::TokenStream;
/// # use proc_macro2::TokenStream;
/// ```
````

### Two alternatives in one block

Hidden control flow lets both compile:

````rust
/// ```
/// # if true {
///     let x = parse_a(input)?;
/// # } else {
///     // or equivalently:
///     let x = input.call(parse_a)?;
/// # }
/// ```
````

For two alternative declarations, hidden lines close the first item and open
a second one (`# }`, `# trait Test2 {`).

### A macro expansion with metavariables

To show what a macro expands to, with `$var` and `$Type` left in, wrap the
shown code in a hidden `# macro_rules! doc_test { ($var:ident as $Type:ty) =>
{ ... } }` and call it from a hidden function.

### How a snippet ends

- A snippet that uses `?` ends with a hidden `# Ok::<(), Error>(())`, so no
  `fn main` has to show.
- A snippet that ends in an expression gets a hidden `# ;`, since the `main`
  rustdoc wraps around it returns `()`.
- Hidden `# assert_eq!(...);` lines after the visible code check what it
  claims.

### Code that must not compile

A `compile_fail` block is followed by a `text` or `console` block with the
compiler's real error. If a later Rust accepts the code, the test fails and
the docs get fixed.

## Links

- Reference-style throughout: ``[`Foo`]``, or `[label][ref]` with
  `[ref]: target`. No inline `[text](url)` in prose.
- The target is defined right under the paragraph or list that uses it, so a
  long doc block can be read and edited in one place.
- Disambiguators:
  - a module: `[parser module]: mod@crate::parse`
  - a function: ``[`parse`]: crate::parse()``
  - a macro: ``[`quote!`]: crate::quote!``
  - a section: `[Display formats]: Error#display-representations`
- A link to the docs.rs page of a crate that is not a dependency names a major
  version (`/3/`, `/1.0/`), never `/latest/`.
- Markdown cannot link inside a code span. HTML `<code>` can:
  - a link inside code (the backslash keeps the dots from becoming an
    ellipsis character):
    ```rust
    /// Equivalent to <code>return Err([my_err!($args\...)][my_err!])</code>.
    ```
  - a long signature that may wrap:
    ```rust
    /// <code style="display:inline;white-space:normal;">impl From&lt;Error&gt;
    /// for Box&lt;dyn std::error::Error + Send + Sync + &apos;static&gt;</code>.
    ```
  - a linked name followed by an unlinked turbofish, with no gap between:
    ```rust
    /// <a href="..."><code style="padding-right:0;">parse_str</code></a><code
    ///   style="padding-left:0;">::&lt;Ident&gt;</code>
    ```

## Prose

- Address the reader as "you", and use "we" for walking through an example
  ("Suppose we have..."). No passive voice where a person could be the
  subject, and no "I".
- Backticks go on code: syntax, calls, attributes, signatures. A name used as
  an ordinary noun in running prose (no_std, Cargo.toml, a Display impl) can
  go without, which is why `clippy::doc_markdown` is allowed.
- Outside backticks, escape what Markdown would eat: `#\[non_exhaustive\]`,
  `macro\_rules`.
- Show the wrong way next to the right way (`// incorrect`,
  `# Counterexample`), and say why an API is shaped the way it is when that is
  not obvious.
- How much to write:
  - at length: the crate root, the main macros and traits, anything subtle
    about parsing, ownership or errors;
  - one to five lines, no headings: single variants, simple accessors, trait
    impls that are not obvious;
  - nothing: fields that explain themselves, derived-looking trait impls
    (`Debug`, `Eq`, `Hash`) that behave as expected, and the one item of a
    one-item crate whose crate docs already cover it.

## Docs on macros

A public macro often has two bodies: the real one, built for speed, and a
simple one that shows the accepted forms. One wrapper puts the same docs on
both, and rustdoc sees only the simple one:

```rust
macro_rules! __my_macro {
    ($item:item) => {
        /// Summary line.
        /// ... the full docs and doctests ...
        $item
    };
}

#[cfg(doc)]
__my_macro![
    #[macro_export]
    macro_rules! my_macro {
        ($cond:expr) => { ... };
        ($cond:expr, $fmt:expr, $($arg:tt)*) => { ... };
    }
];

#[cfg(not(doc))]
__my_macro![
    #[macro_export]
    macro_rules! my_macro {
        ($($tt:tt)*) => { $crate::__private::parse!($($tt)*) };
    }
];
```

- When one signature is enough, the public macro forwards to a
  `#[doc(hidden)]` macro and rustdoc never shows the internal arms.
- Docs on macro-generated items can mix `#[doc = concat!(...)]` with `///`
  lines.
