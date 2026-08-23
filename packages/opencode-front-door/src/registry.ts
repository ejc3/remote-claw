import {
  type AuthorizationImplementation,
  type BodyParserSchemaId,
  type CompiledRouteDeclarationV1,
  type CompiledSurfaceBindingV1,
  DENY_WITHOUT_PARSING_SCHEMA_ID,
  FRONT_DOOR_ROLES,
  type FrontDoorRole,
  type FrontDoorSource,
  type FrontDoorTransport,
  type HeaderParserSchemaId,
  type ListenerImplementation,
  PATH_NORMALIZATION_SCHEMA_ID,
  type QueryParserSchemaId,
  type RegisteredRouteV1,
  type RouteParserSchemaId,
  reject,
  type TargetImplementation,
} from "./contracts.ts";
import { matchRoutePath } from "./request-target.ts";

export interface RouteDefinitionV1 {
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
  readonly listener: ListenerImplementation;
  readonly authorization: AuthorizationImplementation;
  readonly target: TargetImplementation;
  readonly registrationOrder: number;
  readonly matchPriority: number;
  readonly fallbackOnly: boolean;
}

export interface SealedRouteRegistryV1 {
  readonly entries: readonly RegisteredRouteV1[];
  declarationsForRole(role: FrontDoorRole): readonly CompiledRouteDeclarationV1[];
  resolve(
    role: FrontDoorRole,
    eventKind: "ordinary_http" | "upgrade",
    method: string,
    path: string,
  ): RegisteredRouteV1;
}

const ROLE_ORDER = new Map(FRONT_DOOR_ROLES.map((role, index) => [role, index]));

function freezeBinding(value: CompiledSurfaceBindingV1): CompiledSurfaceBindingV1 {
  return value.kind === "openapi_operation"
    ? Object.freeze({ kind: "openapi_operation" })
    : Object.freeze({ kind: "wrapper", wrapperKind: value.wrapperKind });
}

function exactListenerSymbol(role: FrontDoorRole): string {
  return `listener.${role}.v1`;
}

function exactAuthorizationSymbol(role: FrontDoorRole): string {
  return `authorization.${role}.v1`;
}

function validateDefinition(value: RouteDefinitionV1): void {
  if (!Number.isSafeInteger(value.entryIndex) || value.entryIndex < 0)
    reject("invalid entry index");
  if (
    !Number.isSafeInteger(value.registrationOrder) ||
    value.registrationOrder < 0 ||
    !Number.isSafeInteger(value.matchPriority) ||
    value.matchPriority < 0
  ) {
    reject("invalid registration or priority coordinate");
  }
  if (value.pathNormalizationSchemaId !== PATH_NORMALIZATION_SCHEMA_ID) {
    reject("route has the wrong path normalization schema");
  }
  if (
    value.listener.role !== value.frontDoorKind ||
    value.listener.symbolId !== exactListenerSymbol(value.frontDoorKind)
  ) {
    reject("listener symbol does not match the route role");
  }
  if (
    value.authorization.role !== value.frontDoorKind ||
    value.authorization.symbolId !== exactAuthorizationSymbol(value.frontDoorKind)
  ) {
    reject("authorization symbol does not match the route role");
  }
  if (value.source === "openapi") {
    if (
      value.surfaceBinding.kind !== "openapi_operation" ||
      value.fallbackOnly ||
      value.nativeMethod === "*" ||
      value.canonicalPathTemplate === "*" ||
      value.routeParserSchemaId === DENY_WITHOUT_PARSING_SCHEMA_ID ||
      value.transport === "websocket"
    ) {
      reject("positive route has a wrapper-only coordinate");
    }
    return;
  }
  const wrapperKind = value.source === "fallback" ? "http_fallback_deny" : "websocket_upgrade_deny";
  const transport = value.source === "fallback" ? "http" : "websocket";
  if (
    value.surfaceBinding.kind !== "wrapper" ||
    value.surfaceBinding.wrapperKind !== wrapperKind ||
    value.transport !== transport ||
    value.nativeMethod !== "*" ||
    value.canonicalPathTemplate !== "*" ||
    value.routeParserSchemaId !== DENY_WITHOUT_PARSING_SCHEMA_ID ||
    value.queryParserSchemaId !== DENY_WITHOUT_PARSING_SCHEMA_ID ||
    value.headerParserSchemaId !== DENY_WITHOUT_PARSING_SCHEMA_ID ||
    value.bodyParserSchemaId !== DENY_WITHOUT_PARSING_SCHEMA_ID ||
    !value.fallbackOnly ||
    value.matchPriority !== 0
  ) {
    reject("wrapper route differs from the closed wrapper inventory");
  }
}

function compareTraversal(left: RegisteredRouteV1, right: RegisteredRouteV1): number {
  const leftRole = ROLE_ORDER.get(left.declaration.frontDoorKind);
  const rightRole = ROLE_ORDER.get(right.declaration.frontDoorKind);
  if (leftRole === undefined || rightRole === undefined) reject("unknown route role");
  if (leftRole !== rightRole) return leftRole - rightRole;
  if (left.declaration.fallbackOnly !== right.declaration.fallbackOnly) {
    return left.declaration.fallbackOnly ? 1 : -1;
  }
  if (left.declaration.matchPriority !== right.declaration.matchPriority) {
    return right.declaration.matchPriority - left.declaration.matchPriority;
  }
  return left.declaration.registrationOrder - right.declaration.registrationOrder;
}

export function createRouteRegistryBuilder(): {
  readonly defineRoute: (value: RouteDefinitionV1) => void;
  readonly seal: () => SealedRouteRegistryV1;
} {
  const definitions: RouteDefinitionV1[] = [];
  let sealed = false;

  function defineRoute(value: RouteDefinitionV1): void {
    if (sealed) reject("route registration is sealed");
    validateDefinition(value);
    definitions.push(
      Object.freeze({
        ...value,
        surfaceBinding: freezeBinding(value.surfaceBinding),
      }),
    );
  }

  function seal(): SealedRouteRegistryV1 {
    if (sealed) reject("route registry may be sealed only once");
    sealed = true;
    if (definitions.length !== 14) reject("version one requires exactly 14 route declarations");

    const seenCoordinates = new Set<string>();
    const seenOrders = new Set<number>();
    const entries = definitions.map((value, index): RegisteredRouteV1 => {
      if (value.entryIndex !== index || value.registrationOrder !== index) {
        reject("route indexes and registration orders must be globally dense");
      }
      if (seenOrders.has(value.registrationOrder)) reject("duplicate registration order");
      seenOrders.add(value.registrationOrder);
      const coordinate = [
        value.frontDoorKind,
        value.source,
        value.transport,
        value.nativeMethod,
        value.canonicalPathTemplate,
      ].join("\0");
      if (seenCoordinates.has(coordinate)) reject("duplicate complete route coordinate");
      seenCoordinates.add(coordinate);
      const declaration: CompiledRouteDeclarationV1 = Object.freeze({
        entryIndex: value.entryIndex,
        frontDoorKind: value.frontDoorKind,
        source: value.source,
        transport: value.transport,
        nativeMethod: value.nativeMethod,
        canonicalPathTemplate: value.canonicalPathTemplate,
        routeParserSchemaId: value.routeParserSchemaId,
        pathNormalizationSchemaId: value.pathNormalizationSchemaId,
        queryParserSchemaId: value.queryParserSchemaId,
        headerParserSchemaId: value.headerParserSchemaId,
        bodyParserSchemaId: value.bodyParserSchemaId,
        surfaceBinding: freezeBinding(value.surfaceBinding),
        listenerSymbolId: value.listener.symbolId,
        authorizationSymbolId: value.authorization.symbolId,
        targetSymbolId: value.target.symbolId,
        registrationOrder: value.registrationOrder,
        matchPriority: value.matchPriority,
        fallbackOnly: value.fallbackOnly,
      });
      return Object.freeze({
        declaration,
        listener: value.listener,
        authorization: value.authorization,
        target: value.target,
      });
    });
    const sorted = [...entries].sort(compareTraversal);
    if (sorted.some((entry, index) => entry !== entries[index])) {
      reject("route registration vector differs from canonical traversal order");
    }

    const roleVectors = new Map<FrontDoorRole, readonly RegisteredRouteV1[]>();
    for (const role of FRONT_DOOR_ROLES) {
      const roleEntries = Object.freeze(
        entries.filter((entry) => entry.declaration.frontDoorKind === role),
      );
      if (
        roleEntries.filter((entry) => entry.declaration.source === "fallback").length !== 1 ||
        roleEntries.filter((entry) => entry.declaration.source === "upgrade").length !== 1
      ) {
        reject("each role requires exactly one fallback and one upgrade wrapper");
      }
      roleVectors.set(role, roleEntries);
    }

    const frozenEntries = Object.freeze(entries);
    return Object.freeze({
      entries: frozenEntries,
      declarationsForRole(role: FrontDoorRole): readonly CompiledRouteDeclarationV1[] {
        const roleEntries = roleVectors.get(role);
        if (roleEntries === undefined) return reject("unknown front-door role");
        return Object.freeze(roleEntries.map((entry) => entry.declaration));
      },
      resolve(
        role: FrontDoorRole,
        eventKind: "ordinary_http" | "upgrade",
        method: string,
        path: string,
      ): RegisteredRouteV1 {
        const roleEntries = roleVectors.get(role);
        if (roleEntries === undefined) return reject("unknown front-door role");
        if (eventKind === "upgrade") {
          const upgrade = roleEntries.find((entry) => entry.declaration.source === "upgrade");
          return upgrade ?? reject("role lacks its upgrade deny wrapper");
        }
        const positive = roleEntries.find(
          (entry) =>
            entry.declaration.source === "openapi" &&
            entry.declaration.nativeMethod === method &&
            matchRoutePath(entry.declaration.routeParserSchemaId, path) !== null,
        );
        if (positive !== undefined) return positive;
        const fallback = roleEntries.find((entry) => entry.declaration.source === "fallback");
        return fallback ?? reject("role lacks its HTTP fallback deny wrapper");
      },
    });
  }

  return Object.freeze({ defineRoute, seal });
}
