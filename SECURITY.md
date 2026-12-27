# Security Policy

Firefox Fingerprint Customizer is a downstream build based on Firefox 160.
This policy covers **our own changes** (per-container fingerprint profiles,
profile storage and IPC, container isolation gates, and release packaging).
For vulnerabilities in the upstream Firefox engine, see
[Upstream Firefox vulnerabilities](#upstream-firefox-vulnerabilities).

## Supported versions

Security updates are provided only for the **latest published `v*` release**
(see [Releases](https://github.com/juhokotka/firefox-fingerprint-customizer/releases)).
Older beta tags are not maintained; please upgrade first.

## Reporting a vulnerability

Please use the **Report a vulnerability** button on this repository's
Security tab (private vulnerability reporting). Do **not** open a public
issue, discussion, or pull request for an unpatched security issue.

Include: affected version/tag, the affected surface or file, reproduction
steps, and the expected vs. actual behavior.

We aim to acknowledge reports within 7 days and to provide an initial
assessment or remediation plan within 30 days. There is **no bug bounty
program** for this project. Reports about upstream Firefox engine bugs
will be redirected to Mozilla (see below).

## What counts as a security issue

- Cross-container leakage of profile data (e.g. one container observing
  another container's spoofed values, noise seeds, or cached `ProfileArgs`).
- Leakage of real host values that a profile is supposed to mask, caused by
  our interception code (UA, screen, fonts/metrics, canvas/WebGL, locale,
  media devices, audio sample rate, storage estimate).
- Bypass of per-container gates: `geolocation: blocked` returning a real
  position, `webrtcHideIP` failing to suppress local/private ICE candidates,
  or `allowedExtensions` failing to block content-script injection.
- Disclosure of sensitive data through persisted profile files, or
  tampering with profile persistence/IPC across privilege boundaries.
- Release integrity problems (published archive not matching SHA256SUMS.txt,
  or compromised build workflow).

## Out of scope

This project reduces web-visible fingerprint linkability between containers.
A container profile is a **stable pseudonym**, not anonymity. The following
are not security vulnerabilities here (see
[Threat Model & Non-goals](./README.md#threat-model--non-goals)):

- Network anonymity: no proxy or Tor is bundled; all containers share the
  host's public IP. `webrtcHideIP` hides local/private ICE candidates only.
- TLS/JA3, HTTP/2 and transport fingerprints, packet timing/sizes, and DNS
  or other side channels beyond what Firefox already normalizes.
- Malicious extensions, browser exploits, a compromised OS, or user-installed
  fonts and input methods.
- Cross-device or account-level correlation, or sites that actively detect
  misconfiguration (e.g. timezone vs. exit IP).
- CAPTCHA / bot-detection evasion, or making logged-in accounts anonymous.

## Upstream Firefox vulnerabilities

This repository is not a maintained fork of the Firefox security tree.
Vulnerabilities in upstream code should be reported to Mozilla via
[security@mozilla.com](mailto:security@mozilla.com) or the
[Mozilla security page](https://www.mozilla.org/en-US/security/), per
Mozilla's own disclosure policy. Downstream removals and preference changes
in this build do not constitute upstream security fixes.

## Disclosure

Please give us reasonable time to investigate and ship a fix before public
disclosure. Credit in a GitHub Security Advisory is available on request.
