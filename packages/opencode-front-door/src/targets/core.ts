import type {
  CanonicalRequestFacts,
  CompiledRouteDeclarationV1,
  FrontDoorPlan,
  TargetImplementation,
} from "../contracts.ts";
import { reject } from "../contracts.ts";
import { bodyFreeResponse } from "../default-deny.ts";
import { createUpstreamRequestPlan } from "../upstream-plan.ts";

export function makeDenyTarget(
  symbolId: "target.deny_http.v1" | "target.deny_upgrade.v1",
): TargetImplementation {
  return Object.freeze({
    symbolId,
    plan(
      declaration: CompiledRouteDeclarationV1,
      _request: CanonicalRequestFacts,
      _targetOrigin: string,
    ): FrontDoorPlan {
      if (declaration.source === "openapi") reject("deny target cannot serve an OpenAPI route");
      return bodyFreeResponse(404);
    },
  });
}

export function makePositiveTarget(symbolId: string): TargetImplementation {
  return Object.freeze({
    symbolId,
    plan(
      declaration: CompiledRouteDeclarationV1,
      request: CanonicalRequestFacts,
      targetOrigin: string,
    ): FrontDoorPlan {
      if (declaration.targetSymbolId !== symbolId || declaration.source !== "openapi") {
        reject("positive target is bound to a different declaration");
      }
      return createUpstreamRequestPlan(declaration, request, targetOrigin);
    },
  });
}
