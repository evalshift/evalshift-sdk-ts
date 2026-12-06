# evalshift-sdk-ts

In-process capture SDK for [EvalShift](https://github.com/evalshift/evalshift-cli), for
TypeScript and JavaScript.

**Status: in development.** Nothing is published to npm yet.

This is the TypeScript counterpart of the Python SDK,
[evalshift-sdk](https://github.com/evalshift/evalshift-sdk). The goal is the same behaviour:
install it inside your agent process to record what the agent does (model calls, tool calls,
retrievals) and write captures to `.evalshift/captures/`. The `evalshift` CLI reads those captures
from disk, whichever SDK wrote them.

The two SDKs are kept in step by the conformance export in the Python repository
([`conformance/`](https://github.com/evalshift/evalshift-sdk/tree/main/conformance)): the Python
SDK records what it does, and this SDK tests itself against those files.

## License

[MIT](LICENSE)
