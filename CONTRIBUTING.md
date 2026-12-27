# Contributing

Thanks for your interest in Firefox Fingerprint Customizer. This is a
downstream build based on Firefox 160 that gives each Firefox container its
own customizable, randomizable, cross-session-stable fingerprint.

Before you start, read the [README](./README.md) (especially
[Threat Model & Non-goals](./README.md#threat-model--non-goals) and
[Contributing](./README.md#contributing)) and
[SECURITY.md](./SECURITY.md). Security vulnerabilities must be reported
privately through the process in SECURITY.md, not in a public issue or PR.

## Getting started

1. Fork and clone the repository.
2. Build with `./mach build`. For JS/CSS-only changes, `./mach build faster`
   is sufficient; use `--purgecaches` when JS changes do not take effect.
3. Whenever you add a JS module or a static pref, run `./mach build faster`
   (not just `./mach build binaries`): generated headers and module
   deployment are required for the build to see them.
4. After changing `.cpp`, `.h`, or `.ipdl` files, run
   `./mach build binaries` for a full C++ rebuild.
5. Syntax-check edited JS files before building:

   ```bash
   node -c browser/base/content/browser-init.js
   node -c browser/base/content/browser.js
   ```

## Where the code lives

| Area | Starting point |
| --- | --- |
| Profile generation and persistence | `toolkit/components/fingerprintprofile/FingerprintProfileStore.sys.mjs` |
| Container panel UI and editors | `browser/base/content/browser-init.js`, `browser/components/contextualidentity/content/ContainerEditor.mjs`, `browser/components/fingerprintprofile/content/fingerprint-detailed-editor.js` |
| Parent-to-child profile sync | `dom/ipc/WindowGlobalParent.cpp`, `dom/ipc/WindowGlobalChild.cpp`, `docshell/base/BrowsingContext.cpp` |
| RFP activation and spoof helpers | `toolkit/components/resistfingerprinting/nsRFPService.cpp`, `toolkit/components/resistfingerprinting/` |
| Text and font spoofing | `gfx/thebes/gfxTextFingerprint.h`, `gfx/thebes/gfxFontMetricDatabase.h`, `gfx/thebes/gfxPlatformFontList.cpp` |
| Font roster generator | `tools/gen_font_roster.py`, `toolkit/components/fingerprintprofile/FontRosterData.sys.mjs` |

Profile generation and UI stay in JavaScript; fingerprint interception stays
in C++. The `adapters/` layer only wraps Firefox API calls and should not
contain business logic.

## Conventions

- Keep all code, comments, commit messages, and documentation in English and
  ASCII only. No CJK characters anywhere in changed files, including font
  name examples in documentation or comments.
- Use UTC for commit timestamps. Do not add tool-generated co-author or
  sign-off trailers to commit messages.
- Do not enumerate specific consumer hardware models in docs; describe
  classes of devices instead (e.g. `Apple Silicon (M-series)`).
- Font rosters are generated from a stock OS by `tools/gen_font_roster.py`.
  Never hand-edit `FontRosterData.sys.mjs`; keep comments in the generator
  and the generated file in sync.
- `nsTHashMap` entries holding large structs must use `UniquePtr`
  (the 255-byte value limit applies).
- When introducing a new C++ type used in Windows unified builds, add the
  explicit `#include` needed by MSVC rather than relying on another
  translation unit's include order.
- Do not commit build artifacts (`obj-*`), generated caches, local debug
  logs, personal paths, or credentials.

## Validation

For changes to a fingerprint surface, verify:

- Cross-container isolation: two containers with different profiles expose
  different values and do not observe each other's profile or noise seeds.
- Cross-session stability: a profile survives restart; regenerating it
  changes the pseudonym as intended.
- Layer independence: Device, Location, and Noise can be changed separately.
- Storage partitioning and correlation checks around locale vs. timezone.
- Public fingerprint test pages (e.g. privacytests.org, amiunique.org,
  browserleaks.com) as a sanity check, not as a guarantee.

Release builds are produced by `.github/workflows/build.yml` for macOS arm64,
Linux x86_64, and Windows x86_64, together with `SHA256SUMS.txt`.

## Pull requests

- Keep each PR focused on one change and describe which fingerprint surface
  or container gate it affects, plus how you validated it.
- Target the default branch. Avoid large reformatting of upstream Firefox
  files so downstream changes stay reviewable.
- Do not submit security issues as PRs or public issues; follow SECURITY.md.
- Bugs in the upstream Firefox engine belong upstream at Mozilla, not here.

Note for maintainers: changing `.github/workflows/build.yml` or source files
requires a new commit and an updated `v*` tag to take effect in CI, because
re-running a workflow uses the workflow file from the original commit.

## License

By contributing, you agree that your contributions are licensed under the
Mozilla Public License 2.0 (MPL 2.0), the same license as this project.
