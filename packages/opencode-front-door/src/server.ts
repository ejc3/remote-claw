import {
  createServer,
  request as createUpstreamRequest,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import type { Socket } from "node:net";
import {
  type CanonicalRequestFacts,
  type CapturedRequestHead,
  EMPTY_BODY_SCHEMA_ID,
  type FrontDoorPlan,
  type FrontDoorRole,
  PROMPT_ASYNC_BODY_SCHEMA_ID,
  type RegisteredRouteV1,
  reject,
} from "./contracts.ts";
import { bodyFreeResponse, rawBodyFreeResponse } from "./default-deny.ts";
import { installRawRequestCapture, type RawRequestCapture } from "./raw-request-capture.ts";
import type { SealedRouteRegistryV1 } from "./registry.ts";
import {
  expectedBodyLength,
  parseEmptyBody,
  parsePromptBody,
  RequestBodyError,
} from "./request-body.ts";
import { isMethodOverrideHeader, parseOrdinaryHeaders } from "./request-headers.ts";
import { matchRoutePath, normalizeRequestTarget } from "./request-target.ts";
import {
  type BufferedDownstreamPlan,
  planBufferedUpstreamResponse,
  planStreamUpstreamResponse,
} from "./upstream-plan.ts";

export interface OrdinaryRequestInput {
  readonly role: FrontDoorRole;
  readonly captured: CapturedRequestHead;
  readonly nodeMethod: string;
  readonly nodeUrl: string;
  readonly nodeHttpVersion: string;
  readonly nodeRawHeaders: readonly string[];
  readonly listenerAuthority: string;
  readonly body: Uint8Array;
  readonly targetOrigin: string;
}

function emptyFacts(method: string, path: string): CanonicalRequestFacts {
  return Object.freeze({ method, path, sessionID: null, directory: "", body: null });
}

export function planOrdinaryRequest(
  registry: SealedRouteRegistryV1,
  input: OrdinaryRequestInput,
): FrontDoorPlan {
  try {
    if (
      input.captured.method !== input.nodeMethod ||
      input.captured.rawTarget !== input.nodeUrl ||
      input.nodeHttpVersion !== "1.1"
    ) {
      reject("raw request capture disagrees with Node's parser");
    }
    if (input.captured.rawHeaders.some((pair) => isMethodOverrideHeader(pair.name))) {
      reject("method override headers are forbidden");
    }
    const target = normalizeRequestTarget(input.captured.method, input.captured.rawTarget);
    const route = registry.resolve(input.role, "ordinary_http", target.method, target.path);
    const headers = parseOrdinaryHeaders(
      input.captured.rawHeaders,
      input.nodeRawHeaders,
      input.listenerAuthority,
      route.declaration.headerParserSchemaId,
    );
    if (route.declaration.source === "fallback") {
      return route.listener.dispatch(
        route.declaration,
        route.authorization,
        route.target,
        emptyFacts(target.method, target.path),
        input.targetOrigin,
      );
    }
    if (route.declaration.source !== "openapi")
      reject("ordinary request selected a non-HTTP route");
    const matched = matchRoutePath(route.declaration.routeParserSchemaId, target.path);
    if (matched === null) reject("selected route parser does not match the request path");
    if (headers.directory === null) reject("positive route lacks a canonical directory");
    let body = null;
    if (route.declaration.bodyParserSchemaId === EMPTY_BODY_SCHEMA_ID) {
      parseEmptyBody(headers.contentLengthText, input.body);
    } else if (route.declaration.bodyParserSchemaId === PROMPT_ASYNC_BODY_SCHEMA_ID) {
      body = parsePromptBody(headers.contentLengthText, input.body);
    } else {
      reject("positive route has an unknown body parser");
    }
    const request: CanonicalRequestFacts = Object.freeze({
      method: target.method,
      path: target.path,
      sessionID: matched.sessionID,
      directory: headers.directory,
      body,
    });
    return route.listener.dispatch(
      route.declaration,
      route.authorization,
      route.target,
      request,
      input.targetOrigin,
    );
  } catch (error) {
    if (error instanceof RequestBodyError && error.status === 413) return bodyFreeResponse(413);
    return bodyFreeResponse(400);
  }
}

export function planUpgradeRequest(
  registry: SealedRouteRegistryV1,
  role: FrontDoorRole,
  captured: CapturedRequestHead,
  listenerAuthority: string,
  targetOrigin: string,
): FrontDoorPlan {
  try {
    const target = normalizeRequestTarget(captured.method, captured.rawTarget);
    const names = new Set<string>();
    let host: string | null = null;
    for (const pair of captured.rawHeaders) {
      const name = pair.name.toLowerCase();
      if (names.has(name)) reject("upgrade contains a duplicate header");
      names.add(name);
      if (name === "host") host = pair.value;
    }
    if (host !== listenerAuthority) reject("upgrade Host differs from inherited listener");
    const route = registry.resolve(role, "upgrade", target.method, target.path);
    return route.listener.dispatch(
      route.declaration,
      route.authorization,
      route.target,
      emptyFacts(target.method, target.path),
      targetOrigin,
    );
  } catch {
    return bodyFreeResponse(400);
  }
}

function listenerAuthority(server: Server): string {
  const address = server.address();
  if (address === null || typeof address === "string" || address.address !== "127.0.0.1") {
    return reject("inherited listener is not exact IPv4 loopback");
  }
  return `127.0.0.1:${address.port}`;
}

async function readBoundedBody(
  request: IncomingMessage,
  maximum: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const value of request) {
    const chunk = Buffer.isBuffer(value) ? value : Buffer.from(value as Uint8Array);
    length += chunk.length;
    if (length > maximum) throw new RequestBodyError(413, "request body exceeds bound");
    chunks.push(chunk);
  }
  return new Uint8Array(Buffer.concat(chunks, length));
}

function writeBodyFree(
  response: ServerResponse,
  plan: Extract<FrontDoorPlan, { kind: "body_free" }>,
): void {
  response.sendDate = false;
  for (const [name, value] of plan.headers) response.setHeader(name, value);
  response.statusCode = plan.status;
  response.end();
}

function writeBuffered(response: ServerResponse, plan: BufferedDownstreamPlan): void {
  response.sendDate = false;
  response.statusCode = plan.status;
  for (const [name, value] of plan.headers) response.setHeader(name, value);
  response.end(plan.body);
}

function headerValue(headers: IncomingHttpHeaders, name: string): string | null {
  const value = headers[name];
  if (typeof value === "string") return value;
  if (Array.isArray(value) && value.length === 1) return value[0] ?? null;
  return null;
}

function executeUpstream(
  plan: Extract<FrontDoorPlan, { kind: "upstream" }>,
  response: ServerResponse,
): void {
  let settled = false;
  const fail = (status: 502 | 504): void => {
    if (settled) {
      response.destroy();
      return;
    }
    settled = true;
    writeBodyFree(response, bodyFreeResponse(status));
  };
  const upstream = createUpstreamRequest(
    {
      host: plan.host,
      port: plan.port,
      method: plan.method,
      path: plan.path,
      headers: Object.fromEntries(plan.headers),
      agent: false,
    },
    (upstreamResponse) => {
      if (plan.transport === "stream") {
        try {
          const downstream = planStreamUpstreamResponse(
            upstreamResponse.statusCode ?? 0,
            headerValue(upstreamResponse.headers, "content-type"),
          );
          if (settled) return upstreamResponse.destroy();
          settled = true;
          response.sendDate = false;
          response.statusCode = downstream.status;
          for (const [name, value] of downstream.headers) response.setHeader(name, value);
          response.useChunkedEncodingByDefault = false;
          response.shouldKeepAlive = false;
          upstreamResponse.on("error", () => {
            upstreamResponse.destroy();
            response.destroy();
          });
          response.on("close", () => upstreamResponse.destroy());
          upstreamResponse.pipe(response);
        } catch {
          upstreamResponse.destroy();
          fail(502);
        }
        return;
      }
      const chunks: Buffer[] = [];
      let length = 0;
      const responseTimer = setTimeout(() => {
        upstreamResponse.destroy();
        fail(504);
      }, plan.bufferedResponseTimeoutMs);
      upstreamResponse.on("data", (chunk: Buffer) => {
        length += chunk.length;
        if (length > 16_777_216) {
          clearTimeout(responseTimer);
          upstreamResponse.destroy();
          fail(502);
        } else {
          chunks.push(chunk);
        }
      });
      upstreamResponse.on("end", () => {
        clearTimeout(responseTimer);
        if (settled) return;
        try {
          const downstream = planBufferedUpstreamResponse({
            status: upstreamResponse.statusCode ?? 0,
            upgraded: false,
            body: Buffer.concat(chunks, length),
          });
          settled = true;
          writeBuffered(response, downstream);
        } catch {
          fail(502);
        }
      });
      upstreamResponse.on("error", () => {
        clearTimeout(responseTimer);
        fail(502);
      });
    },
  );
  const connectTimer = setTimeout(() => {
    upstream.destroy();
    fail(504);
  }, plan.connectAndHeaderTimeoutMs);
  upstream.on("response", () => clearTimeout(connectTimer));
  upstream.on("error", () => {
    clearTimeout(connectTimer);
    fail(502);
  });
  response.on("close", () => upstream.destroy());
  if (plan.body !== null) upstream.end(plan.body);
  else upstream.end();
}

export interface InheritedFrontDoorServer {
  readonly server: Server;
  markReady(): void;
}

export function createInheritedFrontDoorServer(
  role: FrontDoorRole,
  targetOrigin: string,
  registry: SealedRouteRegistryV1,
): InheritedFrontDoorServer {
  const captures = new WeakMap<Socket, RawRequestCapture>();
  let ready = false;
  const server = createServer(
    {
      insecureHTTPParser: false,
      maxHeaderSize: 16_384,
      joinDuplicateHeaders: false,
      requestTimeout: 30_000,
    },
    (request, response) => {
      if (!ready) {
        request.socket.destroy();
        return;
      }
      const capture = captures.get(request.socket);
      const head = capture?.head;
      if (
        capture === undefined ||
        head === null ||
        head === undefined ||
        capture.failure !== null
      ) {
        writeBodyFree(response, bodyFreeResponse(400));
        return;
      }
      let expectedLength: number;
      try {
        if (
          head.method !== (request.method ?? "") ||
          head.rawTarget !== (request.url ?? "") ||
          request.httpVersion !== "1.1" ||
          head.rawHeaders.some((pair) => isMethodOverrideHeader(pair.name))
        ) {
          reject("raw request capture disagrees with Node's parser");
        }
        const target = normalizeRequestTarget(head.method, head.rawTarget);
        const route = registry.resolve(role, "ordinary_http", target.method, target.path);
        const headers = parseOrdinaryHeaders(
          head.rawHeaders,
          request.rawHeaders,
          listenerAuthority(server),
          route.declaration.headerParserSchemaId,
        );
        if (route.declaration.source === "fallback") {
          const deny = route.listener.dispatch(
            route.declaration,
            route.authorization,
            route.target,
            emptyFacts(target.method, target.path),
            targetOrigin,
          );
          if (deny.kind !== "body_free") reject("fallback constructed an upstream plan");
          writeBodyFree(response, deny);
          return;
        }
        if (route.declaration.bodyParserSchemaId === EMPTY_BODY_SCHEMA_ID) {
          if (headers.contentLengthText !== null) reject("body-free route has Content-Length");
          expectedLength = 0;
        } else if (route.declaration.bodyParserSchemaId === PROMPT_ASYNC_BODY_SCHEMA_ID) {
          expectedLength = expectedBodyLength(headers.contentLengthText);
        } else {
          reject("positive route has an unknown body parser");
        }
        capture.setExpectedBodyLength(expectedLength);
      } catch (error) {
        writeBodyFree(
          response,
          bodyFreeResponse(error instanceof RequestBodyError && error.status === 413 ? 413 : 400),
        );
        return;
      }
      void readBoundedBody(request, 1_048_576)
        .then((body) => {
          if (
            body.length !== expectedLength ||
            capture.failure !== null ||
            capture.hasExcessBody ||
            capture.observedBodyBytes !== expectedLength
          ) {
            return writeBodyFree(response, bodyFreeResponse(400));
          }
          const plan = planOrdinaryRequest(registry, {
            role,
            captured: head,
            nodeMethod: request.method ?? "",
            nodeUrl: request.url ?? "",
            nodeHttpVersion: request.httpVersion,
            nodeRawHeaders: request.rawHeaders,
            listenerAuthority: listenerAuthority(server),
            body,
            targetOrigin,
          });
          if (plan.kind === "body_free") writeBodyFree(response, plan);
          else executeUpstream(plan, response);
        })
        .catch((error: unknown) => {
          writeBodyFree(
            response,
            bodyFreeResponse(error instanceof RequestBodyError && error.status === 413 ? 413 : 400),
          );
        });
    },
  );
  server.maxHeadersCount = 0;
  server.prependListener("connection", (socket: Socket) => {
    captures.set(socket, installRawRequestCapture(socket));
  });
  server.on("checkContinue", (_request: IncomingMessage, response: ServerResponse) => {
    if (!ready) {
      response.destroy();
      return;
    }
    writeBodyFree(response, bodyFreeResponse(400));
  });
  server.on("checkExpectation", (_request: IncomingMessage, response: ServerResponse) => {
    if (!ready) {
      response.destroy();
      return;
    }
    writeBodyFree(response, bodyFreeResponse(400));
  });
  server.on("upgrade", (_request: IncomingMessage, socket: Socket) => {
    if (!ready) {
      socket.destroy();
      return;
    }
    const capture = captures.get(socket);
    const head = capture?.head;
    const plan =
      head === null || head === undefined
        ? bodyFreeResponse(400)
        : planUpgradeRequest(registry, role, head, listenerAuthority(server), targetOrigin);
    socket.end(rawBodyFreeResponse(plan.kind === "body_free" && plan.status === 404 ? 404 : 400));
  });
  server.on("connect", (_request: IncomingMessage, socket: Socket) => {
    if (!ready) {
      socket.destroy();
      return;
    }
    socket.end(rawBodyFreeResponse(400));
  });
  server.on("clientError", (_error: Error, socket: Socket) => {
    if (!ready) {
      socket.destroy();
      return;
    }
    if (socket.writable) socket.end(rawBodyFreeResponse(400));
    else socket.destroy();
  });
  return Object.freeze({
    server,
    markReady(): void {
      if (ready) reject("inherited front-door server readiness is one-shot");
      ready = true;
    },
  });
}

export function routeForTesting(
  registry: SealedRouteRegistryV1,
  role: FrontDoorRole,
  method: string,
  path: string,
): RegisteredRouteV1 {
  return registry.resolve(role, "ordinary_http", method, path);
}
