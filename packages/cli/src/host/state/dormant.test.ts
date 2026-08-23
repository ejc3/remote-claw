import { readdir, readFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SOURCE_ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const STATE_ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)));
const PACKAGE_JSON = fileURLToPath(new URL("../../../package.json", import.meta.url));
const PACKAGE_ROOT = dirname(PACKAGE_JSON);
const REPOSITORY_ROOT = resolve(PACKAGE_ROOT, "../..");
const FRONT_DOOR_PACKAGE_NAME = "@remote-claw/opencode-front-door";
const FRONT_DOOR_PACKAGE_ROOT = resolve(REPOSITORY_ROOT, "packages/opencode-front-door");
const PROOF_PACKAGE_NAME = "@remote-claw/opencode-native-proof";
const PRODUCTION_PACKAGE_NAMES = Object.freeze([
  "@remote-claw/cli",
  "@remote-claw/clawsec",
  "@remote-claw/web",
]);
const DEPENDENCY_FIELDS = Object.freeze([
  "dependencies",
  "optionalDependencies",
  "peerDependencies",
  "devDependencies",
] as const);
const RUNTIME_DEPENDENCY_FIELDS = Object.freeze([
  "dependencies",
  "optionalDependencies",
  "peerDependencies",
] as const);
const FORBIDDEN_FRONT_DOOR_MANIFEST_FIELDS = Object.freeze([
  "bin",
  "main",
  "exports",
  "start",
  "preinstall",
  "install",
  "postinstall",
  "prepare",
  "prepublishOnly",
] as const);
const ACTIVE_STATE_IMPORT_ALLOWLIST = new Map<string, ReadonlySet<string>>([
  [
    resolve(SOURCE_ROOT, "host/native/evidence.ts"),
    new Set([
      resolve(STATE_ROOT, "ids"),
      resolve(STATE_ROOT, "protected"),
      resolve(STATE_ROOT, "records"),
      resolve(STATE_ROOT, "validation"),
    ]),
  ],
  [
    resolve(SOURCE_ROOT, "host/native/linux-executable-collector.ts"),
    new Set([
      resolve(STATE_ROOT, "ids"),
      resolve(STATE_ROOT, "native-binding-authority-executable-evidence"),
    ]),
  ],
  [
    resolve(SOURCE_ROOT, "host/native/linux-workspace-collector.ts"),
    new Set([
      resolve(STATE_ROOT, "ids"),
      resolve(STATE_ROOT, "native-binding-authority-evidence"),
      resolve(STATE_ROOT, "native-binding-authority-workspace-evidence"),
    ]),
  ],
  [
    resolve(SOURCE_ROOT, "host/runtime-owner/key-custody.ts"),
    new Set([resolve(STATE_ROOT, "ids"), resolve(STATE_ROOT, "protected")]),
  ],
  [
    resolve(SOURCE_ROOT, "host/runtime-owner/port-registry.ts"),
    new Set([
      resolve(STATE_ROOT, "ids"),
      resolve(STATE_ROOT, "protected"),
      resolve(STATE_ROOT, "validation"),
    ]),
  ],
  [
    resolve(SOURCE_ROOT, "host/runtime-owner/production.ts"),
    new Set([
      resolve(STATE_ROOT, "ids"),
      resolve(STATE_ROOT, "runtime-repository"),
      resolve(STATE_ROOT, "sqlite"),
    ]),
  ],
  [
    resolve(SOURCE_ROOT, "host/runtime-owner/registration-service.ts"),
    new Set([
      resolve(STATE_ROOT, "digests"),
      resolve(STATE_ROOT, "ids"),
      resolve(STATE_ROOT, "protected"),
      resolve(STATE_ROOT, "records"),
      resolve(STATE_ROOT, "runtime-repository"),
      resolve(STATE_ROOT, "sqlite"),
    ]),
  ],
  [
    resolve(SOURCE_ROOT, "host/runtime-owner/protocol.ts"),
    new Set([
      resolve(STATE_ROOT, "ids"),
      resolve(STATE_ROOT, "protected"),
      resolve(STATE_ROOT, "validation"),
    ]),
  ],
  [
    resolve(SOURCE_ROOT, "host/server-signer/service.ts"),
    new Set([
      resolve(STATE_ROOT, "ids"),
      resolve(STATE_ROOT, "protected"),
      resolve(STATE_ROOT, "server-signing"),
      resolve(STATE_ROOT, "server-signing-repository"),
    ]),
  ],
  [
    resolve(SOURCE_ROOT, "host/server-signer/orchestrator.ts"),
    new Set([
      resolve(STATE_ROOT, "ids"),
      resolve(STATE_ROOT, "protected"),
      resolve(STATE_ROOT, "server-signing"),
      resolve(STATE_ROOT, "server-signing-repository"),
      resolve(STATE_ROOT, "sqlite"),
    ]),
  ],
  [
    resolve(SOURCE_ROOT, "host/server-signer/command-result-orchestrator.ts"),
    new Set([
      resolve(STATE_ROOT, "command-adjudication-repository"),
      resolve(STATE_ROOT, "ids"),
      resolve(STATE_ROOT, "protected"),
      resolve(STATE_ROOT, "records"),
      resolve(STATE_ROOT, "server-signing"),
      resolve(STATE_ROOT, "sqlite"),
    ]),
  ],
]);

const DORMANT_PRODUCTION_MODULES = new Set([
  resolve(SOURCE_ROOT, "host/native/linux-executable-collector"),
  resolve(SOURCE_ROOT, "host/native/linux-workspace-collector"),
  resolve(SOURCE_ROOT, "host/server-signer/orchestrator"),
  resolve(SOURCE_ROOT, "host/server-signer/command-result-orchestrator"),
]);

async function sourceFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const path = `${directory}/${entry.name}`;
      if (entry.isDirectory()) return sourceFiles(path);
      return entry.isFile() && /\.[cm]?[jt]sx?$/.test(entry.name) ? [path] : [];
    }),
  );
  return nested.flat();
}

function packageExportTargets(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(packageExportTargets);
  if (typeof value === "object" && value !== null) {
    return Object.values(value).flatMap(packageExportTargets);
  }
  return [];
}

interface WorkspacePackageManifest {
  readonly root: string;
  readonly value: Record<string, unknown> & { readonly name: string };
}

function dependencyRecord(value: unknown): Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Readonly<Record<string, unknown>>)
    : {};
}

async function workspacePackageManifests(): Promise<readonly WorkspacePackageManifest[]> {
  const manifests: WorkspacePackageManifest[] = [];
  for (const collection of ["packages", "apps", "tests", "spikes"] as const) {
    const collectionRoot = resolve(REPOSITORY_ROOT, collection);
    const entries = await readdir(collectionRoot, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const root = resolve(collectionRoot, entry.name);
      let text: string;
      try {
        text = await readFile(resolve(root, "package.json"), "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
        throw error;
      }
      const value = JSON.parse(text) as Record<string, unknown>;
      expect(typeof value.name, `${collection}/${entry.name}/package.json name`).toBe("string");
      manifests.push({
        root,
        value: value as Record<string, unknown> & { readonly name: string },
      });
    }
  }
  return Object.freeze(manifests);
}

function importsFrom(source: string): readonly string[] {
  const importSpecifier = /(?:\bfrom\s+|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)["']([^"']+)["']/g;
  return Object.freeze(
    [...source.matchAll(importSpecifier)]
      .map((match) => match[1])
      .filter((specifier): specifier is string => specifier !== undefined),
  );
}

describe("A1 host-state boundary", () => {
  it("has an exact direct-import surface for active runtime-owner modules", async () => {
    const activeFiles = (await sourceFiles(SOURCE_ROOT)).filter(
      (path) => !path.startsWith(`${STATE_ROOT}/`) && !/\.test\.[cm]?[jt]sx?$/.test(path),
    );
    const importSpecifier =
      /(?:\bfrom\s+|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)["']([^"']+)["']/g;
    const brokerA1Protocol = ["remote-claw", "broker-a1"].join("-");

    for (const path of activeFiles) {
      const source = await readFile(path, "utf8");
      expect(source, path).not.toContain(brokerA1Protocol);
      for (const match of source.matchAll(importSpecifier)) {
        const specifier = match[1];
        if (specifier?.startsWith(".")) {
          const resolvedImport = resolve(dirname(path), specifier.replace(/\.[cm]?[jt]sx?$/, ""));
          const importsState =
            resolvedImport === STATE_ROOT || resolvedImport.startsWith(`${STATE_ROOT}/`);
          if (importsState) {
            expect(
              ACTIVE_STATE_IMPORT_ALLOWLIST.get(path)?.has(resolvedImport) ?? false,
              `${path}: ${specifier}`,
            ).toBe(true);
          }
        }
      }
    }

    const packageJson = JSON.parse(await readFile(PACKAGE_JSON, "utf8")) as {
      exports?: unknown;
    };
    for (const target of packageExportTargets(packageJson.exports)) {
      if (!target.startsWith(".")) continue;
      const resolvedTarget = resolve(PACKAGE_ROOT, target.replace(/\.[cm]?[jt]sx?$/, ""));
      expect(
        resolvedTarget === STATE_ROOT || resolvedTarget.startsWith(`${STATE_ROOT}/`),
        `package export: ${target}`,
      ).toBe(false);
    }
  });

  it("keeps dormant modules outside every production import graph", async () => {
    const sourcePaths = (await sourceFiles(SOURCE_ROOT)).filter(
      (path) => !/\.test\.[cm]?[jt]sx?$/.test(path),
    );
    const importSpecifier =
      /(?:\bfrom\s+|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)["']([^"']+)["']/g;
    const imports = new Map<string, ReadonlySet<string>>();
    for (const path of sourcePaths) {
      const source = await readFile(path, "utf8");
      const dependencies = new Set<string>();
      for (const match of source.matchAll(importSpecifier)) {
        const specifier = match[1];
        if (specifier?.startsWith(".")) {
          dependencies.add(resolve(dirname(path), specifier.replace(/\.[cm]?[jt]sx?$/, "")));
        }
      }
      imports.set(path.replace(/\.[cm]?[jt]sx?$/, ""), dependencies);
    }
    const productionRoots = [
      resolve(SOURCE_ROOT, "cli"),
      resolve(SOURCE_ROOT, "run"),
      resolve(SOURCE_ROOT, "runtime-owner-cli"),
      resolve(SOURCE_ROOT, "index"),
      resolve(SOURCE_ROOT, "broker/index"),
      resolve(SOURCE_ROOT, "host/rc/index"),
    ];
    const visited = new Set<string>();
    const pending = [...productionRoots];
    while (pending.length > 0) {
      const current = pending.pop();
      if (current === undefined || visited.has(current)) continue;
      visited.add(current);
      for (const dependency of imports.get(current) ?? []) pending.push(dependency);
    }
    for (const dormant of DORMANT_PRODUCTION_MODULES) {
      expect(visited, dormant).not.toContain(dormant);
    }
  });

  it("keeps the dormant front-door package outside every production source and workspace graph", async () => {
    const manifests = await workspacePackageManifests();
    const byName = new Map(manifests.map((manifest) => [manifest.value.name, manifest]));
    expect([...byName.keys()].filter((name) => name === FRONT_DOOR_PACKAGE_NAME)).toEqual([
      FRONT_DOOR_PACKAGE_NAME,
    ]);
    const frontDoor = byName.get(FRONT_DOOR_PACKAGE_NAME);
    expect(frontDoor?.root).toBe(FRONT_DOOR_PACKAGE_ROOT);
    expect(frontDoor?.value.private).toBe(true);
    for (const field of FORBIDDEN_FRONT_DOOR_MANIFEST_FIELDS) {
      expect(
        Object.hasOwn(frontDoor?.value ?? {}, field),
        `${FRONT_DOOR_PACKAGE_NAME}.${field}`,
      ).toBe(false);
    }

    for (const manifest of manifests) {
      for (const field of DEPENDENCY_FIELDS) {
        const dependencies = dependencyRecord(manifest.value[field]);
        if (!Object.hasOwn(dependencies, FRONT_DOOR_PACKAGE_NAME)) continue;
        expect(
          [manifest.value.name, field],
          `${manifest.value.name}.${field}.${FRONT_DOOR_PACKAGE_NAME}`,
        ).toEqual([PROOF_PACKAGE_NAME, "devDependencies"]);
      }
    }

    const visitedPackages = new Set<string>();
    const pendingPackages = [...PRODUCTION_PACKAGE_NAMES];
    while (pendingPackages.length > 0) {
      const name = pendingPackages.pop();
      if (name === undefined || visitedPackages.has(name)) continue;
      visitedPackages.add(name);
      const manifest = byName.get(name);
      expect(manifest, `production workspace package ${name}`).toBeDefined();
      for (const field of RUNTIME_DEPENDENCY_FIELDS) {
        for (const dependencyName of Object.keys(dependencyRecord(manifest?.value[field]))) {
          if (byName.has(dependencyName)) pendingPackages.push(dependencyName);
        }
      }
    }
    expect(visitedPackages).not.toContain(FRONT_DOOR_PACKAGE_NAME);

    const productionSourceRoots = [
      SOURCE_ROOT,
      resolve(REPOSITORY_ROOT, "packages/clawsec/src"),
      resolve(REPOSITORY_ROOT, "apps/web/app"),
      resolve(REPOSITORY_ROOT, "apps/web/lib"),
      resolve(REPOSITORY_ROOT, "apps/web/workflows"),
    ];
    const productionSourcePaths = (
      await Promise.all(productionSourceRoots.map((root) => sourceFiles(root)))
    )
      .flat()
      .filter((path) => !/\.(?:test|spec)\.[cm]?[jt]sx?$/.test(path));
    for (const path of productionSourcePaths) {
      const source = await readFile(path, "utf8");
      for (const specifier of importsFrom(source)) {
        const label = `${relative(REPOSITORY_ROOT, path)}: ${specifier}`;
        if (
          specifier === FRONT_DOOR_PACKAGE_NAME ||
          specifier.startsWith(`${FRONT_DOOR_PACKAGE_NAME}/`)
        ) {
          expect.fail(`${label} reaches the dormant package by bare import`);
        }
        if (!specifier.startsWith(".")) continue;
        const target = resolve(dirname(path), specifier.replace(/\.[cm]?[jt]sx?$/, ""));
        expect(
          target === FRONT_DOOR_PACKAGE_ROOT || target.startsWith(`${FRONT_DOOR_PACKAGE_ROOT}/`),
          label,
        ).toBe(false);
      }
    }
  });
});
