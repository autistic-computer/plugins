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

## Specifications

| Project | Use | Record |
| --- | --- | --- |
| [Open Knowledge Format v0.3](https://github.com/open-knowledge-format/open-knowledge-format/blob/main/SPEC.md) | The format the okf plugin writes and reads. | [plugins/okf/skills/okf/references/spec.md](plugins/okf/skills/okf/references/spec.md) is our condensed reference |
