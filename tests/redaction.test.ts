
import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { configure, DEFAULT_SENSITIVE_KEY, options } from "../config.js";
import { emit } from "../logger.js";
import { safeStringify } from "../serialization.js";

describe("logged secret redaction", () => {
  afterEach(() => {
    configure({
      sensitiveStringPattern: null,
      errorDetails: false,
      logger: null,
      onLoggerError: null,
      level: "info",
      silent: false,
      colors: false,
      timestamps: false,
    });
  });

  test("redacts URL credentials in strings, URL objects, and nested values", () => {
    const url =
      "https://alice:password123@provider.test/v1?key=query-secret&token=token-secret&mode=fast";
    const output = safeStringify({
      label: `calling ${url}`,
      endpoint: new URL(url),
      headers: {
        Authorization: "Bearer authorization-secret",
        Cookie: "session=cookie-secret",
      },
      ordinary: "https://user:pass@example.test/?api_key=api-secret",
    }, 0); // no length cap: another test file may set a small global one

    for (const secret of [
      "alice", "password123", "query-secret", "token-secret",
      "authorization-secret", "cookie-secret", "api-secret",
    ]) expect(output).not.toContain(secret);

    expect(output).toContain("mode=fast");
    expect(output).toContain("[omitted]");
  });

  test("applies an application-specific pattern throughout serialized output", () => {
    configure({ sensitiveStringPattern: /sk_live_[A-Za-z0-9]+/ });
    const output = safeStringify({
      first: "prefix sk_live_abc123 suffix",
      second: "again sk_live_xyz789",
    });

    expect(output).not.toContain("sk_live_");
    expect(output.match(/\[REDACTED\]/g)).toHaveLength(2);
  });

  test("redacts labels, messages, stacks, and causes in console output", () => {
    configure({ errorDetails: true });
    const secretUrl =
      "https://alice:password123@provider.test/?key=stack-secret";
    const error = new Error(`request failed: ${secretUrl}`);
    Object.defineProperty(error, "stack", {
      value: `Error: request failed\n at ${secretUrl}`,
      configurable: true,
    });
    Object.defineProperty(error, "cause", {
      value: { endpoint: secretUrl, token: "cause-secret" },
      enumerable: true,
    });

    const log = spyOn(console, "log").mockImplementation(() => {});
    const detail = spyOn(console, "error").mockImplementation(() => {});
    try {
      emit({
        type: "error",
        id: "trace",
        rawId: "root",
        scope: "provider",
        traceId: "trace",
        parentId: undefined,
        depth: 0,
        label: `request ${secretUrl}`,
        duration: 1,
        data: undefined,
        error,
      });

      const output = [...log.mock.calls, ...detail.mock.calls].flat().join(" ");
      for (const secret of [
        "alice", "password123", "stack-secret", "cause-secret",
      ]) expect(output).not.toContain(secret);
      expect(output).toContain("[REDACTED]");
      expect(output).toContain("request");
    } finally {
      log.mockRestore();
      detail.mockRestore();
    }
  });
});

describe("default credential coverage", () => {
  test("omits common credential field names and keeps ordinary fields", () => {
    const fields = [
      "password", "passwd", "pwd", "passphrase", "accessToken", "authorization",
      "cookie", "privateKey", "apiKey", "api_key", "api-key", "X-API-Key",
      "credentials", "jwt",
    ];
    const output = JSON.parse(safeStringify(
      Object.fromEntries([...fields, "author", "key", "path"].map((name) => [name, "VALUE"])), 0,
    ));
    for (const name of fields) expect([name, output[name]]).toEqual([name, "[omitted]"]);
    for (const name of ["author", "key", "path"]) expect(output[name]).toBe("VALUE");
    expect(safeStringify(new Map([["x-api-key", "VALUE"]]), 0)).not.toContain("VALUE");
  });

  test("removes a whole URL password that contains @", () => {
    expect(safeStringify("https://ann:p@ss@w0rd@host/path?mode=fast", 0))
      .toBe('"https://[REDACTED]@host/path?mode=fast"');
    expect(safeStringify("https://host/@scope/name mail ann@host", 0))
      .toBe('"https://host/@scope/name mail ann@host"');
  });
});

describe("sessions, signatures and URL fragments", () => {
  test("omits auth, session and signature fields in their usual spellings", () => {
    const hidden = [
      "auth", "x-auth", "basicAuth", "oauth", "authHeader", "Authorization", "proxy-authorization",
      "sessionId", "sessionID", "session_id", "session-id", "SESSIONID", "userSessionId", "session",
      "sid", "connect.sid", "PHPSESSID", "JSESSIONID", "sessionKey",
      "signature", "signatures", "sig", "hmac", "webhookSignature", "x-hub-signature-256", "X-Amz-Signature",
      "csrf", "bearer", "otp", "accessKeyId",
    ];
    const shown = [
      "author", "authors", "authorId", "authority", "authenticated", "authMethod",
      "sessions", "sessionCount", "sessionDuration", "assessId", "messageSid", "side", "inside",
      "signatureValid", "signatureAlgorithm", "design", "signal", "assigned", "key", "keyboard", "code",
    ];
    const output = JSON.parse(safeStringify(
      Object.fromEntries([...hidden, ...shown].map((name) => [name, "VALUE"])), 0,
    ));
    for (const name of hidden) expect([name, output[name]]).toEqual([name, "[omitted]"]);
    for (const name of shown) expect([name, output[name]]).toEqual([name, "VALUE"]);
  });

  test("removes named credentials anywhere in a URL", () => {
    for (const [url, printed] of [
      ["https://a.co/cb#access_token=S3CRET&state=1", "https://a.co/cb#access_token=[REDACTED]&state=1"],
      ["https://a.co/cb#state=1&id_token=S3CRET", "https://a.co/cb#state=1&id_token=[REDACTED]"],
      ["/cb#/token=S3CRET", "/cb#/token=[REDACTED]"],
      ["https://a.co/#/reset?token=S3CRET", "https://a.co/#/reset?token=[REDACTED]"],
      ["https://a.co/x?session_id=S3CRET&sid=S3CRET&page=2", "https://a.co/x?session_id=[REDACTED]&sid=[REDACTED]&page=2"],
      ["https://a.co/x?X-Amz-Signature=S3CRET&code=S3CRET", "https://a.co/x?X-Amz-Signature=[REDACTED]&code=[REDACTED]"],
      ["https://a.co/x;jsessionid=S3CRET", "https://a.co/x;jsessionid=[REDACTED]"],
      ["https://a.co/x?a=1;token=S3CRET", "https://a.co/x?a=1;token=[REDACTED]"],
      ["https://a.co/x?access%5Ftoken=S3CRET&auth[x]=S3CRET", "https://a.co/x?access%5Ftoken=[REDACTED]&auth[x]=[REDACTED]"],
      [
        "https://a.co/login?next=https%3A%2F%2Fann%3AS3CRET%40b.co%2Fcb%3Ftoken%3DS3CRET%26tab%3D1",
        "https://a.co/login?next=https%3A%2F%2F[REDACTED]%40b.co%2Fcb%3Ftoken%3D[REDACTED]%26tab%3D1",
      ],
      ["https://a.co/#4f9a8b7c6d5e4f3a2b1c0d9e", "https://a.co/#[REDACTED]"],
    ] as const) {
      expect(safeStringify(url, 0)).toBe(JSON.stringify(printed));
      expect(safeStringify(`see ${url} now`, 0)).toBe(JSON.stringify(`see ${printed} now`));
    }
  });

  test("keeps ordinary anchors and parameters readable", () => {
    for (const url of [
      "https://a.co/docs#install",
      "https://a.co/docs?page=2#section-3",
      "https://a.co/guide#how-to-install-node-20-on-macos",
      "https://a.co/a#author=ann",
      "https://a.co/#/orders/42?tab=items",
      "https://a.co/x?sort_key=name&session_count=2",
    ]) expect(safeStringify(url, 0)).toBe(JSON.stringify(url));
  });

  test("a custom field pattern still replaces the built-in names", () => {
    configure({ sensitiveKeyPattern: /^custom$/ });
    try {
      expect(safeStringify({ custom: "A", sessionId: "B" }, 0)).toBe('{"custom":"[omitted]","sessionId":"B"}');
    } finally {
      options.sensitiveKeyPattern = DEFAULT_SENSITIVE_KEY;
    }
  });
});
