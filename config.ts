import type { ConfigureOpts, MeasureLogger, MeasureLogEvent, MeasureLevel, MeasureScopeOptions } from "./types.js";

const env = typeof process === "undefined" ? undefined : process.env;
export const DEFAULT_SENSITIVE_KEY =
  /secret|private|mnemonic|seed|keypair|password|passwd|pwd|passphrase|authorization|credential|cookie|token|jwt|api[-_ ]?key/i;
export const MAX_TIMER_MS = 2_147_483_647;

/** Short credential names, matched as whole words: authHeader and session_id
 *  are credentials, author and sessionCount are not. */
const CREDENTIAL_WORDS = new RegExp(
  `(?:^|-)(?:${[
    "o?auth[0-9]*(?:-?(?:header|code|data|hash))?",
    "(?:signature|sig|hmac)s?(?:-?(?:header|value|hex|base64))?(?:-?(?:v|sha)?[0-9]{1,4}){0,2}",
    "(?:[a-z]*session|(?:php)?sess)-?(?:id|uuid|guid|identifier)s?",
    "(?:api|access|signing|encryption|session|auth)-?keys?(?:-?id)?",
    "bearer|[cx]srf|[ht]?otp(?:-?code)?|pass-?code",
  ].join("|")})$|^(?:x-)?session$|^(?:connect-|session-|x-)?sid$`,
);
/** Names too ordinary to hide as a field, but a credential as a URL parameter. */
const URL_CREDENTIAL_WORDS =
  /^(?:key|code|code-verifier|(?:client-)?assertion|saml-?response)$|(?:^|-)pass$/;

/** sessionID, session_id and Session-Id all become session-id. */
function toWords(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1-$2")
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
}

function isCredentialName(name: string): boolean {
  return DEFAULT_SENSITIVE_KEY.test(name) || CREDENTIAL_WORDS.test(toWords(name));
}

/** Words that make a token field a measurement: output_tokens, maxTokens, tokenCount.
 *  Any other word, as in accessTokens or userTokens, leaves it a credential. */
const COUNT_WORDS = new Set(
  (
    "token tokens count counts total max maximum min minimum num number n limit budget usage used remaining left " +
    "input output in out prompt completion reasoning thinking thoughts candidates response context window model content " +
    "message messages system format tool tools use text audio image video prediction accepted rejected " +
    "cache cached uncached read write creation ephemeral detail details new last saved billed send estimated " +
    "average avg mean per second sec minute hour day step turn request requests call calls success " +
    "price cost rate usd million k length"
  ).split(" "),
);
/** One token is a credential unless the name says what is counted: tokenCount, pricePerToken. */
const SINGULAR_COUNT = /(?:^|-)(?:counts?|limit|budget|usage|total|length|price|cost|rate|per)(?:-|$)/;

export function isCountName(name: string): boolean {
  return toWords(name)
    .split("-")
    .every((word) => COUNT_WORDS.has(word) || /^[0-9]{1,3}[smhdk]$/.test(word));
}

/** A name the built-in rules hide for its token, but that measures tokens. The value decides too. */
export function isTokenCountKey(key: string): boolean {
  if (options.sensitiveKeyPattern !== DEFAULT_SENSITIVE_KEY || !isCountName(key)) return false;
  const words = toWords(key);
  return /(?:^|-)tokens(?:-|$)/.test(words) || SINGULAR_COUNT.test(words);
}

export const options = {
  timestamps:
    env?.MEASURE_TIMESTAMPS === "iso"
      ? ("iso" as const)
      : env?.MEASURE_TIMESTAMPS === "1" || env?.MEASURE_TIMESTAMPS === "true",
  errorDetails:
    env?.MEASURE_ERROR_DETAILS === "1" || env?.MEASURE_ERROR_DETAILS === "true",
  colors: "auto" as boolean | "auto",
  summarize: false,
  stripScopePrefix: false,
  compactIds: false,
  maxResultLength: undefined as number | undefined,
  maxValueLength: 300,
  level: "info" as MeasureLevel,
  slowThreshold: 1000,
  maxSummaryDepth: 4,
  maxSummaryStringLength: 160,
  summaryArraySample: 2,
  summaryObjectKeys: 24,
  sensitiveKeyPattern: DEFAULT_SENSITIVE_KEY as RegExp | null,
  sensitiveStringPattern: null as RegExp | null,
};

export let silent =
  env?.MEASURE_SILENT === "1" || env?.MEASURE_SILENT === "true";
export let logger: MeasureLogger | null = null;
export let onLoggerError:
  ((error: unknown, event: MeasureLogEvent) => void) | null = null;

export function finiteNumber(
  name: string,
  value: number,
  min = 0,
  max = Number.MAX_VALUE,
): number {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(
      `${name} must be a finite number between ${min} and ${max}`,
    );
  }
  return value;
}

export function integer(name: string, value: number, min = 0): number {
  finiteNumber(name, value, min, Number.MAX_SAFE_INTEGER);
  if (!Number.isInteger(value))
    throw new RangeError(`${name} must be an integer`);
  return value;
}

export function validateScopeOptions(opts: MeasureScopeOptions): MeasureScopeOptions {
  if (opts.level !== undefined && !["info", "errors", "silent"].includes(opts.level))
    throw new TypeError("level must be info, errors, or silent");
  if (opts.slowThreshold !== undefined) finiteNumber("slowThreshold", opts.slowThreshold);
  if (opts.compactIds !== undefined && typeof opts.compactIds !== "boolean")
    throw new TypeError("compactIds must be a boolean");
  for (const key of ["maxValueLength", "maxResultLength"] as const)
    if (opts[key] !== undefined) integer(key, opts[key]);
  return { ...opts };
}

/** Exact scope rules win over the wildcard regardless of order. Invalid rules fail early. */
const levelRules = new Map<string, MeasureLevel>();
if (env?.MEASURE_LEVEL) {
  for (const entry of env.MEASURE_LEVEL.split(",")) {
    const parts = entry.split("=").map((part) => part.trim());
    if (parts.length !== 2 || !parts[0])
      throw new TypeError("MEASURE_LEVEL must contain scope=level rules");
    const level = parts[1] as MeasureLevel;
    validateScopeOptions({ level });
    levelRules.set(parts[0]!, level);
  }
}
export const scopeLevel = (scope?: string): MeasureLevel =>
  (scope === undefined ? undefined : levelRules.get(scope)) ?? levelRules.get("*") ?? options.level;

/** Validate the entire update before changing any global state. */
export function configure(opts: ConfigureOpts): void {
  validateScopeOptions(opts);
  const next = { ...options };
  if (opts.level !== undefined) next.level = opts.level;
  if (opts.slowThreshold !== undefined) next.slowThreshold = opts.slowThreshold;
  if (opts.maxValueLength !== undefined) {
    next.maxValueLength = opts.maxValueLength;
    next.maxResultLength = undefined;
  }
  for (const key of [
    "maxResultLength",
    "maxValueLength",
    "maxSummaryDepth",
    "maxSummaryStringLength",
    "summaryArraySample",
    "summaryObjectKeys",
  ] as const) {
    if (opts[key] !== undefined) next[key] = integer(key, opts[key]);
  }
  for (const key of [
    "summarize",
    "stripScopePrefix",
    "compactIds",
    "errorDetails",
  ] as const) {
    if (opts[key] !== undefined) {
      if (typeof opts[key] !== "boolean")
        throw new TypeError(`${key} must be a boolean`);
      next[key] = opts[key];
    }
  }
  if (opts.timestamps !== undefined) {
    if (typeof opts.timestamps !== "boolean" && opts.timestamps !== "iso")
      throw new TypeError("timestamps must be true, false, or iso");
    next.timestamps = opts.timestamps;
  }
  if (opts.silent !== undefined && typeof opts.silent !== "boolean") {
    throw new TypeError("silent must be a boolean");
  }
  if (opts.colors !== undefined) {
    if (typeof opts.colors !== "boolean" && opts.colors !== "auto")
      throw new TypeError("colors must be true, false, or auto");
    next.colors = opts.colors;
  }
  for (const key of ["logger", "onLoggerError"] as const) {
    if (opts[key] != null && typeof opts[key] !== "function")
      throw new TypeError(`${key} must be a function or null`);
  }
  if (opts.sensitiveKeyPattern !== undefined) {
    const pattern = opts.sensitiveKeyPattern;
    if (pattern === null) next.sensitiveKeyPattern = null;
    else if (typeof pattern === "string")
      next.sensitiveKeyPattern = new RegExp(pattern, "i");
    else if (pattern instanceof RegExp)
      next.sensitiveKeyPattern = new RegExp(pattern.source, pattern.flags);
    else
      throw new TypeError(
        "sensitiveKeyPattern must be a RegExp, string, or null",
      );
  }
  if (opts.sensitiveStringPattern !== undefined) {
    const pattern = opts.sensitiveStringPattern;
    if (pattern === null) next.sensitiveStringPattern = null;
    else if (typeof pattern === "string")
      next.sensitiveStringPattern = new RegExp(pattern);
    else if (pattern instanceof RegExp)
      next.sensitiveStringPattern = new RegExp(pattern.source, pattern.flags);
    else
      throw new TypeError(
        "sensitiveStringPattern must be a RegExp, string, or null",
      );
  }
  Object.assign(options, next);
  if (opts.silent !== undefined) silent = opts.silent;
  if (opts.logger !== undefined) logger = opts.logger;
  if (opts.onLoggerError !== undefined) onLoggerError = opts.onLoggerError;
}

export function isSensitiveKey(key: string): boolean {
  const pattern = options.sensitiveKeyPattern;
  if (!pattern) return false;
  if (pattern === DEFAULT_SENSITIVE_KEY) return isCredentialName(key);
  pattern.lastIndex = 0;
  try {
    return pattern.test(key);
  } finally {
    pattern.lastIndex = 0;
  }
}

function isCredentialParam(raw: string): boolean {
  let name = raw;
  try {
    name = decodeURIComponent(raw);
  } catch {
    // A malformed escape: judge the name as written.
  }
  // token[0] is judged by token, user[password] by the whole name.
  return [name, name.split("[")[0]!].some(
    (part) => isCredentialName(part) || URL_CREDENTIAL_WORDS.test(toWords(part)),
  );
}

/** A parameter in a query, path or fragment, also inside a percent-encoded nested URL. */
const URL_PARAM =
  /(?:[?&;/#]|%(?:3F|26|3B|2F|23))((?:(?!%(?:3F|26|3B|2F|23|3D))[^=&#;?/\s])+)(=|%3D)/gi;
const PARAM_END = /[&#\s]/g;
const ENCODED_PARAM_END = /[&#\s]|%26|%23/g;

function redactUrlParams(value: string): string {
  let result = "";
  let copied = 0;
  let match: RegExpExecArray | null;
  URL_PARAM.lastIndex = 0;
  while ((match = URL_PARAM.exec(value))) {
    if (!isCredentialParam(match[1]!)) continue;
    const start = URL_PARAM.lastIndex;
    const end = match[2] === "=" ? PARAM_END : ENCODED_PARAM_END;
    end.lastIndex = start;
    const stop = end.exec(value)?.index ?? value.length;
    result += `${value.slice(copied, start)}[REDACTED]`;
    copied = URL_PARAM.lastIndex = stop;
  }
  return result + value.slice(copied);
}

/** An unnamed fragment is a secret when it holds a long run of mixed letters and digits. */
function redactOpaqueFragment(fragment: string): string {
  const run = /[a-z0-9]{20,}/i.exec(fragment)?.[0];
  return run && /[0-9]/.test(run) && /[a-z]/i.test(run) ? "#[REDACTED]" : fragment;
}

/** Redact credential-looking URL components and optional application patterns. */
export function redactSensitiveString(value: string): string {
  let result = redactUrlParams(
    value
      .replace(/(:\/\/)[^/?#\s]*@/g, "$1[REDACTED]@")
      .replace(
        /(%3A%2F%2F)(?:(?!%(?:2F|3F|23))[^/?#&\s])*(%40|@)/gi,
        "$1[REDACTED]$2",
      ),
  ).replace(/#[^\s#=&?/]{20,}/g, redactOpaqueFragment);

  const pattern = options.sensitiveStringPattern;
  if (pattern) {
    const flags = `${pattern.flags.replace(/[gy]/g, "")}g`;
    result = result.replace(new RegExp(pattern.source, flags), "[REDACTED]");
  }
  return result;
}