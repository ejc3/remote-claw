import type {
  AuthorizationImplementation,
  CanonicalRequestFacts,
  CompiledRouteDeclarationV1,
  FrontDoorPlan,
  FrontDoorRole,
  ListenerImplementation,
  TargetImplementation,
} from "../contracts.ts";
import { reject } from "../contracts.ts";

export function makeListener(role: FrontDoorRole): ListenerImplementation {
  return Object.freeze({
    symbolId: `listener.${role}.v1`,
    role,
    dispatch(
      declaration: CompiledRouteDeclarationV1,
      authorization: AuthorizationImplementation,
      target: TargetImplementation,
      request: CanonicalRequestFacts,
      targetOrigin: string,
    ): FrontDoorPlan {
      if (
        declaration.frontDoorKind !== role ||
        declaration.listenerSymbolId !== `listener.${role}.v1` ||
        target.symbolId !== declaration.targetSymbolId
      ) {
        reject("listener received a transplanted route implementation");
      }
      const authorized = authorization.authorize(declaration, request);
      return target.plan(declaration, authorized, targetOrigin);
    },
  });
}
