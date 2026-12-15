# Changelog

## 0.1.0-next.1 (unreleased)

- Added manual agent, session, tool and streaming model capture for Node.js 20 and later, with ESM and CommonJS entry points.
- Added disk and memory sinks, toolset sidecars, redaction, sampling, deduplication, retention and isolated test helpers.
- Verified schema 2.1.0 against Python SDK 0.7.1 at [152741b](https://github.com/evalshift/evalshift-sdk/commit/152741b650dd1f448fd7b57de88d5d44f0d3b8de). The fixture source includes the bearer masking and environment parsing fixes.
- Added CLI checks for listing, promotion and comparison. Requires the Python EvalShift CLI 1.6.0 or later. Object stores are unsupported.
