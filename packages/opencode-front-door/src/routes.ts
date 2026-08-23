import { "authorization.binding_adapter.v1" as authorizationBindingAdapter } from "./authorization/binding-adapter.ts";
import { "authorization.observer.v1" as authorizationObserver } from "./authorization/observer.ts";
import { "authorization.server_creation.v1" as authorizationServerCreation } from "./authorization/server-creation.ts";
import { "authorization.tui.v1" as authorizationTui } from "./authorization/tui.ts";
import {
  DENY_WITHOUT_PARSING_SCHEMA_ID,
  DIRECTORY_HEADER_SCHEMA_ID,
  DIRECTORY_JSON_HEADER_SCHEMA_ID,
  EMPTY_BODY_SCHEMA_ID,
  EMPTY_QUERY_SCHEMA_ID,
  PATH_NORMALIZATION_SCHEMA_ID,
  PROMPT_ASYNC_BODY_SCHEMA_ID,
  ROUTE_SCHEMA_IDS,
} from "./contracts.ts";
import { "listener.binding_adapter.v1" as listenerBindingAdapter } from "./listeners/binding-adapter.ts";
import { "listener.observer.v1" as listenerObserver } from "./listeners/observer.ts";
import { "listener.server_creation.v1" as listenerServerCreation } from "./listeners/server-creation.ts";
import { "listener.tui.v1" as listenerTui } from "./listeners/tui.ts";
import { createRouteRegistryBuilder } from "./registry.ts";
import { "target.deny_http.v1" as targetDenyHttp } from "./targets/deny-http.ts";
import { "target.deny_upgrade.v1" as targetDenyUpgrade } from "./targets/deny-upgrade.ts";
import { "target.legacy_event.v1" as targetLegacyEvent } from "./targets/legacy-event.ts";
import { "target.prompt_async.v1" as targetPromptAsync } from "./targets/prompt-async.ts";
import { "target.session_get.v1" as targetSessionGet } from "./targets/session-get.ts";
import { "target.session_list.v1" as targetSessionList } from "./targets/session-list.ts";
import { "target.session_messages.v1" as targetSessionMessages } from "./targets/session-messages.ts";
import { "target.session_status.v1" as targetSessionStatus } from "./targets/session-status.ts";

const { defineRoute, seal } = createRouteRegistryBuilder();

defineRoute({
  entryIndex: 0,
  frontDoorKind: "tui",
  source: "fallback",
  transport: "http",
  nativeMethod: "*",
  canonicalPathTemplate: "*",
  routeParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  pathNormalizationSchemaId: PATH_NORMALIZATION_SCHEMA_ID,
  queryParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  headerParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  bodyParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  surfaceBinding: { kind: "wrapper", wrapperKind: "http_fallback_deny" },
  listener: listenerTui,
  authorization: authorizationTui,
  target: targetDenyHttp,
  registrationOrder: 0,
  matchPriority: 0,
  fallbackOnly: true,
});

defineRoute({
  entryIndex: 1,
  frontDoorKind: "tui",
  source: "upgrade",
  transport: "websocket",
  nativeMethod: "*",
  canonicalPathTemplate: "*",
  routeParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  pathNormalizationSchemaId: PATH_NORMALIZATION_SCHEMA_ID,
  queryParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  headerParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  bodyParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  surfaceBinding: { kind: "wrapper", wrapperKind: "websocket_upgrade_deny" },
  listener: listenerTui,
  authorization: authorizationTui,
  target: targetDenyUpgrade,
  registrationOrder: 1,
  matchPriority: 0,
  fallbackOnly: true,
});

defineRoute({
  entryIndex: 2,
  frontDoorKind: "binding_adapter",
  source: "openapi",
  transport: "http",
  nativeMethod: "POST",
  canonicalPathTemplate: "/session/{sessionID}/prompt_async",
  routeParserSchemaId: ROUTE_SCHEMA_IDS.promptAsync,
  pathNormalizationSchemaId: PATH_NORMALIZATION_SCHEMA_ID,
  queryParserSchemaId: EMPTY_QUERY_SCHEMA_ID,
  headerParserSchemaId: DIRECTORY_JSON_HEADER_SCHEMA_ID,
  bodyParserSchemaId: PROMPT_ASYNC_BODY_SCHEMA_ID,
  surfaceBinding: { kind: "openapi_operation" },
  listener: listenerBindingAdapter,
  authorization: authorizationBindingAdapter,
  target: targetPromptAsync,
  registrationOrder: 2,
  matchPriority: 500,
  fallbackOnly: false,
});

defineRoute({
  entryIndex: 3,
  frontDoorKind: "binding_adapter",
  source: "fallback",
  transport: "http",
  nativeMethod: "*",
  canonicalPathTemplate: "*",
  routeParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  pathNormalizationSchemaId: PATH_NORMALIZATION_SCHEMA_ID,
  queryParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  headerParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  bodyParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  surfaceBinding: { kind: "wrapper", wrapperKind: "http_fallback_deny" },
  listener: listenerBindingAdapter,
  authorization: authorizationBindingAdapter,
  target: targetDenyHttp,
  registrationOrder: 3,
  matchPriority: 0,
  fallbackOnly: true,
});

defineRoute({
  entryIndex: 4,
  frontDoorKind: "binding_adapter",
  source: "upgrade",
  transport: "websocket",
  nativeMethod: "*",
  canonicalPathTemplate: "*",
  routeParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  pathNormalizationSchemaId: PATH_NORMALIZATION_SCHEMA_ID,
  queryParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  headerParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  bodyParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  surfaceBinding: { kind: "wrapper", wrapperKind: "websocket_upgrade_deny" },
  listener: listenerBindingAdapter,
  authorization: authorizationBindingAdapter,
  target: targetDenyUpgrade,
  registrationOrder: 4,
  matchPriority: 0,
  fallbackOnly: true,
});

defineRoute({
  entryIndex: 5,
  frontDoorKind: "server_creation",
  source: "fallback",
  transport: "http",
  nativeMethod: "*",
  canonicalPathTemplate: "*",
  routeParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  pathNormalizationSchemaId: PATH_NORMALIZATION_SCHEMA_ID,
  queryParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  headerParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  bodyParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  surfaceBinding: { kind: "wrapper", wrapperKind: "http_fallback_deny" },
  listener: listenerServerCreation,
  authorization: authorizationServerCreation,
  target: targetDenyHttp,
  registrationOrder: 5,
  matchPriority: 0,
  fallbackOnly: true,
});

defineRoute({
  entryIndex: 6,
  frontDoorKind: "server_creation",
  source: "upgrade",
  transport: "websocket",
  nativeMethod: "*",
  canonicalPathTemplate: "*",
  routeParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  pathNormalizationSchemaId: PATH_NORMALIZATION_SCHEMA_ID,
  queryParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  headerParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  bodyParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  surfaceBinding: { kind: "wrapper", wrapperKind: "websocket_upgrade_deny" },
  listener: listenerServerCreation,
  authorization: authorizationServerCreation,
  target: targetDenyUpgrade,
  registrationOrder: 6,
  matchPriority: 0,
  fallbackOnly: true,
});

defineRoute({
  entryIndex: 7,
  frontDoorKind: "observer",
  source: "openapi",
  transport: "http",
  nativeMethod: "GET",
  canonicalPathTemplate: "/session/status",
  routeParserSchemaId: ROUTE_SCHEMA_IDS.sessionStatus,
  pathNormalizationSchemaId: PATH_NORMALIZATION_SCHEMA_ID,
  queryParserSchemaId: EMPTY_QUERY_SCHEMA_ID,
  headerParserSchemaId: DIRECTORY_HEADER_SCHEMA_ID,
  bodyParserSchemaId: EMPTY_BODY_SCHEMA_ID,
  surfaceBinding: { kind: "openapi_operation" },
  listener: listenerObserver,
  authorization: authorizationObserver,
  target: targetSessionStatus,
  registrationOrder: 7,
  matchPriority: 500,
  fallbackOnly: false,
});

defineRoute({
  entryIndex: 8,
  frontDoorKind: "observer",
  source: "openapi",
  transport: "http",
  nativeMethod: "GET",
  canonicalPathTemplate: "/session/{sessionID}/message",
  routeParserSchemaId: ROUTE_SCHEMA_IDS.sessionMessageList,
  pathNormalizationSchemaId: PATH_NORMALIZATION_SCHEMA_ID,
  queryParserSchemaId: EMPTY_QUERY_SCHEMA_ID,
  headerParserSchemaId: DIRECTORY_HEADER_SCHEMA_ID,
  bodyParserSchemaId: EMPTY_BODY_SCHEMA_ID,
  surfaceBinding: { kind: "openapi_operation" },
  listener: listenerObserver,
  authorization: authorizationObserver,
  target: targetSessionMessages,
  registrationOrder: 8,
  matchPriority: 400,
  fallbackOnly: false,
});

defineRoute({
  entryIndex: 9,
  frontDoorKind: "observer",
  source: "openapi",
  transport: "http",
  nativeMethod: "GET",
  canonicalPathTemplate: "/session/{sessionID}",
  routeParserSchemaId: ROUTE_SCHEMA_IDS.sessionGet,
  pathNormalizationSchemaId: PATH_NORMALIZATION_SCHEMA_ID,
  queryParserSchemaId: EMPTY_QUERY_SCHEMA_ID,
  headerParserSchemaId: DIRECTORY_HEADER_SCHEMA_ID,
  bodyParserSchemaId: EMPTY_BODY_SCHEMA_ID,
  surfaceBinding: { kind: "openapi_operation" },
  listener: listenerObserver,
  authorization: authorizationObserver,
  target: targetSessionGet,
  registrationOrder: 9,
  matchPriority: 300,
  fallbackOnly: false,
});

defineRoute({
  entryIndex: 10,
  frontDoorKind: "observer",
  source: "openapi",
  transport: "http",
  nativeMethod: "GET",
  canonicalPathTemplate: "/session",
  routeParserSchemaId: ROUTE_SCHEMA_IDS.sessionList,
  pathNormalizationSchemaId: PATH_NORMALIZATION_SCHEMA_ID,
  queryParserSchemaId: EMPTY_QUERY_SCHEMA_ID,
  headerParserSchemaId: DIRECTORY_HEADER_SCHEMA_ID,
  bodyParserSchemaId: EMPTY_BODY_SCHEMA_ID,
  surfaceBinding: { kind: "openapi_operation" },
  listener: listenerObserver,
  authorization: authorizationObserver,
  target: targetSessionList,
  registrationOrder: 10,
  matchPriority: 200,
  fallbackOnly: false,
});

defineRoute({
  entryIndex: 11,
  frontDoorKind: "observer",
  source: "openapi",
  transport: "stream",
  nativeMethod: "GET",
  canonicalPathTemplate: "/event",
  routeParserSchemaId: ROUTE_SCHEMA_IDS.legacyEvent,
  pathNormalizationSchemaId: PATH_NORMALIZATION_SCHEMA_ID,
  queryParserSchemaId: EMPTY_QUERY_SCHEMA_ID,
  headerParserSchemaId: DIRECTORY_HEADER_SCHEMA_ID,
  bodyParserSchemaId: EMPTY_BODY_SCHEMA_ID,
  surfaceBinding: { kind: "openapi_operation" },
  listener: listenerObserver,
  authorization: authorizationObserver,
  target: targetLegacyEvent,
  registrationOrder: 11,
  matchPriority: 100,
  fallbackOnly: false,
});

defineRoute({
  entryIndex: 12,
  frontDoorKind: "observer",
  source: "fallback",
  transport: "http",
  nativeMethod: "*",
  canonicalPathTemplate: "*",
  routeParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  pathNormalizationSchemaId: PATH_NORMALIZATION_SCHEMA_ID,
  queryParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  headerParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  bodyParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  surfaceBinding: { kind: "wrapper", wrapperKind: "http_fallback_deny" },
  listener: listenerObserver,
  authorization: authorizationObserver,
  target: targetDenyHttp,
  registrationOrder: 12,
  matchPriority: 0,
  fallbackOnly: true,
});

defineRoute({
  entryIndex: 13,
  frontDoorKind: "observer",
  source: "upgrade",
  transport: "websocket",
  nativeMethod: "*",
  canonicalPathTemplate: "*",
  routeParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  pathNormalizationSchemaId: PATH_NORMALIZATION_SCHEMA_ID,
  queryParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  headerParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  bodyParserSchemaId: DENY_WITHOUT_PARSING_SCHEMA_ID,
  surfaceBinding: { kind: "wrapper", wrapperKind: "websocket_upgrade_deny" },
  listener: listenerObserver,
  authorization: authorizationObserver,
  target: targetDenyUpgrade,
  registrationOrder: 13,
  matchPriority: 0,
  fallbackOnly: true,
});

export const ROUTE_REGISTRY = seal();
