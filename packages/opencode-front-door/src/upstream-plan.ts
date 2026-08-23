import { canonicalLoopbackOrigin } from "./canonical.ts";
import type {
  CanonicalRequestFacts,
  CompiledRouteDeclarationV1,
  UpstreamRequestPlan,
} from "./contracts.ts";
import { reject } from "./contracts.ts";

export interface BufferedUpstreamResponse {
  readonly status: number;
  readonly upgraded: boolean;
  readonly body: Uint8Array;
}

export interface BufferedDownstreamPlan {
  readonly status: number;
  readonly headers: readonly (readonly [string, string])[];
  readonly body: Uint8Array<ArrayBuffer>;
}

export interface StreamDownstreamPlan {
  readonly status: 200;
  readonly headers: readonly (readonly [string, string])[];
  readonly stream: true;
}

export function createUpstreamRequestPlan(
  declaration: CompiledRouteDeclarationV1,
  request: CanonicalRequestFacts,
  targetOrigin: string,
): UpstreamRequestPlan {
  if (declaration.source !== "openapi" || declaration.transport === "websocket") {
    reject("only a positive HTTP/stream route can create an upstream plan");
  }
  const { port } = canonicalLoopbackOrigin(targetOrigin);
  const method = declaration.nativeMethod;
  if (method !== "GET" && method !== "POST") reject("selected upstream method is not GET or POST");
  if (request.directory.length === 0) reject("upstream request lacks its selected directory");
  const headers: (readonly [string, string])[] = [
    Object.freeze(["host", `127.0.0.1:${port}`] as const),
    Object.freeze(["connection", "close"] as const),
    Object.freeze([
      "accept",
      declaration.transport === "stream" ? "text/event-stream" : "application/json",
    ] as const),
  ];
  if (method === "POST") headers.push(Object.freeze(["content-type", "application/json"] as const));
  headers.push(Object.freeze(["x-opencode-directory", request.directory] as const));
  let body: Uint8Array<ArrayBuffer> | null = null;
  if (method === "POST") {
    if (request.body === null) reject("prompt route lacks its canonical body");
    body = new Uint8Array(request.body.canonicalBytes);
    headers.push(Object.freeze(["content-length", String(body.length)] as const));
  } else if (request.body !== null) {
    reject("GET/stream route carries a prompt body");
  }
  return Object.freeze({
    kind: "upstream",
    transport: declaration.transport,
    host: "127.0.0.1",
    port,
    method,
    path: request.path,
    headers: Object.freeze(headers),
    body,
    connectAndHeaderTimeoutMs: 10_000,
    bufferedResponseTimeoutMs: 30_000,
  });
}

export function planBufferedUpstreamResponse(
  value: BufferedUpstreamResponse,
): BufferedDownstreamPlan {
  if (
    !Number.isInteger(value.status) ||
    value.status < 200 ||
    value.status > 599 ||
    value.upgraded
  ) {
    reject("upstream response has an invalid final status or upgrade");
  }
  if (value.body.byteLength > 16_777_216) reject("upstream response exceeds 16,777,216 bytes");
  const body = new Uint8Array(value.body);
  if ((value.status === 204 || value.status === 304) && body.length !== 0) {
    reject("body-forbidden upstream status carries bytes");
  }
  if (value.status === 204 || value.status === 304) {
    return Object.freeze({
      status: value.status,
      headers: Object.freeze([Object.freeze(["connection", "close"] as const)]),
      body,
    });
  }
  const headers: (readonly [string, string])[] = [];
  if (body.length > 0) headers.push(Object.freeze(["content-type", "application/json"] as const));
  headers.push(Object.freeze(["content-length", String(body.length)] as const));
  headers.push(Object.freeze(["connection", "close"] as const));
  return Object.freeze({ status: value.status, headers: Object.freeze(headers), body });
}

export function planStreamUpstreamResponse(
  status: number,
  contentType: string | null,
): StreamDownstreamPlan {
  const mediaType = contentType?.split(";", 1)[0]?.trim().toLowerCase();
  if (status !== 200 || mediaType !== "text/event-stream") {
    reject("stream upstream response is not exact status-200 event-stream");
  }
  return Object.freeze({
    status: 200,
    headers: Object.freeze([
      Object.freeze(["content-type", "text/event-stream"] as const),
      Object.freeze(["cache-control", "no-cache"] as const),
      Object.freeze(["connection", "close"] as const),
    ]),
    stream: true,
  });
}
