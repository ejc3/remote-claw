import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createRouteRegistryBuilder } from "../src/registry.ts";
import { ROUTE_REGISTRY } from "../src/routes.ts";

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sourceRoot = join(packageRoot, "src");

const aliases = {
  dn: "remote-claw/front-door-deny-without-parsing/v1",
  pn: "remote-claw/opencode-front-door-path-normalization/v1",
  q0: "remote-claw/http-empty-query/v1",
  hd: "remote-claw/opencode-directory-header/v1",
  hj: "remote-claw/opencode-directory-json-header/v1",
  b0: "remote-claw/http-empty-body/v1",
  bp: "remote-claw/opencode-prompt-async-request/v1",
  rp: "remote-claw/opencode-front-door-route/prompt-async/v1",
  rl: "remote-claw/opencode-front-door-route/session-list/v1",
  rg: "remote-claw/opencode-front-door-route/session-get/v1",
  rm: "remote-claw/opencode-front-door-route/session-message-list/v1",
  rs: "remote-claw/opencode-front-door-route/session-status/v1",
  re: "remote-claw/opencode-front-door-route/legacy-event/v1",
} as const;

const rows = [
  ["tui", "fallback", "http", "*", "*", "dn", "dn", "dn", "dn", "target.deny_http.v1", 0, true],
  [
    "tui",
    "upgrade",
    "websocket",
    "*",
    "*",
    "dn",
    "dn",
    "dn",
    "dn",
    "target.deny_upgrade.v1",
    0,
    true,
  ],
  [
    "binding_adapter",
    "openapi",
    "http",
    "POST",
    "/session/{sessionID}/prompt_async",
    "rp",
    "q0",
    "hj",
    "bp",
    "target.prompt_async.v1",
    500,
    false,
  ],
  [
    "binding_adapter",
    "fallback",
    "http",
    "*",
    "*",
    "dn",
    "dn",
    "dn",
    "dn",
    "target.deny_http.v1",
    0,
    true,
  ],
  [
    "binding_adapter",
    "upgrade",
    "websocket",
    "*",
    "*",
    "dn",
    "dn",
    "dn",
    "dn",
    "target.deny_upgrade.v1",
    0,
    true,
  ],
  [
    "server_creation",
    "fallback",
    "http",
    "*",
    "*",
    "dn",
    "dn",
    "dn",
    "dn",
    "target.deny_http.v1",
    0,
    true,
  ],
  [
    "server_creation",
    "upgrade",
    "websocket",
    "*",
    "*",
    "dn",
    "dn",
    "dn",
    "dn",
    "target.deny_upgrade.v1",
    0,
    true,
  ],
  [
    "observer",
    "openapi",
    "http",
    "GET",
    "/session/status",
    "rs",
    "q0",
    "hd",
    "b0",
    "target.session_status.v1",
    500,
    false,
  ],
  [
    "observer",
    "openapi",
    "http",
    "GET",
    "/session/{sessionID}/message",
    "rm",
    "q0",
    "hd",
    "b0",
    "target.session_messages.v1",
    400,
    false,
  ],
  [
    "observer",
    "openapi",
    "http",
    "GET",
    "/session/{sessionID}",
    "rg",
    "q0",
    "hd",
    "b0",
    "target.session_get.v1",
    300,
    false,
  ],
  [
    "observer",
    "openapi",
    "http",
    "GET",
    "/session",
    "rl",
    "q0",
    "hd",
    "b0",
    "target.session_list.v1",
    200,
    false,
  ],
  [
    "observer",
    "openapi",
    "stream",
    "GET",
    "/event",
    "re",
    "q0",
    "hd",
    "b0",
    "target.legacy_event.v1",
    100,
    false,
  ],
  [
    "observer",
    "fallback",
    "http",
    "*",
    "*",
    "dn",
    "dn",
    "dn",
    "dn",
    "target.deny_http.v1",
    0,
    true,
  ],
  [
    "observer",
    "upgrade",
    "websocket",
    "*",
    "*",
    "dn",
    "dn",
    "dn",
    "dn",
    "target.deny_upgrade.v1",
    0,
    true,
  ],
] as const;

function sourceFiles(directory: string): string[] {
  const result: string[] = [];
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) result.push(...sourceFiles(path));
    else if (name.endsWith(".ts")) result.push(path);
  }
  return result.sort();
}

describe("sealed compiled route declarations", () => {
  it("locks every field of the exact 14-row inventory", () => {
    expect(ROUTE_REGISTRY.entries).toHaveLength(14);
    for (const [index, expected] of rows.entries()) {
      const entry = ROUTE_REGISTRY.entries[index];
      expect(entry).toBeDefined();
      const [
        role,
        source,
        transport,
        method,
        path,
        route,
        query,
        header,
        body,
        target,
        priority,
        fallback,
      ] = expected;
      const declaration = entry?.declaration;
      expect(declaration).toEqual({
        entryIndex: index,
        frontDoorKind: role,
        source,
        transport,
        nativeMethod: method,
        canonicalPathTemplate: path,
        routeParserSchemaId: aliases[route],
        pathNormalizationSchemaId: aliases.pn,
        queryParserSchemaId: aliases[query],
        headerParserSchemaId: aliases[header],
        bodyParserSchemaId: aliases[body],
        surfaceBinding:
          source === "openapi"
            ? { kind: "openapi_operation" }
            : {
                kind: "wrapper",
                wrapperKind:
                  source === "fallback" ? "http_fallback_deny" : "websocket_upgrade_deny",
              },
        listenerSymbolId: `listener.${role}.v1`,
        authorizationSymbolId: `authorization.${role}.v1`,
        targetSymbolId: target,
        registrationOrder: index,
        matchPriority: priority,
        fallbackOnly: fallback,
      });
      expect(Object.isFrozen(entry)).toBe(true);
      expect(Object.isFrozen(declaration)).toBe(true);
      expect(Object.isFrozen(declaration?.surfaceBinding)).toBe(true);
    }
    expect(Object.isFrozen(ROUTE_REGISTRY.entries)).toBe(true);
  });

  it("locks traversal and role resolution", () => {
    expect(ROUTE_REGISTRY.entries.map((entry) => entry.declaration.entryIndex)).toEqual(
      Array.from({ length: 14 }, (_, index) => index),
    );
    expect(ROUTE_REGISTRY.declarationsForRole("tui").map((entry) => entry.entryIndex)).toEqual([
      0, 1,
    ]);
    expect(
      ROUTE_REGISTRY.declarationsForRole("binding_adapter").map((entry) => entry.entryIndex),
    ).toEqual([2, 3, 4]);
    expect(
      ROUTE_REGISTRY.declarationsForRole("server_creation").map((entry) => entry.entryIndex),
    ).toEqual([5, 6]);
    expect(ROUTE_REGISTRY.declarationsForRole("observer").map((entry) => entry.entryIndex)).toEqual(
      [7, 8, 9, 10, 11, 12, 13],
    );
    expect(
      ROUTE_REGISTRY.resolve("observer", "ordinary_http", "GET", "/session/status").declaration
        .entryIndex,
    ).toBe(7);
    expect(
      ROUTE_REGISTRY.resolve("observer", "ordinary_http", "GET", "/unknown").declaration.entryIndex,
    ).toBe(12);
    expect(
      ROUTE_REGISTRY.resolve("observer", "upgrade", "GET", "/event").declaration.entryIndex,
    ).toBe(13);
  });

  it("permanently closes a failed seal attempt", () => {
    const builder = createRouteRegistryBuilder();
    expect(() => builder.seal()).toThrow(/exactly 14/u);
    expect(() => (builder.defineRoute as (value: unknown) => void)({})).toThrow(/sealed/u);
  });
});

describe("measured source graph", () => {
  it("has exactly one runtime path from front-door.ts to every source module", () => {
    const files = sourceFiles(sourceRoot);
    const byId = new Map(
      files.map((path) => [relative(sourceRoot, path).replaceAll("\\", "/"), path]),
    );
    const reached = new Set<string>();
    const visit = (id: string): void => {
      if (reached.has(id)) return;
      reached.add(id);
      const path = byId.get(id);
      expect(path, id).toBeDefined();
      const source = readFileSync(path as string, "utf8");
      const imports = source.matchAll(/^import(?!\s+type\b)[\s\S]*?from\s+"(\.[^"]+)";/gmu);
      for (const match of imports) {
        const specifier = match[1];
        expect(specifier).toBeDefined();
        const target = relative(
          sourceRoot,
          resolve(dirname(path as string), specifier as string),
        ).replaceAll("\\", "/");
        visit(target);
      }
    };
    visit("front-door.ts");
    expect([...reached].sort()).toEqual([...byId.keys()].sort());
  });

  it("pins the sole DSL callsite and all 16 direct dotted measured exports", () => {
    const files = sourceFiles(sourceRoot);
    const measured: string[] = [];
    let routeCalls = 0;
    for (const path of files) {
      const id = relative(sourceRoot, path).replaceAll("\\", "/");
      const source = readFileSync(path, "utf8");
      const calls = source.match(/\bdefineRoute\s*\(\s*\{/gu)?.length ?? 0;
      if (calls > 0) expect(id).toBe("routes.ts");
      routeCalls += calls;
      for (const match of source.matchAll(/export \{ implementation as "([^"]+)" \};/gu)) {
        measured.push(match[1] as string);
        expect(
          id.startsWith("listeners/") ||
            id.startsWith("authorization/") ||
            id.startsWith("targets/"),
        ).toBe(true);
      }
      expect(source).not.toMatch(/\bimport\s*\(/u);
      expect(source).not.toMatch(/\brequire\s*\(/u);
      expect(source).not.toContain("process.env");
      if (source.includes("createServer(")) expect(id).toBe("server.ts");
    }
    expect(routeCalls).toBe(14);
    expect(measured.sort()).toEqual(
      ROUTE_REGISTRY.entries
        .flatMap((entry) => [
          entry.declaration.listenerSymbolId,
          entry.declaration.authorizationSymbolId,
          entry.declaration.targetSymbolId,
        ])
        .filter((value, index, all) => all.indexOf(value) === index)
        .sort(),
    );
  });
});
