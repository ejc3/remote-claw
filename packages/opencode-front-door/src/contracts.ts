export const FRONT_DOOR_ROLES = ["tui", "binding_adapter", "server_creation", "observer"] as const;

export type FrontDoorRole = (typeof FRONT_DOOR_ROLES)[number];
export type FrontDoorSource = "openapi" | "fallback" | "upgrade";
export type FrontDoorTransport = "http" | "stream" | "websocket";
export type WrapperKind = "http_fallback_deny" | "websocket_upgrade_deny";

export const PATH_NORMALIZATION_SCHEMA_ID =
  "remote-claw/opencode-front-door-path-normalization/v1" as const;
export const EMPTY_QUERY_SCHEMA_ID = "remote-claw/http-empty-query/v1" as const;
export const DIRECTORY_HEADER_SCHEMA_ID = "remote-claw/opencode-directory-header/v1" as const;
export const DIRECTORY_JSON_HEADER_SCHEMA_ID =
  "remote-claw/opencode-directory-json-header/v1" as const;
export const EMPTY_BODY_SCHEMA_ID = "remote-claw/http-empty-body/v1" as const;
export const PROMPT_ASYNC_BODY_SCHEMA_ID = "remote-claw/opencode-prompt-async-request/v1" as const;
export const DENY_WITHOUT_PARSING_SCHEMA_ID =
  "remote-claw/front-door-deny-without-parsing/v1" as const;

export const ROUTE_SCHEMA_IDS = {
  promptAsync: "remote-claw/opencode-front-door-route/prompt-async/v1",
  sessionList: "remote-claw/opencode-front-door-route/session-list/v1",
  sessionGet: "remote-claw/opencode-front-door-route/session-get/v1",
  sessionMessageList: "remote-claw/opencode-front-door-route/session-message-list/v1",
  sessionStatus: "remote-claw/opencode-front-door-route/session-status/v1",
  legacyEvent: "remote-claw/opencode-front-door-route/legacy-event/v1",
} as const;

export type RouteParserSchemaId =
  | (typeof ROUTE_SCHEMA_IDS)[keyof typeof ROUTE_SCHEMA_IDS]
  | typeof DENY_WITHOUT_PARSING_SCHEMA_ID;
export type QueryParserSchemaId =
  | typeof EMPTY_QUERY_SCHEMA_ID
  | typeof DENY_WITHOUT_PARSING_SCHEMA_ID;
export type HeaderParserSchemaId =
  | typeof DIRECTORY_HEADER_SCHEMA_ID
  | typeof DIRECTORY_JSON_HEADER_SCHEMA_ID
  | typeof DENY_WITHOUT_PARSING_SCHEMA_ID;
export type BodyParserSchemaId =
  | typeof EMPTY_BODY_SCHEMA_ID
  | typeof PROMPT_ASYNC_BODY_SCHEMA_ID
  | typeof DENY_WITHOUT_PARSING_SCHEMA_ID;

export type CompiledSurfaceBindingV1 =
  | { readonly kind: "openapi_operation" }
  | { readonly kind: "wrapper"; readonly wrapperKind: WrapperKind };

export interface CompiledRouteDeclarationV1 {
  readonly entryIndex: number;
  readonly frontDoorKind: FrontDoorRole;
  readonly source: FrontDoorSource;
  readonly transport: FrontDoorTransport;
  readonly nativeMethod: string;
  readonly canonicalPathTemplate: string;
  readonly routeParserSchemaId: RouteParserSchemaId;
  readonly pathNormalizationSchemaId: typeof PATH_NORMALIZATION_SCHEMA_ID;
  readonly queryParserSchemaId: QueryParserSchemaId;
  readonly headerParserSchemaId: HeaderParserSchemaId;
  readonly bodyParserSchemaId: BodyParserSchemaId;
  readonly surfaceBinding: CompiledSurfaceBindingV1;
  readonly listenerSymbolId: string;
  readonly authorizationSymbolId: string;
  readonly targetSymbolId: string;
  readonly registrationOrder: number;
  readonly matchPriority: number;
  readonly fallbackOnly: boolean;
}

export interface RawHeaderPair {
  readonly name: string;
  readonly value: string;
}

export interface CapturedRequestHead {
  readonly method: string;
  readonly rawTarget: string;
  readonly httpVersion: "HTTP/1.1";
  readonly rawHeaders: readonly RawHeaderPair[];
}

export interface ParsedPromptBody {
  readonly messageID: string;
  readonly text: string;
  readonly canonicalBytes: Uint8Array<ArrayBuffer>;
}

export interface CanonicalRequestFacts {
  readonly method: string;
  readonly path: string;
  readonly sessionID: string | null;
  readonly directory: string;
  readonly body: ParsedPromptBody | null;
}

export interface UpstreamRequestPlan {
  readonly kind: "upstream";
  readonly transport: "http" | "stream";
  readonly host: "127.0.0.1";
  readonly port: number;
  readonly method: "GET" | "POST";
  readonly path: string;
  readonly headers: readonly (readonly [string, string])[];
  readonly body: Uint8Array<ArrayBuffer> | null;
  readonly connectAndHeaderTimeoutMs: 10_000;
  readonly bufferedResponseTimeoutMs: 30_000;
}

export interface BodyFreeResponsePlan {
  readonly kind: "body_free";
  readonly status: 400 | 404 | 413 | 502 | 504;
  readonly headers: readonly (readonly ["connection" | "content-length", string])[];
  readonly body: Uint8Array<ArrayBuffer>;
}

export type FrontDoorPlan = UpstreamRequestPlan | BodyFreeResponsePlan;

export interface AuthorizationImplementation {
  readonly symbolId: string;
  readonly role: FrontDoorRole;
  authorize(
    declaration: CompiledRouteDeclarationV1,
    request: CanonicalRequestFacts,
  ): CanonicalRequestFacts;
}

export interface TargetImplementation {
  readonly symbolId: string;
  plan(
    declaration: CompiledRouteDeclarationV1,
    request: CanonicalRequestFacts,
    targetOrigin: string,
  ): FrontDoorPlan;
}

export interface ListenerImplementation {
  readonly symbolId: string;
  readonly role: FrontDoorRole;
  dispatch(
    declaration: CompiledRouteDeclarationV1,
    authorization: AuthorizationImplementation,
    target: TargetImplementation,
    request: CanonicalRequestFacts,
    targetOrigin: string,
  ): FrontDoorPlan;
}

export interface RegisteredRouteV1 {
  readonly declaration: CompiledRouteDeclarationV1;
  readonly listener: ListenerImplementation;
  readonly authorization: AuthorizationImplementation;
  readonly target: TargetImplementation;
}

export function isFrontDoorRole(value: string): value is FrontDoorRole {
  return (FRONT_DOOR_ROLES as readonly string[]).includes(value);
}

export function reject(message: string): never {
  throw new TypeError(message);
}
