import { ROUTE_SCHEMA_IDS, type RouteParserSchemaId, reject } from "./contracts.ts";

const METHOD_TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Z]+$/;
const PATH_COMPONENT = /^[A-Za-z0-9._~-]+$/;
const SESSION_ID = /^ses_[A-Za-z0-9]{1,128}$/;

export interface NormalizedRequestTarget {
  readonly method: string;
  readonly path: string;
}

export interface RoutePathMatch {
  readonly sessionID: string | null;
}

function byteLength(value: string): number {
  return Buffer.byteLength(value, "utf8");
}

export function normalizeRequestTarget(method: string, rawTarget: string): NormalizedRequestTarget {
  if (method.length === 0 || byteLength(method) > 32 || !METHOD_TOKEN.test(method)) {
    reject("request method is not an exact uppercase HTTP token");
  }
  const length = byteLength(rawTarget);
  if (length < 1 || length > 4_096 || rawTarget[0] !== "/") {
    reject("request target must be a bounded origin-form path");
  }
  for (let index = 0; index < rawTarget.length; index++) {
    const unit = rawTarget.charCodeAt(index);
    if (unit < 0x21 || unit > 0x7e) reject("request target must contain visible ASCII only");
  }
  if (
    rawTarget.includes("?") ||
    rawTarget.includes("#") ||
    rawTarget.includes("%") ||
    rawTarget.includes("\\") ||
    rawTarget.startsWith("//") ||
    (rawTarget !== "/" && rawTarget.endsWith("/"))
  ) {
    reject("request target is not canonical");
  }
  if (rawTarget !== "/") {
    const components = rawTarget.slice(1).split("/");
    for (const component of components) {
      if (component.length === 0 || component === "." || component === "..") {
        reject("request target contains an empty or dot component");
      }
      if (!PATH_COMPONENT.test(component)) reject("request target contains an invalid component");
    }
  }
  return Object.freeze({ method, path: rawTarget });
}

export function matchRoutePath(schemaId: RouteParserSchemaId, path: string): RoutePathMatch | null {
  if (schemaId === ROUTE_SCHEMA_IDS.sessionList && path === "/session") {
    return Object.freeze({ sessionID: null });
  }
  if (schemaId === ROUTE_SCHEMA_IDS.sessionStatus && path === "/session/status") {
    return Object.freeze({ sessionID: null });
  }
  if (schemaId === ROUTE_SCHEMA_IDS.legacyEvent && path === "/event") {
    return Object.freeze({ sessionID: null });
  }

  let suffix: string | null = null;
  if (schemaId === ROUTE_SCHEMA_IDS.promptAsync) suffix = "/prompt_async";
  if (schemaId === ROUTE_SCHEMA_IDS.sessionMessageList) suffix = "/message";
  if (schemaId === ROUTE_SCHEMA_IDS.sessionGet) suffix = "";
  if (suffix === null || !path.startsWith("/session/")) return null;

  const rest = path.slice("/session/".length);
  const sessionID =
    suffix.length === 0 ? rest : rest.endsWith(suffix) ? rest.slice(0, -suffix.length) : "";
  if (!SESSION_ID.test(sessionID)) return null;
  if (suffix.length > 0 && path !== `/session/${sessionID}${suffix}`) return null;
  if (suffix.length === 0 && path !== `/session/${sessionID}`) return null;
  return Object.freeze({ sessionID });
}

export function isCanonicalSessionId(value: string): boolean {
  return SESSION_ID.test(value);
}
