# How measure-fn works

```mermaid
flowchart LR
  CALL["measured call"] --> SPAN["new step, placed under the current parent"]
  SPAN --> START["start event"]
  START --> FN["your function"]
  FN --> END["success or error event"]
  END --> OUT["original result or original error"]
  START --> EMIT[emit]
  END --> EMIT
  EMIT --> MW["custom logger, if set"]
  MW -->|"next()"| LINE["printed line, credentials removed"]
  EMIT -->|"no custom logger"| LINE
```

## What a user calls

![[../types.ts#MeasureFn]]

![[../types.ts#MeasureActionObject]]

## Running a step

![[../runtime.ts#createMeasureRuntime]]

![[../runtime.ts#withTimeout]]

## Finding the parent

Node.js and Bun:

![[../index.ts#runtime]]

Browsers:

![[../browser.ts#runtime]]

![[../context.ts#StackContextStorage]]

![[../context.ts#Span]]

## Events and printed lines

![[../types.ts#MeasureLogEvent]]

![[../logger.ts#emit]]

![[../logger.ts#defaultLogger]]

![[../format.ts#formatDuration]]

## Values and credentials

![[../serialization.ts#snapshot]]

![[../config.ts#DEFAULT_SENSITIVE_KEY]]

![[../config.ts#CREDENTIAL_WORDS]]

![[../config.ts#toWords]]

![[../config.ts#isCredentialName]]

![[../config.ts#isSensitiveKey]]

![[../config.ts#COUNT_WORDS]]

![[../config.ts#SINGULAR_COUNT]]

![[../config.ts#isCountName]]

![[../config.ts#isTokenCountKey]]

![[../serialization.ts#isCount]]

![[../config.ts#redactSensitiveString]]

![[../config.ts#URL_CREDENTIAL_WORDS]]

![[../config.ts#isCredentialParam]]

![[../config.ts#URL_PARAM]]

![[../config.ts#redactUrlParams]]

![[../config.ts#redactOpaqueFragment]]

## Settings

![[../config.ts#options]]

![[../config.ts#scopeLevel]]

![[../config.ts#configure]]

## Release

A push to `master` with a version npm does not have:

![[../.github/workflows/release.yml#L19-L64]]

## Reference

![[reference.md]]
