# @gmvjs/test-utils — test helpers (not published)

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

Shared helpers for package tests: binary data and synthetic file builders. Tests use them to build small models, textures and archives without game assets.

| File | What |
|---|---|
| `bin.ts` | `Bin`: a binary file builder (u8/u16/u32/f32, strings, zeros) |
| `blackbox.ts` | `B`: a builder with chunks; Black Box containers (NFS World), compression blocks, JDLZ, an EA HUFF encoder |
| `fixtures.ts` | synthetic files of common formats: DDS (DXT1, ARGB), archives and so on |
| `arma.ts`, `cry1.ts`, `dunia.ts`, `lithtech.ts` | synthetic files of these engines |

The package is `private: true` and is added to the `devDependencies` of engine packages.

Game assets and encryption keys are never put into the repository: tests build their data themselves.

## License

MIT

[![Patreon](https://c5.patreon.com/external/logo/become_a_patron_button.png)](https://www.patreon.com/cw/shibisty)

If this project helps you, consider supporting its development on Patreon ❤️
