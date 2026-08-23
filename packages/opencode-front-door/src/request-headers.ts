import {
  DENY_WITHOUT_PARSING_SCHEMA_ID,
  DIRECTORY_HEADER_SCHEMA_ID,
  DIRECTORY_JSON_HEADER_SCHEMA_ID,
  type HeaderParserSchemaId,
  type RawHeaderPair,
  reject,
} from "./contracts.ts";

const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const DIRECTORY = /^\/[A-Za-z0-9._~/-]*$/;
const ALLOWED_NAMES = new Set([
  "host",
  "connection",
  "content-length",
  "content-type",
  "x-opencode-directory",
]);

export interface ParsedRequestHeaders {
  readonly directory: string | null;
  readonly contentLengthText: string | null;
  readonly semanticHeaders: readonly (readonly [string, string])[];
}

function validateDirectory(value: string): string {
  const length = Buffer.byteLength(value, "utf8");
  if (length < 1 || length > 4_095 || !DIRECTORY.test(value)) {
    reject("x-opencode-directory is outside the selected ASCII path grammar");
  }
  if (value !== "/") {
    if (value.endsWith("/")) reject("x-opencode-directory has a trailing slash");
    for (const component of value.slice(1).split("/")) {
      if (component.length === 0 || component === "." || component === "..") {
        reject("x-opencode-directory has an empty or dot component");
      }
    }
  }
  return value;
}

function compareNodeRawHeaders(
  pairs: readonly RawHeaderPair[],
  nodeRawHeaders: readonly string[],
): void {
  if (nodeRawHeaders.length !== pairs.length * 2 || nodeRawHeaders.length > 16) {
    reject("Node rawHeaders differs from the captured header vector");
  }
  for (let index = 0; index < pairs.length; index++) {
    const pair = pairs[index];
    if (
      pair === undefined ||
      nodeRawHeaders[index * 2] !== pair.name ||
      nodeRawHeaders[index * 2 + 1] !== pair.value
    ) {
      reject("Node rawHeaders differs from the captured octets");
    }
  }
}

export function parseOrdinaryHeaders(
  pairs: readonly RawHeaderPair[],
  nodeRawHeaders: readonly string[],
  expectedAuthority: string,
  schemaId: HeaderParserSchemaId,
): ParsedRequestHeaders {
  if (pairs.length > 8) reject("request has more than eight header pairs");
  compareNodeRawHeaders(pairs, nodeRawHeaders);

  const values = new Map<string, string>();
  for (const pair of pairs) {
    if (!HEADER_NAME.test(pair.name)) reject("request contains an invalid header name");
    if (/[\0\r\n]/u.test(pair.value)) reject("request contains a framed header value");
    const name = pair.name.toLowerCase();
    if (values.has(name)) reject("request contains a duplicate header name");
    if (!ALLOWED_NAMES.has(name)) reject("request contains an unselected header");
    values.set(name, pair.value);
  }

  if (values.get("host") !== expectedAuthority)
    reject("Host does not match the inherited listener");
  if (values.get("connection") !== "close") reject("Connection must be exactly close");

  const contentLengthText = values.get("content-length") ?? null;
  const contentType = values.get("content-type") ?? null;
  const directoryValue = values.get("x-opencode-directory") ?? null;

  if (schemaId === DENY_WITHOUT_PARSING_SCHEMA_ID) {
    return Object.freeze({
      directory: null,
      contentLengthText: null,
      semanticHeaders: Object.freeze([]),
    });
  }
  if (directoryValue === null) reject("selected request lacks x-opencode-directory");
  const directory = validateDirectory(directoryValue);

  if (schemaId === DIRECTORY_HEADER_SCHEMA_ID) {
    if (contentType !== null) reject("GET/stream request contains content-type");
    return Object.freeze({
      directory,
      contentLengthText,
      semanticHeaders: Object.freeze([Object.freeze(["x-opencode-directory", directory] as const)]),
    });
  }
  if (schemaId !== DIRECTORY_JSON_HEADER_SCHEMA_ID) reject("unknown header parser schema");
  if (contentType !== "application/json") reject("prompt request has the wrong content-type");
  return Object.freeze({
    directory,
    contentLengthText,
    semanticHeaders: Object.freeze([
      Object.freeze(["content-type", "application/json"] as const),
      Object.freeze(["x-opencode-directory", directory] as const),
    ]),
  });
}

export function isMethodOverrideHeader(name: string): boolean {
  const folded = name.toLowerCase();
  return folded === "x-http-method-override" || folded === "x-method-override";
}
