import { describe, expect, it } from "vitest";
import type { CapturedRequestHead, FrontDoorRole, RawHeaderPair } from "../src/contracts.ts";
import { rawBodyFreeResponse } from "../src/default-deny.ts";
import { encodeCanonicalJsonString } from "../src/request-body.ts";
import { ROUTE_REGISTRY } from "../src/routes.ts";
import { planOrdinaryRequest, planUpgradeRequest } from "../src/server.ts";
import { planBufferedUpstreamResponse, planStreamUpstreamResponse } from "../src/upstream-plan.ts";

const listenerAuthority = "127.0.0.1:3210";
const targetOrigin = "http://127.0.0.1:4321";
const messageID = `msg_${Buffer.alloc(16, 5).toString("base64url")}`;

function promptBody(text: string): Uint8Array<ArrayBuffer> {
  return Buffer.concat([
    Buffer.from(`{"messageID":"${messageID}","parts":[{"type":"text","text":`),
    Buffer.from(encodeCanonicalJsonString(text)),
    Buffer.from("}]}"),
  ]);
}

function captured(
  method: string,
  rawTarget: string,
  headers: readonly RawHeaderPair[],
): CapturedRequestHead {
  return Object.freeze({ method, rawTarget, httpVersion: "HTTP/1.1", rawHeaders: headers });
}

function plan(
  role: FrontDoorRole,
  method: string,
  path: string,
  headers: readonly RawHeaderPair[],
  body = new Uint8Array(0),
) {
  return planOrdinaryRequest(ROUTE_REGISTRY, {
    role,
    captured: captured(method, path, headers),
    nodeMethod: method,
    nodeUrl: path,
    nodeHttpVersion: "1.1",
    nodeRawHeaders: headers.flatMap(({ name, value }) => [name, value]),
    listenerAuthority,
    body,
    targetOrigin,
  });
}

const framing = [
  { name: "Host", value: listenerAuthority },
  { name: "Connection", value: "close" },
] as const;
const getHeaders = [...framing, { name: "X-OpenCode-Directory", value: "/work" }] as const;

describe("role resolution and upstream request plans", () => {
  it("permits only prompt_async for the binding adapter", () => {
    const body = promptBody("hello");
    const headers = [
      ...framing,
      { name: "Content-Type", value: "application/json" },
      { name: "X-OpenCode-Directory", value: "/work" },
      { name: "Content-Length", value: String(body.length) },
    ];
    expect(plan("binding_adapter", "POST", "/session/ses_A1/prompt_async", headers, body)).toEqual({
      kind: "upstream",
      transport: "http",
      host: "127.0.0.1",
      port: 4321,
      method: "POST",
      path: "/session/ses_A1/prompt_async",
      headers: [
        ["host", "127.0.0.1:4321"],
        ["connection", "close"],
        ["accept", "application/json"],
        ["content-type", "application/json"],
        ["x-opencode-directory", "/work"],
        ["content-length", String(body.length)],
      ],
      body: new Uint8Array(body),
      connectAndHeaderTimeoutMs: 10_000,
      bufferedResponseTimeoutMs: 30_000,
    });
    expect(plan("binding_adapter", "POST", "/session", getHeaders)).toMatchObject({
      kind: "body_free",
      status: 404,
    });
  });

  it("selects the five observer rows and nothing else", () => {
    const selected = [
      ["/session/status", "http"],
      ["/session/ses_A/message", "http"],
      ["/session/ses_A", "http"],
      ["/session", "http"],
      ["/event", "stream"],
    ] as const;
    for (const [path, transport] of selected) {
      expect(plan("observer", "GET", path, getHeaders)).toMatchObject({
        kind: "upstream",
        transport,
        method: "GET",
        path,
      });
    }
    expect(plan("observer", "POST", "/session", getHeaders)).toMatchObject({
      kind: "body_free",
      status: 404,
    });
    expect(plan("tui", "GET", "/session", framing)).toMatchObject({
      kind: "body_free",
      status: 404,
    });
    expect(plan("server_creation", "GET", "/session", framing)).toMatchObject({
      kind: "body_free",
      status: 404,
    });
    expect(
      plan("tui", "POST", "/unselected", framing, Uint8Array.of(0xff, 0xfe, 0xfd)),
    ).toMatchObject({ kind: "body_free", status: 404 });
  });

  it("rejects malformed semantics before any upstream plan", () => {
    expect(plan("observer", "GET", "/session?directory=/work", getHeaders)).toMatchObject({
      kind: "body_free",
      status: 400,
    });
    expect(
      plan("observer", "GET", "/session", [
        ...getHeaders,
        { name: "X-HTTP-Method-Override", value: "POST" },
      ]),
    ).toMatchObject({ kind: "body_free", status: 400 });
    const mismatched = planOrdinaryRequest(ROUTE_REGISTRY, {
      role: "observer",
      captured: captured("GET", "/session", getHeaders),
      nodeMethod: "POST",
      nodeUrl: "/session",
      nodeHttpVersion: "1.1",
      nodeRawHeaders: getHeaders.flatMap(({ name, value }) => [name, value]),
      listenerAuthority,
      body: new Uint8Array(0),
      targetOrigin,
    });
    expect(mismatched).toMatchObject({ kind: "body_free", status: 400 });
  });
});

describe("default-deny plans", () => {
  it("uses exact body-free and raw 400/404 shapes", () => {
    expect(Buffer.from(rawBodyFreeResponse(400)).toString("ascii")).toBe(
      "HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n",
    );
    expect(Buffer.from(rawBodyFreeResponse(404)).toString("ascii")).toBe(
      "HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n",
    );
  });

  it("routes valid upgrades only to the role's deny wrapper", () => {
    const upgradeHead = captured("GET", "/session", [
      { name: "Host", value: listenerAuthority },
      { name: "Connection", value: "Upgrade" },
      { name: "Upgrade", value: "websocket" },
    ]);
    for (const role of ["tui", "binding_adapter", "server_creation", "observer"] as const) {
      expect(
        planUpgradeRequest(ROUTE_REGISTRY, role, upgradeHead, listenerAuthority, targetOrigin),
      ).toMatchObject({ kind: "body_free", status: 404 });
    }
    expect(
      planUpgradeRequest(
        ROUTE_REGISTRY,
        "observer",
        captured("GET", "/session", [{ name: "Host", value: "elsewhere" }]),
        listenerAuthority,
        targetOrigin,
      ),
    ).toMatchObject({ kind: "body_free", status: 400 });
  });
});

describe("upstream response plans", () => {
  it("buffers before preserving a valid final status", () => {
    expect(
      planBufferedUpstreamResponse({ status: 201, upgraded: false, body: Buffer.from("{}") }),
    ).toEqual({
      status: 201,
      headers: [
        ["content-type", "application/json"],
        ["content-length", "2"],
        ["connection", "close"],
      ],
      body: new Uint8Array(Buffer.from("{}")),
    });
    expect(
      planBufferedUpstreamResponse({ status: 204, upgraded: false, body: Buffer.alloc(0) }),
    ).toEqual({
      status: 204,
      headers: [["connection", "close"]],
      body: new Uint8Array(0),
    });
    expect(() =>
      planBufferedUpstreamResponse({ status: 204, upgraded: false, body: Buffer.from("x") }),
    ).toThrow();
    expect(() =>
      planBufferedUpstreamResponse({ status: 200, upgraded: true, body: Buffer.alloc(0) }),
    ).toThrow();
  });

  it("admits only exact status-200 event-stream media type", () => {
    expect(planStreamUpstreamResponse(200, "Text/Event-Stream; charset=utf-8")).toEqual({
      status: 200,
      headers: [
        ["content-type", "text/event-stream"],
        ["cache-control", "no-cache"],
        ["connection", "close"],
      ],
      stream: true,
    });
    expect(() => planStreamUpstreamResponse(201, "text/event-stream")).toThrow();
    expect(() => planStreamUpstreamResponse(200, "application/json")).toThrow();
  });
});
