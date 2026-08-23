import { describe, expect, it } from "vitest";
import {
  DENY_WITHOUT_PARSING_SCHEMA_ID,
  DIRECTORY_HEADER_SCHEMA_ID,
  DIRECTORY_JSON_HEADER_SCHEMA_ID,
  ROUTE_SCHEMA_IDS,
} from "../src/contracts.ts";
import { parseCapturedRequestHead, RawRequestCapture } from "../src/raw-request-capture.ts";
import { parseOrdinaryHeaders } from "../src/request-headers.ts";
import { matchRoutePath, normalizeRequestTarget } from "../src/request-target.ts";

function wire(value: string): Uint8Array<ArrayBuffer> {
  return Buffer.from(value, "latin1");
}

describe("request target and route parsers", () => {
  it("accepts only the six selected route shapes", () => {
    const id = "ses_Az09";
    expect(matchRoutePath(ROUTE_SCHEMA_IDS.promptAsync, `/session/${id}/prompt_async`)).toEqual({
      sessionID: id,
    });
    expect(matchRoutePath(ROUTE_SCHEMA_IDS.sessionList, "/session")).toEqual({ sessionID: null });
    expect(matchRoutePath(ROUTE_SCHEMA_IDS.sessionGet, `/session/${id}`)).toEqual({
      sessionID: id,
    });
    expect(matchRoutePath(ROUTE_SCHEMA_IDS.sessionMessageList, `/session/${id}/message`)).toEqual({
      sessionID: id,
    });
    expect(matchRoutePath(ROUTE_SCHEMA_IDS.sessionStatus, "/session/status")).toEqual({
      sessionID: null,
    });
    expect(matchRoutePath(ROUTE_SCHEMA_IDS.legacyEvent, "/event")).toEqual({ sessionID: null });
    for (const bad of [
      "/session/ses_/prompt_async",
      "/session/ses_a-b/prompt_async",
      "/session/ses_a_b/message",
      "/session/status/message",
      "/session/ses_a/extra",
    ]) {
      expect(matchRoutePath(ROUTE_SCHEMA_IDS.promptAsync, bad), bad).toBeNull();
      expect(matchRoutePath(ROUTE_SCHEMA_IDS.sessionMessageList, bad), bad).toBeNull();
      expect(matchRoutePath(ROUTE_SCHEMA_IDS.sessionGet, bad), bad).toBeNull();
    }
  });

  it("keeps path normalization byte-exact and default closed", () => {
    expect(normalizeRequestTarget("GET", "/A._~-0")).toEqual({ method: "GET", path: "/A._~-0" });
    for (const target of [
      "",
      "http://127.0.0.1/x",
      "*",
      "//x",
      "/x/",
      "/x//y",
      "/./x",
      "/x/..",
      "/x?q",
      "/x?",
      "/x#f",
      "/x%2f",
      "/x\\y",
      "/café",
      "/x\u0000",
    ]) {
      expect(() => normalizeRequestTarget("GET", target), target).toThrow();
    }
    expect(() => normalizeRequestTarget("get", "/x")).toThrow(/uppercase/u);
  });
});

describe("raw pre-parser capture", () => {
  const exact =
    "GET /session HTTP/1.1\r\nHost: 127.0.0.1:3210\r\nConnection: close\r\nX-OpenCode-Directory: /work\r\n\r\n";

  it("captures one chunked request head without consuming body bytes", () => {
    const capture = new RawRequestCapture();
    const bytes = wire(exact);
    for (let index = 0; index < bytes.length; index += 3)
      capture.push(bytes.slice(index, index + 3));
    expect(capture.head).toEqual({
      method: "GET",
      rawTarget: "/session",
      httpVersion: "HTTP/1.1",
      rawHeaders: [
        { name: "Host", value: "127.0.0.1:3210" },
        { name: "Connection", value: "close" },
        { name: "X-OpenCode-Directory", value: "/work" },
      ],
    });
    expect(capture.observedBodyBytes).toBe(0);
    capture.setExpectedBodyLength(0);
    expect(capture.hasExcessBody).toBe(false);
    expect(() => capture.push(wire("GET /second HTTP/1.1\r\n\r\n"))).toThrow(/pipelined/u);
  });

  it("rejects malformed, parser-lossy, duplicate, and oversized framing", () => {
    for (const malformed of [
      "GET  / HTTP/1.1\r\nHost: x\r\n\r\n",
      "GET / HTTP/1.0\r\nHost: x\r\n\r\n",
      "GET / HTTP/1.1\nHost: x\n\n",
      "GET / HTTP/1.1\r\nHost:x\r\n\r\n",
      "GET / HTTP/1.1\r\nHost:  x\r\n\r\n",
      "GET / HTTP/1.1\r\nHost: x \r\n\r\n",
      "GET / HTTP/1.1\r\n folded\r\n\r\n",
    ]) {
      expect(() => parseCapturedRequestHead(wire(malformed)), malformed).toThrow();
    }
    const capture = new RawRequestCapture();
    expect(() => capture.push(wire(`GET / HTTP/1.1\r\nX: ${"a".repeat(16_384)}`))).toThrow(
      /16,384/u,
    );
  });
});

describe("header grammar", () => {
  const common = [
    { name: "Host", value: "127.0.0.1:3210" },
    { name: "Connection", value: "close" },
  ] as const;

  it("constructs the exact GET and POST semantic vectors", () => {
    const getPairs = [...common, { name: "X-OpenCode-Directory", value: "/work/tree" }];
    expect(
      parseOrdinaryHeaders(
        getPairs,
        getPairs.flatMap(({ name, value }) => [name, value]),
        "127.0.0.1:3210",
        DIRECTORY_HEADER_SCHEMA_ID,
      ),
    ).toEqual({
      directory: "/work/tree",
      contentLengthText: null,
      semanticHeaders: [["x-opencode-directory", "/work/tree"]],
    });

    const postPairs = [
      ...common,
      { name: "X-OpenCode-Directory", value: "/" },
      { name: "Content-Type", value: "application/json" },
      { name: "Content-Length", value: "80" },
    ];
    expect(
      parseOrdinaryHeaders(
        postPairs,
        postPairs.flatMap(({ name, value }) => [name, value]),
        "127.0.0.1:3210",
        DIRECTORY_JSON_HEADER_SCHEMA_ID,
      ),
    ).toEqual({
      directory: "/",
      contentLengthText: "80",
      semanticHeaders: [
        ["content-type", "application/json"],
        ["x-opencode-directory", "/"],
      ],
    });
  });

  it("checks the raw vector before any selected semantics", () => {
    const valid = [...common, { name: "X-OpenCode-Directory", value: "/work" }];
    expect(() =>
      parseOrdinaryHeaders(
        valid,
        ["Host", "different", "Connection", "close", "X-OpenCode-Directory", "/work"],
        "127.0.0.1:3210",
        DIRECTORY_HEADER_SCHEMA_ID,
      ),
    ).toThrow(/rawHeaders/u);
    for (const pairs of [
      [...valid, { name: "host", value: "127.0.0.1:3210" }],
      [...valid, { name: "Cookie", value: "x" }],
      [{ name: "Host", value: "elsewhere" }, ...valid.slice(1)],
      [
        { name: "Host", value: "127.0.0.1:3210" },
        { name: "Connection", value: "keep-alive" },
      ],
      [...common, { name: "X-OpenCode-Directory", value: "/a//b" }],
    ]) {
      expect(() =>
        parseOrdinaryHeaders(
          pairs,
          pairs.flatMap(({ name, value }) => [name, value]),
          "127.0.0.1:3210",
          DIRECTORY_HEADER_SCHEMA_ID,
        ),
      ).toThrow();
    }
  });

  it("keeps deny parsing semantic-free after common framing", () => {
    expect(
      parseOrdinaryHeaders(
        common,
        common.flatMap(({ name, value }) => [name, value]),
        "127.0.0.1:3210",
        DENY_WITHOUT_PARSING_SCHEMA_ID,
      ),
    ).toEqual({ directory: null, contentLengthText: null, semanticHeaders: [] });
  });
});
