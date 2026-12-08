# Third-party notice

This file records what this repo took from other projects.

## Vendored source

| Project | What this repo carries | License | Record |
| --- | --- | --- | --- |
| [Open Knowledge Format](https://github.com/open-knowledge-format/open-knowledge-format) (Google LLC) | `plugins/okf/skills/okf/scripts/upstream/validate.py` and `plugins/okf/skills/okf/scripts/upstream/scan.py`, copied unchanged at `527e81aff559` from `skills/okf-generate/scripts/validate.py` and `skills/okf-consume/scripts/scan.py`. `plugins/okf/skills/okf/scripts/okf.py` loads both. | Apache-2.0, © 2026 Google LLC | [LICENSE](LICENSE), license header in each file |

## Adapted examples

| Project | What this repo carries | License | Record |
| --- | --- | --- | --- |
| [anyhow](https://github.com/dtolnay/anyhow), [cxx](https://github.com/dtolnay/cxx), [quote](https://github.com/dtolnay/quote), [serde](https://github.com/serde-rs/serde), [serde_json](https://github.com/serde-rs/json), [syn](https://github.com/dtolnay/syn) and [thiserror](https://github.com/dtolnay/thiserror), by their authors | Short README and doc-comment excerpts in `plugins/craft/skills/rust-library-docs`, renamed and trimmed so each shows one documentation pattern. | MIT OR Apache-2.0, taken under Apache-2.0 | [LICENSE](LICENSE) |

## Adapted skills

| Project | What this repo carries | License | Record |
| --- | --- | --- | --- |
| [lean4-skills](https://github.com/cameronfreer/lean4-skills) (Lean 4 Theorem Proving Skill Contributors) | `plugins/craft/skills/lean4-code`, from `plugins/lean4/skills/lean4` at `3f913c66251b8712bb58e6ce83a453fa96e3f94f`. Cut down to using Lean 4 for software: the parts about mathematics and mathlib, and the parts that drive upstream's plugin commands, scripts, hooks, subagents and LSP server, are removed, `SKILL.md` is shortened to match, and the skill is renamed. | MIT | [MIT License](#mit-license-lean4-skills) below |

### MIT License (lean4-skills)

```
MIT License

Copyright (c) 2025 Lean 4 Theorem Proving Skill Contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Specifications

| Project | Use | Record |
| --- | --- | --- |
| [Open Knowledge Format v0.3](https://github.com/open-knowledge-format/open-knowledge-format/blob/main/SPEC.md) | The format the okf plugin writes and reads. | [plugins/okf/skills/okf/references/spec.md](plugins/okf/skills/okf/references/spec.md) is our condensed reference |
