# measure-fn

`measure-fn` times the named steps of your program, shows which step ran inside which, and prints a short line when each one starts and ends. Results and errors pass through unchanged. It has no runtime dependencies.

## Install

```bash
npm install measure-fn
```

Works with Node.js 18+, Bun and browser bundlers. ESM only: from CommonJS, use `await import("measure-fn")`.

## Quick start

```ts
import { createMeasure } from "measure-fn";

const api = createMeasure("api");

const count = await api.root("GET /users", async () => {
  const users = await api("load users", async () => {
    return [{ id: 1 }, { id: 2 }];
  });

  return await api("count users", async () => users.length);
});

console.log(count); // 2
```

This prints, with your own times:

```text
[api] a → GET /users
[api] a-a → load users
[api] a-a ✓ 0.40ms → [{"id":1},{"id":2}]
[api] a-b → count users
[api] a-b ✓ 0.08ms → 2
[api] a ✓ 0.95ms → 2
```

`[api]` is the scope, `a-b` is the second step inside `a`, and a parent's time includes its children.

- Call `createMeasure("scope")` once in each file that owns a part of your program.
- Use `.root()` where independent work begins: a request, a job, a command.
- Measure the meaningful steps inside it, not every expression.

## When a step fails

```ts
import { createMeasure } from "measure-fn";

const api = createMeasure("api");

try {
  await api.root("GET /account", async () => {
    await api("load account", async () => {
      throw new Error("connection refused");
    });
  });
} catch (error) {
  // The same error object that was thrown inside.
}
```

```text
[api] a → GET /account
[api] a-a → load account
[api] a-a ✗ 0.30ms (connection refused)
[api] a ✗ 0.52ms (connection refused)
```

## Common tasks

| To | Write |
| --- | --- |
| Measure a synchronous step | `api.sync("parse", () => JSON.parse(text))` |
| Measure every call of a function | `const load = api.wrap("load", loadUser)` |
| Get the time as a number | `const { result, duration } = await api.timed("load", loadUser)` |
| Log less than the full result | `api({ start: () => "load", end: (users) => ({ count: users.length }) }, loadUsers)` |
| Warn when a step is slow | `api({ start: () => "load", budget: 50 }, loadUser)` |
| Stop waiting after a deadline | `api({ start: () => "load", timeout: 2000 }, loadUser)` |
| Return a fallback on failure | `api({ start: () => "load", catch: () => null }, loadUser)` |
| Retry | `api.retry("load", { attempts: 3, delay: 100, retryIf: isTransient }, loadUser)` |
| Process a list | `api.batch("resize", images, resize, { concurrency: 4 })` |
| Log a line without timing | `api.note("ready")` |

- **`retry` without `retryIf` retries every failure.** Never retry a write that may already have gone through.
- **`timeout` does not cancel the work.** It only stops waiting for it.
- `batch` returns `null` for an item that failed and continues with the rest.

## Print less

```ts
import { configure, createMeasure } from "measure-fn";

const jobs = createMeasure("jobs", { level: "errors" }); // Only failures and slow steps.

configure({ level: "errors", slowThreshold: 500 }); // The same for every scope; slow is over 500 ms.
```

Without changing code: `MEASURE_LEVEL="jobs=errors,*=info"`, or `MEASURE_SILENT=1` for no output.

## Sensitive data

Fields with credential names, such as `password`, `token`, `x-api-key`, `auth`, `sessionId`, `signature` and `cookie`, print as `[omitted]`. Token counts, such as `input_tokens`, `maxTokens` and `tokenCount`, still print. In URLs, the user name and password and any parameter with a credential name, also after `#`, print as `[REDACTED]`. Add a pattern for your own secrets:

```ts
import { configure } from "measure-fn";

configure({ sensitiveStringPattern: /sk_live_[A-Za-z0-9]+/g });
```

A secret in free text, in a URL path or in a field with another name is still printed, and a custom logger receives the original values. See [Sensitive data](docs/reference.md#sensitive-data).

## Browsers

Node.js and Bun keep track of the parent step across `await`. Browsers cannot, so take a binding before the first `await` and use it for the steps that follow:

```ts
import { createMeasure } from "measure-fn/browser";

const ui = createMeasure("ui");

await ui.root("message", async () => {
  const step = ui.bindContext();

  await Promise.resolve();

  return await step("read state", async () => ({ enabled: true }));
});
```

Bundlers also pick the browser build from a plain `measure-fn` import.

## Reference

| Topic | Covers |
| --- | --- |
| [Node.js, Bun, and browsers](docs/reference.md#nodejs-bun-and-browsers) | Parent steps across `await`, bundling |
| [API reference](docs/reference.md#api-reference) | Every method, its options and return value |
| [Log levels and output length](docs/reference.md#log-levels-and-output-length) | Levels per scope, `MEASURE_LEVEL`, value length |
| [Custom logging](docs/reference.md#custom-logging) | Sending events elsewhere, event fields |
| [Global configuration](docs/reference.md#global-configuration) | Every option and its default, colors, timestamps |
| [Safe output](docs/reference.md#safe-output-summaries-and-error-details) | Summaries, redaction, stacks and causes |
| [Error handling and retry safety](docs/reference.md#error-handling-and-retry-safety) | Which failures to retry, uncertain writes |
| [Changelog](CHANGELOG.md) | What changed in each version |

## Development

```sh
npm ci
npm run check     # types, build, Node.js and browser suites, installed package
npm run test:bun
```

`package-lock.json` is the canonical lockfile. The real-browser suite needs Node.js 20+ and Playwright, which is not a dependency:

```sh
npm install --no-save --ignore-scripts --package-lock=false playwright@1.62.1
npx --no-install playwright install chromium --only-shell   # on Linux, add --with-deps if needed
npm run test:browser:runtime
```

`MEASURE_BROWSER_EXECUTABLE` selects an installed Chromium; `MEASURE_BROWSER_REPORT` names a file for the JSON result.

Runnable examples: [basic](examples/basic.ts), [browser](examples/browser.ts), [custom logger](examples/custom-logger.ts), [production orchestrator](examples/production-orchestrator.ts).

## License

MIT
