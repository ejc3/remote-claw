import type {
  AuthorizationImplementation,
  CanonicalRequestFacts,
  CompiledRouteDeclarationV1,
  FrontDoorRole,
} from "../contracts.ts";
import { reject } from "../contracts.ts";

export function makeAuthorization(
  role: FrontDoorRole,
  allowedTargetSymbols: readonly string[],
): AuthorizationImplementation {
  const allowed = new Set(allowedTargetSymbols);
  return Object.freeze({
    symbolId: `authorization.${role}.v1`,
    role,
    authorize(
      declaration: CompiledRouteDeclarationV1,
      request: CanonicalRequestFacts,
    ): CanonicalRequestFacts {
      if (
        declaration.frontDoorKind !== role ||
        declaration.authorizationSymbolId !== `authorization.${role}.v1` ||
        !allowed.has(declaration.targetSymbolId)
      ) {
        reject("route is outside the selected role authorization closure");
      }
      return request;
    },
  });
}
