import { createHash } from "node:crypto";
import { base64urlDecode, base64urlEncode, CanonicalWriter } from "@remote-claw/clawsec";
import { describe, expect, expectTypeOf, it } from "vitest";
import { type A1Digest, parseA1Digest } from "./ids.js";
import { NATIVE_BINDING_AUTHORITY_ARTIFACT_SPECS } from "./native-binding-authority-evidence.js";
import {
  canonicalFrontDoorBuildClosureManifestArtifact,
  canonicalNativeGeneratedOpenApiSurfaceArtifact,
  canonicalNativeListenerBuildRouteRegistryArtifact,
  canonicalNativeListenerMeasuredDispatchTableArtifact,
  createE1b3SeccompPolicy,
  createE1b3TargetLandlockPolicy,
  decodeE1b3PrivateRootPlatformManifest,
  decodeE1b3SeccompPolicy,
  decodeE1b3TargetLandlockPolicy,
  decodeFrontDoorBuildClosureManifest,
  decodeNativeGeneratedOpenApiSurface,
  decodeNativeListenerBuildRouteRegistry,
  decodeNativeListenerMeasuredDispatchTable,
  E1B3_DESCRIPTOR,
  E1B3_ENGINE_VERSION,
  E1B3_FRONT_DOOR_BUILD_TARGET_ID,
  E1B3_PRIVATE_ROOT_PLATFORM_MANIFEST_SCHEMA_ID,
  E1B3_ROUTE_RESOLUTION_SCHEMA_ID,
  E1B3_SECCOMP_POLICY_SCHEMA_ID,
  E1B3_TARGET_LANDLOCK_POLICY_SCHEMA_ID,
  type E1b3PrivateRootPlatformManifestV1,
  type E1b3SeccompPolicyV1,
  type E1b3TargetLandlockPolicyV1,
  encodeE1b3PrivateRootPlatformManifest,
  encodeE1b3SeccompPolicy,
  encodeE1b3TargetLandlockPolicy,
  encodeFrontDoorBuildClosureManifest,
  encodeNativeGeneratedOpenApiSurface,
  encodeNativeListenerBuildRouteRegistry,
  encodeNativeListenerMeasuredDispatchTable,
  FRONT_DOOR_BUILD_CLOSURE_MANIFEST_SCHEMA_ID,
  type FrontDoorBuildClosureManifestV1,
  type FrontDoorBuildModuleV1,
  type FrontDoorBuildRouteEntryV1,
  type FrontDoorBuildToolchainItemV1,
  type FrontDoorCodeClosureV1,
  type GeneratedOpenApiOperationV1,
  MAX_FRONT_DOOR_BUILD_CLOSURE_MANIFEST_BYTES,
  MAX_NATIVE_GENERATED_OPENAPI_SURFACE_BYTES,
  MAX_NATIVE_LISTENER_BUILD_ROUTE_REGISTRY_BYTES,
  MAX_NATIVE_LISTENER_MEASURED_DISPATCH_TABLE_BYTES,
  type MeasuredFrontDoorDispatchEntryV1,
  NATIVE_GENERATED_OPENAPI_SURFACE_SCHEMA_ID,
  NATIVE_LISTENER_BUILD_ROUTE_REGISTRY_SCHEMA_ID,
  NATIVE_LISTENER_MEASURED_DISPATCH_TABLE_SCHEMA_ID,
  type NativeListenerBuildRouteRegistryV1,
  type NativeListenerMeasuredDispatchTableV1,
  parseE1b3PrivateRootPlatformManifest,
  parseE1b3SeccompPolicy,
  parseE1b3TargetLandlockPolicy,
  parseFrontDoorBuildClosureManifest,
  parseNativeGeneratedOpenApiSurface,
  parseNativeListenerBuildRouteRegistry,
  parseNativeListenerMeasuredDispatchTable,
} from "./native-binding-authority-listener-evidence.js";

function sha(value: Uint8Array): A1Digest {
  return parseA1Digest(createHash("sha256").update(value).digest("base64url"));
}

function fixedDigest(fill: number): A1Digest {
  return parseA1Digest(base64urlEncode(new Uint8Array(32).fill(fill)));
}

function canonicalDigest(write: (writer: CanonicalWriter) => void): A1Digest {
  const writer = new CanonicalWriter();
  write(writer);
  return sha(writer.finish());
}

function writeDigest(writer: CanonicalWriter, value: A1Digest): void {
  writer.bytes(base64urlDecode(value));
}

function required<T>(value: T | undefined, field: string): T {
  if (value === undefined) throw new Error(`missing test fixture value: ${field}`);
  return value;
}

type TestPath = readonly (number | string)[];
type AsyncParser = (value: unknown) => Promise<unknown>;
type AsyncEncoder = (value: unknown) => Promise<Uint8Array<ArrayBuffer>>;

function cloneFixture<T>(value: T): T {
  return structuredClone(value) as T;
}

function valueAt(root: unknown, path: TestPath): unknown {
  let value = root;
  for (const component of path) {
    if (typeof value !== "object" || value === null) {
      throw new Error(`test path ${path.join(".")} does not select an object`);
    }
    value = (value as Record<number | string, unknown>)[component];
  }
  return value;
}

function recordAt(root: unknown, path: TestPath): Record<string, unknown> {
  const value = valueAt(root, path);
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`test path ${path.join(".")} does not select a record`);
  }
  return value as Record<string, unknown>;
}

function replaceAt(root: unknown, path: TestPath, replacement: unknown): void {
  if (path.length === 0) throw new Error("cannot replace the fixture root");
  const parent = valueAt(root, path.slice(0, -1));
  if (typeof parent !== "object" || parent === null) {
    throw new Error(`test path ${path.join(".")} has no object parent`);
  }
  const key = required(path.at(-1), "path[-1]");
  (parent as Record<number | string, unknown>)[key] = replacement;
}

async function expectExactRecordShapes(
  fixture: unknown,
  parse: AsyncParser,
  shapes: readonly Readonly<{ path: TestPath; keys: readonly string[] }>[],
): Promise<void> {
  for (const shape of shapes) {
    for (const key of shape.keys) {
      const missing = cloneFixture(fixture);
      delete recordAt(missing, shape.path)[key];
      await expect(
        parse(missing),
        `${shape.path.join(".") || "root"} missing ${key}`,
      ).rejects.toThrow();
    }
    const extra = cloneFixture(fixture);
    recordAt(extra, shape.path).unexpected = true;
    await expect(
      parse(extra),
      `${shape.path.join(".") || "root"} has an extra field`,
    ).rejects.toThrow();
  }
}

async function expectPathRejections(
  fixture: unknown,
  parse: AsyncParser,
  cases: readonly Readonly<{ path: TestPath; values: readonly unknown[] }>[],
): Promise<void> {
  for (const selected of cases) {
    for (const replacement of selected.values) {
      const candidate = cloneFixture(fixture);
      replaceAt(candidate, selected.path, replacement);
      await expect(
        parse(candidate),
        `${selected.path.join(".")} accepted a rejected boundary value`,
      ).rejects.toThrow();
    }
  }
}

function appended(value: Uint8Array, byte = 0): Uint8Array<ArrayBuffer> {
  const result = new Uint8Array(value.byteLength + 1);
  result.set(value);
  result[value.byteLength] = byte;
  return result;
}

function corruptFirstUintLength(value: Uint8Array): Uint8Array<ArrayBuffer> {
  const result = new Uint8Array(value);
  const schemaLength = new DataView(result.buffer).getUint32(0, false);
  const uintLengthOffset = 4 + schemaLength;
  result[uintLengthOffset + 3] = 7;
  return result;
}

function corruptFirstUtf8Byte(value: Uint8Array): Uint8Array<ArrayBuffer> {
  const result = new Uint8Array(value);
  result[4] = 0xff;
  return result;
}

async function expectStrictWireBoundary(
  value: unknown,
  encode: AsyncEncoder,
  decode: (bytes: Uint8Array) => Promise<unknown>,
  maximum: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const canonical = await encode(value);
  for (const length of new Set([
    0,
    1,
    3,
    4,
    Math.floor(canonical.byteLength / 2),
    canonical.byteLength - 1,
  ])) {
    await expect(
      decode(canonical.slice(0, length)),
      `accepted ${length}-byte truncation`,
    ).rejects.toThrow();
  }
  await expect(decode(appended(canonical)), "accepted trailing byte").rejects.toThrow();
  await expect(
    decode(corruptFirstUintLength(canonical)),
    "accepted noncanonical uint",
  ).rejects.toThrow();
  await expect(decode(corruptFirstUtf8Byte(canonical)), "accepted fatal UTF-8").rejects.toThrow();
  await expect(
    decode(new Uint8Array(maximum + 1)),
    "accepted oversized artifact",
  ).rejects.toThrow();
  await expect(decode(new Proxy(canonical, {})), "accepted proxied bytes").rejects.toThrow();
  return canonical;
}

async function platformFixture(
  architecture: "arm64" | "x64",
): Promise<E1b3PrivateRootPlatformManifestV1> {
  const runtimeFilePreimage = {
    entryIndex: 0,
    guestPath: "/lib/ld.so",
    purpose: "elf_interpreter_and_shared_library" as const,
    normalizedMode: 365 as const,
    fileByteLength: 123,
    rawFileSha256: fixedDigest(1),
  };
  const runtimeFile = {
    ...runtimeFilePreimage,
    entryDigest: canonicalDigest((writer) => {
      writer.str("remote-claw/e1b3-private-root-runtime-file/v1");
      writer.uint(runtimeFilePreimage.entryIndex);
      writer.str(runtimeFilePreimage.guestPath);
      writer.str(runtimeFilePreimage.purpose);
      writer.uint(runtimeFilePreimage.normalizedMode);
      writer.uint(runtimeFilePreimage.fileByteLength);
      writeDigest(writer, runtimeFilePreimage.rawFileSha256);
    }),
  };
  const roles =
    architecture === "arm64"
      ? (["node_release_runtime", "opencode_release_native", "esbuild_release_native"] as const)
      : (["node_ci_runtime", "esbuild_ci_native"] as const);
  const consumers = roles.map((consumerRole, consumerIndex) => {
    const preimage = {
      consumerIndex,
      consumerRole,
      linkageKind: "dynamic" as const,
      executableByteLength: 100 + consumerIndex,
      executableRawSha256: fixedDigest(10 + consumerIndex + (architecture === "arm64" ? 0 : 10)),
    };
    return {
      ...preimage,
      consumerDigest: canonicalDigest((writer) => {
        writer.str("remote-claw/e1b3-private-root-elf-consumer/v1");
        writer.uint(preimage.consumerIndex);
        writer.str(preimage.consumerRole);
        writer.str(preimage.linkageKind);
        writer.uint(preimage.executableByteLength);
        writeDigest(writer, preimage.executableRawSha256);
      }),
    };
  });
  const needs = consumers.map((consumer, needIndex) => {
    const preimage = {
      needIndex,
      consumerKind: "root_consumer" as const,
      consumerIndex: consumer.consumerIndex,
      consumerDigest: consumer.consumerDigest,
      dependencyOrdinal: 0,
      dependencyKind: "interpreter" as const,
      neededName: "",
      runtimeFileIndex: 0,
    };
    return {
      ...preimage,
      needDigest: canonicalDigest((writer) => {
        writer.str("remote-claw/e1b3-private-root-elf-need/v1");
        writer.uint(preimage.needIndex);
        writer.str(preimage.consumerKind);
        writer.uint(preimage.consumerIndex);
        writeDigest(writer, preimage.consumerDigest);
        writer.uint(preimage.dependencyOrdinal);
        writer.str(preimage.dependencyKind);
        writer.str(preimage.neededName);
        writer.uint(preimage.runtimeFileIndex);
      }),
    };
  });
  const seccompBytes = await encodeE1b3SeccompPolicy(await createE1b3SeccompPolicy(architecture));
  const landlockBytes = await encodeE1b3TargetLandlockPolicy(
    await createE1b3TargetLandlockPolicy(),
  );
  return {
    schemaId: E1B3_PRIVATE_ROOT_PLATFORM_MANIFEST_SCHEMA_ID,
    schemaVersion: 1,
    targetOperatingSystem: "linux",
    targetArchitecture: architecture,
    runnerUid: 60000,
    runnerGid: 60000,
    gateAbiSchemaId: "remote-claw/e1b3-private-root-gate-init/v1",
    gateSourceByteLength: 100,
    gateSourceRawSha256: fixedDigest(30),
    gateExecutableByteLength: 200 + (architecture === "arm64" ? 0 : 1),
    gateExecutableRawSha256: fixedDigest(31 + (architecture === "arm64" ? 0 : 1)),
    gateCompilerId:
      architecture === "arm64"
        ? "ubuntu:gcc-13-aarch64-linux-gnu"
        : "ubuntu:gcc-13-x86-64-linux-gnu",
    gateCompilerVersion: "13.3.0-6ubuntu2~24.04.1",
    gateBinutilsVersion: "2.42-4ubuntu2.10",
    gateBuildArgumentVectorDigest: fixedDigest(33),
    seccompPolicyByteLength: seccompBytes.byteLength,
    seccompPolicyDigest: sha(seccompBytes),
    targetLandlockPolicyByteLength: landlockBytes.byteLength,
    targetLandlockPolicyDigest: sha(landlockBytes),
    rootByteLimit: 402653184,
    rootInodeLimit: 4096,
    workByteLimit: 67108864,
    workInodeLimit: 16384,
    devByteLimit: 1048576,
    devInodeLimit: 16,
    runtimeFileCount: 1,
    runtimeFiles: [runtimeFile],
    runtimeFileVectorDigest: canonicalDigest((writer) => {
      writer.str("remote-claw/e1b3-private-root-runtime-file-vector/v1");
      writer.uint(1);
      writeDigest(writer, runtimeFile.entryDigest);
    }),
    elfConsumerCount: consumers.length,
    elfConsumers: consumers,
    elfConsumerVectorDigest: canonicalDigest((writer) => {
      writer.str("remote-claw/e1b3-private-root-elf-consumer-vector/v1");
      writer.uint(consumers.length);
      for (const consumer of consumers) writeDigest(writer, consumer.consumerDigest);
    }),
    elfNeedCount: needs.length,
    elfNeeds: needs,
    elfNeedVectorDigest: canonicalDigest((writer) => {
      writer.str("remote-claw/e1b3-private-root-elf-need-vector/v1");
      writer.uint(needs.length);
      for (const need of needs) writeDigest(writer, need.needDigest);
    }),
  };
}

function jsonOperationDigest(row: Omit<GeneratedOpenApiOperationV1, "operationDigest">): A1Digest {
  return canonicalDigest((writer) => {
    writer.str("remote-claw/native-generated-openapi-operation/v1");
    writer.uint(row.operationIndex);
    writer.str(row.nativeMethod);
    writer.str(row.canonicalPathTemplate);
    writer.optionalStr(row.operationId);
    writer.uint(row.rawOperationByteOffset);
    writer.uint(row.rawOperationByteLength);
    writeDigest(writer, row.rawOperationSha256);
  });
}

function surfaceFixture(): {
  value: Record<string, unknown>;
  documentBytes: Uint8Array<ArrayBuffer>;
} {
  const document =
    '{"paths":{"/z":{"post":{"operationId":"z\\u0031","x":[1,true,null]}},"/a":{"get":{}}},"openapi":"3.1.0"}';
  const documentBytes = new TextEncoder().encode(document);
  const candidates = [
    { path: "/a", method: "GET" as const, token: "{}", operationId: null },
    {
      path: "/z",
      method: "POST" as const,
      token: '{"operationId":"z\\u0031","x":[1,true,null]}',
      operationId: "z1",
    },
  ];
  const operations = candidates.map((candidate, operationIndex) => {
    const rawOperationByteOffset = document.indexOf(candidate.token);
    const rawOperationByteLength = new TextEncoder().encode(candidate.token).byteLength;
    const preimage = {
      operationIndex,
      nativeMethod: candidate.method,
      canonicalPathTemplate: candidate.path,
      operationId: candidate.operationId,
      rawOperationByteOffset,
      rawOperationByteLength,
      rawOperationSha256: sha(
        documentBytes.slice(
          rawOperationByteOffset,
          rawOperationByteOffset + rawOperationByteLength,
        ),
      ),
    };
    return { ...preimage, operationDigest: jsonOperationDigest(preimage) };
  });
  return {
    documentBytes,
    value: {
      schemaId: NATIVE_GENERATED_OPENAPI_SURFACE_SCHEMA_ID,
      schemaVersion: 1,
      descriptor: { ...E1B3_DESCRIPTOR },
      engineVersion: E1B3_ENGINE_VERSION,
      targetOperatingSystem: "linux",
      targetArchitecture: "arm64",
      privateRootPlatformManifestByteLength: 100,
      privateRootPlatformManifestDigest: fixedDigest(40),
      nativeExecutableManifestArtifactDigest: fixedDigest(41),
      nativeExecutableRawSha256: fixedDigest(42),
      captureSchemaId: "remote-claw/opencode-openapi-doc-capture/v1",
      captureRoute: "/doc",
      mediaType: "application/json",
      openApiVersion: "3.1.0",
      documentByteLength: documentBytes.byteLength,
      documentRawSha256: sha(documentBytes),
      documentBytes,
      operationCount: operations.length,
      operations,
      operationVectorDigest: canonicalDigest((writer) => {
        writer.str("remote-claw/native-generated-openapi-operation-vector/v1");
        writer.uint(operations.length);
        for (const operation of operations) writeDigest(writer, operation.operationDigest);
      }),
    },
  };
}

function surfaceFixtureWithNullOperations(operationCount: number): Record<string, unknown> {
  const paths = Array.from(
    { length: operationCount },
    (_, index) => `/${String(index).padStart(2, "0")}`,
  );
  const document = `{"openapi":"3.1.0","paths":{${paths
    .map((path) => `${JSON.stringify(path)}:{"get":{}}`)
    .join(",")}}}`;
  const documentBytes = new TextEncoder().encode(document);
  const operations = paths.map((path, operationIndex) => {
    const prefix = `${JSON.stringify(path)}:{"get":`;
    const rawOperationByteOffset = document.indexOf(prefix) + prefix.length;
    const rawOperationByteLength = 2;
    const preimage = {
      operationIndex,
      nativeMethod: "GET" as const,
      canonicalPathTemplate: path,
      operationId: null,
      rawOperationByteOffset,
      rawOperationByteLength,
      rawOperationSha256: sha(
        documentBytes.slice(
          rawOperationByteOffset,
          rawOperationByteOffset + rawOperationByteLength,
        ),
      ),
    };
    return { ...preimage, operationDigest: jsonOperationDigest(preimage) };
  });
  return {
    ...surfaceFixture().value,
    documentByteLength: documentBytes.byteLength,
    documentRawSha256: sha(documentBytes),
    documentBytes,
    operationCount: operations.length,
    operations,
    operationVectorDigest: canonicalDigest((writer) => {
      writer.str("remote-claw/native-generated-openapi-operation-vector/v1");
      writer.uint(operations.length);
      for (const operation of operations) writeDigest(writer, operation.operationDigest);
    }),
  };
}

function singleOperationSurfaceFixture(
  options: {
    readonly extraRootJson?: string;
    readonly openApiVersion?: string;
    readonly operationId?: string | null;
    readonly operationJson?: string;
    readonly path?: string;
  } = {},
): Record<string, unknown> {
  const openApiVersion = options.openApiVersion ?? "3.1.0";
  const path = options.path ?? "/a";
  const operationId = options.operationId ?? null;
  const operationJson =
    options.operationJson ??
    (operationId === null ? "{}" : `{"operationId":${JSON.stringify(operationId)}}`);
  const prefix = `{"openapi":${JSON.stringify(openApiVersion)},"paths":{${JSON.stringify(path)}:{"get":`;
  const document = `${prefix}${operationJson}}}${options.extraRootJson ?? ""}}`;
  const documentBytes = new TextEncoder().encode(document);
  const rawOperationByteOffset = new TextEncoder().encode(prefix).byteLength;
  const rawOperationByteLength = new TextEncoder().encode(operationJson).byteLength;
  const preimage = {
    operationIndex: 0,
    nativeMethod: "GET" as const,
    canonicalPathTemplate: path,
    operationId,
    rawOperationByteOffset,
    rawOperationByteLength,
    rawOperationSha256: sha(
      documentBytes.slice(rawOperationByteOffset, rawOperationByteOffset + rawOperationByteLength),
    ),
  };
  const operation = { ...preimage, operationDigest: jsonOperationDigest(preimage) };
  return {
    ...surfaceFixture().value,
    openApiVersion,
    documentByteLength: documentBytes.byteLength,
    documentRawSha256: sha(documentBytes),
    documentBytes,
    operationCount: 1,
    operations: [operation],
    operationVectorDigest: canonicalDigest((writer) => {
      writer.str("remote-claw/native-generated-openapi-operation-vector/v1");
      writer.uint(1);
      writeDigest(writer, operation.operationDigest);
    }),
  };
}

const TEST_PN = "remote-claw/opencode-front-door-path-normalization/v1";
const TEST_Q0 = "remote-claw/http-empty-query/v1";
const TEST_HD = "remote-claw/opencode-directory-header/v1";
const TEST_HJ = "remote-claw/opencode-directory-json-header/v1";
const TEST_B0 = "remote-claw/http-empty-body/v1";
const TEST_BP = "remote-claw/opencode-prompt-async-request/v1";
const TEST_DN = "remote-claw/front-door-deny-without-parsing/v1";
const TEST_ROUTES = [
  [
    "tui",
    "fallback",
    "http",
    "*",
    "*",
    "http_fallback_deny",
    TEST_DN,
    TEST_DN,
    TEST_DN,
    TEST_DN,
    "target.deny_http.v1",
    0,
    true,
  ],
  [
    "tui",
    "upgrade",
    "websocket",
    "*",
    "*",
    "websocket_upgrade_deny",
    TEST_DN,
    TEST_DN,
    TEST_DN,
    TEST_DN,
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
    null,
    "remote-claw/opencode-front-door-route/prompt-async/v1",
    TEST_Q0,
    TEST_HJ,
    TEST_BP,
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
    "http_fallback_deny",
    TEST_DN,
    TEST_DN,
    TEST_DN,
    TEST_DN,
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
    "websocket_upgrade_deny",
    TEST_DN,
    TEST_DN,
    TEST_DN,
    TEST_DN,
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
    "http_fallback_deny",
    TEST_DN,
    TEST_DN,
    TEST_DN,
    TEST_DN,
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
    "websocket_upgrade_deny",
    TEST_DN,
    TEST_DN,
    TEST_DN,
    TEST_DN,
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
    null,
    "remote-claw/opencode-front-door-route/session-status/v1",
    TEST_Q0,
    TEST_HD,
    TEST_B0,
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
    null,
    "remote-claw/opencode-front-door-route/session-message-list/v1",
    TEST_Q0,
    TEST_HD,
    TEST_B0,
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
    null,
    "remote-claw/opencode-front-door-route/session-get/v1",
    TEST_Q0,
    TEST_HD,
    TEST_B0,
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
    null,
    "remote-claw/opencode-front-door-route/session-list/v1",
    TEST_Q0,
    TEST_HD,
    TEST_B0,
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
    null,
    "remote-claw/opencode-front-door-route/legacy-event/v1",
    TEST_Q0,
    TEST_HD,
    TEST_B0,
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
    "http_fallback_deny",
    TEST_DN,
    TEST_DN,
    TEST_DN,
    TEST_DN,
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
    "websocket_upgrade_deny",
    TEST_DN,
    TEST_DN,
    TEST_DN,
    TEST_DN,
    "target.deny_upgrade.v1",
    0,
    true,
  ],
] as const;

function writeBuildBinding(
  writer: CanonicalWriter,
  value: FrontDoorBuildRouteEntryV1["surfaceBinding"],
): void {
  writer.str(value.kind);
  if (value.kind === "wrapper") writer.str(value.wrapperKind);
  else {
    writer.uint(value.operationIndex);
    writeDigest(writer, value.operationDigest);
  }
}

function routeEntryDigest(
  row: Omit<FrontDoorBuildRouteEntryV1, "buildRouteEntryDigest">,
): A1Digest {
  return canonicalDigest((writer) => {
    writer.str("remote-claw/native-listener-build-route-entry/v1");
    writer.uint(row.entryIndex);
    writer.str(row.frontDoorKind);
    writer.str(row.source);
    writer.str(row.transport);
    writer.str(row.nativeMethod);
    writer.str(row.canonicalPathTemplate);
    writer.str(row.routeParserSchemaId);
    writer.str(row.pathNormalizationSchemaId);
    writer.str(row.queryParserSchemaId);
    writer.str(row.headerParserSchemaId);
    writer.str(row.bodyParserSchemaId);
    writeBuildBinding(writer, row.surfaceBinding);
    writer.str(row.listenerSymbolId);
    writeDigest(writer, row.listenerClosureDigest);
    writer.str(row.authorizationSymbolId);
    writeDigest(writer, row.authorizationClosureDigest);
    writer.str(row.targetSymbolId);
    writeDigest(writer, row.targetHandlerClosureDigest);
    writer.uint(row.registrationOrder);
    writer.uint(row.matchPriority);
    writer.str(row.fallbackOnly ? "true" : "false");
  });
}

function registryFixture(): NativeListenerBuildRouteRegistryV1 {
  const positiveIndexes = [2, 7, 8, 9, 10, 11];
  const operationDigestByEntry = new Map(
    positiveIndexes.map((entryIndex, operationIndex) => [
      entryIndex,
      fixedDigest(60 + operationIndex),
    ]),
  );
  const entries = TEST_ROUTES.map((route, entryIndex) => {
    const [
      frontDoorKind,
      source,
      transport,
      nativeMethod,
      canonicalPathTemplate,
      wrapperKind,
      routeParserSchemaId,
      queryParserSchemaId,
      headerParserSchemaId,
      bodyParserSchemaId,
      targetSymbolId,
      matchPriority,
      fallbackOnly,
    ] = route;
    const operationIndex = positiveIndexes.indexOf(entryIndex);
    const surfaceBinding =
      wrapperKind === null
        ? {
            kind: "openapi_operation" as const,
            operationIndex,
            operationDigest: required(
              operationDigestByEntry.get(entryIndex),
              `operationDigestByEntry[${entryIndex}]`,
            ),
          }
        : { kind: "wrapper" as const, wrapperKind };
    const preimage = {
      entryIndex,
      frontDoorKind,
      source,
      transport,
      nativeMethod,
      canonicalPathTemplate,
      routeParserSchemaId,
      pathNormalizationSchemaId: TEST_PN,
      queryParserSchemaId,
      headerParserSchemaId,
      bodyParserSchemaId,
      surfaceBinding,
      listenerSymbolId: `listener.${frontDoorKind}.v1`,
      listenerClosureDigest: fixedDigest(70 + entryIndex),
      authorizationSymbolId: `authorization.${frontDoorKind}.v1`,
      authorizationClosureDigest: fixedDigest(90 + entryIndex),
      targetSymbolId,
      targetHandlerClosureDigest: fixedDigest(110 + entryIndex),
      registrationOrder: entryIndex,
      matchPriority,
      fallbackOnly,
    } satisfies Omit<FrontDoorBuildRouteEntryV1, "buildRouteEntryDigest">;
    return { ...preimage, buildRouteEntryDigest: routeEntryDigest(preimage) };
  });
  const surfaceDispositions = positiveIndexes.map((entryIndex, operationIndex) => ({
    operationIndex,
    operationDigest: required(
      operationDigestByEntry.get(entryIndex),
      `operationDigestByEntry[${entryIndex}]`,
    ),
    disposition: "exposed" as const,
    entryIndex,
  }));
  return {
    schemaId: NATIVE_LISTENER_BUILD_ROUTE_REGISTRY_SCHEMA_ID,
    schemaVersion: 1,
    descriptor: E1B3_DESCRIPTOR,
    engineVersion: E1B3_ENGINE_VERSION,
    targetOperatingSystem: "linux",
    targetArchitecture: "arm64",
    frontDoorBuildTargetId: E1B3_FRONT_DOOR_BUILD_TARGET_ID,
    surfaceSchemaKind: "openapi",
    generatedSurfaceArtifactDigest: fixedDigest(130),
    routeResolutionSchemaId: E1B3_ROUTE_RESOLUTION_SCHEMA_ID,
    dispositionCount: surfaceDispositions.length,
    surfaceDispositions,
    dispositionVectorDigest: canonicalDigest((writer) => {
      writer.str("remote-claw/native-listener-surface-disposition-vector/v1");
      writer.uint(surfaceDispositions.length);
      for (const disposition of surfaceDispositions) {
        writer.uint(disposition.operationIndex);
        writeDigest(writer, disposition.operationDigest);
        writer.str(disposition.disposition);
        writer.uint(disposition.entryIndex);
      }
    }),
    entryCount: 14,
    entries,
    orderedBuildRouteEntryVectorDigest: canonicalDigest((writer) => {
      writer.str("remote-claw/native-listener-build-route-vector/v1");
      writer.uint(entries.length);
      for (const entry of entries) writeDigest(writer, entry.buildRouteEntryDigest);
    }),
  };
}

function registryFixtureWithClosedDisposition(): NativeListenerBuildRouteRegistryV1 {
  const fixture = registryFixture();
  const surfaceDispositions = [
    ...fixture.surfaceDispositions,
    {
      operationIndex: fixture.surfaceDispositions.length,
      operationDigest: fixedDigest(249),
      disposition: "not_front_door_exposed" as const,
      reason: "not_selected_e1c_surface" as const,
    },
  ];
  return {
    ...fixture,
    dispositionCount: surfaceDispositions.length,
    surfaceDispositions,
    dispositionVectorDigest: canonicalDigest((writer) => {
      writer.str("remote-claw/native-listener-surface-disposition-vector/v1");
      writer.uint(surfaceDispositions.length);
      for (const disposition of surfaceDispositions) {
        writer.uint(disposition.operationIndex);
        writeDigest(writer, disposition.operationDigest);
        writer.str(disposition.disposition);
        if (disposition.disposition === "exposed") writer.uint(disposition.entryIndex);
        else writer.str(disposition.reason);
      }
    }),
  };
}

function writeListenerEntryPreimage(
  writer: CanonicalWriter,
  row: Omit<MeasuredFrontDoorDispatchEntryV1, "manifestEntryDigest">,
): void {
  writer.str("remote-claw/native-listener-route-entry/v1");
  writer.str(row.frontDoorKind);
  writeDigest(writer, row.frontDoorListenerIdentityDigest);
  writeDigest(writer, row.authorizationHandlerIdentityDigest);
  writer.str(row.source);
  writer.str(row.transport);
  writer.str(row.nativeMethod);
  writer.str(row.canonicalPathTemplate);
  writer.str(row.routeParserSchemaId);
  writer.str(row.pathNormalizationSchemaId);
  writer.str(row.queryParserSchemaId);
  writer.str(row.headerParserSchemaId);
  writer.str(row.bodyParserSchemaId);
  writeDigest(writer, row.handlerIdentityDigest);
  writer.uint(row.registrationOrder);
  writer.uint(row.matchPriority);
  writer.str(row.fallbackOnly ? "true" : "false");
}

function dispatchFixture(
  registry: NativeListenerBuildRouteRegistryV1,
): NativeListenerMeasuredDispatchTableV1 {
  const entries = registry.entries.map((entry, manifestPosition) => {
    const preimage = {
      manifestPosition,
      buildRouteEntryDigest: entry.buildRouteEntryDigest,
      entryIndex: entry.entryIndex,
      frontDoorKind: entry.frontDoorKind,
      source: entry.source,
      transport: entry.transport,
      nativeMethod: entry.nativeMethod,
      canonicalPathTemplate: entry.canonicalPathTemplate,
      routeParserSchemaId: entry.routeParserSchemaId,
      pathNormalizationSchemaId: entry.pathNormalizationSchemaId,
      queryParserSchemaId: entry.queryParserSchemaId,
      headerParserSchemaId: entry.headerParserSchemaId,
      bodyParserSchemaId: entry.bodyParserSchemaId,
      surfaceBinding:
        entry.surfaceBinding.kind === "wrapper"
          ? entry.surfaceBinding
          : ({ kind: "openapi_operation" } as const),
      listenerSymbolId: entry.listenerSymbolId,
      authorizationSymbolId: entry.authorizationSymbolId,
      targetSymbolId: entry.targetSymbolId,
      registrationOrder: entry.registrationOrder,
      matchPriority: entry.matchPriority,
      fallbackOnly: entry.fallbackOnly,
      frontDoorListenerIdentityDigest: fixedDigest(140 + manifestPosition),
      authorizationHandlerIdentityDigest: fixedDigest(160 + manifestPosition),
      handlerIdentityDigest: fixedDigest(180 + manifestPosition),
    } satisfies Omit<MeasuredFrontDoorDispatchEntryV1, "manifestEntryDigest">;
    return {
      ...preimage,
      manifestEntryDigest: canonicalDigest((writer) =>
        writeListenerEntryPreimage(writer, preimage),
      ),
    };
  });
  return {
    schemaId: NATIVE_LISTENER_MEASURED_DISPATCH_TABLE_SCHEMA_ID,
    schemaVersion: 1,
    descriptor: E1B3_DESCRIPTOR,
    engineVersion: E1B3_ENGINE_VERSION,
    targetOperatingSystem: "linux",
    targetArchitecture: "arm64",
    frontDoorBuildTargetId: E1B3_FRONT_DOOR_BUILD_TARGET_ID,
    measurementProtocolSchemaId: "remote-claw/native-listener-sealed-registry-measurement/v1",
    routeResolutionSchemaId: E1B3_ROUTE_RESOLUTION_SCHEMA_ID,
    frontDoorExecutableManifestArtifactDigest: fixedDigest(200),
    frontDoorExecutableRawSha256: fixedDigest(201),
    frontDoorBuildManifestArtifactDigest: fixedDigest(202),
    generatedSurfaceArtifactDigest: fixedDigest(203),
    buildRouteRegistryArtifactDigest: fixedDigest(204),
    buildInputRootDigest: fixedDigest(205),
    entryCount: 14,
    entries,
    orderedEntryVectorDigest: canonicalDigest((writer) => {
      writer.str("remote-claw/native-listener-entry-vector/v1");
      writer.uint(entries.length);
      for (const entry of entries) writeDigest(writer, entry.manifestEntryDigest);
    }),
    measuredDispatchTableDigest: canonicalDigest((writer) => {
      writer.str("remote-claw/native-listener-measured-dispatch/v1");
      writer.uint(entries.length);
      for (const entry of entries) writeListenerEntryPreimage(writer, entry);
    }),
  };
}

const TEST_TOOLCHAIN_ROWS = [
  ["node_release_runtime", "22.23.2", "linux-arm64", "file"],
  ["node_ci_runtime", "22.23.2", "linux-x64", "file"],
  ["pnpm_release_package", "10.29.1", "platform-independent", "package_tree"],
  ["esbuild_js_api", "0.28.0", "platform-independent", "file"],
  ["esbuild_release_native", "0.28.0", "linux-arm64", "package_tree"],
  ["esbuild_ci_native", "0.28.0", "linux-x64", "package_tree"],
  ["dependency_lock", "pnpm-lock-v9.0", "platform-independent", "file"],
  ["build_driver", "remote-claw/opencode-front-door-build/v1", "platform-independent", "file"],
  [
    "private_root_gate_source",
    "remote-claw/e1b3-private-root-gate-init/v1",
    "platform-independent",
    "file",
  ],
  [
    "private_root_gate_release",
    "remote-claw/e1b3-private-root-gate-init/v1",
    "linux-arm64",
    "file",
  ],
  ["private_root_gate_ci", "remote-claw/e1b3-private-root-gate-init/v1", "linux-x64", "file"],
  ["private_root_release_platform", "ubuntu-24.04", "linux-arm64", "runtime_manifest"],
  ["private_root_ci_platform", "ubuntu-24.04", "linux-x64", "runtime_manifest"],
] as const;

function toolchainItemDigest(row: Omit<FrontDoorBuildToolchainItemV1, "itemDigest">): A1Digest {
  return canonicalDigest((writer) => {
    writer.str("remote-claw/front-door-build-toolchain-item/v1");
    writer.uint(row.itemIndex);
    writer.str(row.role);
    writer.str(row.version);
    writer.str(row.platform);
    writer.str(row.contentKind);
    writer.uint(row.contentByteLength);
    writeDigest(writer, row.contentSha256);
    writer.uint(row.selectedExecutableEntryCount);
    for (const entry of row.selectedExecutableEntries) {
      writer.str(entry.relativePosixPath);
      writer.uint(entry.normalizedMode);
      writer.uint(entry.fileByteLength);
      writeDigest(writer, entry.rawFileSha256);
    }
  });
}

function buildModule(
  moduleIndex: number,
  moduleId: string,
  dependencyIndexes: readonly number[],
): FrontDoorBuildModuleV1 {
  const preimage = {
    moduleIndex,
    moduleKind: "source" as const,
    moduleId,
    mediaType: "text/typescript" as const,
    contentByteLength: 1,
    contentBytes: new Uint8Array([moduleIndex + 1]),
    dependencyCount: dependencyIndexes.length,
    dependencyIndexes,
  } satisfies Omit<FrontDoorBuildModuleV1, "moduleDigest">;
  return {
    ...preimage,
    moduleDigest: canonicalDigest((writer) => {
      writer.str("remote-claw/front-door-build-module/v1");
      writer.uint(preimage.moduleIndex);
      writer.str(preimage.moduleKind);
      writer.str(preimage.moduleId);
      writer.str(preimage.mediaType);
      writer.uint(preimage.contentByteLength);
      writer.bytes(preimage.contentBytes);
      writer.uint(preimage.dependencyCount);
      for (const dependency of preimage.dependencyIndexes) writer.uint(dependency);
    }),
  };
}

function buildClosure(
  closureIndex: number,
  closureKind: FrontDoorCodeClosureV1["closureKind"],
  rootModuleIndex: number,
  exportSymbol: string,
  toolchainVectorDigest: A1Digest,
  modules: readonly FrontDoorBuildModuleV1[],
): FrontDoorCodeClosureV1 {
  const reachableModuleIndexes = [rootModuleIndex];
  const preimage = {
    closureIndex,
    closureKind,
    rootModuleIndex,
    exportSymbol,
    reachableModuleCount: 1,
    reachableModuleIndexes,
  } satisfies Omit<FrontDoorCodeClosureV1, "closureDigest">;
  return {
    ...preimage,
    closureDigest: canonicalDigest((writer) => {
      writer.str("remote-claw/front-door-code-closure/v1");
      writer.uint(preimage.closureIndex);
      writer.str(preimage.closureKind);
      writer.uint(preimage.rootModuleIndex);
      writer.str(preimage.exportSymbol);
      writeDigest(writer, toolchainVectorDigest);
      writer.uint(preimage.reachableModuleCount);
      for (const index of preimage.reachableModuleIndexes) {
        writer.uint(index);
        writeDigest(writer, required(modules[index], `modules[${index}]`).moduleDigest);
      }
    }),
  };
}

function normalizedMetafileBytes(
  modules: readonly FrontDoorBuildModuleV1[],
  entryModuleIndex: number,
  outputByteLength: number,
): Uint8Array<ArrayBuffer> {
  const writer = new CanonicalWriter();
  writer.str("remote-claw/normalized-esbuild-metafile/v1");
  writer.uint(1);
  writer.uint(modules.length);
  for (const module of modules) {
    writer.uint(module.moduleIndex);
    writer.uint(module.moduleIndex);
    writer.uint(module.contentByteLength);
    writer.uint(module.dependencyCount);
    for (let importIndex = 0; importIndex < module.dependencyIndexes.length; importIndex++) {
      writer.uint(importIndex);
      writer.uint(
        required(
          module.dependencyIndexes[importIndex],
          `module[${module.moduleIndex}].dependencyIndexes[${importIndex}]`,
        ),
      );
      writer.str("import-statement");
    }
  }
  writer.str("front-door.mjs");
  writer.uint(entryModuleIndex);
  writer.uint(outputByteLength);
  writer.uint(modules.length);
  for (const module of modules) {
    writer.uint(module.moduleIndex);
    writer.uint(module.moduleIndex);
    writer.uint(1);
  }
  return new Uint8Array(writer.finish());
}

async function buildManifestFixture(
  entryDependencies: readonly number[] = [0, 1, 2],
): Promise<FrontDoorBuildClosureManifestV1> {
  const releaseBytes = await encodeE1b3PrivateRootPlatformManifest(await platformFixture("arm64"));
  const ciBytes = await encodeE1b3PrivateRootPlatformManifest(await platformFixture("x64"));
  const lengths = [
    100,
    100,
    100,
    100,
    1_000,
    1_000,
    100,
    100,
    100,
    200,
    201,
    releaseBytes.byteLength,
    ciBytes.byteLength,
  ] as const;
  const hashes = [
    fixedDigest(10),
    fixedDigest(20),
    fixedDigest(212),
    fixedDigest(213),
    fixedDigest(214),
    fixedDigest(215),
    fixedDigest(216),
    fixedDigest(217),
    fixedDigest(30),
    fixedDigest(31),
    fixedDigest(32),
    sha(releaseBytes),
    sha(ciBytes),
  ] as const;
  const toolchainItems = TEST_TOOLCHAIN_ROWS.map((row, itemIndex) => {
    const [role, version, platform, contentKind] = row;
    const selectedExecutableEntries =
      itemIndex === 4
        ? [
            {
              relativePosixPath: "bin/esbuild" as const,
              normalizedMode: 365 as const,
              fileByteLength: 102,
              rawFileSha256: fixedDigest(12),
            },
          ]
        : itemIndex === 5
          ? [
              {
                relativePosixPath: "bin/esbuild" as const,
                normalizedMode: 365 as const,
                fileByteLength: 101,
                rawFileSha256: fixedDigest(21),
              },
            ]
          : [];
    const preimage = {
      itemIndex,
      role,
      version,
      platform,
      contentKind,
      contentByteLength: required(lengths[itemIndex], `lengths[${itemIndex}]`),
      contentSha256: required(hashes[itemIndex], `hashes[${itemIndex}]`),
      selectedExecutableEntryCount: selectedExecutableEntries.length,
      selectedExecutableEntries,
    } satisfies Omit<FrontDoorBuildToolchainItemV1, "itemDigest">;
    return { ...preimage, itemDigest: toolchainItemDigest(preimage) };
  });
  const toolchainVectorDigest = canonicalDigest((writer) => {
    writer.str("remote-claw/front-door-build-toolchain-vector/v1");
    writer.uint(13);
    for (const item of toolchainItems) writeDigest(writer, item.itemDigest);
  });
  const modules = [
    buildModule(0, "src/authorization/a.ts", []),
    buildModule(1, "src/listeners/a.ts", []),
    buildModule(2, "src/targets/a.ts", []),
    buildModule(3, "src/front-door.ts", entryDependencies),
  ];
  const moduleVectorDigest = canonicalDigest((writer) => {
    writer.str("remote-claw/front-door-build-module-vector/v1");
    writer.uint(modules.length);
    for (const module of modules) writeDigest(writer, module.moduleDigest);
  });
  const closures = [
    buildClosure(0, "listener", 1, "listener.tui.v1", toolchainVectorDigest, modules),
    buildClosure(1, "authorization", 0, "authorization.tui.v1", toolchainVectorDigest, modules),
    buildClosure(2, "target", 2, "target.deny_http.v1", toolchainVectorDigest, modules),
  ];
  const closureVectorDigest = canonicalDigest((writer) => {
    writer.str("remote-claw/front-door-code-closure-vector/v1");
    writer.uint(closures.length);
    for (const closure of closures) writeDigest(writer, closure.closureDigest);
  });
  const entryModuleIndex = 3;
  const frontDoorExecutableByteLength = 500;
  const metafileBytes = normalizedMetafileBytes(
    modules,
    entryModuleIndex,
    frontDoorExecutableByteLength,
  );
  const preimage = {
    schemaId: FRONT_DOOR_BUILD_CLOSURE_MANIFEST_SCHEMA_ID,
    schemaVersion: 1 as const,
    descriptor: E1B3_DESCRIPTOR,
    engineVersion: E1B3_ENGINE_VERSION,
    targetOperatingSystem: "linux" as const,
    targetArchitecture: "arm64" as const,
    frontDoorBuildTargetId: E1B3_FRONT_DOOR_BUILD_TARGET_ID,
    frontDoorExecutableFormat: "node_esm_bundle" as const,
    nodeRuntimeVersion: "22.23.2" as const,
    pnpmVersion: "10.29.1" as const,
    esbuildVersion: "0.28.0" as const,
    toolchainItemCount: 13 as const,
    toolchainItems,
    toolchainVectorDigest,
    privateRootReleasePlatformManifestByteLength: releaseBytes.byteLength,
    privateRootReleasePlatformManifestRawSha256: sha(releaseBytes),
    privateRootReleasePlatformManifestBytes: releaseBytes,
    privateRootCiPlatformManifestByteLength: ciBytes.byteLength,
    privateRootCiPlatformManifestRawSha256: sha(ciBytes),
    privateRootCiPlatformManifestBytes: ciBytes,
    moduleCount: modules.length,
    modules,
    moduleVectorDigest,
    entryModuleIndex,
    closureCount: closures.length,
    closures,
    closureVectorDigest,
    generatedSurfaceArtifactDigest: fixedDigest(220),
    buildRouteRegistryArtifactDigest: fixedDigest(221),
    normalizedMetafileByteLength: metafileBytes.byteLength,
    normalizedMetafileRawSha256: sha(metafileBytes),
    normalizedMetafileBytes: metafileBytes,
    frontDoorExecutableByteLength,
    frontDoorExecutableRawSha256: fixedDigest(222),
    frontDoorExecutableManifestArtifactDigest: fixedDigest(223),
  } satisfies Omit<FrontDoorBuildClosureManifestV1, "buildInputRootDigest">;
  return {
    ...preimage,
    buildInputRootDigest: canonicalDigest((writer) => {
      writer.str("remote-claw/front-door-build-input-root/v1");
      writer.str(preimage.frontDoorBuildTargetId);
      writer.str(preimage.frontDoorExecutableFormat);
      writer.str(preimage.nodeRuntimeVersion);
      writer.str(preimage.pnpmVersion);
      writer.str(preimage.esbuildVersion);
      writeDigest(writer, preimage.toolchainVectorDigest);
      writeDigest(writer, preimage.moduleVectorDigest);
      writeDigest(writer, preimage.closureVectorDigest);
      writeDigest(writer, preimage.generatedSurfaceArtifactDigest);
      writeDigest(writer, preimage.buildRouteRegistryArtifactDigest);
      writer.uint(preimage.normalizedMetafileByteLength);
      writeDigest(writer, preimage.normalizedMetafileRawSha256);
      writer.uint(preimage.frontDoorExecutableByteLength);
      writeDigest(writer, preimage.frontDoorExecutableRawSha256);
      writeDigest(writer, preimage.frontDoorExecutableManifestArtifactDigest);
    }),
  };
}

const BUILD_MANIFEST_TEST_KEYS = [
  "schemaId",
  "schemaVersion",
  "descriptor",
  "engineVersion",
  "targetOperatingSystem",
  "targetArchitecture",
  "frontDoorBuildTargetId",
  "frontDoorExecutableFormat",
  "nodeRuntimeVersion",
  "pnpmVersion",
  "esbuildVersion",
  "toolchainItemCount",
  "toolchainItems",
  "toolchainVectorDigest",
  "privateRootReleasePlatformManifestByteLength",
  "privateRootReleasePlatformManifestRawSha256",
  "privateRootReleasePlatformManifestBytes",
  "privateRootCiPlatformManifestByteLength",
  "privateRootCiPlatformManifestRawSha256",
  "privateRootCiPlatformManifestBytes",
  "moduleCount",
  "modules",
  "moduleVectorDigest",
  "entryModuleIndex",
  "closureCount",
  "closures",
  "closureVectorDigest",
  "generatedSurfaceArtifactDigest",
  "buildRouteRegistryArtifactDigest",
  "normalizedMetafileByteLength",
  "normalizedMetafileRawSha256",
  "normalizedMetafileBytes",
  "frontDoorExecutableByteLength",
  "frontDoorExecutableRawSha256",
  "frontDoorExecutableManifestArtifactDigest",
  "buildInputRootDigest",
] as const;
const TOOLCHAIN_ITEM_TEST_KEYS = [
  "itemIndex",
  "role",
  "version",
  "platform",
  "contentKind",
  "contentByteLength",
  "contentSha256",
  "selectedExecutableEntryCount",
  "selectedExecutableEntries",
  "itemDigest",
] as const;
const TOOLCHAIN_EXECUTABLE_TEST_KEYS = [
  "relativePosixPath",
  "normalizedMode",
  "fileByteLength",
  "rawFileSha256",
] as const;
const MODULE_TEST_KEYS = [
  "moduleIndex",
  "moduleKind",
  "moduleId",
  "mediaType",
  "contentByteLength",
  "contentBytes",
  "dependencyCount",
  "dependencyIndexes",
  "moduleDigest",
] as const;
const CLOSURE_TEST_KEYS = [
  "closureIndex",
  "closureKind",
  "rootModuleIndex",
  "exportSymbol",
  "reachableModuleCount",
  "reachableModuleIndexes",
  "closureDigest",
] as const;
const GENERATED_SURFACE_TEST_KEYS = [
  "schemaId",
  "schemaVersion",
  "descriptor",
  "engineVersion",
  "targetOperatingSystem",
  "targetArchitecture",
  "privateRootPlatformManifestByteLength",
  "privateRootPlatformManifestDigest",
  "nativeExecutableManifestArtifactDigest",
  "nativeExecutableRawSha256",
  "captureSchemaId",
  "captureRoute",
  "mediaType",
  "openApiVersion",
  "documentByteLength",
  "documentRawSha256",
  "documentBytes",
  "operationCount",
  "operations",
  "operationVectorDigest",
] as const;
const GENERATED_OPERATION_TEST_KEYS = [
  "operationIndex",
  "nativeMethod",
  "canonicalPathTemplate",
  "operationId",
  "rawOperationByteOffset",
  "rawOperationByteLength",
  "rawOperationSha256",
  "operationDigest",
] as const;
const REGISTRY_TEST_KEYS = [
  "schemaId",
  "schemaVersion",
  "descriptor",
  "engineVersion",
  "targetOperatingSystem",
  "targetArchitecture",
  "frontDoorBuildTargetId",
  "surfaceSchemaKind",
  "generatedSurfaceArtifactDigest",
  "routeResolutionSchemaId",
  "dispositionCount",
  "surfaceDispositions",
  "dispositionVectorDigest",
  "entryCount",
  "entries",
  "orderedBuildRouteEntryVectorDigest",
] as const;
const BUILD_ROUTE_ENTRY_TEST_KEYS = [
  "entryIndex",
  "frontDoorKind",
  "source",
  "transport",
  "nativeMethod",
  "canonicalPathTemplate",
  "routeParserSchemaId",
  "pathNormalizationSchemaId",
  "queryParserSchemaId",
  "headerParserSchemaId",
  "bodyParserSchemaId",
  "surfaceBinding",
  "listenerSymbolId",
  "listenerClosureDigest",
  "authorizationSymbolId",
  "authorizationClosureDigest",
  "targetSymbolId",
  "targetHandlerClosureDigest",
  "registrationOrder",
  "matchPriority",
  "fallbackOnly",
  "buildRouteEntryDigest",
] as const;
const MEASURED_DISPATCH_TEST_KEYS = [
  "schemaId",
  "schemaVersion",
  "descriptor",
  "engineVersion",
  "targetOperatingSystem",
  "targetArchitecture",
  "frontDoorBuildTargetId",
  "measurementProtocolSchemaId",
  "routeResolutionSchemaId",
  "frontDoorExecutableManifestArtifactDigest",
  "frontDoorExecutableRawSha256",
  "frontDoorBuildManifestArtifactDigest",
  "generatedSurfaceArtifactDigest",
  "buildRouteRegistryArtifactDigest",
  "buildInputRootDigest",
  "entryCount",
  "entries",
  "orderedEntryVectorDigest",
  "measuredDispatchTableDigest",
] as const;
const MEASURED_ENTRY_TEST_KEYS = [
  "manifestPosition",
  "buildRouteEntryDigest",
  "entryIndex",
  "frontDoorKind",
  "source",
  "transport",
  "nativeMethod",
  "canonicalPathTemplate",
  "routeParserSchemaId",
  "pathNormalizationSchemaId",
  "queryParserSchemaId",
  "headerParserSchemaId",
  "bodyParserSchemaId",
  "surfaceBinding",
  "listenerSymbolId",
  "authorizationSymbolId",
  "targetSymbolId",
  "registrationOrder",
  "matchPriority",
  "fallbackOnly",
  "frontDoorListenerIdentityDigest",
  "authorizationHandlerIdentityDigest",
  "handlerIdentityDigest",
  "manifestEntryDigest",
] as const;
const DESCRIPTOR_TEST_KEYS = ["product", "access"] as const;

describe("A1.8a1-E1b3a listener evidence codecs", () => {
  it("locks all four E1a schema and bound closures", () => {
    expectTypeOf(
      NATIVE_BINDING_AUTHORITY_ARTIFACT_SPECS["listener.front_door_build_manifest"],
    ).toEqualTypeOf<{
      readonly artifactSchemaId: typeof FRONT_DOOR_BUILD_CLOSURE_MANIFEST_SCHEMA_ID;
      readonly maxByteLength: typeof MAX_FRONT_DOOR_BUILD_CLOSURE_MANIFEST_BYTES;
      readonly scopeKind: "runtime";
    }>();
    expect(NATIVE_BINDING_AUTHORITY_ARTIFACT_SPECS["listener.generated_surface"]).toEqual({
      artifactSchemaId: NATIVE_GENERATED_OPENAPI_SURFACE_SCHEMA_ID,
      maxByteLength: MAX_NATIVE_GENERATED_OPENAPI_SURFACE_BYTES,
      scopeKind: "runtime",
    });
    expect(NATIVE_BINDING_AUTHORITY_ARTIFACT_SPECS["listener.build_route_registry"]).toEqual({
      artifactSchemaId: NATIVE_LISTENER_BUILD_ROUTE_REGISTRY_SCHEMA_ID,
      maxByteLength: MAX_NATIVE_LISTENER_BUILD_ROUTE_REGISTRY_BYTES,
      scopeKind: "runtime",
    });
    expect(NATIVE_BINDING_AUTHORITY_ARTIFACT_SPECS["listener.measured_dispatch_table"]).toEqual({
      artifactSchemaId: NATIVE_LISTENER_MEASURED_DISPATCH_TABLE_SCHEMA_ID,
      maxByteLength: MAX_NATIVE_LISTENER_MEASURED_DISPATCH_TABLE_BYTES,
      scopeKind: "runtime",
    });
  });

  it("locks exact arm64/x64 seccomp and the five target Landlock roles", async () => {
    const arm = await createE1b3SeccompPolicy("arm64");
    const x64 = await createE1b3SeccompPolicy("x64");
    const landlock = await createE1b3TargetLandlockPolicy();
    expect(arm.schemaId).toBe(E1B3_SECCOMP_POLICY_SCHEMA_ID);
    expect([arm.ruleCount, x64.ruleCount]).toEqual([51, 52]);
    expect(arm.rules.slice(0, 14).map((rule) => rule.syscallName)).toEqual(
      new Array(14).fill("socket"),
    );
    expect(x64.rules.some((rule) => rule.syscallName === "mknod")).toBe(true);
    expect(arm.rules.some((rule) => rule.syscallName === "mknod")).toBe(false);
    expect(landlock.schemaId).toBe(E1B3_TARGET_LANDLOCK_POLICY_SCHEMA_ID);
    expect(landlock.roles.map((role) => role.role)).toEqual([
      "build",
      "capture",
      "package_measure",
      "measure",
      "serve",
    ]);
    const armBytes = await encodeE1b3SeccompPolicy(arm);
    const landlockBytes = await encodeE1b3TargetLandlockPolicy(landlock);
    expect(await encodeE1b3SeccompPolicy(await decodeE1b3SeccompPolicy(armBytes))).toEqual(
      armBytes,
    );
    expect(
      await encodeE1b3TargetLandlockPolicy(await decodeE1b3TargetLandlockPolicy(landlockBytes)),
    ).toEqual(landlockBytes);

    const mutated = structuredClone(arm) as E1b3SeccompPolicyV1;
    (mutated.rules[0] as { syscallNumber: number }).syscallNumber++;
    await expect(parseE1b3SeccompPolicy(mutated)).rejects.toThrow(/syscallNumber/);
    const mutatedLandlock = structuredClone(landlock) as E1b3TargetLandlockPolicyV1;
    (mutatedLandlock.roles[0]?.rules[0] as { allowedAccessFs: number }).allowedAccessFs++;
    await expect(parseE1b3TargetLandlockPolicy(mutatedLandlock)).rejects.toThrow(/allowedAccessFs/);
  });

  it("round-trips both private-root manifests and rejects graph and digest transplants", async () => {
    for (const architecture of ["arm64", "x64"] as const) {
      const fixture = await platformFixture(architecture);
      const bytes = await encodeE1b3PrivateRootPlatformManifest(fixture);
      expect(
        await encodeE1b3PrivateRootPlatformManifest(
          await decodeE1b3PrivateRootPlatformManifest(bytes),
        ),
      ).toEqual(bytes);
      expect((await parseE1b3PrivateRootPlatformManifest(fixture)).targetArchitecture).toBe(
        architecture,
      );

      const digestMutation = structuredClone(fixture) as unknown as {
        runtimeFiles: Array<E1b3PrivateRootPlatformManifestV1["runtimeFiles"][number]>;
      };
      const firstRuntimeFile = required(digestMutation.runtimeFiles[0], "runtimeFiles[0]");
      digestMutation.runtimeFiles[0] = {
        ...firstRuntimeFile,
        fileByteLength: firstRuntimeFile.fileByteLength + 1,
      };
      await expect(parseE1b3PrivateRootPlatformManifest(digestMutation)).rejects.toThrow(
        /entryDigest/,
      );
      const cycle = structuredClone(fixture) as unknown as {
        elfNeeds: Array<E1b3PrivateRootPlatformManifestV1["elfNeeds"][number]>;
        elfNeedCount: number;
        runtimeFiles: E1b3PrivateRootPlatformManifestV1["runtimeFiles"];
      };
      const lastNeed = required(cycle.elfNeeds.at(-1), "elfNeeds[-1]");
      const firstCycleRuntimeFile = required(cycle.runtimeFiles[0], "cycle.runtimeFiles[0]");
      cycle.elfNeeds.push({
        ...lastNeed,
        needIndex: cycle.elfNeeds.length,
        consumerKind: "runtime_file",
        consumerIndex: 0,
        consumerDigest: firstCycleRuntimeFile.entryDigest,
        dependencyKind: "needed",
        neededName: "ld.so",
      });
      cycle.elfNeedCount = cycle.elfNeeds.length;
      await expect(parseE1b3PrivateRootPlatformManifest(cycle)).rejects.toThrow(/cycle|needDigest/);
    }
  });

  it("orders ELF dependency ordinals numerically across the safe-integer range", async () => {
    const base = await platformFixture("arm64");
    const need = (
      needIndex: number,
      consumerIndex: number,
      dependencyKind: "interpreter" | "needed",
      dependencyOrdinal: number,
    ): E1b3PrivateRootPlatformManifestV1["elfNeeds"][number] => {
      const consumer = required(base.elfConsumers[consumerIndex], `elfConsumers[${consumerIndex}]`);
      const preimage = {
        needIndex,
        consumerKind: "root_consumer" as const,
        consumerIndex,
        consumerDigest: consumer.consumerDigest,
        dependencyOrdinal,
        dependencyKind,
        neededName: dependencyKind === "interpreter" ? "" : "ld.so",
        runtimeFileIndex: 0,
      };
      return {
        ...preimage,
        needDigest: canonicalDigest((writer) => {
          writer.str("remote-claw/e1b3-private-root-elf-need/v1");
          writer.uint(preimage.needIndex);
          writer.str(preimage.consumerKind);
          writer.uint(preimage.consumerIndex);
          writeDigest(writer, preimage.consumerDigest);
          writer.uint(preimage.dependencyOrdinal);
          writer.str(preimage.dependencyKind);
          writer.str(preimage.neededName);
          writer.uint(preimage.runtimeFileIndex);
        }),
      };
    };
    const manifestWithOrdinals = (
      first: number,
      second: number,
    ): E1b3PrivateRootPlatformManifestV1 => {
      const needs = [
        need(0, 0, "interpreter", 0),
        need(1, 0, "needed", first),
        need(2, 0, "needed", second),
        need(3, 1, "interpreter", 0),
        need(4, 2, "interpreter", 0),
      ];
      return {
        ...base,
        elfNeedCount: needs.length,
        elfNeeds: needs,
        elfNeedVectorDigest: canonicalDigest((writer) => {
          writer.str("remote-claw/e1b3-private-root-elf-need-vector/v1");
          writer.uint(needs.length);
          for (const item of needs) writeDigest(writer, item.needDigest);
        }),
      };
    };

    await expect(
      parseE1b3PrivateRootPlatformManifest(manifestWithOrdinals(999_999, 1_000_000)),
    ).resolves.toMatchObject({ elfNeedCount: 5 });
    await expect(
      parseE1b3PrivateRootPlatformManifest(manifestWithOrdinals(1_000_000, 999_999)),
    ).rejects.toThrow(/consumer\/dependency order/);
  });

  it("round-trips the build closure and rejects stale module commitments", async () => {
    const fixture = await buildManifestFixture();
    const parsed = await parseFrontDoorBuildClosureManifest(fixture);
    expect(parsed.toolchainItems).toHaveLength(13);
    expect(parsed.modules.map((module) => module.moduleId)).toEqual([
      "src/authorization/a.ts",
      "src/listeners/a.ts",
      "src/targets/a.ts",
      "src/front-door.ts",
    ]);
    const bytes = await encodeFrontDoorBuildClosureManifest(fixture);
    expect(
      await encodeFrontDoorBuildClosureManifest(await decodeFrontDoorBuildClosureManifest(bytes)),
    ).toEqual(bytes);
    const artifact = await canonicalFrontDoorBuildClosureManifestArtifact(fixture);
    expect(artifact.commitment.role).toBe("listener.front_door_build_manifest");

    const stale = structuredClone(fixture) as unknown as {
      modules: Array<FrontDoorBuildModuleV1>;
    };
    stale.modules[0] = {
      ...required(stale.modules[0], "stale.modules[0]"),
      contentBytes: new Uint8Array([0xff]),
    };
    await expect(parseFrontDoorBuildClosureManifest(stale)).rejects.toThrow(/moduleDigest/);
  });

  it("orders build dependencies only from the snapshotted vector", async () => {
    const fixture = await buildManifestFixture([0, 2, 1]);
    const entry = required(fixture.modules[3], "modules[3]");
    const dependencyIndexes = new Proxy([...entry.dependencyIndexes], {
      get(target, property, receiver) {
        if (property === "0" || property === "1" || property === "2") return 0;
        return Reflect.get(target, property, receiver) as unknown;
      },
    });
    const hostile = {
      ...fixture,
      modules: fixture.modules.map((module) =>
        module.moduleIndex === entry.moduleIndex ? { ...module, dependencyIndexes } : module,
      ),
    };
    await expect(encodeFrontDoorBuildClosureManifest(hostile)).rejects.toThrow(/ascending/);
  });

  it("extracts S operations from raw byte spans and round-trips canonical bytes", async () => {
    const selected = surfaceFixture();
    const parsed = await parseNativeGeneratedOpenApiSurface(selected.value);
    expect(
      parsed.operations.map((operation) => [
        operation.canonicalPathTemplate,
        operation.nativeMethod,
        operation.operationId,
      ]),
    ).toEqual([
      ["/a", "GET", null],
      ["/z", "POST", "z1"],
    ]);
    const bytes = await encodeNativeGeneratedOpenApiSurface(selected.value);
    expect(
      await encodeNativeGeneratedOpenApiSurface(await decodeNativeGeneratedOpenApiSurface(bytes)),
    ).toEqual(bytes);
    const artifact = await canonicalNativeGeneratedOpenApiSurfaceArtifact(selected.value);
    expect(artifact.commitment.role).toBe("listener.generated_surface");
    expect(artifact.commitment.byteLength).toBe(bytes.byteLength);

    const manyOperations = surfaceFixtureWithNullOperations(80);
    const manyBytes = await encodeNativeGeneratedOpenApiSurface(manyOperations);
    await expect(decodeNativeGeneratedOpenApiSurface(manyBytes)).resolves.toMatchObject({
      operationCount: 80,
    });
  });

  it("rejects duplicate decoded JSON keys, BOM, wrong spans, and post-call mutation", async () => {
    const duplicate = surfaceFixture();
    const duplicateBytes = new TextEncoder().encode(
      '{"openapi":"3.1.0","paths":{"/a":{"get":{"operationId":"x","operation\\u0049d":"y"}}}}',
    );
    duplicate.value.documentBytes = duplicateBytes;
    duplicate.value.documentByteLength = duplicateBytes.byteLength;
    duplicate.value.documentRawSha256 = sha(duplicateBytes);
    await expect(parseNativeGeneratedOpenApiSurface(duplicate.value)).rejects.toThrow(
      /duplicate decoded key/,
    );

    const bom = surfaceFixture();
    const withBom = new Uint8Array(bom.documentBytes.byteLength + 3);
    withBom.set([0xef, 0xbb, 0xbf]);
    withBom.set(bom.documentBytes, 3);
    bom.value.documentBytes = withBom;
    bom.value.documentByteLength = withBom.byteLength;
    bom.value.documentRawSha256 = sha(withBom);
    await expect(parseNativeGeneratedOpenApiSurface(bom.value)).rejects.toThrow(/BOM-free/);

    const wrongSpan = surfaceFixture();
    required(
      (wrongSpan.value.operations as Array<Record<string, unknown>>)[0],
      "wrongSpan.operations[0]",
    ).rawOperationByteOffset = 0;
    await expect(parseNativeGeneratedOpenApiSurface(wrongSpan.value)).rejects.toThrow(
      /rawOperationByteOffset/,
    );

    const stable = surfaceFixture();
    const pending = parseNativeGeneratedOpenApiSurface(stable.value);
    stable.documentBytes.fill(0x20);
    await expect(pending).resolves.toMatchObject({ openApiVersion: "3.1.0", operationCount: 2 });
  });

  it("round-trips the exact 14-row build route registry and rejects route drift", async () => {
    const fixture = registryFixture();
    const parsed = await parseNativeListenerBuildRouteRegistry(fixture);
    expect(parsed.entries.map((entry) => entry.entryIndex)).toEqual(
      Array.from({ length: 14 }, (_, index) => index),
    );
    const bytes = await encodeNativeListenerBuildRouteRegistry(fixture);
    expect(
      await encodeNativeListenerBuildRouteRegistry(
        await decodeNativeListenerBuildRouteRegistry(bytes),
      ),
    ).toEqual(bytes);
    const artifact = await canonicalNativeListenerBuildRouteRegistryArtifact(fixture);
    expect(artifact.commitment.role).toBe("listener.build_route_registry");

    const routeDrift = structuredClone(fixture) as unknown as {
      entries: Array<FrontDoorBuildRouteEntryV1>;
    };
    routeDrift.entries[7] = {
      ...required(routeDrift.entries[7], "routeDrift.entries[7]"),
      matchPriority: 499,
    };
    await expect(parseNativeListenerBuildRouteRegistry(routeDrift)).rejects.toThrow(
      /matchPriority/,
    );

    const dispositionDrift = structuredClone(fixture) as unknown as {
      surfaceDispositions: Array<Record<string, unknown>>;
    };
    dispositionDrift.surfaceDispositions[0] = {
      ...required(dispositionDrift.surfaceDispositions[0], "surfaceDispositions[0]"),
      entryIndex: 7,
    };
    await expect(parseNativeListenerBuildRouteRegistry(dispositionDrift)).rejects.toThrow(
      /entryIndex|disposition/i,
    );
  });

  it("round-trips the exact measured dispatch table and rejects identity drift", async () => {
    const fixture = dispatchFixture(registryFixture());
    const parsed = await parseNativeListenerMeasuredDispatchTable(fixture);
    expect(parsed.entries).toHaveLength(14);
    const bytes = await encodeNativeListenerMeasuredDispatchTable(fixture);
    expect(
      await encodeNativeListenerMeasuredDispatchTable(
        await decodeNativeListenerMeasuredDispatchTable(bytes),
      ),
    ).toEqual(bytes);
    const artifact = await canonicalNativeListenerMeasuredDispatchTableArtifact(fixture);
    expect(artifact.commitment.role).toBe("listener.measured_dispatch_table");

    const routeDrift = structuredClone(fixture) as unknown as {
      entries: Array<MeasuredFrontDoorDispatchEntryV1>;
    };
    routeDrift.entries[7] = {
      ...required(routeDrift.entries[7], "routeDrift.entries[7]"),
      nativeMethod: "POST",
    };
    await expect(parseNativeListenerMeasuredDispatchTable(routeDrift)).rejects.toThrow(
      /nativeMethod/,
    );

    const identityDrift = structuredClone(fixture) as unknown as {
      entries: Array<MeasuredFrontDoorDispatchEntryV1>;
    };
    identityDrift.entries[0] = {
      ...required(identityDrift.entries[0], "identityDrift.entries[0]"),
      frontDoorListenerIdentityDigest: fixedDigest(250),
    };
    await expect(parseNativeListenerMeasuredDispatchTable(identityDrift)).rejects.toThrow(
      /manifestEntryDigest/,
    );
  });

  it("rejects every missing field and extra field in every B/S/R/D record arm", async () => {
    const build = await buildManifestFixture();
    await expectExactRecordShapes(build, parseFrontDoorBuildClosureManifest, [
      { path: [], keys: BUILD_MANIFEST_TEST_KEYS },
      { path: ["descriptor"], keys: DESCRIPTOR_TEST_KEYS },
      { path: ["toolchainItems", 0], keys: TOOLCHAIN_ITEM_TEST_KEYS },
      { path: ["toolchainItems", 4], keys: TOOLCHAIN_ITEM_TEST_KEYS },
      {
        path: ["toolchainItems", 4, "selectedExecutableEntries", 0],
        keys: TOOLCHAIN_EXECUTABLE_TEST_KEYS,
      },
      { path: ["modules", 3], keys: MODULE_TEST_KEYS },
      { path: ["closures", 0], keys: CLOSURE_TEST_KEYS },
    ]);

    const surface = surfaceFixture().value;
    await expectExactRecordShapes(surface, parseNativeGeneratedOpenApiSurface, [
      { path: [], keys: GENERATED_SURFACE_TEST_KEYS },
      { path: ["descriptor"], keys: DESCRIPTOR_TEST_KEYS },
      { path: ["operations", 0], keys: GENERATED_OPERATION_TEST_KEYS },
      { path: ["operations", 1], keys: GENERATED_OPERATION_TEST_KEYS },
    ]);

    const registry = registryFixtureWithClosedDisposition();
    await expectExactRecordShapes(registry, parseNativeListenerBuildRouteRegistry, [
      { path: [], keys: REGISTRY_TEST_KEYS },
      { path: ["descriptor"], keys: DESCRIPTOR_TEST_KEYS },
      {
        path: ["surfaceDispositions", 0],
        keys: ["operationIndex", "operationDigest", "disposition", "entryIndex"],
      },
      {
        path: ["surfaceDispositions", 6],
        keys: ["operationIndex", "operationDigest", "disposition", "reason"],
      },
      { path: ["entries", 0], keys: BUILD_ROUTE_ENTRY_TEST_KEYS },
      { path: ["entries", 0, "surfaceBinding"], keys: ["kind", "wrapperKind"] },
      { path: ["entries", 2], keys: BUILD_ROUTE_ENTRY_TEST_KEYS },
      {
        path: ["entries", 2, "surfaceBinding"],
        keys: ["kind", "operationIndex", "operationDigest"],
      },
    ]);

    const measured = dispatchFixture(registryFixture());
    await expectExactRecordShapes(measured, parseNativeListenerMeasuredDispatchTable, [
      { path: [], keys: MEASURED_DISPATCH_TEST_KEYS },
      { path: ["descriptor"], keys: DESCRIPTOR_TEST_KEYS },
      { path: ["entries", 0], keys: MEASURED_ENTRY_TEST_KEYS },
      { path: ["entries", 0, "surfaceBinding"], keys: ["kind", "wrapperKind"] },
      { path: ["entries", 2], keys: MEASURED_ENTRY_TEST_KEYS },
      { path: ["entries", 2, "surfaceBinding"], keys: ["kind"] },
    ]);
  });

  it("enforces every numeric and count boundary in the synthetic B fixture", async () => {
    const build = await buildManifestFixture();
    const unsafeNumbers = [-1, -0, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53, "1"];
    await expectPathRejections(build, parseFrontDoorBuildClosureManifest, [
      { path: ["schemaVersion"], values: unsafeNumbers },
      { path: ["toolchainItemCount"], values: [0, 12, 14] },
      { path: ["toolchainItems", 0, "itemIndex"], values: unsafeNumbers },
      { path: ["toolchainItems", 0, "contentByteLength"], values: [0, 268_435_457] },
      { path: ["toolchainItems", 2, "contentByteLength"], values: [0, 536_870_913] },
      { path: ["toolchainItems", 6, "contentByteLength"], values: [0, 4_194_305] },
      { path: ["toolchainItems", 7, "contentByteLength"], values: [0, 1_048_577] },
      { path: ["toolchainItems", 11, "contentByteLength"], values: [0, 262_145] },
      { path: ["toolchainItems", 4, "selectedExecutableEntryCount"], values: [0, 2] },
      {
        path: ["toolchainItems", 4, "selectedExecutableEntries", 0, "normalizedMode"],
        values: [292, 364, 366],
      },
      {
        path: ["toolchainItems", 4, "selectedExecutableEntries", 0, "fileByteLength"],
        values: [0, 268_435_457],
      },
      { path: ["privateRootReleasePlatformManifestByteLength"], values: [0, 262_145] },
      { path: ["privateRootCiPlatformManifestByteLength"], values: [0, 262_145] },
      { path: ["moduleCount"], values: [0, 4_097] },
      { path: ["modules", 0, "moduleIndex"], values: unsafeNumbers },
      { path: ["modules", 0, "contentByteLength"], values: [-1, 0, 1_048_577] },
      { path: ["modules", 3, "dependencyCount"], values: [-1, 0, 257] },
      { path: ["modules", 3, "dependencyIndexes", 0], values: unsafeNumbers },
      { path: ["entryModuleIndex"], values: unsafeNumbers },
      { path: ["closureCount"], values: [0, 12_289] },
      { path: ["closures", 0, "closureIndex"], values: unsafeNumbers },
      { path: ["closures", 0, "rootModuleIndex"], values: unsafeNumbers },
      { path: ["closures", 0, "reachableModuleCount"], values: [0, 4_097] },
      { path: ["closures", 0, "reachableModuleIndexes", 0], values: unsafeNumbers },
      { path: ["normalizedMetafileByteLength"], values: [0, 1_048_577] },
      { path: ["frontDoorExecutableByteLength"], values: [0, 8_388_609] },
    ]);
  });

  it("enforces every numeric and count boundary in synthetic S/R/D fixtures", async () => {
    const unsafeNumbers = [-1, -0, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53, "1"];
    const surface = surfaceFixture().value;
    await expectPathRejections(surface, parseNativeGeneratedOpenApiSurface, [
      { path: ["schemaVersion"], values: unsafeNumbers },
      { path: ["privateRootPlatformManifestByteLength"], values: [0, 262_145] },
      { path: ["documentByteLength"], values: [0, 1_048_577] },
      { path: ["operationCount"], values: [0, 4_097] },
      { path: ["operations", 0, "operationIndex"], values: unsafeNumbers },
      { path: ["operations", 0, "rawOperationByteOffset"], values: unsafeNumbers },
      { path: ["operations", 0, "rawOperationByteLength"], values: [0, ...unsafeNumbers] },
    ]);

    const registry = registryFixture();
    await expectPathRejections(registry, parseNativeListenerBuildRouteRegistry, [
      { path: ["schemaVersion"], values: unsafeNumbers },
      { path: ["dispositionCount"], values: [0, 4_097] },
      { path: ["surfaceDispositions", 0, "operationIndex"], values: unsafeNumbers },
      { path: ["surfaceDispositions", 0, "entryIndex"], values: unsafeNumbers },
      { path: ["entryCount"], values: [0, 13, 15] },
      { path: ["entries", 0, "entryIndex"], values: unsafeNumbers },
      { path: ["entries", 0, "registrationOrder"], values: unsafeNumbers },
      { path: ["entries", 0, "matchPriority"], values: unsafeNumbers },
      { path: ["entries", 2, "surfaceBinding", "operationIndex"], values: unsafeNumbers },
    ]);

    const measured = dispatchFixture(registry);
    await expectPathRejections(measured, parseNativeListenerMeasuredDispatchTable, [
      { path: ["schemaVersion"], values: unsafeNumbers },
      { path: ["entryCount"], values: [0, 13, 15] },
      { path: ["entries", 0, "manifestPosition"], values: unsafeNumbers },
      { path: ["entries", 0, "entryIndex"], values: unsafeNumbers },
      { path: ["entries", 0, "registrationOrder"], values: unsafeNumbers },
      { path: ["entries", 0, "matchPriority"], values: unsafeNumbers },
    ]);
  });

  it("enforces string, enum, Unicode-scalar, digest, and boolean boundaries", async () => {
    const malformedDigests = ["", "a".repeat(42), `${fixedDigest(1)}=`, "!".repeat(43)];
    const invalidStrings = ["", "\u0000", "\ud800"];
    const build = await buildManifestFixture();
    await expectPathRejections(build, parseFrontDoorBuildClosureManifest, [
      { path: ["engineVersion"], values: invalidStrings },
      { path: ["descriptor", "product"], values: invalidStrings },
      { path: ["toolchainItems", 0, "role"], values: invalidStrings },
      {
        path: ["toolchainItems", 4, "selectedExecutableEntries", 0, "relativePosixPath"],
        values: ["", "/bin/esbuild", "bin//esbuild", "bin/../esbuild"],
      },
      { path: ["toolchainItems", 0, "contentSha256"], values: malformedDigests },
      { path: ["toolchainItems", 0, "itemDigest"], values: malformedDigests },
      {
        path: ["toolchainItems", 4, "selectedExecutableEntries", 0, "rawFileSha256"],
        values: malformedDigests,
      },
      { path: ["modules", 0, "moduleKind"], values: invalidStrings },
      {
        path: ["modules", 0, "moduleId"],
        values: ["", "/src/a.ts", "src//a.ts", "src/../a.ts", `src/${"a".repeat(509)}`],
      },
      { path: ["modules", 0, "mediaType"], values: invalidStrings },
      { path: ["modules", 0, "moduleDigest"], values: malformedDigests },
      { path: ["closures", 0, "closureKind"], values: invalidStrings },
      { path: ["closures", 0, "exportSymbol"], values: ["", "\ud800", "a".repeat(257)] },
      { path: ["closures", 0, "closureDigest"], values: malformedDigests },
      { path: ["toolchainVectorDigest"], values: malformedDigests },
      { path: ["moduleVectorDigest"], values: malformedDigests },
      { path: ["closureVectorDigest"], values: malformedDigests },
      { path: ["normalizedMetafileRawSha256"], values: malformedDigests },
      { path: ["buildInputRootDigest"], values: malformedDigests },
    ]);

    const surface = surfaceFixture().value;
    await expectPathRejections(surface, parseNativeGeneratedOpenApiSurface, [
      { path: ["openApiVersion"], values: ["", "\ud800", "a".repeat(257)] },
      { path: ["documentRawSha256"], values: malformedDigests },
      { path: ["privateRootPlatformManifestDigest"], values: malformedDigests },
      { path: ["operations", 0, "nativeMethod"], values: ["get", "CONNECT", ""] },
      {
        path: ["operations", 0, "canonicalPathTemplate"],
        values: ["", "\ud800", "a".repeat(4_096)],
      },
      { path: ["operations", 0, "operationId"], values: [42, "\ud800", "a".repeat(262_145)] },
      { path: ["operations", 0, "rawOperationSha256"], values: malformedDigests },
      { path: ["operations", 0, "operationDigest"], values: malformedDigests },
      { path: ["operationVectorDigest"], values: malformedDigests },
    ]);

    const registry = registryFixture();
    await expectPathRejections(registry, parseNativeListenerBuildRouteRegistry, [
      { path: ["generatedSurfaceArtifactDigest"], values: malformedDigests },
      { path: ["surfaceDispositions", 0, "operationDigest"], values: malformedDigests },
      { path: ["surfaceDispositions", 0, "disposition"], values: invalidStrings },
      { path: ["entries", 0, "frontDoorKind"], values: invalidStrings },
      { path: ["entries", 0, "nativeMethod"], values: ["", "\ud800", "a".repeat(33)] },
      { path: ["entries", 0, "canonicalPathTemplate"], values: ["", "\ud800", "a".repeat(4_096)] },
      { path: ["entries", 0, "routeParserSchemaId"], values: ["", "\ud800", "a".repeat(1_025)] },
      { path: ["entries", 0, "listenerSymbolId"], values: ["", "\ud800", "a".repeat(513)] },
      { path: ["entries", 0, "listenerClosureDigest"], values: malformedDigests },
      { path: ["entries", 0, "surfaceBinding", "wrapperKind"], values: invalidStrings },
      { path: ["entries", 0, "fallbackOnly"], values: [0, "true", null] },
      { path: ["entries", 0, "buildRouteEntryDigest"], values: malformedDigests },
      { path: ["dispositionVectorDigest"], values: malformedDigests },
      { path: ["orderedBuildRouteEntryVectorDigest"], values: malformedDigests },
    ]);

    const measured = dispatchFixture(registry);
    await expectPathRejections(measured, parseNativeListenerMeasuredDispatchTable, [
      { path: ["frontDoorExecutableManifestArtifactDigest"], values: malformedDigests },
      { path: ["entries", 0, "buildRouteEntryDigest"], values: malformedDigests },
      { path: ["entries", 0, "routeParserSchemaId"], values: ["", "\ud800", "a".repeat(1_025)] },
      { path: ["entries", 0, "listenerSymbolId"], values: ["", "\ud800", "a".repeat(513)] },
      { path: ["entries", 0, "fallbackOnly"], values: [0, "true", null] },
      { path: ["entries", 0, "frontDoorListenerIdentityDigest"], values: malformedDigests },
      { path: ["entries", 0, "manifestEntryDigest"], values: malformedDigests },
      { path: ["orderedEntryVectorDigest"], values: malformedDigests },
      { path: ["measuredDispatchTableDigest"], values: malformedDigests },
    ]);
  });

  it("enforces nested byte bounds and genuine Uint8Array snapshots", async () => {
    const build = await buildManifestFixture();
    const detachedModuleBytes = new Uint8Array([1]);
    structuredClone(detachedModuleBytes.buffer, { transfer: [detachedModuleBytes.buffer] });
    await expectPathRejections(build, parseFrontDoorBuildClosureManifest, [
      {
        path: ["privateRootReleasePlatformManifestBytes"],
        values: [
          new Uint8Array(),
          new Uint8Array(262_145),
          {},
          new Proxy(build.privateRootReleasePlatformManifestBytes, {}),
        ],
      },
      {
        path: ["privateRootCiPlatformManifestBytes"],
        values: [new Uint8Array(), new Uint8Array(262_145), {}],
      },
      {
        path: ["modules", 0, "contentBytes"],
        values: [new Uint8Array(), new Uint8Array(1_048_577), {}, detachedModuleBytes],
      },
      {
        path: ["normalizedMetafileBytes"],
        values: [new Uint8Array(), new Uint8Array(1_048_577), {}],
      },
    ]);

    const surface = surfaceFixture().value;
    const detachedDocument = new Uint8Array([1]);
    structuredClone(detachedDocument.buffer, { transfer: [detachedDocument.buffer] });
    await expectPathRejections(surface, parseNativeGeneratedOpenApiSurface, [
      {
        path: ["documentBytes"],
        values: [
          new Uint8Array(),
          new Uint8Array(1_048_577),
          {},
          new Proxy(surface.documentBytes as Uint8Array, {}),
          detachedDocument,
        ],
      },
    ]);
  });

  it("rejects truncation, trailing bytes, oversized bytes, and noncanonical wire forms", async () => {
    await expectStrictWireBoundary(
      await buildManifestFixture(),
      encodeFrontDoorBuildClosureManifest,
      decodeFrontDoorBuildClosureManifest,
      MAX_FRONT_DOOR_BUILD_CLOSURE_MANIFEST_BYTES,
    );
    await expectStrictWireBoundary(
      surfaceFixture().value,
      encodeNativeGeneratedOpenApiSurface,
      decodeNativeGeneratedOpenApiSurface,
      MAX_NATIVE_GENERATED_OPENAPI_SURFACE_BYTES,
    );
    await expectStrictWireBoundary(
      registryFixture(),
      encodeNativeListenerBuildRouteRegistry,
      decodeNativeListenerBuildRouteRegistry,
      MAX_NATIVE_LISTENER_BUILD_ROUTE_REGISTRY_BYTES,
    );
    await expectStrictWireBoundary(
      dispatchFixture(registryFixture()),
      encodeNativeListenerMeasuredDispatchTable,
      decodeNativeListenerMeasuredDispatchTable,
      MAX_NATIVE_LISTENER_MEASURED_DISPATCH_TABLE_BYTES,
    );
  });

  it("enforces raw JSON depth, value, operation-count, key, and decoded-string limits", async () => {
    const depth64 = singleOperationSurfaceFixture({
      extraRootJson: `,"x":${"[".repeat(62)}null${"]".repeat(62)}`,
    });
    await expect(parseNativeGeneratedOpenApiSurface(depth64)).resolves.toMatchObject({
      operationCount: 1,
    });
    await expect(
      parseNativeGeneratedOpenApiSurface(
        singleOperationSurfaceFixture({
          extraRootJson: `,"x":${"[".repeat(63)}null${"]".repeat(63)}`,
        }),
      ),
    ).rejects.toThrow(/nesting depth/);

    const maximumValues = `[${new Array(131_066).fill("null").join(",")}]`;
    await expect(
      parseNativeGeneratedOpenApiSurface(
        singleOperationSurfaceFixture({ extraRootJson: `,"x":${maximumValues}` }),
      ),
    ).resolves.toMatchObject({ operationCount: 1 });
    await expect(
      parseNativeGeneratedOpenApiSurface(
        singleOperationSurfaceFixture({
          extraRootJson: `,"x":[${maximumValues.slice(1, -1)},null]`,
        }),
      ),
    ).rejects.toThrow(/131072 JSON values/);

    await expect(
      parseNativeGeneratedOpenApiSurface(
        singleOperationSurfaceFixture({ extraRootJson: `,"${"k".repeat(1_024)}":null` }),
      ),
    ).resolves.toMatchObject({ operationCount: 1 });
    await expect(
      parseNativeGeneratedOpenApiSurface(
        singleOperationSurfaceFixture({ extraRootJson: `,"${"k".repeat(1_025)}":null` }),
      ),
    ).rejects.toThrow(/1024 UTF-8 bytes/);

    await expect(
      parseNativeGeneratedOpenApiSurface(
        singleOperationSurfaceFixture({ operationId: "v".repeat(262_144) }),
      ),
    ).resolves.toMatchObject({ operationCount: 1 });
    await expect(
      parseNativeGeneratedOpenApiSurface(
        singleOperationSurfaceFixture({ operationId: "v".repeat(262_145) }),
      ),
    ).rejects.toThrow(/262144 UTF-8 bytes/);
    await expect(
      parseNativeGeneratedOpenApiSurface(surfaceFixtureWithNullOperations(4_097)),
    ).rejects.toThrow(/at most 4096/);
  });

  it("does not invoke hostile record getters, array gets, or typed-array species", async () => {
    let getterCalls = 0;
    const surface = cloneFixture(surfaceFixture().value);
    Object.defineProperty(surface, "schemaId", {
      configurable: true,
      enumerable: true,
      get() {
        getterCalls++;
        return NATIVE_GENERATED_OPENAPI_SURFACE_SCHEMA_ID;
      },
    });
    await expect(parseNativeGeneratedOpenApiSurface(surface)).rejects.toThrow(/data properties/);
    expect(getterCalls).toBe(0);

    const build = await buildManifestFixture();
    const hostileBuild = cloneFixture(build) as unknown as {
      closures: Array<{ reachableModuleCount: number; reachableModuleIndexes: readonly number[] }>;
    };
    const firstClosure = required(hostileBuild.closures[0], "closures[0]");
    firstClosure.reachableModuleCount = 2;
    let indexGets = 0;
    firstClosure.reachableModuleIndexes = new Proxy([0, 1], {
      get(target, property, receiver) {
        if (property === "0" || property === "1") indexGets++;
        return Reflect.get(target, property, receiver) as unknown;
      },
    });
    await expect(parseFrontDoorBuildClosureManifest(hostileBuild)).rejects.toThrow();
    expect(indexGets).toBe(0);

    let speciesCalls = 0;
    class HostileBytes extends Uint8Array {
      static get [Symbol.species](): Uint8ArrayConstructor {
        speciesCalls++;
        throw new Error("hostile species executed");
      }
    }
    const speciesSurface = cloneFixture(surfaceFixture().value);
    const sourceDocument = speciesSurface.documentBytes as Uint8Array;
    const hostileDocument = new HostileBytes(sourceDocument.byteLength);
    hostileDocument.set(sourceDocument);
    speciesSurface.documentBytes = hostileDocument;
    await expect(parseNativeGeneratedOpenApiSurface(speciesSurface)).resolves.toMatchObject({
      operationCount: 2,
    });
    expect(speciesCalls).toBe(0);
  });

  it("agrees on canonical parse, encode, decode, and stable digest vectors for B/S/R/D", async () => {
    const fixtures = [
      {
        name: "B",
        value: await buildManifestFixture(),
        parse: parseFrontDoorBuildClosureManifest,
        encode: encodeFrontDoorBuildClosureManifest,
        decode: decodeFrontDoorBuildClosureManifest,
      },
      {
        name: "S",
        value: surfaceFixture().value,
        parse: parseNativeGeneratedOpenApiSurface,
        encode: encodeNativeGeneratedOpenApiSurface,
        decode: decodeNativeGeneratedOpenApiSurface,
      },
      {
        name: "R",
        value: registryFixture(),
        parse: parseNativeListenerBuildRouteRegistry,
        encode: encodeNativeListenerBuildRouteRegistry,
        decode: decodeNativeListenerBuildRouteRegistry,
      },
      {
        name: "D",
        value: dispatchFixture(registryFixture()),
        parse: parseNativeListenerMeasuredDispatchTable,
        encode: encodeNativeListenerMeasuredDispatchTable,
        decode: decodeNativeListenerMeasuredDispatchTable,
      },
    ] as const;
    const vectors: Record<string, readonly [number, A1Digest]> = {};
    for (const fixture of fixtures) {
      const parsed = await fixture.parse(fixture.value);
      const bytes = await fixture.encode(fixture.value);
      const decoded = await fixture.decode(bytes);
      expect(decoded, `${fixture.name} decode disagrees with parse`).toEqual(parsed);
      expect(await fixture.encode(decoded), `${fixture.name} re-encode drifted`).toEqual(bytes);
      vectors[fixture.name] = [bytes.byteLength, sha(bytes)];
    }
    expect(vectors).toEqual({
      B: [7_877, "NpuqzLJ-oUuJZ4aMZM71sax6dboudqqY_JeTqrtzMM4"],
      S: [771, "bbs8m-r6AXL8jr84ZzUIBeLITUqAl5mpU-W9eAm_Yjg"],
      R: [9_465, "UHOxE06VcpSXXqBhbN2oIgsXxVHLdTbm5jdeSWiAiFw"],
      D: [10_387, "mAkl7_AyYpRnrLa5bUcS20JfWq-u25wI6XY4TIu7MVs"],
    });
  });
});
