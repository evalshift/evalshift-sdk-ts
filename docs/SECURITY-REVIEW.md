# Capture runtime review for 0.1.0-next.1

This review covers the Node write path, local retention, masking, diagnostics and the initial package workflow. It follows up on [Python fixture findings](https://github.com/evalshift/evalshift-sdk/pull/25). The application controls the SDK configuration, capture base and schema definitions. The SDK treats model responses and tool arguments as untrusted payloads.

## Paths and retention

- The default base is `.evalshift`. Explicit sink paths and `EVALSHIFT_DIR` are trusted configuration. They can select an absolute path, traverse parent directories or follow a configured base symlink. An empty environment value selects the working directory. Applications should choose a private, dedicated base directory.
- Suite separators and parent segments are sanitized. Conversation folders use the first 16 hex digits of a SHA-256 digest. Generated capture and sidecar filenames use restricted characters. The writer rejects non-directory and symbolic-link components below the base, creates a temporary file exclusively, then renames it in the same directory. The checks cannot protect against another local process replacing a directory concurrently. Avoid a base writable by untrusted users.
- The Python suite-name contract preserves some awkward names including colons, newlines, device names and long segments. Filesystems can reject them. Sanitization can also map two suite names to one directory. Keep names short, distinct and portable. Path errors drop the write.
- Captures request mode 0600. Tool definition sidecars use 0644. The parent directory must protect both. Retention scans JSON files in a suite and its recognized conversation directories. It skips symbolic links and never prunes the sidecar directory. A custom sink must explicitly provide a suite directory before the wrapper runs retention.
- Coverage includes `test/sinks/file.test.ts`, `test/hygiene.test.ts`, `test/capture/hygiene.test.ts` and the path, layout and retention fixture families.

## Sensitive data

- Each capture entry point requires a masking choice. Default masking covers email and the tested bearer, OpenAI and AWS key formats. The bearer fixtures include slash, plus and padding. It cannot detect arbitrary secrets. Applications with regulated fields need a custom redactor or must omit those values.
- Payload masking includes model input and output, requested arguments, executed tool payloads and error messages. If a redactor throws, the envelope is discarded. An offered tool schema may already have been written. Generation settings are allow-listed and bypass payload masking. Keep credentials and user data out of metadata, identifiers, schemas and tool definitions.
- Deduplication hashes the original agent input. Replay hashes the written tool arguments. Treat hashes as sensitive, especially for predictable inputs. A capture store can reveal repeated inputs.
- Diagnostics use fixed operation labels and counts. They omit raw exceptions, payloads and store URIs. The store parser mirrors the Python fixture behavior for fragments, whitespace and permissive host forms. Parsing alone cannot authorize an endpoint. This version never initiates object-store requests. A nonblank store setting blocks implicit local capture when enabled.
- Environment regression tests cover zero sample rate, disabled expiry and false deduplication. See `test/config.test.ts`, `test/capture/model.test.ts`, `test/capture/faults.test.ts` and the redaction, URI and environment fixtures.

## Package and CI

The package has no runtime dependencies. The release job verifies the exact version tag and tests the build before handing a tarball to the protected npm environment. The stage-only token belongs only in that environment. Keep the token scoped and short-lived. Inspect the tarball, channel and provenance before approving a stage. The first release requires separate maintainer action. See [npm staged publishing](https://docs.npmjs.com/staged-publishing/) and the [npm stage command](https://docs.npmjs.com/cli/v11/commands/npm-stage/).

Weekly drift checks use read-only repository access. They compare the vendored files and run generated cases against the checked-out Python source. They cannot push fixture changes.

## Stage 2 parity audit

The Python export at `152741b` lists 789 tests. The stage gate accounts for 508 through TypeScript or cross-language checks and schedules 188 for later work (87 provider, 38 framework and 63 storage tests). All 93 intentional omissions were reviewed.

| Omitted Python tests                                                       | Count | Reason                                                                                                                                                                   |
| -------------------------------------------------------------------------- | ----: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Reading, migration, reconstruction and replay                              |    55 | The SDK only writes captures. The installed CLI separately validates and consumes the output.                                                                            |
| Installed CLI detection and legacy store setting                           |    14 | Node chooses layout directly and only reads the current store setting.                                                                                                   |
| Python-specific types, lifecycle, package metadata and descriptor handling |    24 | JavaScript has distinct serialization, callbacks and filesystem interfaces. Coverage includes argument mapping, non-Error throws, cleanup and concurrent sidecar writes. |

The fixture gate covers 641 cases in 14 families, including explicit JavaScript results for the 11 nonportable cases. The Python model checks complement these fixtures. They do not prove every possible provider response or platform-specific filesystem behavior.
