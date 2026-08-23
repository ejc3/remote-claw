import {
  base64urlDecode,
  base64urlEncode,
  CanonicalWriter,
  canonicalByteLength,
  canonicalByteSnapshot,
  sha256,
  timingSafeEqual,
} from "@remote-claw/clawsec";
import { type A1Digest, HostStateContractError, parseA1Digest } from "./ids.js";
import {
  NATIVE_BINDING_AUTHORITY_ARTIFACT_SPECS,
  type NativeEvidenceArtifactCommitmentV1,
  nativeBindingAuthorityArtifactDigest,
  parseNativeEvidenceArtifactCommitment,
} from "./native-binding-authority-evidence.js";
import { ProtectedByteSnapshot } from "./protected.js";
import {
  frozen,
  parseEnum,
  parseExactRecord,
  parseLiteral,
  parseNonNegativeSafeInteger,
  parsePositiveSafeInteger,
  snapshotExactArray,
} from "./validation.js";

/** Pure, dormant A1.8a1-E1b3 listener-evidence contracts. */
export const FRONT_DOOR_BUILD_CLOSURE_MANIFEST_SCHEMA_ID =
  "remote-claw/front-door-build-closure-manifest/v1" as const;
export const NATIVE_GENERATED_OPENAPI_SURFACE_SCHEMA_ID =
  "remote-claw/native-generated-openapi-surface/v1" as const;
export const NATIVE_LISTENER_BUILD_ROUTE_REGISTRY_SCHEMA_ID =
  "remote-claw/native-listener-build-route-registry/v1" as const;
export const NATIVE_LISTENER_MEASURED_DISPATCH_TABLE_SCHEMA_ID =
  "remote-claw/native-listener-measured-dispatch-table/v1" as const;
export const E1B3_PRIVATE_ROOT_PLATFORM_MANIFEST_SCHEMA_ID =
  "remote-claw/e1b3-private-root-platform-manifest/v1" as const;
export const E1B3_SECCOMP_POLICY_SCHEMA_ID = "remote-claw/e1b3-seccomp-policy/v1" as const;
export const E1B3_TARGET_LANDLOCK_POLICY_SCHEMA_ID =
  "remote-claw/e1b3-target-landlock-policy/v1" as const;

export const MAX_FRONT_DOOR_BUILD_CLOSURE_MANIFEST_BYTES = 8_388_608;
export const MAX_NATIVE_GENERATED_OPENAPI_SURFACE_BYTES = 2_097_152;
export const MAX_NATIVE_LISTENER_BUILD_ROUTE_REGISTRY_BYTES = 4_194_304;
export const MAX_NATIVE_LISTENER_MEASURED_DISPATCH_TABLE_BYTES = 4_194_304;
export const MAX_E1B3_PRIVATE_ROOT_PLATFORM_MANIFEST_BYTES = 262_144;
export const MAX_E1B3_SECCOMP_POLICY_BYTES = 65_536;
export const MAX_E1B3_TARGET_LANDLOCK_POLICY_BYTES = 65_536;

export const E1B3_DESCRIPTOR = Object.freeze({ product: "opencode", access: "server" } as const);
export const E1B3_ENGINE_VERSION = "1.17.5" as const;
export const E1B3_TARGET_OPERATING_SYSTEM = "linux" as const;
export const E1B3_TARGET_ARCHITECTURE = "arm64" as const;
export const E1B3_FRONT_DOOR_BUILD_TARGET_ID =
  "remote-claw/opencode-front-door/node-esm/linux-arm64/v1" as const;
export const E1B3_FRONT_DOOR_EXECUTABLE_FORMAT = "node_esm_bundle" as const;
export const E1B3_NODE_RUNTIME_VERSION = "22.23.2" as const;
export const E1B3_PNPM_VERSION = "10.29.1" as const;
export const E1B3_ESBUILD_VERSION = "0.28.0" as const;
export const E1B3_ROUTE_RESOLUTION_SCHEMA_ID =
  "remote-claw/native-listener-route-resolution/v1" as const;
export const E1B3_MEASUREMENT_PROTOCOL_SCHEMA_ID =
  "remote-claw/native-listener-sealed-registry-measurement/v1" as const;

export const E1B3_PLATFORM_ARCHITECTURES = Object.freeze(["arm64", "x64"] as const);
export type E1b3PlatformArchitecture = (typeof E1B3_PLATFORM_ARCHITECTURES)[number];
export const E1B3_FRONT_DOOR_KINDS = Object.freeze([
  "tui",
  "binding_adapter",
  "server_creation",
  "observer",
] as const);
export type E1b3FrontDoorKind = (typeof E1B3_FRONT_DOOR_KINDS)[number];

const RUNTIME_FILE_DIGEST_DOMAIN = "remote-claw/e1b3-private-root-runtime-file/v1";
const RUNTIME_FILE_VECTOR_DIGEST_DOMAIN = "remote-claw/e1b3-private-root-runtime-file-vector/v1";
const ELF_CONSUMER_DIGEST_DOMAIN = "remote-claw/e1b3-private-root-elf-consumer/v1";
const ELF_CONSUMER_VECTOR_DIGEST_DOMAIN = "remote-claw/e1b3-private-root-elf-consumer-vector/v1";
const ELF_NEED_DIGEST_DOMAIN = "remote-claw/e1b3-private-root-elf-need/v1";
const ELF_NEED_VECTOR_DIGEST_DOMAIN = "remote-claw/e1b3-private-root-elf-need-vector/v1";
const SECCOMP_PREDICATE_DIGEST_DOMAIN = "remote-claw/e1b3-seccomp-predicate/v1";
const SECCOMP_RULE_DIGEST_DOMAIN = "remote-claw/e1b3-seccomp-rule/v1";
const SECCOMP_RULE_VECTOR_DIGEST_DOMAIN = "remote-claw/e1b3-seccomp-rule-vector/v1";
const LANDLOCK_RULE_DIGEST_DOMAIN = "remote-claw/e1b3-target-landlock-rule/v1";
const LANDLOCK_ROLE_DIGEST_DOMAIN = "remote-claw/e1b3-target-landlock-role/v1";
const LANDLOCK_ROLE_VECTOR_DIGEST_DOMAIN = "remote-claw/e1b3-target-landlock-role-vector/v1";
const OPENAPI_OPERATION_DIGEST_DOMAIN = "remote-claw/native-generated-openapi-operation/v1";
const OPENAPI_OPERATION_VECTOR_DIGEST_DOMAIN =
  "remote-claw/native-generated-openapi-operation-vector/v1";
const BUILD_ROUTE_ENTRY_DIGEST_DOMAIN = "remote-claw/native-listener-build-route-entry/v1";
const SURFACE_DISPOSITION_VECTOR_DIGEST_DOMAIN =
  "remote-claw/native-listener-surface-disposition-vector/v1";
const BUILD_ROUTE_VECTOR_DIGEST_DOMAIN = "remote-claw/native-listener-build-route-vector/v1";
const TOOLCHAIN_ITEM_DIGEST_DOMAIN = "remote-claw/front-door-build-toolchain-item/v1";
const TOOLCHAIN_VECTOR_DIGEST_DOMAIN = "remote-claw/front-door-build-toolchain-vector/v1";
const MODULE_DIGEST_DOMAIN = "remote-claw/front-door-build-module/v1";
const MODULE_VECTOR_DIGEST_DOMAIN = "remote-claw/front-door-build-module-vector/v1";
const CLOSURE_DIGEST_DOMAIN = "remote-claw/front-door-code-closure/v1";
const CLOSURE_VECTOR_DIGEST_DOMAIN = "remote-claw/front-door-code-closure-vector/v1";
const BUILD_INPUT_ROOT_DIGEST_DOMAIN = "remote-claw/front-door-build-input-root/v1";
const MEASURED_ENTRY_DIGEST_DOMAIN = "remote-claw/measured-front-door-dispatch-entry/v1";
const LISTENER_ROUTE_ENTRY_DIGEST_DOMAIN = "remote-claw/native-listener-route-entry/v1";
const LISTENER_ENTRY_VECTOR_DIGEST_DOMAIN = "remote-claw/native-listener-entry-vector/v1";
const MEASURED_DISPATCH_DIGEST_DOMAIN = "remote-claw/native-listener-measured-dispatch/v1";

const DECODER = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const ENCODER = new TextEncoder();
const TYPED_ARRAY_PROTOTYPE = Object.getPrototypeOf(Uint8Array.prototype) as object;
const TYPED_ARRAY_BUFFER_GETTER = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTOTYPE, "buffer")
  ?.get as (this: Uint8Array) => ArrayBufferLike;
const TYPED_ARRAY_BYTE_OFFSET_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTOTYPE,
  "byteOffset",
)?.get as (this: Uint8Array) => number;
const UINT8_ARRAY_SET = Uint8Array.prototype.set;

function reject(field: string, requirement: string): never {
  throw new HostStateContractError(`${field} ${requirement}`);
}

function boundedBytes(
  value: unknown,
  minimum: number,
  maximum: number,
  field: string,
): Uint8Array<ArrayBuffer> {
  const source = value as Uint8Array;
  let initialLength: number;
  try {
    initialLength = canonicalByteLength(source);
  } catch {
    reject(field, "must be a genuine Uint8Array");
  }
  if (initialLength < minimum || initialLength > maximum) {
    reject(field, `must contain ${minimum}..${maximum} bytes`);
  }
  let fixedSource: Uint8Array;
  try {
    const buffer = Reflect.apply(TYPED_ARRAY_BUFFER_GETTER, source, []) as ArrayBufferLike;
    const byteOffset = Reflect.apply(TYPED_ARRAY_BYTE_OFFSET_GETTER, source, []) as number;
    fixedSource = new Uint8Array(buffer, byteOffset, initialLength);
  } catch {
    reject(field, "changed while being snapshotted");
  }
  const snapshot = new Uint8Array(initialLength);
  try {
    Reflect.apply(UINT8_ARRAY_SET, snapshot, [fixedSource, 0]);
  } catch {
    reject(field, "changed while being snapshotted");
  }
  let finalLength: number;
  let fixedLength: number;
  try {
    finalLength = canonicalByteLength(source);
    fixedLength = canonicalByteLength(fixedSource);
  } catch {
    reject(field, "changed while being snapshotted");
  }
  if (finalLength !== initialLength || fixedLength !== initialLength) {
    reject(field, "changed while being snapshotted");
  }
  return snapshot;
}

function scalarString(value: unknown, field: string, maximumUtf8Bytes: number, allowEmpty = false) {
  if (typeof value !== "string" || (!allowEmpty && value.length === 0)) {
    reject(field, allowEmpty ? "must be a string" : "must be a non-empty string");
  }
  for (let index = 0; index < value.length; index++) {
    const codeUnit = value.charCodeAt(index);
    if (codeUnit === 0) reject(field, "must not contain U+0000");
    if (codeUnit >= 0xd800 && codeUnit <= 0xdbff) {
      const trailing = value.charCodeAt(index + 1);
      if (!(trailing >= 0xdc00 && trailing <= 0xdfff)) {
        reject(field, "must contain only Unicode scalar values");
      }
      index++;
    } else if (codeUnit >= 0xdc00 && codeUnit <= 0xdfff) {
      reject(field, "must contain only Unicode scalar values");
    }
  }
  if (ENCODER.encode(value).byteLength > maximumUtf8Bytes) {
    reject(field, `must contain at most ${maximumUtf8Bytes} UTF-8 bytes`);
  }
  return value;
}

function digest(value: unknown, field: string): A1Digest {
  return parseA1Digest(value, field);
}

async function rawDigest(value: Uint8Array): Promise<A1Digest> {
  return parseA1Digest(base64urlEncode(await sha256(value)));
}

function sameDigest(actual: A1Digest, expected: A1Digest, field: string): void {
  if (actual !== expected) reject(field, "does not match its canonical preimage");
}

function sameValue(actual: unknown, expected: unknown, field: string): void {
  if (actual !== expected) reject(field, `must equal ${JSON.stringify(expected)}`);
}

function bytewiseCompare(left: string, right: string): number {
  const a = ENCODER.encode(left);
  const b = ENCODER.encode(right);
  const length = Math.min(a.byteLength, b.byteLength);
  for (let index = 0; index < length; index++) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return a.byteLength - b.byteLength;
}

function writeDigest(writer: CanonicalWriter, value: A1Digest): void {
  writer.bytes(base64urlDecode(value));
}

function writeBoolean(writer: CanonicalWriter, value: boolean): void {
  writer.str(value ? "true" : "false");
}

class StrictReader {
  readonly #bytes: Uint8Array<ArrayBuffer>;
  readonly #field: string;
  #offset = 0;

  constructor(value: Uint8Array, maximum: number, field: string) {
    this.#bytes = boundedBytes(value, 1, maximum, field);
    this.#field = field;
  }

  get remaining(): number {
    return this.#bytes.byteLength - this.#offset;
  }

  #raw(length: number, field: string): Uint8Array<ArrayBuffer> {
    if (!Number.isSafeInteger(length) || length < 0 || length > this.remaining) {
      reject(field, "is truncated");
    }
    const result = this.#bytes.slice(this.#offset, this.#offset + length);
    this.#offset += length;
    return result;
  }

  bytes(field: string, options: { exact?: number; max?: number; min?: number } = {}) {
    const prefix = this.#raw(4, `${field}.length`);
    const length = new DataView(prefix.buffer, prefix.byteOffset, prefix.byteLength).getUint32(
      0,
      false,
    );
    const minimum = options.min ?? 0;
    const maximum = options.exact ?? options.max ?? 0xffff_ffff;
    if (options.exact !== undefined && length !== options.exact) {
      reject(field, `must contain exactly ${options.exact} bytes`);
    }
    if (length < minimum || length > maximum) {
      reject(field, `must contain ${minimum}..${maximum} bytes`);
    }
    return this.#raw(length, field);
  }

  str(field: string, maximum = 1_024, allowEmpty = false): string {
    const bytes = this.bytes(field, { max: maximum });
    let value: string;
    try {
      value = DECODER.decode(bytes);
    } catch {
      reject(field, "must contain canonical UTF-8");
    }
    if (!timingSafeEqual(ENCODER.encode(value), bytes)) {
      reject(field, "must contain canonical UTF-8");
    }
    return scalarString(value, field, maximum, allowEmpty);
  }

  optionalStr(field: string, maximum = 1_024): string | null {
    const present = this.#raw(1, `${field}.presence`)[0];
    if (present === 0) return null;
    if (present !== 1) reject(`${field}.presence`, "must equal 0 or 1");
    return this.str(field, maximum, true);
  }

  uint(field: string): number {
    const bytes = this.bytes(field, { exact: 8 });
    const value = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getBigUint64(
      0,
      false,
    );
    if (value > BigInt(Number.MAX_SAFE_INTEGER)) reject(field, "must be a safe integer");
    return Number(value);
  }

  count(field: string, maximum: number, minimumEncodedEntryBytes = 12): number {
    const value = this.uint(field);
    if (value > maximum) reject(field, `must be at most ${maximum}`);
    if (value > Math.floor(this.remaining / minimumEncodedEntryBytes)) {
      reject(field, "exceeds the remaining canonical bytes");
    }
    return value;
  }

  digest(field: string): A1Digest {
    return parseA1Digest(base64urlEncode(this.bytes(field, { exact: 32 })), field);
  }

  finish(): void {
    if (this.remaining !== 0) reject(this.#field, "must not contain trailing bytes");
  }
}

export interface PrivateRootRuntimeFileV1 {
  readonly entryIndex: number;
  readonly guestPath: string;
  readonly purpose: "elf_interpreter" | "shared_library" | "elf_interpreter_and_shared_library";
  readonly normalizedMode: 292 | 365;
  readonly fileByteLength: number;
  readonly rawFileSha256: A1Digest;
  readonly entryDigest: A1Digest;
}

export interface PrivateRootElfConsumerV1 {
  readonly consumerIndex: number;
  readonly consumerRole:
    | "node_release_runtime"
    | "opencode_release_native"
    | "esbuild_release_native"
    | "node_ci_runtime"
    | "esbuild_ci_native";
  readonly linkageKind: "dynamic" | "static";
  readonly executableByteLength: number;
  readonly executableRawSha256: A1Digest;
  readonly consumerDigest: A1Digest;
}

export interface PrivateRootElfNeedV1 {
  readonly needIndex: number;
  readonly consumerKind: "root_consumer" | "runtime_file";
  readonly consumerIndex: number;
  readonly consumerDigest: A1Digest;
  readonly dependencyOrdinal: number;
  readonly dependencyKind: "interpreter" | "needed";
  readonly neededName: string;
  readonly runtimeFileIndex: number;
  readonly needDigest: A1Digest;
}

export interface E1b3SeccompPredicateV1 {
  readonly predicateIndex: number;
  readonly argumentIndex: number;
  readonly operator: "eq" | "masked_eq" | "masked_zero" | "masked_nonzero";
  readonly mask: number;
  readonly value: number;
  readonly predicateDigest: A1Digest;
}

export interface E1b3SeccompRuleV1 {
  readonly ruleIndex: number;
  readonly syscallName: string;
  readonly syscallNumber: number;
  readonly action: "allow" | "errno" | "kill_process";
  readonly errnoNumber: number;
  readonly predicateCount: number;
  readonly predicates: readonly E1b3SeccompPredicateV1[];
  readonly ruleDigest: A1Digest;
}

export interface E1b3SeccompPolicyV1 {
  readonly schemaId: typeof E1B3_SECCOMP_POLICY_SCHEMA_ID;
  readonly schemaVersion: 1;
  readonly targetArchitecture: E1b3PlatformArchitecture;
  readonly auditArchitecture: number;
  readonly x32SyscallBit: number;
  readonly defaultAction: "allow";
  readonly ruleCount: number;
  readonly rules: readonly E1b3SeccompRuleV1[];
  readonly ruleVectorDigest: A1Digest;
}

export interface E1b3TargetLandlockRuleV1 {
  readonly ruleIndex: number;
  readonly resourceSelector:
    | "runner_node"
    | "operation_target"
    | "selected_interpreter_set"
    | "selected_dso_set"
    | "dev_null"
    | "dev_urandom"
    | "own_proc"
    | "operation_work";
  readonly allowedAccessFs: number;
  readonly ruleDigest: A1Digest;
}

export interface E1b3TargetLandlockRoleV1 {
  readonly roleIndex: number;
  readonly role: "build" | "capture" | "package_measure" | "measure" | "serve";
  readonly ruleCount: number;
  readonly rules: readonly E1b3TargetLandlockRuleV1[];
  readonly roleDigest: A1Digest;
}

export interface E1b3TargetLandlockPolicyV1 {
  readonly schemaId: typeof E1B3_TARGET_LANDLOCK_POLICY_SCHEMA_ID;
  readonly schemaVersion: 1;
  readonly minimumAbi: 3;
  readonly handledAccessFs: 32767;
  readonly roleCount: 5;
  readonly roles: readonly E1b3TargetLandlockRoleV1[];
  readonly roleVectorDigest: A1Digest;
}

export interface E1b3PrivateRootPlatformManifestV1 {
  readonly schemaId: typeof E1B3_PRIVATE_ROOT_PLATFORM_MANIFEST_SCHEMA_ID;
  readonly schemaVersion: 1;
  readonly targetOperatingSystem: "linux";
  readonly targetArchitecture: E1b3PlatformArchitecture;
  readonly runnerUid: 60000;
  readonly runnerGid: 60000;
  readonly gateAbiSchemaId: "remote-claw/e1b3-private-root-gate-init/v1";
  readonly gateSourceByteLength: number;
  readonly gateSourceRawSha256: A1Digest;
  readonly gateExecutableByteLength: number;
  readonly gateExecutableRawSha256: A1Digest;
  readonly gateCompilerId: "ubuntu:gcc-13-aarch64-linux-gnu" | "ubuntu:gcc-13-x86-64-linux-gnu";
  readonly gateCompilerVersion: string;
  readonly gateBinutilsVersion: "2.42-4ubuntu2.10";
  readonly gateBuildArgumentVectorDigest: A1Digest;
  readonly seccompPolicyByteLength: number;
  readonly seccompPolicyDigest: A1Digest;
  readonly targetLandlockPolicyByteLength: number;
  readonly targetLandlockPolicyDigest: A1Digest;
  readonly rootByteLimit: 402653184;
  readonly rootInodeLimit: 4096;
  readonly workByteLimit: 67108864;
  readonly workInodeLimit: 16384;
  readonly devByteLimit: 1048576;
  readonly devInodeLimit: 16;
  readonly runtimeFileCount: number;
  readonly runtimeFiles: readonly PrivateRootRuntimeFileV1[];
  readonly runtimeFileVectorDigest: A1Digest;
  readonly elfConsumerCount: number;
  readonly elfConsumers: readonly PrivateRootElfConsumerV1[];
  readonly elfConsumerVectorDigest: A1Digest;
  readonly elfNeedCount: number;
  readonly elfNeeds: readonly PrivateRootElfNeedV1[];
  readonly elfNeedVectorDigest: A1Digest;
}

const RUNTIME_FILE_KEYS = [
  "entryIndex",
  "guestPath",
  "purpose",
  "normalizedMode",
  "fileByteLength",
  "rawFileSha256",
  "entryDigest",
] as const;
const ELF_CONSUMER_KEYS = [
  "consumerIndex",
  "consumerRole",
  "linkageKind",
  "executableByteLength",
  "executableRawSha256",
  "consumerDigest",
] as const;
const ELF_NEED_KEYS = [
  "needIndex",
  "consumerKind",
  "consumerIndex",
  "consumerDigest",
  "dependencyOrdinal",
  "dependencyKind",
  "neededName",
  "runtimeFileIndex",
  "needDigest",
] as const;
const SECCOMP_PREDICATE_KEYS = [
  "predicateIndex",
  "argumentIndex",
  "operator",
  "mask",
  "value",
  "predicateDigest",
] as const;
const SECCOMP_RULE_KEYS = [
  "ruleIndex",
  "syscallName",
  "syscallNumber",
  "action",
  "errnoNumber",
  "predicateCount",
  "predicates",
  "ruleDigest",
] as const;
const SECCOMP_POLICY_KEYS = [
  "schemaId",
  "schemaVersion",
  "targetArchitecture",
  "auditArchitecture",
  "x32SyscallBit",
  "defaultAction",
  "ruleCount",
  "rules",
  "ruleVectorDigest",
] as const;
const LANDLOCK_RULE_KEYS = [
  "ruleIndex",
  "resourceSelector",
  "allowedAccessFs",
  "ruleDigest",
] as const;
const LANDLOCK_ROLE_KEYS = ["roleIndex", "role", "ruleCount", "rules", "roleDigest"] as const;
const LANDLOCK_POLICY_KEYS = [
  "schemaId",
  "schemaVersion",
  "minimumAbi",
  "handledAccessFs",
  "roleCount",
  "roles",
  "roleVectorDigest",
] as const;
const PLATFORM_MANIFEST_KEYS = [
  "schemaId",
  "schemaVersion",
  "targetOperatingSystem",
  "targetArchitecture",
  "runnerUid",
  "runnerGid",
  "gateAbiSchemaId",
  "gateSourceByteLength",
  "gateSourceRawSha256",
  "gateExecutableByteLength",
  "gateExecutableRawSha256",
  "gateCompilerId",
  "gateCompilerVersion",
  "gateBinutilsVersion",
  "gateBuildArgumentVectorDigest",
  "seccompPolicyByteLength",
  "seccompPolicyDigest",
  "targetLandlockPolicyByteLength",
  "targetLandlockPolicyDigest",
  "rootByteLimit",
  "rootInodeLimit",
  "workByteLimit",
  "workInodeLimit",
  "devByteLimit",
  "devInodeLimit",
  "runtimeFileCount",
  "runtimeFiles",
  "runtimeFileVectorDigest",
  "elfConsumerCount",
  "elfConsumers",
  "elfConsumerVectorDigest",
  "elfNeedCount",
  "elfNeeds",
  "elfNeedVectorDigest",
] as const;

function parseBoundedPositive(value: unknown, maximum: number, field: string): number {
  const parsed = parsePositiveSafeInteger(value, field);
  if (parsed > maximum) reject(field, `must be at most ${maximum}`);
  return parsed;
}

function safeGuestPath(value: unknown, field: string): string {
  const path = scalarString(value, field, 4_095);
  if (
    !path.startsWith("/") ||
    path === "/" ||
    path.endsWith("/") ||
    path.includes("//") ||
    path.includes("\\")
  ) {
    reject(field, "must be a non-root canonical absolute POSIX guest path");
  }
  const components = path.slice(1).split("/");
  if (components.some((component) => component === "." || component === "..")) {
    reject(field, "must not contain dot components");
  }
  for (const reserved of ["/.oldroot", "/dev", "/io", "/proc", "/runtime", "/tcb", "/work"])
    if (path === reserved || path.startsWith(`${reserved}/`)) {
      reject(field, `must not equal or descend from ${reserved}`);
    }
  return path;
}

function captureRuntimeFiles(value: unknown, count: number): readonly PrivateRootRuntimeFileV1[] {
  const rows = snapshotExactArray(value, count, "privateRootPlatform.runtimeFiles");
  let aggregateBytes = 0;
  const parentDirectories = new Set([
    "/",
    "/.oldroot",
    "/dev",
    "/io",
    "/proc",
    "/runtime",
    "/tcb",
    "/work",
  ]);
  const result = rows.map((candidate, index) => {
    const field = `privateRootPlatform.runtimeFiles[${index}]`;
    const row = parseExactRecord(candidate, RUNTIME_FILE_KEYS, field);
    const entryIndex = parseNonNegativeSafeInteger(row.entryIndex, `${field}.entryIndex`);
    if (entryIndex !== index) reject(`${field}.entryIndex`, `must equal ${index}`);
    const guestPath = safeGuestPath(row.guestPath, `${field}.guestPath`);
    const purpose = parseEnum(
      row.purpose,
      ["elf_interpreter", "shared_library", "elf_interpreter_and_shared_library"] as const,
      `${field}.purpose`,
    );
    const normalizedMode = numericLiteral(
      row.normalizedMode,
      [292, 365] as const,
      `${field}.normalizedMode`,
    );
    const expectedMode = purpose === "shared_library" ? 292 : 365;
    if (normalizedMode !== expectedMode) {
      reject(`${field}.normalizedMode`, `must equal ${expectedMode} for ${purpose}`);
    }
    const fileByteLength = parseBoundedPositive(
      row.fileByteLength,
      67_108_864,
      `${field}.fileByteLength`,
    );
    aggregateBytes += fileByteLength;
    if (aggregateBytes > 67_108_864) {
      reject("privateRootPlatform.runtimeFiles", "aggregate bytes must be at most 67108864");
    }
    const pieces = guestPath.slice(1).split("/");
    let parent = "";
    for (const piece of pieces.slice(0, -1)) {
      parent += `/${piece}`;
      parentDirectories.add(parent);
    }
    return frozen({
      entryIndex,
      guestPath,
      purpose,
      normalizedMode,
      fileByteLength,
      rawFileSha256: digest(row.rawFileSha256, `${field}.rawFileSha256`),
      entryDigest: digest(row.entryDigest, `${field}.entryDigest`),
    });
  });
  if (parentDirectories.size > 64) {
    reject(
      "privateRootPlatform.runtimeFiles",
      "proper parents plus fixed directories must be at most 64",
    );
  }
  for (let index = 1; index < result.length; index++) {
    if (bytewiseCompare(result[index - 1]?.guestPath ?? "", result[index]?.guestPath ?? "") >= 0) {
      reject("privateRootPlatform.runtimeFiles", "must have unique bytewise-ordered guest paths");
    }
  }
  return Object.freeze(result);
}

function captureElfConsumers(
  value: unknown,
  architecture: E1b3PlatformArchitecture,
): readonly PrivateRootElfConsumerV1[] {
  const roles =
    architecture === "arm64"
      ? (["node_release_runtime", "opencode_release_native", "esbuild_release_native"] as const)
      : (["node_ci_runtime", "esbuild_ci_native"] as const);
  const rows = snapshotExactArray(value, roles.length, "privateRootPlatform.elfConsumers");
  return Object.freeze(
    rows.map((candidate, index) => {
      const field = `privateRootPlatform.elfConsumers[${index}]`;
      const row = parseExactRecord(candidate, ELF_CONSUMER_KEYS, field);
      const consumerIndex = parseNonNegativeSafeInteger(
        row.consumerIndex,
        `${field}.consumerIndex`,
      );
      if (consumerIndex !== index) reject(`${field}.consumerIndex`, `must equal ${index}`);
      const consumerRole = parseLiteral(
        row.consumerRole,
        roles[index] as (typeof roles)[number],
        `${field}.consumerRole`,
      );
      return frozen({
        consumerIndex,
        consumerRole,
        linkageKind: parseEnum(
          row.linkageKind,
          ["dynamic", "static"] as const,
          `${field}.linkageKind`,
        ),
        executableByteLength: parseBoundedPositive(
          row.executableByteLength,
          268_435_456,
          `${field}.executableByteLength`,
        ),
        executableRawSha256: digest(row.executableRawSha256, `${field}.executableRawSha256`),
        consumerDigest: digest(row.consumerDigest, `${field}.consumerDigest`),
      });
    }),
  );
}

function captureElfNeeds(
  value: unknown,
  count: number,
  consumers: readonly PrivateRootElfConsumerV1[],
  runtimeFiles: readonly PrivateRootRuntimeFileV1[],
): readonly PrivateRootElfNeedV1[] {
  const rows = snapshotExactArray(value, count, "privateRootPlatform.elfNeeds");
  const result = rows.map((candidate, index) => {
    const field = `privateRootPlatform.elfNeeds[${index}]`;
    const row = parseExactRecord(candidate, ELF_NEED_KEYS, field);
    const needIndex = parseNonNegativeSafeInteger(row.needIndex, `${field}.needIndex`);
    if (needIndex !== index) reject(`${field}.needIndex`, `must equal ${index}`);
    const consumerKind = parseEnum(
      row.consumerKind,
      ["root_consumer", "runtime_file"] as const,
      `${field}.consumerKind`,
    );
    const consumerIndex = parseNonNegativeSafeInteger(row.consumerIndex, `${field}.consumerIndex`);
    const selected =
      consumerKind === "root_consumer" ? consumers[consumerIndex] : runtimeFiles[consumerIndex];
    if (selected === undefined)
      reject(`${field}.consumerIndex`, "does not select an existing consumer");
    const selectedDigest =
      consumerKind === "root_consumer"
        ? (selected as PrivateRootElfConsumerV1).consumerDigest
        : (selected as PrivateRootRuntimeFileV1).entryDigest;
    const consumerDigest = digest(row.consumerDigest, `${field}.consumerDigest`);
    if (consumerDigest !== selectedDigest)
      reject(`${field}.consumerDigest`, "does not match its selected consumer");
    const dependencyKind = parseEnum(
      row.dependencyKind,
      ["interpreter", "needed"] as const,
      `${field}.dependencyKind`,
    );
    if (consumerKind === "runtime_file" && dependencyKind === "interpreter") {
      reject(`${field}.dependencyKind`, "runtime files cannot have interpreter edges");
    }
    const dependencyOrdinal = parseNonNegativeSafeInteger(
      row.dependencyOrdinal,
      `${field}.dependencyOrdinal`,
    );
    if (dependencyKind === "interpreter" && dependencyOrdinal !== 0) {
      reject(`${field}.dependencyOrdinal`, "must equal 0 for an interpreter edge");
    }
    const neededName = scalarString(row.neededName, `${field}.neededName`, 512, true);
    if ((dependencyKind === "interpreter") !== (neededName === "")) {
      reject(`${field}.neededName`, "must be empty exactly for an interpreter edge");
    }
    const runtimeFileIndex = parseNonNegativeSafeInteger(
      row.runtimeFileIndex,
      `${field}.runtimeFileIndex`,
    );
    const runtimeFile = runtimeFiles[runtimeFileIndex];
    if (runtimeFile === undefined)
      reject(`${field}.runtimeFileIndex`, "does not select a runtime file");
    if (
      dependencyKind === "interpreter" &&
      runtimeFile.purpose !== "elf_interpreter" &&
      runtimeFile.purpose !== "elf_interpreter_and_shared_library"
    ) {
      reject(`${field}.runtimeFileIndex`, "must select an interpreter-bearing runtime file");
    }
    if (
      dependencyKind === "needed" &&
      runtimeFile.purpose !== "shared_library" &&
      runtimeFile.purpose !== "elf_interpreter_and_shared_library"
    ) {
      reject(`${field}.runtimeFileIndex`, "must select a shared-library runtime file");
    }
    return frozen({
      needIndex,
      consumerKind,
      consumerIndex,
      consumerDigest,
      dependencyOrdinal,
      dependencyKind,
      neededName,
      runtimeFileIndex,
      needDigest: digest(row.needDigest, `${field}.needDigest`),
    });
  });

  let previousGroup = -1;
  let previousKindOrder = -1;
  let previousDependencyOrdinal = -1;
  const interpreterCounts = new Map<number, number>();
  for (const need of result) {
    const group =
      need.consumerKind === "root_consumer"
        ? need.consumerIndex
        : consumers.length + need.consumerIndex;
    const kindOrder = need.dependencyKind === "interpreter" ? 0 : 1;
    const followsPrevious =
      group > previousGroup ||
      (group === previousGroup &&
        (kindOrder > previousKindOrder ||
          (kindOrder === previousKindOrder && need.dependencyOrdinal > previousDependencyOrdinal)));
    if (!followsPrevious)
      reject("privateRootPlatform.elfNeeds", "must use exact consumer/dependency order");
    previousGroup = group;
    previousKindOrder = kindOrder;
    previousDependencyOrdinal = need.dependencyOrdinal;
    if (need.consumerKind === "root_consumer" && need.dependencyKind === "interpreter") {
      interpreterCounts.set(
        need.consumerIndex,
        (interpreterCounts.get(need.consumerIndex) ?? 0) + 1,
      );
    }
  }
  for (const consumer of consumers) {
    const countForConsumer = interpreterCounts.get(consumer.consumerIndex) ?? 0;
    if (
      (consumer.linkageKind === "dynamic" && countForConsumer !== 1) ||
      (consumer.linkageKind === "static" && countForConsumer !== 0)
    ) {
      reject(
        "privateRootPlatform.elfNeeds",
        "must contain exactly one interpreter for each dynamic root and none for static roots",
      );
    }
    if (
      consumer.linkageKind === "static" &&
      result.some(
        (need) =>
          need.consumerKind === "root_consumer" && need.consumerIndex === consumer.consumerIndex,
      )
    ) {
      reject("privateRootPlatform.elfNeeds", "static root consumers must have no dependency edges");
    }
  }
  const reachable = new Set<number>();
  const pending: Array<{ kind: "root_consumer" | "runtime_file"; index: number }> = consumers.map(
    (consumer) => ({ kind: "root_consumer", index: consumer.consumerIndex }),
  );
  const visitedRuntime = new Set<number>();
  while (pending.length > 0) {
    const current = pending.pop();
    if (current === undefined) continue;
    if (current.kind === "runtime_file") {
      if (visitedRuntime.has(current.index)) continue;
      visitedRuntime.add(current.index);
    }
    for (const need of result) {
      if (need.consumerKind === current.kind && need.consumerIndex === current.index) {
        if (current.kind === "runtime_file" && need.runtimeFileIndex === current.index) {
          reject("privateRootPlatform.elfNeeds", "must not contain a self-cycle");
        }
        reachable.add(need.runtimeFileIndex);
        pending.push({ kind: "runtime_file", index: need.runtimeFileIndex });
      }
    }
  }
  if (reachable.size !== runtimeFiles.length) {
    reject(
      "privateRootPlatform.runtimeFiles",
      "every runtime file must be reachable from a root consumer",
    );
  }
  const visiting = new Set<number>();
  const visited = new Set<number>();
  const visit = (runtimeFileIndex: number): void => {
    if (visiting.has(runtimeFileIndex))
      reject("privateRootPlatform.elfNeeds", "must be cycle-free");
    if (visited.has(runtimeFileIndex)) return;
    visiting.add(runtimeFileIndex);
    for (const need of result) {
      if (need.consumerKind === "runtime_file" && need.consumerIndex === runtimeFileIndex) {
        visit(need.runtimeFileIndex);
      }
    }
    visiting.delete(runtimeFileIndex);
    visited.add(runtimeFileIndex);
  };
  for (const runtimeFile of runtimeFiles) visit(runtimeFile.entryIndex);
  return Object.freeze(result);
}

async function runtimeFileDigest(row: PrivateRootRuntimeFileV1): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writer.str(RUNTIME_FILE_DIGEST_DOMAIN);
  writer.uint(row.entryIndex);
  writer.str(row.guestPath);
  writer.str(row.purpose);
  writer.uint(row.normalizedMode);
  writer.uint(row.fileByteLength);
  writeDigest(writer, row.rawFileSha256);
  return rawDigest(writer.finish());
}

async function runtimeFileVectorDigest(
  rows: readonly PrivateRootRuntimeFileV1[],
): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writer.str(RUNTIME_FILE_VECTOR_DIGEST_DOMAIN);
  writer.uint(rows.length);
  for (const row of rows) writeDigest(writer, row.entryDigest);
  return rawDigest(writer.finish());
}

async function elfConsumerDigest(row: PrivateRootElfConsumerV1): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writer.str(ELF_CONSUMER_DIGEST_DOMAIN);
  writer.uint(row.consumerIndex);
  writer.str(row.consumerRole);
  writer.str(row.linkageKind);
  writer.uint(row.executableByteLength);
  writeDigest(writer, row.executableRawSha256);
  return rawDigest(writer.finish());
}

async function elfConsumerVectorDigest(
  rows: readonly PrivateRootElfConsumerV1[],
): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writer.str(ELF_CONSUMER_VECTOR_DIGEST_DOMAIN);
  writer.uint(rows.length);
  for (const row of rows) writeDigest(writer, row.consumerDigest);
  return rawDigest(writer.finish());
}

async function elfNeedDigest(row: PrivateRootElfNeedV1): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writer.str(ELF_NEED_DIGEST_DOMAIN);
  writer.uint(row.needIndex);
  writer.str(row.consumerKind);
  writer.uint(row.consumerIndex);
  writeDigest(writer, row.consumerDigest);
  writer.uint(row.dependencyOrdinal);
  writer.str(row.dependencyKind);
  writer.str(row.neededName);
  writer.uint(row.runtimeFileIndex);
  return rawDigest(writer.finish());
}

async function elfNeedVectorDigest(rows: readonly PrivateRootElfNeedV1[]): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writer.str(ELF_NEED_VECTOR_DIGEST_DOMAIN);
  writer.uint(rows.length);
  for (const row of rows) writeDigest(writer, row.needDigest);
  return rawDigest(writer.finish());
}

type ExactPredicate = Readonly<{
  argumentIndex: number;
  operator: E1b3SeccompPredicateV1["operator"];
  mask: number;
  value: number;
}>;
type ExactRule = Readonly<{
  syscallName: string;
  syscallNumber: number;
  action: E1b3SeccompRuleV1["action"];
  errnoNumber: number;
  predicates: readonly ExactPredicate[];
}>;

const SOCKET_TYPE_MASK = 15;
const SOCKET_OPTIONAL_FLAGS = 526_336;
const SOCKET_UNKNOWN_LOW32_MASK = (0xffff_ffff ^ (SOCKET_TYPE_MASK | SOCKET_OPTIONAL_FLAGS)) >>> 0;
const CLONE_NAMESPACE_MASK = 2_114_060_416;

function exactSeccompRules(architecture: E1b3PlatformArchitecture): readonly ExactRule[] {
  const numbers =
    architecture === "arm64"
      ? {
          socket: 198,
          socketpair: 199,
          clone3: 435,
          clone: 220,
          io_uring_setup: 425,
          io_uring_enter: 426,
          io_uring_register: 427,
          keyctl: 219,
          add_key: 217,
          request_key: 218,
          unshare: 97,
          setns: 268,
          mount: 40,
          umount2: 39,
          pivot_root: 41,
          chroot: 51,
          open_tree: 428,
          move_mount: 429,
          fsopen: 430,
          fsconfig: 431,
          fsmount: 432,
          mount_setattr: 442,
          open_by_handle_at: 265,
          name_to_handle_at: 264,
          mknodat: 33,
          pidfd_getfd: 438,
          ptrace: 117,
          process_vm_readv: 270,
          process_vm_writev: 271,
          bpf: 280,
          perf_event_open: 241,
          userfaultfd: 282,
          memfd_create: 279,
          execveat: 281,
          capset: 91,
        }
      : {
          socket: 41,
          socketpair: 53,
          clone3: 435,
          clone: 56,
          io_uring_setup: 425,
          io_uring_enter: 426,
          io_uring_register: 427,
          keyctl: 250,
          add_key: 248,
          request_key: 249,
          unshare: 272,
          setns: 308,
          mount: 165,
          umount2: 166,
          pivot_root: 155,
          chroot: 161,
          open_tree: 428,
          move_mount: 429,
          fsopen: 430,
          fsconfig: 431,
          fsmount: 432,
          mount_setattr: 442,
          open_by_handle_at: 304,
          name_to_handle_at: 303,
          mknod: 133,
          mknodat: 259,
          pidfd_getfd: 438,
          ptrace: 101,
          process_vm_readv: 310,
          process_vm_writev: 311,
          bpf: 321,
          perf_event_open: 298,
          userfaultfd: 323,
          memfd_create: 319,
          execveat: 322,
          capset: 126,
        };
  const allow = (
    syscallName: string,
    syscallNumber: number,
    predicates: readonly ExactPredicate[],
  ): ExactRule =>
    frozen({ syscallName, syscallNumber, action: "allow", errnoNumber: 0, predicates });
  const deny = (
    syscallName: string,
    syscallNumber: number,
    errnoNumber = 1,
    predicates: readonly ExactPredicate[] = [],
  ): ExactRule => frozen({ syscallName, syscallNumber, action: "errno", errnoNumber, predicates });
  const socketPredicates = (
    domain: number,
    type: number,
    protocol: number,
  ): readonly ExactPredicate[] =>
    Object.freeze([
      frozen<ExactPredicate>({ argumentIndex: 0, operator: "eq", mask: 0, value: domain }),
      frozen<ExactPredicate>({
        argumentIndex: 1,
        operator: "masked_eq",
        mask: SOCKET_TYPE_MASK,
        value: type,
      }),
      frozen<ExactPredicate>({
        argumentIndex: 1,
        operator: "masked_zero",
        mask: SOCKET_UNKNOWN_LOW32_MASK,
        value: 0,
      }),
      frozen<ExactPredicate>({ argumentIndex: 2, operator: "eq", mask: 0, value: protocol }),
    ]);
  const rules: ExactRule[] = [];
  for (const [domain, type, protocol] of [
    [1, 1, 0],
    [1, 2, 0],
    [1, 5, 0],
    [2, 1, 0],
    [2, 1, 6],
    [2, 2, 0],
    [2, 2, 17],
    [10, 1, 0],
    [10, 1, 6],
    [10, 2, 0],
    [10, 2, 17],
    [16, 3, 0],
    [16, 2, 0],
  ] as const)
    rules.push(allow("socket", numbers.socket, socketPredicates(domain, type, protocol)));
  rules.push(deny("socket", numbers.socket));
  for (const type of [1, 2, 5] as const) {
    rules.push(allow("socketpair", numbers.socketpair, socketPredicates(1, type, 0)));
  }
  rules.push(deny("socketpair", numbers.socketpair));
  rules.push(deny("clone3", numbers.clone3, 38));
  rules.push(
    deny("clone", numbers.clone, 1, [
      frozen({
        argumentIndex: 0,
        operator: "masked_nonzero",
        mask: CLONE_NAMESPACE_MASK,
        value: 0,
      }),
    ]),
  );
  rules.push(deny("io_uring_setup", numbers.io_uring_setup, 38));
  rules.push(deny("io_uring_enter", numbers.io_uring_enter));
  rules.push(deny("io_uring_register", numbers.io_uring_register));
  for (const name of [
    "keyctl",
    "add_key",
    "request_key",
    "unshare",
    "setns",
    "mount",
    "umount2",
    "pivot_root",
    "chroot",
    "open_tree",
    "move_mount",
    "fsopen",
    "fsconfig",
    "fsmount",
    "mount_setattr",
    "open_by_handle_at",
    "name_to_handle_at",
    ...(architecture === "x64" ? ["mknod"] : []),
    "mknodat",
    "pidfd_getfd",
    "ptrace",
    "process_vm_readv",
    "process_vm_writev",
    "bpf",
    "perf_event_open",
    "userfaultfd",
    "memfd_create",
    "execveat",
    "capset",
  ]) {
    rules.push(deny(name, (numbers as Record<string, number>)[name] ?? -1));
  }
  if (rules.some((rule) => rule.syscallNumber < 0))
    reject("seccompPolicy", "internal syscall table is incomplete");
  return Object.freeze(rules);
}

async function seccompPredicateDigest(
  row: Omit<E1b3SeccompPredicateV1, "predicateDigest">,
): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writer.str(SECCOMP_PREDICATE_DIGEST_DOMAIN);
  writer.uint(row.predicateIndex);
  writer.uint(row.argumentIndex);
  writer.str(row.operator);
  writer.uint(row.mask);
  writer.uint(row.value);
  return rawDigest(writer.finish());
}

async function seccompRuleDigest(row: E1b3SeccompRuleV1): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writer.str(SECCOMP_RULE_DIGEST_DOMAIN);
  writer.uint(row.ruleIndex);
  writer.str(row.syscallName);
  writer.uint(row.syscallNumber);
  writer.str(row.action);
  writer.uint(row.errnoNumber);
  writer.uint(row.predicateCount);
  for (const predicate of row.predicates) writeDigest(writer, predicate.predicateDigest);
  return rawDigest(writer.finish());
}

async function seccompRuleVectorDigest(rows: readonly E1b3SeccompRuleV1[]): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writer.str(SECCOMP_RULE_VECTOR_DIGEST_DOMAIN);
  writer.uint(rows.length);
  for (const row of rows) writeDigest(writer, row.ruleDigest);
  return rawDigest(writer.finish());
}

export async function createE1b3SeccompPolicy(
  architecture: E1b3PlatformArchitecture,
): Promise<E1b3SeccompPolicyV1> {
  const selectedArchitecture = parseEnum(
    architecture,
    E1B3_PLATFORM_ARCHITECTURES,
    "seccompPolicy.targetArchitecture",
  );
  const exact = exactSeccompRules(selectedArchitecture);
  const rules: E1b3SeccompRuleV1[] = [];
  for (let ruleIndex = 0; ruleIndex < exact.length; ruleIndex++) {
    const selected = exact[ruleIndex];
    if (selected === undefined) reject("seccompPolicy.rules", "internal rule is missing");
    const predicates: E1b3SeccompPredicateV1[] = [];
    for (let predicateIndex = 0; predicateIndex < selected.predicates.length; predicateIndex++) {
      const predicate = selected.predicates[predicateIndex];
      if (predicate === undefined)
        reject("seccompPolicy.predicates", "internal predicate is missing");
      const preimage = { predicateIndex, ...predicate };
      predicates.push(
        frozen({ ...preimage, predicateDigest: await seccompPredicateDigest(preimage) }),
      );
    }
    const preimage = frozen({
      ruleIndex,
      syscallName: selected.syscallName,
      syscallNumber: selected.syscallNumber,
      action: selected.action,
      errnoNumber: selected.errnoNumber,
      predicateCount: predicates.length,
      predicates: Object.freeze(predicates),
      ruleDigest: parseA1Digest(base64urlEncode(new Uint8Array(32))),
    });
    rules.push(frozen({ ...preimage, ruleDigest: await seccompRuleDigest(preimage) }));
  }
  return frozen({
    schemaId: E1B3_SECCOMP_POLICY_SCHEMA_ID,
    schemaVersion: 1,
    targetArchitecture: selectedArchitecture,
    auditArchitecture: selectedArchitecture === "arm64" ? 3_221_225_655 : 3_221_225_534,
    x32SyscallBit: selectedArchitecture === "arm64" ? 0 : 1_073_741_824,
    defaultAction: "allow",
    ruleCount: rules.length,
    rules: Object.freeze(rules),
    ruleVectorDigest: await seccompRuleVectorDigest(rules),
  });
}

function captureSeccompPolicy(value: unknown): E1b3SeccompPolicyV1 {
  const row = parseExactRecord(value, SECCOMP_POLICY_KEYS, "seccompPolicy");
  const architecture = parseEnum(
    row.targetArchitecture,
    E1B3_PLATFORM_ARCHITECTURES,
    "seccompPolicy.targetArchitecture",
  );
  const ruleCount = parsePositiveSafeInteger(row.ruleCount, "seccompPolicy.ruleCount");
  const expectedCount = architecture === "arm64" ? 51 : 52;
  if (ruleCount !== expectedCount) reject("seccompPolicy.ruleCount", `must equal ${expectedCount}`);
  const candidates = snapshotExactArray(row.rules, ruleCount, "seccompPolicy.rules");
  const rules = candidates.map((candidate, ruleIndex) => {
    const field = `seccompPolicy.rules[${ruleIndex}]`;
    const rule = parseExactRecord(candidate, SECCOMP_RULE_KEYS, field);
    const parsedRuleIndex = parseNonNegativeSafeInteger(rule.ruleIndex, `${field}.ruleIndex`);
    if (parsedRuleIndex !== ruleIndex) reject(`${field}.ruleIndex`, `must equal ${ruleIndex}`);
    const predicateCount = parseNonNegativeSafeInteger(
      rule.predicateCount,
      `${field}.predicateCount`,
    );
    if (predicateCount > 8) reject(`${field}.predicateCount`, "must be at most 8");
    const predicates = snapshotExactArray(
      rule.predicates,
      predicateCount,
      `${field}.predicates`,
    ).map((candidatePredicate, predicateIndex) => {
      const predicateField = `${field}.predicates[${predicateIndex}]`;
      const predicate = parseExactRecord(
        candidatePredicate,
        SECCOMP_PREDICATE_KEYS,
        predicateField,
      );
      const parsedPredicateIndex = parseNonNegativeSafeInteger(
        predicate.predicateIndex,
        `${predicateField}.predicateIndex`,
      );
      if (parsedPredicateIndex !== predicateIndex) {
        reject(`${predicateField}.predicateIndex`, `must equal ${predicateIndex}`);
      }
      const argumentIndex = parseNonNegativeSafeInteger(
        predicate.argumentIndex,
        `${predicateField}.argumentIndex`,
      );
      if (argumentIndex > 5) reject(`${predicateField}.argumentIndex`, "must be at most 5");
      return frozen({
        predicateIndex: parsedPredicateIndex,
        argumentIndex,
        operator: parseEnum(
          predicate.operator,
          ["eq", "masked_eq", "masked_zero", "masked_nonzero"] as const,
          `${predicateField}.operator`,
        ),
        mask: parseNonNegativeSafeInteger(predicate.mask, `${predicateField}.mask`),
        value: parseNonNegativeSafeInteger(predicate.value, `${predicateField}.value`),
        predicateDigest: digest(predicate.predicateDigest, `${predicateField}.predicateDigest`),
      });
    });
    return frozen({
      ruleIndex: parsedRuleIndex,
      syscallName: scalarString(rule.syscallName, `${field}.syscallName`, 128),
      syscallNumber: parseNonNegativeSafeInteger(rule.syscallNumber, `${field}.syscallNumber`),
      action: parseEnum(
        rule.action,
        ["allow", "errno", "kill_process"] as const,
        `${field}.action`,
      ),
      errnoNumber: parseNonNegativeSafeInteger(rule.errnoNumber, `${field}.errnoNumber`),
      predicateCount,
      predicates: Object.freeze(predicates),
      ruleDigest: digest(rule.ruleDigest, `${field}.ruleDigest`),
    });
  });
  return frozen({
    schemaId: parseLiteral(row.schemaId, E1B3_SECCOMP_POLICY_SCHEMA_ID, "seccompPolicy.schemaId"),
    schemaVersion: parseLiteral(row.schemaVersion, 1, "seccompPolicy.schemaVersion"),
    targetArchitecture: architecture,
    auditArchitecture: parseNonNegativeSafeInteger(
      row.auditArchitecture,
      "seccompPolicy.auditArchitecture",
    ),
    x32SyscallBit: parseNonNegativeSafeInteger(row.x32SyscallBit, "seccompPolicy.x32SyscallBit"),
    defaultAction: parseLiteral(row.defaultAction, "allow", "seccompPolicy.defaultAction"),
    ruleCount,
    rules: Object.freeze(rules),
    ruleVectorDigest: digest(row.ruleVectorDigest, "seccompPolicy.ruleVectorDigest"),
  });
}

async function validateSeccompPolicy(value: E1b3SeccompPolicyV1): Promise<E1b3SeccompPolicyV1> {
  const exact = await createE1b3SeccompPolicy(value.targetArchitecture);
  sameValue(value.auditArchitecture, exact.auditArchitecture, "seccompPolicy.auditArchitecture");
  sameValue(value.x32SyscallBit, exact.x32SyscallBit, "seccompPolicy.x32SyscallBit");
  for (let index = 0; index < value.rules.length; index++) {
    const actual = value.rules[index];
    const expected = exact.rules[index];
    if (actual === undefined || expected === undefined)
      reject("seccompPolicy.rules", "is incomplete");
    for (const key of [
      "syscallName",
      "syscallNumber",
      "action",
      "errnoNumber",
      "predicateCount",
    ] as const) {
      sameValue(actual[key], expected[key], `seccompPolicy.rules[${index}].${key}`);
    }
    for (let predicateIndex = 0; predicateIndex < actual.predicates.length; predicateIndex++) {
      const predicate = actual.predicates[predicateIndex];
      const exactPredicate = expected.predicates[predicateIndex];
      if (predicate === undefined || exactPredicate === undefined)
        reject("seccompPolicy.predicates", "is incomplete");
      for (const key of ["argumentIndex", "operator", "mask", "value"] as const) {
        sameValue(
          predicate[key],
          exactPredicate[key],
          `seccompPolicy.rules[${index}].predicates[${predicateIndex}].${key}`,
        );
      }
      sameDigest(
        predicate.predicateDigest,
        await seccompPredicateDigest(predicate),
        `seccompPolicy.rules[${index}].predicates[${predicateIndex}].predicateDigest`,
      );
    }
    sameDigest(
      actual.ruleDigest,
      await seccompRuleDigest(actual),
      `seccompPolicy.rules[${index}].ruleDigest`,
    );
  }
  sameDigest(
    value.ruleVectorDigest,
    await seccompRuleVectorDigest(value.rules),
    "seccompPolicy.ruleVectorDigest",
  );
  return value;
}

const LANDLOCK_ROLE_TABLE = Object.freeze([
  Object.freeze({
    role: "build",
    selectors: [
      ["runner_node", 5],
      ["operation_target", 5],
      ["selected_interpreter_set", 5],
      ["selected_dso_set", 4],
      ["dev_null", 6],
      ["dev_urandom", 4],
      ["own_proc", 12],
      ["operation_work", 25022],
    ] as const,
  }),
  Object.freeze({
    role: "capture",
    selectors: [
      ["operation_target", 5],
      ["selected_interpreter_set", 5],
      ["selected_dso_set", 4],
      ["dev_null", 6],
      ["dev_urandom", 4],
      ["own_proc", 12],
      ["operation_work", 25022],
    ] as const,
  }),
  ...(["package_measure", "measure", "serve"] as const).map((role) =>
    Object.freeze({
      role,
      selectors: [
        ["runner_node", 5],
        ["operation_target", 4],
        ["selected_interpreter_set", 5],
        ["selected_dso_set", 4],
        ["dev_null", 6],
        ["dev_urandom", 4],
        ["own_proc", 12],
        ["operation_work", 25022],
      ] as const,
    }),
  ),
]);

async function landlockRuleDigest(
  row: Omit<E1b3TargetLandlockRuleV1, "ruleDigest">,
): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writer.str(LANDLOCK_RULE_DIGEST_DOMAIN);
  writer.uint(row.ruleIndex);
  writer.str(row.resourceSelector);
  writer.uint(row.allowedAccessFs);
  return rawDigest(writer.finish());
}

async function landlockRoleDigest(row: E1b3TargetLandlockRoleV1): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writer.str(LANDLOCK_ROLE_DIGEST_DOMAIN);
  writer.uint(row.roleIndex);
  writer.str(row.role);
  writer.uint(row.ruleCount);
  for (const rule of row.rules) writeDigest(writer, rule.ruleDigest);
  return rawDigest(writer.finish());
}

async function landlockRoleVectorDigest(
  rows: readonly E1b3TargetLandlockRoleV1[],
): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writer.str(LANDLOCK_ROLE_VECTOR_DIGEST_DOMAIN);
  writer.uint(rows.length);
  for (const row of rows) writeDigest(writer, row.roleDigest);
  return rawDigest(writer.finish());
}

export async function createE1b3TargetLandlockPolicy(): Promise<E1b3TargetLandlockPolicyV1> {
  const roles: E1b3TargetLandlockRoleV1[] = [];
  for (let roleIndex = 0; roleIndex < LANDLOCK_ROLE_TABLE.length; roleIndex++) {
    const selected = LANDLOCK_ROLE_TABLE[roleIndex];
    if (selected === undefined) reject("landlockPolicy.roles", "internal role is missing");
    const rules: E1b3TargetLandlockRuleV1[] = [];
    for (let ruleIndex = 0; ruleIndex < selected.selectors.length; ruleIndex++) {
      const tuple = selected.selectors[ruleIndex];
      if (tuple === undefined) reject("landlockPolicy.rules", "internal rule is missing");
      const preimage = frozen({ ruleIndex, resourceSelector: tuple[0], allowedAccessFs: tuple[1] });
      rules.push(frozen({ ...preimage, ruleDigest: await landlockRuleDigest(preimage) }));
    }
    const rolePreimage = frozen({
      roleIndex,
      role: selected.role,
      ruleCount: rules.length,
      rules: Object.freeze(rules),
      roleDigest: parseA1Digest(base64urlEncode(new Uint8Array(32))),
    });
    roles.push(frozen({ ...rolePreimage, roleDigest: await landlockRoleDigest(rolePreimage) }));
  }
  return frozen({
    schemaId: E1B3_TARGET_LANDLOCK_POLICY_SCHEMA_ID,
    schemaVersion: 1,
    minimumAbi: 3,
    handledAccessFs: 32767,
    roleCount: 5,
    roles: Object.freeze(roles),
    roleVectorDigest: await landlockRoleVectorDigest(roles),
  });
}

function captureLandlockPolicy(value: unknown): E1b3TargetLandlockPolicyV1 {
  const row = parseExactRecord(value, LANDLOCK_POLICY_KEYS, "landlockPolicy");
  const roleCount = parseLiteral(row.roleCount, 5, "landlockPolicy.roleCount");
  const roles = snapshotExactArray(row.roles, roleCount, "landlockPolicy.roles").map(
    (candidate, roleIndex) => {
      const field = `landlockPolicy.roles[${roleIndex}]`;
      const role = parseExactRecord(candidate, LANDLOCK_ROLE_KEYS, field);
      const parsedRoleIndex = parseNonNegativeSafeInteger(role.roleIndex, `${field}.roleIndex`);
      if (parsedRoleIndex !== roleIndex) reject(`${field}.roleIndex`, `must equal ${roleIndex}`);
      const ruleCount = parsePositiveSafeInteger(role.ruleCount, `${field}.ruleCount`);
      if (ruleCount > 8) reject(`${field}.ruleCount`, "must be at most 8");
      const rules = snapshotExactArray(role.rules, ruleCount, `${field}.rules`).map(
        (candidateRule, ruleIndex) => {
          const ruleField = `${field}.rules[${ruleIndex}]`;
          const rule = parseExactRecord(candidateRule, LANDLOCK_RULE_KEYS, ruleField);
          const parsedRuleIndex = parseNonNegativeSafeInteger(
            rule.ruleIndex,
            `${ruleField}.ruleIndex`,
          );
          if (parsedRuleIndex !== ruleIndex)
            reject(`${ruleField}.ruleIndex`, `must equal ${ruleIndex}`);
          return frozen({
            ruleIndex: parsedRuleIndex,
            resourceSelector: parseEnum(
              rule.resourceSelector,
              [
                "runner_node",
                "operation_target",
                "selected_interpreter_set",
                "selected_dso_set",
                "dev_null",
                "dev_urandom",
                "own_proc",
                "operation_work",
              ] as const,
              `${ruleField}.resourceSelector`,
            ),
            allowedAccessFs: parseNonNegativeSafeInteger(
              rule.allowedAccessFs,
              `${ruleField}.allowedAccessFs`,
            ),
            ruleDigest: digest(rule.ruleDigest, `${ruleField}.ruleDigest`),
          });
        },
      );
      return frozen({
        roleIndex: parsedRoleIndex,
        role: parseEnum(
          role.role,
          ["build", "capture", "package_measure", "measure", "serve"] as const,
          `${field}.role`,
        ),
        ruleCount,
        rules: Object.freeze(rules),
        roleDigest: digest(role.roleDigest, `${field}.roleDigest`),
      });
    },
  );
  return frozen({
    schemaId: parseLiteral(
      row.schemaId,
      E1B3_TARGET_LANDLOCK_POLICY_SCHEMA_ID,
      "landlockPolicy.schemaId",
    ),
    schemaVersion: parseLiteral(row.schemaVersion, 1, "landlockPolicy.schemaVersion"),
    minimumAbi: parseLiteral(row.minimumAbi, 3, "landlockPolicy.minimumAbi"),
    handledAccessFs: parseLiteral(row.handledAccessFs, 32767, "landlockPolicy.handledAccessFs"),
    roleCount,
    roles: Object.freeze(roles),
    roleVectorDigest: digest(row.roleVectorDigest, "landlockPolicy.roleVectorDigest"),
  });
}

async function validateLandlockPolicy(
  value: E1b3TargetLandlockPolicyV1,
): Promise<E1b3TargetLandlockPolicyV1> {
  const exact = await createE1b3TargetLandlockPolicy();
  for (let roleIndex = 0; roleIndex < value.roles.length; roleIndex++) {
    const role = value.roles[roleIndex];
    const exactRole = exact.roles[roleIndex];
    if (role === undefined || exactRole === undefined)
      reject("landlockPolicy.roles", "is incomplete");
    sameValue(role.role, exactRole.role, `landlockPolicy.roles[${roleIndex}].role`);
    sameValue(role.ruleCount, exactRole.ruleCount, `landlockPolicy.roles[${roleIndex}].ruleCount`);
    for (let ruleIndex = 0; ruleIndex < role.rules.length; ruleIndex++) {
      const rule = role.rules[ruleIndex];
      const exactRule = exactRole.rules[ruleIndex];
      if (rule === undefined || exactRule === undefined)
        reject("landlockPolicy.rules", "is incomplete");
      sameValue(
        rule.resourceSelector,
        exactRule.resourceSelector,
        `landlockPolicy.roles[${roleIndex}].rules[${ruleIndex}].resourceSelector`,
      );
      sameValue(
        rule.allowedAccessFs,
        exactRule.allowedAccessFs,
        `landlockPolicy.roles[${roleIndex}].rules[${ruleIndex}].allowedAccessFs`,
      );
      sameDigest(
        rule.ruleDigest,
        await landlockRuleDigest(rule),
        `landlockPolicy.roles[${roleIndex}].rules[${ruleIndex}].ruleDigest`,
      );
    }
    sameDigest(
      role.roleDigest,
      await landlockRoleDigest(role),
      `landlockPolicy.roles[${roleIndex}].roleDigest`,
    );
  }
  sameDigest(
    value.roleVectorDigest,
    await landlockRoleVectorDigest(value.roles),
    "landlockPolicy.roleVectorDigest",
  );
  return value;
}

function capturePlatformManifest(value: unknown): E1b3PrivateRootPlatformManifestV1 {
  const row = parseExactRecord(value, PLATFORM_MANIFEST_KEYS, "privateRootPlatform");
  const targetArchitecture = parseEnum(
    row.targetArchitecture,
    E1B3_PLATFORM_ARCHITECTURES,
    "privateRootPlatform.targetArchitecture",
  );
  const runtimeFileCount = parseBoundedPositive(
    row.runtimeFileCount,
    256,
    "privateRootPlatform.runtimeFileCount",
  );
  const runtimeFiles = captureRuntimeFiles(row.runtimeFiles, runtimeFileCount);
  const expectedConsumerCount = targetArchitecture === "arm64" ? 3 : 2;
  const elfConsumerCount = parseLiteral(
    row.elfConsumerCount,
    expectedConsumerCount,
    "privateRootPlatform.elfConsumerCount",
  );
  const elfConsumers = captureElfConsumers(row.elfConsumers, targetArchitecture);
  const elfNeedCount = parseBoundedPositive(
    row.elfNeedCount,
    4_096,
    "privateRootPlatform.elfNeedCount",
  );
  const elfNeeds = captureElfNeeds(row.elfNeeds, elfNeedCount, elfConsumers, runtimeFiles);
  const expectedCompiler =
    targetArchitecture === "arm64"
      ? "ubuntu:gcc-13-aarch64-linux-gnu"
      : "ubuntu:gcc-13-x86-64-linux-gnu";
  const expectedCompilerVersion =
    targetArchitecture === "arm64" ? "13.3.0-6ubuntu2~24.04.1" : "13.3.0-6ubuntu2~24.04.1";
  const seccompPolicyByteLength = parseBoundedPositive(
    row.seccompPolicyByteLength,
    MAX_E1B3_SECCOMP_POLICY_BYTES,
    "privateRootPlatform.seccompPolicyByteLength",
  );
  const targetLandlockPolicyByteLength = parseBoundedPositive(
    row.targetLandlockPolicyByteLength,
    MAX_E1B3_TARGET_LANDLOCK_POLICY_BYTES,
    "privateRootPlatform.targetLandlockPolicyByteLength",
  );
  return frozen({
    schemaId: parseLiteral(
      row.schemaId,
      E1B3_PRIVATE_ROOT_PLATFORM_MANIFEST_SCHEMA_ID,
      "privateRootPlatform.schemaId",
    ),
    schemaVersion: parseLiteral(row.schemaVersion, 1, "privateRootPlatform.schemaVersion"),
    targetOperatingSystem: parseLiteral(
      row.targetOperatingSystem,
      "linux",
      "privateRootPlatform.targetOperatingSystem",
    ),
    targetArchitecture,
    runnerUid: parseLiteral(row.runnerUid, 60000, "privateRootPlatform.runnerUid"),
    runnerGid: parseLiteral(row.runnerGid, 60000, "privateRootPlatform.runnerGid"),
    gateAbiSchemaId: parseLiteral(
      row.gateAbiSchemaId,
      "remote-claw/e1b3-private-root-gate-init/v1",
      "privateRootPlatform.gateAbiSchemaId",
    ),
    gateSourceByteLength: parseBoundedPositive(
      row.gateSourceByteLength,
      1_048_576,
      "privateRootPlatform.gateSourceByteLength",
    ),
    gateSourceRawSha256: digest(row.gateSourceRawSha256, "privateRootPlatform.gateSourceRawSha256"),
    gateExecutableByteLength: parseBoundedPositive(
      row.gateExecutableByteLength,
      1_048_576,
      "privateRootPlatform.gateExecutableByteLength",
    ),
    gateExecutableRawSha256: digest(
      row.gateExecutableRawSha256,
      "privateRootPlatform.gateExecutableRawSha256",
    ),
    gateCompilerId: parseLiteral(
      row.gateCompilerId,
      expectedCompiler,
      "privateRootPlatform.gateCompilerId",
    ),
    gateCompilerVersion: parseLiteral(
      row.gateCompilerVersion,
      expectedCompilerVersion,
      "privateRootPlatform.gateCompilerVersion",
    ),
    gateBinutilsVersion: parseLiteral(
      row.gateBinutilsVersion,
      "2.42-4ubuntu2.10",
      "privateRootPlatform.gateBinutilsVersion",
    ),
    gateBuildArgumentVectorDigest: digest(
      row.gateBuildArgumentVectorDigest,
      "privateRootPlatform.gateBuildArgumentVectorDigest",
    ),
    seccompPolicyByteLength,
    seccompPolicyDigest: digest(row.seccompPolicyDigest, "privateRootPlatform.seccompPolicyDigest"),
    targetLandlockPolicyByteLength,
    targetLandlockPolicyDigest: digest(
      row.targetLandlockPolicyDigest,
      "privateRootPlatform.targetLandlockPolicyDigest",
    ),
    rootByteLimit: parseLiteral(
      row.rootByteLimit,
      402_653_184,
      "privateRootPlatform.rootByteLimit",
    ),
    rootInodeLimit: parseLiteral(row.rootInodeLimit, 4_096, "privateRootPlatform.rootInodeLimit"),
    workByteLimit: parseLiteral(row.workByteLimit, 67_108_864, "privateRootPlatform.workByteLimit"),
    workInodeLimit: parseLiteral(row.workInodeLimit, 16_384, "privateRootPlatform.workInodeLimit"),
    devByteLimit: parseLiteral(row.devByteLimit, 1_048_576, "privateRootPlatform.devByteLimit"),
    devInodeLimit: parseLiteral(row.devInodeLimit, 16, "privateRootPlatform.devInodeLimit"),
    runtimeFileCount,
    runtimeFiles,
    runtimeFileVectorDigest: digest(
      row.runtimeFileVectorDigest,
      "privateRootPlatform.runtimeFileVectorDigest",
    ),
    elfConsumerCount,
    elfConsumers,
    elfConsumerVectorDigest: digest(
      row.elfConsumerVectorDigest,
      "privateRootPlatform.elfConsumerVectorDigest",
    ),
    elfNeedCount,
    elfNeeds,
    elfNeedVectorDigest: digest(row.elfNeedVectorDigest, "privateRootPlatform.elfNeedVectorDigest"),
  });
}

async function validatePlatformManifest(
  value: E1b3PrivateRootPlatformManifestV1,
): Promise<E1b3PrivateRootPlatformManifestV1> {
  for (const row of value.runtimeFiles) {
    sameDigest(
      row.entryDigest,
      await runtimeFileDigest(row),
      `privateRootPlatform.runtimeFiles[${row.entryIndex}].entryDigest`,
    );
  }
  sameDigest(
    value.runtimeFileVectorDigest,
    await runtimeFileVectorDigest(value.runtimeFiles),
    "privateRootPlatform.runtimeFileVectorDigest",
  );
  for (const row of value.elfConsumers) {
    sameDigest(
      row.consumerDigest,
      await elfConsumerDigest(row),
      `privateRootPlatform.elfConsumers[${row.consumerIndex}].consumerDigest`,
    );
  }
  sameDigest(
    value.elfConsumerVectorDigest,
    await elfConsumerVectorDigest(value.elfConsumers),
    "privateRootPlatform.elfConsumerVectorDigest",
  );
  for (const row of value.elfNeeds) {
    sameDigest(
      row.needDigest,
      await elfNeedDigest(row),
      `privateRootPlatform.elfNeeds[${row.needIndex}].needDigest`,
    );
  }
  sameDigest(
    value.elfNeedVectorDigest,
    await elfNeedVectorDigest(value.elfNeeds),
    "privateRootPlatform.elfNeedVectorDigest",
  );
  return value;
}

function writeRuntimeFile(writer: CanonicalWriter, row: PrivateRootRuntimeFileV1): void {
  writer.uint(row.entryIndex);
  writer.str(row.guestPath);
  writer.str(row.purpose);
  writer.uint(row.normalizedMode);
  writer.uint(row.fileByteLength);
  writeDigest(writer, row.rawFileSha256);
  writeDigest(writer, row.entryDigest);
}

function writeElfConsumer(writer: CanonicalWriter, row: PrivateRootElfConsumerV1): void {
  writer.uint(row.consumerIndex);
  writer.str(row.consumerRole);
  writer.str(row.linkageKind);
  writer.uint(row.executableByteLength);
  writeDigest(writer, row.executableRawSha256);
  writeDigest(writer, row.consumerDigest);
}

function writeElfNeed(writer: CanonicalWriter, row: PrivateRootElfNeedV1): void {
  writer.uint(row.needIndex);
  writer.str(row.consumerKind);
  writer.uint(row.consumerIndex);
  writeDigest(writer, row.consumerDigest);
  writer.uint(row.dependencyOrdinal);
  writer.str(row.dependencyKind);
  writer.str(row.neededName);
  writer.uint(row.runtimeFileIndex);
  writeDigest(writer, row.needDigest);
}

function encodeParsedPlatformManifest(
  value: E1b3PrivateRootPlatformManifestV1,
): Uint8Array<ArrayBuffer> {
  const writer = new CanonicalWriter();
  writer.str(value.schemaId);
  writer.uint(value.schemaVersion);
  writer.str(value.targetOperatingSystem);
  writer.str(value.targetArchitecture);
  writer.uint(value.runnerUid);
  writer.uint(value.runnerGid);
  writer.str(value.gateAbiSchemaId);
  writer.uint(value.gateSourceByteLength);
  writeDigest(writer, value.gateSourceRawSha256);
  writer.uint(value.gateExecutableByteLength);
  writeDigest(writer, value.gateExecutableRawSha256);
  writer.str(value.gateCompilerId);
  writer.str(value.gateCompilerVersion);
  writer.str(value.gateBinutilsVersion);
  writeDigest(writer, value.gateBuildArgumentVectorDigest);
  writer.uint(value.seccompPolicyByteLength);
  writeDigest(writer, value.seccompPolicyDigest);
  writer.uint(value.targetLandlockPolicyByteLength);
  writeDigest(writer, value.targetLandlockPolicyDigest);
  writer.uint(value.rootByteLimit);
  writer.uint(value.rootInodeLimit);
  writer.uint(value.workByteLimit);
  writer.uint(value.workInodeLimit);
  writer.uint(value.devByteLimit);
  writer.uint(value.devInodeLimit);
  writer.uint(value.runtimeFileCount);
  for (const row of value.runtimeFiles) writeRuntimeFile(writer, row);
  writeDigest(writer, value.runtimeFileVectorDigest);
  writer.uint(value.elfConsumerCount);
  for (const row of value.elfConsumers) writeElfConsumer(writer, row);
  writeDigest(writer, value.elfConsumerVectorDigest);
  writer.uint(value.elfNeedCount);
  for (const row of value.elfNeeds) writeElfNeed(writer, row);
  writeDigest(writer, value.elfNeedVectorDigest);
  const bytes = canonicalByteSnapshot(writer.finish());
  if (bytes.byteLength > MAX_E1B3_PRIVATE_ROOT_PLATFORM_MANIFEST_BYTES) {
    reject(
      "privateRootPlatformBytes",
      `must be at most ${MAX_E1B3_PRIVATE_ROOT_PLATFORM_MANIFEST_BYTES} bytes`,
    );
  }
  return bytes;
}

function readRuntimeFiles(
  reader: StrictReader,
  count: number,
): readonly PrivateRootRuntimeFileV1[] {
  const rows: PrivateRootRuntimeFileV1[] = [];
  for (let index = 0; index < count; index++) {
    rows.push({
      entryIndex: reader.uint(`privateRootPlatform.runtimeFiles[${index}].entryIndex`),
      guestPath: reader.str(`privateRootPlatform.runtimeFiles[${index}].guestPath`, 4_095),
      purpose: reader.str(
        `privateRootPlatform.runtimeFiles[${index}].purpose`,
      ) as PrivateRootRuntimeFileV1["purpose"],
      normalizedMode: reader.uint(`privateRootPlatform.runtimeFiles[${index}].normalizedMode`) as
        | 292
        | 365,
      fileByteLength: reader.uint(`privateRootPlatform.runtimeFiles[${index}].fileByteLength`),
      rawFileSha256: reader.digest(`privateRootPlatform.runtimeFiles[${index}].rawFileSha256`),
      entryDigest: reader.digest(`privateRootPlatform.runtimeFiles[${index}].entryDigest`),
    });
  }
  return rows;
}

function readElfConsumers(
  reader: StrictReader,
  count: number,
): readonly PrivateRootElfConsumerV1[] {
  const rows: PrivateRootElfConsumerV1[] = [];
  for (let index = 0; index < count; index++) {
    rows.push({
      consumerIndex: reader.uint(`privateRootPlatform.elfConsumers[${index}].consumerIndex`),
      consumerRole: reader.str(
        `privateRootPlatform.elfConsumers[${index}].consumerRole`,
      ) as PrivateRootElfConsumerV1["consumerRole"],
      linkageKind: reader.str(
        `privateRootPlatform.elfConsumers[${index}].linkageKind`,
      ) as PrivateRootElfConsumerV1["linkageKind"],
      executableByteLength: reader.uint(
        `privateRootPlatform.elfConsumers[${index}].executableByteLength`,
      ),
      executableRawSha256: reader.digest(
        `privateRootPlatform.elfConsumers[${index}].executableRawSha256`,
      ),
      consumerDigest: reader.digest(`privateRootPlatform.elfConsumers[${index}].consumerDigest`),
    });
  }
  return rows;
}

function readElfNeeds(reader: StrictReader, count: number): readonly PrivateRootElfNeedV1[] {
  const rows: PrivateRootElfNeedV1[] = [];
  for (let index = 0; index < count; index++) {
    rows.push({
      needIndex: reader.uint(`privateRootPlatform.elfNeeds[${index}].needIndex`),
      consumerKind: reader.str(
        `privateRootPlatform.elfNeeds[${index}].consumerKind`,
      ) as PrivateRootElfNeedV1["consumerKind"],
      consumerIndex: reader.uint(`privateRootPlatform.elfNeeds[${index}].consumerIndex`),
      consumerDigest: reader.digest(`privateRootPlatform.elfNeeds[${index}].consumerDigest`),
      dependencyOrdinal: reader.uint(`privateRootPlatform.elfNeeds[${index}].dependencyOrdinal`),
      dependencyKind: reader.str(
        `privateRootPlatform.elfNeeds[${index}].dependencyKind`,
      ) as PrivateRootElfNeedV1["dependencyKind"],
      neededName: reader.str(`privateRootPlatform.elfNeeds[${index}].neededName`, 512, true),
      runtimeFileIndex: reader.uint(`privateRootPlatform.elfNeeds[${index}].runtimeFileIndex`),
      needDigest: reader.digest(`privateRootPlatform.elfNeeds[${index}].needDigest`),
    });
  }
  return rows;
}

export async function parseE1b3PrivateRootPlatformManifest(
  value: unknown,
): Promise<E1b3PrivateRootPlatformManifestV1> {
  return validatePlatformManifest(capturePlatformManifest(value));
}

export async function encodeE1b3PrivateRootPlatformManifest(
  value: unknown,
): Promise<Uint8Array<ArrayBuffer>> {
  return encodeParsedPlatformManifest(await parseE1b3PrivateRootPlatformManifest(value));
}

export async function decodeE1b3PrivateRootPlatformManifest(
  value: Uint8Array,
): Promise<E1b3PrivateRootPlatformManifestV1> {
  const reader = new StrictReader(
    value,
    MAX_E1B3_PRIVATE_ROOT_PLATFORM_MANIFEST_BYTES,
    "privateRootPlatformBytes",
  );
  const source = boundedBytes(
    value,
    1,
    MAX_E1B3_PRIVATE_ROOT_PLATFORM_MANIFEST_BYTES,
    "privateRootPlatformBytes",
  );
  const prefix = {
    schemaId: reader.str("privateRootPlatform.schemaId"),
    schemaVersion: reader.uint("privateRootPlatform.schemaVersion"),
    targetOperatingSystem: reader.str("privateRootPlatform.targetOperatingSystem"),
    targetArchitecture: reader.str("privateRootPlatform.targetArchitecture"),
    runnerUid: reader.uint("privateRootPlatform.runnerUid"),
    runnerGid: reader.uint("privateRootPlatform.runnerGid"),
    gateAbiSchemaId: reader.str("privateRootPlatform.gateAbiSchemaId"),
    gateSourceByteLength: reader.uint("privateRootPlatform.gateSourceByteLength"),
    gateSourceRawSha256: reader.digest("privateRootPlatform.gateSourceRawSha256"),
    gateExecutableByteLength: reader.uint("privateRootPlatform.gateExecutableByteLength"),
    gateExecutableRawSha256: reader.digest("privateRootPlatform.gateExecutableRawSha256"),
    gateCompilerId: reader.str("privateRootPlatform.gateCompilerId"),
    gateCompilerVersion: reader.str("privateRootPlatform.gateCompilerVersion"),
    gateBinutilsVersion: reader.str("privateRootPlatform.gateBinutilsVersion"),
    gateBuildArgumentVectorDigest: reader.digest(
      "privateRootPlatform.gateBuildArgumentVectorDigest",
    ),
    seccompPolicyByteLength: reader.uint("privateRootPlatform.seccompPolicyByteLength"),
    seccompPolicyDigest: reader.digest("privateRootPlatform.seccompPolicyDigest"),
    targetLandlockPolicyByteLength: reader.uint(
      "privateRootPlatform.targetLandlockPolicyByteLength",
    ),
    targetLandlockPolicyDigest: reader.digest("privateRootPlatform.targetLandlockPolicyDigest"),
    rootByteLimit: reader.uint("privateRootPlatform.rootByteLimit"),
    rootInodeLimit: reader.uint("privateRootPlatform.rootInodeLimit"),
    workByteLimit: reader.uint("privateRootPlatform.workByteLimit"),
    workInodeLimit: reader.uint("privateRootPlatform.workInodeLimit"),
    devByteLimit: reader.uint("privateRootPlatform.devByteLimit"),
    devInodeLimit: reader.uint("privateRootPlatform.devInodeLimit"),
  };
  const runtimeFileCount = reader.count("privateRootPlatform.runtimeFileCount", 256, 88);
  const runtimeFiles = readRuntimeFiles(reader, runtimeFileCount);
  const runtimeFileVectorDigestValue = reader.digest("privateRootPlatform.runtimeFileVectorDigest");
  const elfConsumerCount = reader.count("privateRootPlatform.elfConsumerCount", 3, 88);
  const elfConsumers = readElfConsumers(reader, elfConsumerCount);
  const elfConsumerVectorDigestValue = reader.digest("privateRootPlatform.elfConsumerVectorDigest");
  const elfNeedCount = reader.count("privateRootPlatform.elfNeedCount", 4_096, 120);
  const elfNeeds = readElfNeeds(reader, elfNeedCount);
  const elfNeedVectorDigestValue = reader.digest("privateRootPlatform.elfNeedVectorDigest");
  reader.finish();
  const parsed = await parseE1b3PrivateRootPlatformManifest({
    ...prefix,
    runtimeFileCount,
    runtimeFiles,
    runtimeFileVectorDigest: runtimeFileVectorDigestValue,
    elfConsumerCount,
    elfConsumers,
    elfConsumerVectorDigest: elfConsumerVectorDigestValue,
    elfNeedCount,
    elfNeeds,
    elfNeedVectorDigest: elfNeedVectorDigestValue,
  });
  if (!timingSafeEqual(encodeParsedPlatformManifest(parsed), source)) {
    reject("privateRootPlatformBytes", "must use the exact canonical encoding");
  }
  return parsed;
}

function writeSeccompPolicy(value: E1b3SeccompPolicyV1): Uint8Array<ArrayBuffer> {
  const writer = new CanonicalWriter();
  writer.str(value.schemaId);
  writer.uint(value.schemaVersion);
  writer.str(value.targetArchitecture);
  writer.uint(value.auditArchitecture);
  writer.uint(value.x32SyscallBit);
  writer.str(value.defaultAction);
  writer.uint(value.ruleCount);
  for (const rule of value.rules) {
    writer.uint(rule.ruleIndex);
    writer.str(rule.syscallName);
    writer.uint(rule.syscallNumber);
    writer.str(rule.action);
    writer.uint(rule.errnoNumber);
    writer.uint(rule.predicateCount);
    for (const predicate of rule.predicates) {
      writer.uint(predicate.predicateIndex);
      writer.uint(predicate.argumentIndex);
      writer.str(predicate.operator);
      writer.uint(predicate.mask);
      writer.uint(predicate.value);
      writeDigest(writer, predicate.predicateDigest);
    }
    writeDigest(writer, rule.ruleDigest);
  }
  writeDigest(writer, value.ruleVectorDigest);
  return canonicalByteSnapshot(writer.finish());
}

export async function parseE1b3SeccompPolicy(value: unknown): Promise<E1b3SeccompPolicyV1> {
  return validateSeccompPolicy(captureSeccompPolicy(value));
}

export async function encodeE1b3SeccompPolicy(value: unknown): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = writeSeccompPolicy(await parseE1b3SeccompPolicy(value));
  if (bytes.byteLength > MAX_E1B3_SECCOMP_POLICY_BYTES)
    reject("seccompPolicyBytes", "is oversized");
  return bytes;
}

export async function decodeE1b3SeccompPolicy(value: Uint8Array): Promise<E1b3SeccompPolicyV1> {
  const source = boundedBytes(value, 1, MAX_E1B3_SECCOMP_POLICY_BYTES, "seccompPolicyBytes");
  const reader = new StrictReader(source, MAX_E1B3_SECCOMP_POLICY_BYTES, "seccompPolicyBytes");
  const prefix = {
    schemaId: reader.str("seccompPolicy.schemaId"),
    schemaVersion: reader.uint("seccompPolicy.schemaVersion"),
    targetArchitecture: reader.str("seccompPolicy.targetArchitecture"),
    auditArchitecture: reader.uint("seccompPolicy.auditArchitecture"),
    x32SyscallBit: reader.uint("seccompPolicy.x32SyscallBit"),
    defaultAction: reader.str("seccompPolicy.defaultAction"),
  };
  const ruleCount = reader.count("seccompPolicy.ruleCount", 52, 76);
  const rules: E1b3SeccompRuleV1[] = [];
  for (let ruleIndex = 0; ruleIndex < ruleCount; ruleIndex++) {
    const rulePrefix = {
      ruleIndex: reader.uint(`seccompPolicy.rules[${ruleIndex}].ruleIndex`),
      syscallName: reader.str(`seccompPolicy.rules[${ruleIndex}].syscallName`, 128),
      syscallNumber: reader.uint(`seccompPolicy.rules[${ruleIndex}].syscallNumber`),
      action: reader.str(`seccompPolicy.rules[${ruleIndex}].action`),
      errnoNumber: reader.uint(`seccompPolicy.rules[${ruleIndex}].errnoNumber`),
    };
    const predicateCount = reader.count(`seccompPolicy.rules[${ruleIndex}].predicateCount`, 8, 100);
    const predicates: E1b3SeccompPredicateV1[] = [];
    for (let predicateIndex = 0; predicateIndex < predicateCount; predicateIndex++) {
      predicates.push({
        predicateIndex: reader.uint(
          `seccompPolicy.rules[${ruleIndex}].predicates[${predicateIndex}].predicateIndex`,
        ),
        argumentIndex: reader.uint(
          `seccompPolicy.rules[${ruleIndex}].predicates[${predicateIndex}].argumentIndex`,
        ),
        operator: reader.str(
          `seccompPolicy.rules[${ruleIndex}].predicates[${predicateIndex}].operator`,
        ) as E1b3SeccompPredicateV1["operator"],
        mask: reader.uint(`seccompPolicy.rules[${ruleIndex}].predicates[${predicateIndex}].mask`),
        value: reader.uint(`seccompPolicy.rules[${ruleIndex}].predicates[${predicateIndex}].value`),
        predicateDigest: reader.digest(
          `seccompPolicy.rules[${ruleIndex}].predicates[${predicateIndex}].predicateDigest`,
        ),
      });
    }
    rules.push({
      ...rulePrefix,
      action: rulePrefix.action as E1b3SeccompRuleV1["action"],
      predicateCount,
      predicates,
      ruleDigest: reader.digest(`seccompPolicy.rules[${ruleIndex}].ruleDigest`),
    });
  }
  const ruleVectorDigest = reader.digest("seccompPolicy.ruleVectorDigest");
  reader.finish();
  const parsed = await parseE1b3SeccompPolicy({ ...prefix, ruleCount, rules, ruleVectorDigest });
  if (!timingSafeEqual(writeSeccompPolicy(parsed), source))
    reject("seccompPolicyBytes", "must use the exact canonical encoding");
  return parsed;
}

function writeLandlockPolicy(value: E1b3TargetLandlockPolicyV1): Uint8Array<ArrayBuffer> {
  const writer = new CanonicalWriter();
  writer.str(value.schemaId);
  writer.uint(value.schemaVersion);
  writer.uint(value.minimumAbi);
  writer.uint(value.handledAccessFs);
  writer.uint(value.roleCount);
  for (const role of value.roles) {
    writer.uint(role.roleIndex);
    writer.str(role.role);
    writer.uint(role.ruleCount);
    for (const rule of role.rules) {
      writer.uint(rule.ruleIndex);
      writer.str(rule.resourceSelector);
      writer.uint(rule.allowedAccessFs);
      writeDigest(writer, rule.ruleDigest);
    }
    writeDigest(writer, role.roleDigest);
  }
  writeDigest(writer, value.roleVectorDigest);
  return canonicalByteSnapshot(writer.finish());
}

export async function parseE1b3TargetLandlockPolicy(
  value: unknown,
): Promise<E1b3TargetLandlockPolicyV1> {
  return validateLandlockPolicy(captureLandlockPolicy(value));
}

export async function encodeE1b3TargetLandlockPolicy(
  value: unknown,
): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = writeLandlockPolicy(await parseE1b3TargetLandlockPolicy(value));
  if (bytes.byteLength > MAX_E1B3_TARGET_LANDLOCK_POLICY_BYTES)
    reject("landlockPolicyBytes", "is oversized");
  return bytes;
}

export async function decodeE1b3TargetLandlockPolicy(
  value: Uint8Array,
): Promise<E1b3TargetLandlockPolicyV1> {
  const source = boundedBytes(
    value,
    1,
    MAX_E1B3_TARGET_LANDLOCK_POLICY_BYTES,
    "landlockPolicyBytes",
  );
  const reader = new StrictReader(
    source,
    MAX_E1B3_TARGET_LANDLOCK_POLICY_BYTES,
    "landlockPolicyBytes",
  );
  const prefix = {
    schemaId: reader.str("landlockPolicy.schemaId"),
    schemaVersion: reader.uint("landlockPolicy.schemaVersion"),
    minimumAbi: reader.uint("landlockPolicy.minimumAbi"),
    handledAccessFs: reader.uint("landlockPolicy.handledAccessFs"),
  };
  const roleCount = reader.count("landlockPolicy.roleCount", 5, 64);
  const roles: E1b3TargetLandlockRoleV1[] = [];
  for (let roleIndex = 0; roleIndex < roleCount; roleIndex++) {
    const rolePrefix = {
      roleIndex: reader.uint(`landlockPolicy.roles[${roleIndex}].roleIndex`),
      role: reader.str(
        `landlockPolicy.roles[${roleIndex}].role`,
      ) as E1b3TargetLandlockRoleV1["role"],
    };
    const ruleCount = reader.count(`landlockPolicy.roles[${roleIndex}].ruleCount`, 8, 72);
    const rules: E1b3TargetLandlockRuleV1[] = [];
    for (let ruleIndex = 0; ruleIndex < ruleCount; ruleIndex++) {
      rules.push({
        ruleIndex: reader.uint(`landlockPolicy.roles[${roleIndex}].rules[${ruleIndex}].ruleIndex`),
        resourceSelector: reader.str(
          `landlockPolicy.roles[${roleIndex}].rules[${ruleIndex}].resourceSelector`,
        ) as E1b3TargetLandlockRuleV1["resourceSelector"],
        allowedAccessFs: reader.uint(
          `landlockPolicy.roles[${roleIndex}].rules[${ruleIndex}].allowedAccessFs`,
        ),
        ruleDigest: reader.digest(
          `landlockPolicy.roles[${roleIndex}].rules[${ruleIndex}].ruleDigest`,
        ),
      });
    }
    roles.push({
      ...rolePrefix,
      ruleCount,
      rules,
      roleDigest: reader.digest(`landlockPolicy.roles[${roleIndex}].roleDigest`),
    });
  }
  const roleVectorDigest = reader.digest("landlockPolicy.roleVectorDigest");
  reader.finish();
  const parsed = await parseE1b3TargetLandlockPolicy({
    ...prefix,
    roleCount,
    roles,
    roleVectorDigest,
  });
  if (!timingSafeEqual(writeLandlockPolicy(parsed), source))
    reject("landlockPolicyBytes", "must use the exact canonical encoding");
  return parsed;
}

export interface GeneratedOpenApiOperationV1 {
  readonly operationIndex: number;
  readonly nativeMethod: "GET" | "PUT" | "POST" | "DELETE" | "PATCH" | "OPTIONS" | "HEAD" | "TRACE";
  readonly canonicalPathTemplate: string;
  readonly operationId: string | null;
  readonly rawOperationByteOffset: number;
  readonly rawOperationByteLength: number;
  readonly rawOperationSha256: A1Digest;
  readonly operationDigest: A1Digest;
}

export interface NativeGeneratedOpenApiSurfaceV1 {
  readonly schemaId: typeof NATIVE_GENERATED_OPENAPI_SURFACE_SCHEMA_ID;
  readonly schemaVersion: 1;
  readonly descriptor: typeof E1B3_DESCRIPTOR;
  readonly engineVersion: typeof E1B3_ENGINE_VERSION;
  readonly targetOperatingSystem: typeof E1B3_TARGET_OPERATING_SYSTEM;
  readonly targetArchitecture: typeof E1B3_TARGET_ARCHITECTURE;
  readonly privateRootPlatformManifestByteLength: number;
  readonly privateRootPlatformManifestDigest: A1Digest;
  readonly nativeExecutableManifestArtifactDigest: A1Digest;
  readonly nativeExecutableRawSha256: A1Digest;
  readonly captureSchemaId: "remote-claw/opencode-openapi-doc-capture/v1";
  readonly captureRoute: "/doc";
  readonly mediaType: "application/json";
  readonly openApiVersion: string;
  readonly documentByteLength: number;
  readonly documentRawSha256: A1Digest;
  readonly documentBytes: Uint8Array<ArrayBuffer>;
  readonly operationCount: number;
  readonly operations: readonly GeneratedOpenApiOperationV1[];
  readonly operationVectorDigest: A1Digest;
}

const GENERATED_OPERATION_KEYS = [
  "operationIndex",
  "nativeMethod",
  "canonicalPathTemplate",
  "operationId",
  "rawOperationByteOffset",
  "rawOperationByteLength",
  "rawOperationSha256",
  "operationDigest",
] as const;
const GENERATED_SURFACE_KEYS = [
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
const DESCRIPTOR_KEYS = ["product", "access"] as const;
const OPENAPI_METHOD_KEYS = Object.freeze([
  ["get", "GET"],
  ["put", "PUT"],
  ["post", "POST"],
  ["delete", "DELETE"],
  ["patch", "PATCH"],
  ["options", "OPTIONS"],
  ["head", "HEAD"],
  ["trace", "TRACE"],
] as const);

type RawJsonValue =
  | Readonly<{
      kind: "object";
      start: number;
      end: number;
      members: ReadonlyMap<string, RawJsonValue>;
    }>
  | Readonly<{ kind: "array"; start: number; end: number; items: readonly RawJsonValue[] }>
  | Readonly<{ kind: "string"; start: number; end: number; value: string }>
  | Readonly<{ kind: "number" | "boolean" | "null"; start: number; end: number }>;

class StrictRawJsonParser {
  readonly #bytes: Uint8Array<ArrayBuffer>;
  #offset = 0;
  #valueCount = 0;
  #aggregateMembers = 0;

  constructor(bytes: Uint8Array<ArrayBuffer>) {
    this.#bytes = bytes;
    if (bytes.byteLength >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
      reject("generatedSurface.documentBytes", "must be BOM-free");
    }
    try {
      DECODER.decode(bytes);
    } catch {
      reject("generatedSurface.documentBytes", "must contain fatal UTF-8");
    }
  }

  #skipWhitespace(): void {
    while (this.#offset < this.#bytes.byteLength) {
      const byte = this.#bytes[this.#offset];
      if (byte !== 0x20 && byte !== 0x09 && byte !== 0x0a && byte !== 0x0d) break;
      this.#offset++;
    }
  }

  #take(expected: number, field: string): void {
    if (this.#bytes[this.#offset] !== expected) reject(field, "contains malformed JSON");
    this.#offset++;
  }

  #string(
    field: string,
    maximumUtf8Bytes: number,
  ): Readonly<{ value: string; start: number; end: number }> {
    const start = this.#offset;
    this.#take(0x22, field);
    let escaped = false;
    while (this.#offset < this.#bytes.byteLength) {
      const byte = this.#bytes[this.#offset];
      if (byte === undefined || byte < 0x20)
        reject(field, "contains a control byte in a JSON string");
      this.#offset++;
      if (escaped) {
        if (byte === 0x75) {
          for (let count = 0; count < 4; count++) {
            const hex = this.#bytes[this.#offset];
            if (
              hex === undefined ||
              !(
                (hex >= 0x30 && hex <= 0x39) ||
                (hex >= 0x41 && hex <= 0x46) ||
                (hex >= 0x61 && hex <= 0x66)
              )
            ) {
              reject(field, "contains an invalid JSON Unicode escape");
            }
            this.#offset++;
          }
        } else if (![0x22, 0x5c, 0x2f, 0x62, 0x66, 0x6e, 0x72, 0x74].includes(byte)) {
          reject(field, "contains an invalid JSON escape");
        }
        escaped = false;
      } else if (byte === 0x5c) {
        escaped = true;
      } else if (byte === 0x22) {
        const end = this.#offset;
        let token: string;
        let value: unknown;
        try {
          token = DECODER.decode(this.#bytes.subarray(start, end));
          value = JSON.parse(token) as unknown;
        } catch {
          reject(field, "contains a malformed JSON string");
        }
        if (typeof value !== "string") reject(field, "must decode as a JSON string");
        return frozen({ value: scalarString(value, field, maximumUtf8Bytes, true), start, end });
      }
    }
    reject(field, "contains an unterminated JSON string");
  }

  #primitive(field: string): RawJsonValue {
    const start = this.#offset;
    while (this.#offset < this.#bytes.byteLength) {
      const byte = this.#bytes[this.#offset];
      if (byte === undefined || [0x20, 0x09, 0x0a, 0x0d, 0x2c, 0x5d, 0x7d].includes(byte)) break;
      if (byte > 0x7f) reject(field, "contains a malformed JSON primitive");
      this.#offset++;
    }
    if (this.#offset === start) reject(field, "contains a malformed JSON primitive");
    const token = DECODER.decode(this.#bytes.subarray(start, this.#offset));
    if (token === "true" || token === "false")
      return frozen({ kind: "boolean", start, end: this.#offset });
    if (token === "null") return frozen({ kind: "null", start, end: this.#offset });
    if (!/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?$/.test(token)) {
      reject(field, "contains a malformed JSON number");
    }
    return frozen({ kind: "number", start, end: this.#offset });
  }

  #value(depth: number, field: string): RawJsonValue {
    if (depth > 64) reject(field, "must have nesting depth at most 64");
    this.#valueCount++;
    if (this.#valueCount > 131_072) reject(field, "must contain at most 131072 JSON values");
    this.#skipWhitespace();
    const start = this.#offset;
    const byte = this.#bytes[this.#offset];
    if (byte === 0x22) {
      const parsed = this.#string(field, 262_144);
      return frozen({ kind: "string", start, end: parsed.end, value: parsed.value });
    }
    if (byte === 0x7b) {
      this.#offset++;
      this.#skipWhitespace();
      const members = new Map<string, RawJsonValue>();
      if (this.#bytes[this.#offset] === 0x7d) {
        this.#offset++;
        return frozen({ kind: "object", start, end: this.#offset, members });
      }
      while (true) {
        const key = this.#string(`${field}.key`, 1_024).value;
        if (members.has(key))
          reject(field, `must not contain duplicate decoded key ${JSON.stringify(key)}`);
        this.#skipWhitespace();
        this.#take(0x3a, field);
        const selected = this.#value(depth + 1, `${field}.${key}`);
        members.set(key, selected);
        this.#aggregateMembers++;
        if (this.#aggregateMembers > 262_144)
          reject(field, "must contain at most 262144 members and elements");
        this.#skipWhitespace();
        const delimiter = this.#bytes[this.#offset];
        if (delimiter === 0x7d) {
          this.#offset++;
          return frozen({ kind: "object", start, end: this.#offset, members });
        }
        this.#take(0x2c, field);
        this.#skipWhitespace();
      }
    }
    if (byte === 0x5b) {
      this.#offset++;
      this.#skipWhitespace();
      const items: RawJsonValue[] = [];
      if (this.#bytes[this.#offset] === 0x5d) {
        this.#offset++;
        return frozen({ kind: "array", start, end: this.#offset, items: Object.freeze(items) });
      }
      while (true) {
        items.push(this.#value(depth + 1, `${field}[${items.length}]`));
        this.#aggregateMembers++;
        if (this.#aggregateMembers > 262_144)
          reject(field, "must contain at most 262144 members and elements");
        this.#skipWhitespace();
        const delimiter = this.#bytes[this.#offset];
        if (delimiter === 0x5d) {
          this.#offset++;
          return frozen({ kind: "array", start, end: this.#offset, items: Object.freeze(items) });
        }
        this.#take(0x2c, field);
        this.#skipWhitespace();
      }
    }
    return this.#primitive(field);
  }

  parse(): RawJsonValue {
    const result = this.#value(1, "generatedSurface.document");
    this.#skipWhitespace();
    if (this.#offset !== this.#bytes.byteLength)
      reject("generatedSurface.documentBytes", "must not contain trailing JSON bytes");
    return result;
  }
}

function captureGeneratedOperations(
  value: unknown,
  count: number,
): readonly GeneratedOpenApiOperationV1[] {
  const rows = snapshotExactArray(value, count, "generatedSurface.operations");
  return Object.freeze(
    rows.map((candidate, index) => {
      const field = `generatedSurface.operations[${index}]`;
      const row = parseExactRecord(candidate, GENERATED_OPERATION_KEYS, field);
      const operationIndex = parseNonNegativeSafeInteger(
        row.operationIndex,
        `${field}.operationIndex`,
      );
      if (operationIndex !== index) reject(`${field}.operationIndex`, `must equal ${index}`);
      return frozen({
        operationIndex,
        nativeMethod: parseEnum(
          row.nativeMethod,
          OPENAPI_METHOD_KEYS.map((entry) => entry[1]),
          `${field}.nativeMethod`,
        ),
        canonicalPathTemplate: scalarString(
          row.canonicalPathTemplate,
          `${field}.canonicalPathTemplate`,
          4_095,
        ),
        operationId:
          row.operationId === null
            ? null
            : scalarString(row.operationId, `${field}.operationId`, 262_144, true),
        rawOperationByteOffset: parseNonNegativeSafeInteger(
          row.rawOperationByteOffset,
          `${field}.rawOperationByteOffset`,
        ),
        rawOperationByteLength: parsePositiveSafeInteger(
          row.rawOperationByteLength,
          `${field}.rawOperationByteLength`,
        ),
        rawOperationSha256: digest(row.rawOperationSha256, `${field}.rawOperationSha256`),
        operationDigest: digest(row.operationDigest, `${field}.operationDigest`),
      });
    }),
  );
}

function captureGeneratedSurface(value: unknown): NativeGeneratedOpenApiSurfaceV1 {
  const row = parseExactRecord(value, GENERATED_SURFACE_KEYS, "generatedSurface");
  const descriptor = parseExactRecord(
    row.descriptor,
    DESCRIPTOR_KEYS,
    "generatedSurface.descriptor",
  );
  const documentByteLength = parseBoundedPositive(
    row.documentByteLength,
    1_048_576,
    "generatedSurface.documentByteLength",
  );
  const documentBytes = boundedBytes(
    row.documentBytes,
    1,
    1_048_576,
    "generatedSurface.documentBytes",
  );
  if (documentBytes.byteLength !== documentByteLength) {
    reject("generatedSurface.documentByteLength", "must equal documentBytes length");
  }
  const operationCount = parseBoundedPositive(
    row.operationCount,
    4_096,
    "generatedSurface.operationCount",
  );
  const operations = captureGeneratedOperations(row.operations, operationCount);
  return frozen({
    schemaId: parseLiteral(
      row.schemaId,
      NATIVE_GENERATED_OPENAPI_SURFACE_SCHEMA_ID,
      "generatedSurface.schemaId",
    ),
    schemaVersion: parseLiteral(row.schemaVersion, 1, "generatedSurface.schemaVersion"),
    descriptor: frozen({
      product: parseLiteral(descriptor.product, "opencode", "generatedSurface.descriptor.product"),
      access: parseLiteral(descriptor.access, "server", "generatedSurface.descriptor.access"),
    }),
    engineVersion: parseLiteral(
      row.engineVersion,
      E1B3_ENGINE_VERSION,
      "generatedSurface.engineVersion",
    ),
    targetOperatingSystem: parseLiteral(
      row.targetOperatingSystem,
      "linux",
      "generatedSurface.targetOperatingSystem",
    ),
    targetArchitecture: parseLiteral(
      row.targetArchitecture,
      "arm64",
      "generatedSurface.targetArchitecture",
    ),
    privateRootPlatformManifestByteLength: parseBoundedPositive(
      row.privateRootPlatformManifestByteLength,
      MAX_E1B3_PRIVATE_ROOT_PLATFORM_MANIFEST_BYTES,
      "generatedSurface.privateRootPlatformManifestByteLength",
    ),
    privateRootPlatformManifestDigest: digest(
      row.privateRootPlatformManifestDigest,
      "generatedSurface.privateRootPlatformManifestDigest",
    ),
    nativeExecutableManifestArtifactDigest: digest(
      row.nativeExecutableManifestArtifactDigest,
      "generatedSurface.nativeExecutableManifestArtifactDigest",
    ),
    nativeExecutableRawSha256: digest(
      row.nativeExecutableRawSha256,
      "generatedSurface.nativeExecutableRawSha256",
    ),
    captureSchemaId: parseLiteral(
      row.captureSchemaId,
      "remote-claw/opencode-openapi-doc-capture/v1",
      "generatedSurface.captureSchemaId",
    ),
    captureRoute: parseLiteral(row.captureRoute, "/doc", "generatedSurface.captureRoute"),
    mediaType: parseLiteral(row.mediaType, "application/json", "generatedSurface.mediaType"),
    openApiVersion: scalarString(row.openApiVersion, "generatedSurface.openApiVersion", 256),
    documentByteLength,
    documentRawSha256: digest(row.documentRawSha256, "generatedSurface.documentRawSha256"),
    documentBytes,
    operationCount,
    operations,
    operationVectorDigest: digest(
      row.operationVectorDigest,
      "generatedSurface.operationVectorDigest",
    ),
  });
}

async function generatedOperationDigest(row: GeneratedOpenApiOperationV1): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writer.str(OPENAPI_OPERATION_DIGEST_DOMAIN);
  writer.uint(row.operationIndex);
  writer.str(row.nativeMethod);
  writer.str(row.canonicalPathTemplate);
  writer.optionalStr(row.operationId);
  writer.uint(row.rawOperationByteOffset);
  writer.uint(row.rawOperationByteLength);
  writeDigest(writer, row.rawOperationSha256);
  return rawDigest(writer.finish());
}

async function generatedOperationVectorDigest(
  rows: readonly GeneratedOpenApiOperationV1[],
): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writer.str(OPENAPI_OPERATION_VECTOR_DIGEST_DOMAIN);
  writer.uint(rows.length);
  for (const row of rows) writeDigest(writer, row.operationDigest);
  return rawDigest(writer.finish());
}

async function extractedGeneratedOperations(
  bytes: Uint8Array<ArrayBuffer>,
): Promise<
  Readonly<{ openApiVersion: string; operations: readonly GeneratedOpenApiOperationV1[] }>
> {
  const root = new StrictRawJsonParser(bytes).parse();
  if (root.kind !== "object") reject("generatedSurface.document", "must be one top-level object");
  const openapi = root.members.get("openapi");
  if (openapi?.kind !== "string") reject("generatedSurface.document.openapi", "must be a string");
  const paths = root.members.get("paths");
  if (paths?.kind !== "object") reject("generatedSurface.document.paths", "must be an object");
  const candidates: Array<{
    path: string;
    methodIndex: number;
    method: GeneratedOpenApiOperationV1["nativeMethod"];
    operationId: string | null;
    start: number;
    end: number;
  }> = [];
  for (const [path, pathValue] of paths.members) {
    scalarString(path, "generatedSurface.document.paths.key", 4_095);
    if (pathValue.kind !== "object")
      reject(`generatedSurface.document.paths.${path}`, "must be an object");
    for (let methodIndex = 0; methodIndex < OPENAPI_METHOD_KEYS.length; methodIndex++) {
      const tuple = OPENAPI_METHOD_KEYS[methodIndex];
      if (tuple === undefined) continue;
      const operation = pathValue.members.get(tuple[0]);
      if (operation === undefined) continue;
      if (operation.kind !== "object")
        reject(`generatedSurface.document.paths.${path}.${tuple[0]}`, "must be an object");
      const operationIdValue = operation.members.get("operationId");
      let operationId: string | null = null;
      if (operationIdValue !== undefined) {
        if (operationIdValue.kind !== "string") {
          reject(
            `generatedSurface.document.paths.${path}.${tuple[0]}.operationId`,
            "must be a string when present",
          );
        }
        operationId = operationIdValue.value;
      }
      candidates.push({
        path,
        methodIndex,
        method: tuple[1],
        operationId,
        start: operation.start,
        end: operation.end,
      });
      if (candidates.length > 4_096)
        reject("generatedSurface.operations", "must contain at most 4096 operations");
    }
  }
  if (candidates.length === 0)
    reject("generatedSurface.operations", "must contain at least one operation");
  candidates.sort(
    (left, right) => bytewiseCompare(left.path, right.path) || left.methodIndex - right.methodIndex,
  );
  const operations: GeneratedOpenApiOperationV1[] = [];
  for (let operationIndex = 0; operationIndex < candidates.length; operationIndex++) {
    const candidate = candidates[operationIndex];
    if (candidate === undefined) continue;
    const span = bytes.slice(candidate.start, candidate.end);
    const preimage = {
      operationIndex,
      nativeMethod: candidate.method,
      canonicalPathTemplate: candidate.path,
      operationId: candidate.operationId,
      rawOperationByteOffset: candidate.start,
      rawOperationByteLength: candidate.end - candidate.start,
      rawOperationSha256: await rawDigest(span),
      operationDigest: parseA1Digest(base64urlEncode(new Uint8Array(32))),
    } satisfies GeneratedOpenApiOperationV1;
    operations.push(
      frozen({ ...preimage, operationDigest: await generatedOperationDigest(preimage) }),
    );
  }
  return frozen({ openApiVersion: openapi.value, operations: Object.freeze(operations) });
}

async function validateGeneratedSurface(
  value: NativeGeneratedOpenApiSurfaceV1,
): Promise<NativeGeneratedOpenApiSurfaceV1> {
  sameDigest(
    value.documentRawSha256,
    await rawDigest(value.documentBytes),
    "generatedSurface.documentRawSha256",
  );
  const extracted = await extractedGeneratedOperations(value.documentBytes);
  sameValue(value.openApiVersion, extracted.openApiVersion, "generatedSurface.openApiVersion");
  sameValue(value.operationCount, extracted.operations.length, "generatedSurface.operationCount");
  for (let index = 0; index < value.operations.length; index++) {
    const actual = value.operations[index];
    const expected = extracted.operations[index];
    if (actual === undefined || expected === undefined)
      reject("generatedSurface.operations", "is incomplete");
    for (const key of [
      "nativeMethod",
      "canonicalPathTemplate",
      "operationId",
      "rawOperationByteOffset",
      "rawOperationByteLength",
      "rawOperationSha256",
    ] as const)
      sameValue(actual[key], expected[key], `generatedSurface.operations[${index}].${key}`);
    sameDigest(
      actual.operationDigest,
      await generatedOperationDigest(actual),
      `generatedSurface.operations[${index}].operationDigest`,
    );
  }
  sameDigest(
    value.operationVectorDigest,
    await generatedOperationVectorDigest(value.operations),
    "generatedSurface.operationVectorDigest",
  );
  return value;
}

function writeGeneratedOperation(writer: CanonicalWriter, row: GeneratedOpenApiOperationV1): void {
  writer.uint(row.operationIndex);
  writer.str(row.nativeMethod);
  writer.str(row.canonicalPathTemplate);
  writer.optionalStr(row.operationId);
  writer.uint(row.rawOperationByteOffset);
  writer.uint(row.rawOperationByteLength);
  writeDigest(writer, row.rawOperationSha256);
  writeDigest(writer, row.operationDigest);
}

function encodeParsedGeneratedSurface(
  value: NativeGeneratedOpenApiSurfaceV1,
): Uint8Array<ArrayBuffer> {
  const writer = new CanonicalWriter();
  writer.str(value.schemaId);
  writer.uint(value.schemaVersion);
  writer.str(value.descriptor.product);
  writer.str(value.descriptor.access);
  writer.str(value.engineVersion);
  writer.str(value.targetOperatingSystem);
  writer.str(value.targetArchitecture);
  writer.uint(value.privateRootPlatformManifestByteLength);
  writeDigest(writer, value.privateRootPlatformManifestDigest);
  writeDigest(writer, value.nativeExecutableManifestArtifactDigest);
  writeDigest(writer, value.nativeExecutableRawSha256);
  writer.str(value.captureSchemaId);
  writer.str(value.captureRoute);
  writer.str(value.mediaType);
  writer.str(value.openApiVersion);
  writer.uint(value.documentByteLength);
  writeDigest(writer, value.documentRawSha256);
  writer.bytes(value.documentBytes);
  writer.uint(value.operationCount);
  for (const row of value.operations) writeGeneratedOperation(writer, row);
  writeDigest(writer, value.operationVectorDigest);
  const bytes = canonicalByteSnapshot(writer.finish());
  if (bytes.byteLength > MAX_NATIVE_GENERATED_OPENAPI_SURFACE_BYTES)
    reject("generatedSurfaceBytes", "is oversized");
  return bytes;
}

export async function parseNativeGeneratedOpenApiSurface(
  value: unknown,
): Promise<NativeGeneratedOpenApiSurfaceV1> {
  return validateGeneratedSurface(captureGeneratedSurface(value));
}

export async function encodeNativeGeneratedOpenApiSurface(
  value: unknown,
): Promise<Uint8Array<ArrayBuffer>> {
  return encodeParsedGeneratedSurface(await parseNativeGeneratedOpenApiSurface(value));
}

export async function decodeNativeGeneratedOpenApiSurface(
  value: Uint8Array,
): Promise<NativeGeneratedOpenApiSurfaceV1> {
  const source = boundedBytes(
    value,
    1,
    MAX_NATIVE_GENERATED_OPENAPI_SURFACE_BYTES,
    "generatedSurfaceBytes",
  );
  const reader = new StrictReader(
    source,
    MAX_NATIVE_GENERATED_OPENAPI_SURFACE_BYTES,
    "generatedSurfaceBytes",
  );
  const prefix = {
    schemaId: reader.str("generatedSurface.schemaId"),
    schemaVersion: reader.uint("generatedSurface.schemaVersion"),
    descriptor: {
      product: reader.str("generatedSurface.descriptor.product"),
      access: reader.str("generatedSurface.descriptor.access"),
    },
    engineVersion: reader.str("generatedSurface.engineVersion", 256),
    targetOperatingSystem: reader.str("generatedSurface.targetOperatingSystem"),
    targetArchitecture: reader.str("generatedSurface.targetArchitecture"),
    privateRootPlatformManifestByteLength: reader.uint(
      "generatedSurface.privateRootPlatformManifestByteLength",
    ),
    privateRootPlatformManifestDigest: reader.digest(
      "generatedSurface.privateRootPlatformManifestDigest",
    ),
    nativeExecutableManifestArtifactDigest: reader.digest(
      "generatedSurface.nativeExecutableManifestArtifactDigest",
    ),
    nativeExecutableRawSha256: reader.digest("generatedSurface.nativeExecutableRawSha256"),
    captureSchemaId: reader.str("generatedSurface.captureSchemaId"),
    captureRoute: reader.str("generatedSurface.captureRoute"),
    mediaType: reader.str("generatedSurface.mediaType"),
    openApiVersion: reader.str("generatedSurface.openApiVersion", 256),
    documentByteLength: reader.uint("generatedSurface.documentByteLength"),
    documentRawSha256: reader.digest("generatedSurface.documentRawSha256"),
    documentBytes: reader.bytes("generatedSurface.documentBytes", { min: 1, max: 1_048_576 }),
  };
  const operationCount = reader.count("generatedSurface.operationCount", 4_096, 121);
  const operations: GeneratedOpenApiOperationV1[] = [];
  for (let index = 0; index < operationCount; index++) {
    operations.push({
      operationIndex: reader.uint(`generatedSurface.operations[${index}].operationIndex`),
      nativeMethod: reader.str(
        `generatedSurface.operations[${index}].nativeMethod`,
        32,
      ) as GeneratedOpenApiOperationV1["nativeMethod"],
      canonicalPathTemplate: reader.str(
        `generatedSurface.operations[${index}].canonicalPathTemplate`,
        4_095,
      ),
      operationId: reader.optionalStr(`generatedSurface.operations[${index}].operationId`, 262_144),
      rawOperationByteOffset: reader.uint(
        `generatedSurface.operations[${index}].rawOperationByteOffset`,
      ),
      rawOperationByteLength: reader.uint(
        `generatedSurface.operations[${index}].rawOperationByteLength`,
      ),
      rawOperationSha256: reader.digest(`generatedSurface.operations[${index}].rawOperationSha256`),
      operationDigest: reader.digest(`generatedSurface.operations[${index}].operationDigest`),
    });
  }
  const operationVectorDigest = reader.digest("generatedSurface.operationVectorDigest");
  reader.finish();
  const parsed = await parseNativeGeneratedOpenApiSurface({
    ...prefix,
    operationCount,
    operations,
    operationVectorDigest,
  });
  if (!timingSafeEqual(encodeParsedGeneratedSurface(parsed), source))
    reject("generatedSurfaceBytes", "must use the exact canonical encoding");
  return parsed;
}

export type CompiledRouteSurfaceBindingV1 =
  | Readonly<{ kind: "openapi_operation" }>
  | Readonly<{ kind: "wrapper"; wrapperKind: "http_fallback_deny" | "websocket_upgrade_deny" }>;

export type BuildRouteSurfaceBindingV1 =
  | Readonly<{ kind: "openapi_operation"; operationIndex: number; operationDigest: A1Digest }>
  | Readonly<{ kind: "wrapper"; wrapperKind: "http_fallback_deny" | "websocket_upgrade_deny" }>;

export interface CompiledRouteDeclarationV1 {
  readonly entryIndex: number;
  readonly frontDoorKind: E1b3FrontDoorKind;
  readonly source: "openapi" | "fallback" | "upgrade";
  readonly transport: "http" | "websocket" | "stream";
  readonly nativeMethod: string;
  readonly canonicalPathTemplate: string;
  readonly routeParserSchemaId: string;
  readonly pathNormalizationSchemaId: string;
  readonly queryParserSchemaId: string;
  readonly headerParserSchemaId: string;
  readonly bodyParserSchemaId: string;
  readonly surfaceBinding: CompiledRouteSurfaceBindingV1;
  readonly listenerSymbolId: string;
  readonly authorizationSymbolId: string;
  readonly targetSymbolId: string;
  readonly registrationOrder: number;
  readonly matchPriority: number;
  readonly fallbackOnly: boolean;
}

export interface FrontDoorBuildRouteEntryV1
  extends Omit<CompiledRouteDeclarationV1, "surfaceBinding"> {
  readonly surfaceBinding: BuildRouteSurfaceBindingV1;
  readonly listenerClosureDigest: A1Digest;
  readonly authorizationClosureDigest: A1Digest;
  readonly targetHandlerClosureDigest: A1Digest;
  readonly buildRouteEntryDigest: A1Digest;
}

export type NativeListenerSurfaceDispositionV1 =
  | Readonly<{
      operationIndex: number;
      operationDigest: A1Digest;
      disposition: "exposed";
      entryIndex: number;
    }>
  | Readonly<{
      operationIndex: number;
      operationDigest: A1Digest;
      disposition: "not_front_door_exposed";
      reason: "not_selected_e1c_surface";
    }>;

export interface NativeListenerBuildRouteRegistryV1 {
  readonly schemaId: typeof NATIVE_LISTENER_BUILD_ROUTE_REGISTRY_SCHEMA_ID;
  readonly schemaVersion: 1;
  readonly descriptor: typeof E1B3_DESCRIPTOR;
  readonly engineVersion: typeof E1B3_ENGINE_VERSION;
  readonly targetOperatingSystem: typeof E1B3_TARGET_OPERATING_SYSTEM;
  readonly targetArchitecture: typeof E1B3_TARGET_ARCHITECTURE;
  readonly frontDoorBuildTargetId: typeof E1B3_FRONT_DOOR_BUILD_TARGET_ID;
  readonly surfaceSchemaKind: "openapi";
  readonly generatedSurfaceArtifactDigest: A1Digest;
  readonly routeResolutionSchemaId: typeof E1B3_ROUTE_RESOLUTION_SCHEMA_ID;
  readonly dispositionCount: number;
  readonly surfaceDispositions: readonly NativeListenerSurfaceDispositionV1[];
  readonly dispositionVectorDigest: A1Digest;
  readonly entryCount: 14;
  readonly entries: readonly FrontDoorBuildRouteEntryV1[];
  readonly orderedBuildRouteEntryVectorDigest: A1Digest;
}

const BUILD_ROUTE_ENTRY_KEYS = [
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
const REGISTRY_KEYS = [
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

const PN = "remote-claw/opencode-front-door-path-normalization/v1";
const Q0 = "remote-claw/http-empty-query/v1";
const HD = "remote-claw/opencode-directory-header/v1";
const HJ = "remote-claw/opencode-directory-json-header/v1";
const B0 = "remote-claw/http-empty-body/v1";
const BP = "remote-claw/opencode-prompt-async-request/v1";
const DN = "remote-claw/front-door-deny-without-parsing/v1";
const ROUTE_ALIASES = Object.freeze({
  rp: "remote-claw/opencode-front-door-route/prompt-async/v1",
  rl: "remote-claw/opencode-front-door-route/session-list/v1",
  rg: "remote-claw/opencode-front-door-route/session-get/v1",
  rm: "remote-claw/opencode-front-door-route/session-message-list/v1",
  rs: "remote-claw/opencode-front-door-route/session-status/v1",
  re: "remote-claw/opencode-front-door-route/legacy-event/v1",
} as const);

type ExactRoute = Readonly<{
  role: E1b3FrontDoorKind;
  source: FrontDoorBuildRouteEntryV1["source"];
  transport: FrontDoorBuildRouteEntryV1["transport"];
  method: string;
  path: string;
  wrapper: "http_fallback_deny" | "websocket_upgrade_deny" | null;
  parsers: readonly [string, string, string, string];
  target: string;
  priority: number;
  fallback: boolean;
}>;

const EXACT_ROUTES: readonly ExactRoute[] = Object.freeze([
  {
    role: "tui",
    source: "fallback",
    transport: "http",
    method: "*",
    path: "*",
    wrapper: "http_fallback_deny",
    parsers: [DN, DN, DN, DN],
    target: "target.deny_http.v1",
    priority: 0,
    fallback: true,
  },
  {
    role: "tui",
    source: "upgrade",
    transport: "websocket",
    method: "*",
    path: "*",
    wrapper: "websocket_upgrade_deny",
    parsers: [DN, DN, DN, DN],
    target: "target.deny_upgrade.v1",
    priority: 0,
    fallback: true,
  },
  {
    role: "binding_adapter",
    source: "openapi",
    transport: "http",
    method: "POST",
    path: "/session/{sessionID}/prompt_async",
    wrapper: null,
    parsers: [ROUTE_ALIASES.rp, Q0, HJ, BP],
    target: "target.prompt_async.v1",
    priority: 500,
    fallback: false,
  },
  {
    role: "binding_adapter",
    source: "fallback",
    transport: "http",
    method: "*",
    path: "*",
    wrapper: "http_fallback_deny",
    parsers: [DN, DN, DN, DN],
    target: "target.deny_http.v1",
    priority: 0,
    fallback: true,
  },
  {
    role: "binding_adapter",
    source: "upgrade",
    transport: "websocket",
    method: "*",
    path: "*",
    wrapper: "websocket_upgrade_deny",
    parsers: [DN, DN, DN, DN],
    target: "target.deny_upgrade.v1",
    priority: 0,
    fallback: true,
  },
  {
    role: "server_creation",
    source: "fallback",
    transport: "http",
    method: "*",
    path: "*",
    wrapper: "http_fallback_deny",
    parsers: [DN, DN, DN, DN],
    target: "target.deny_http.v1",
    priority: 0,
    fallback: true,
  },
  {
    role: "server_creation",
    source: "upgrade",
    transport: "websocket",
    method: "*",
    path: "*",
    wrapper: "websocket_upgrade_deny",
    parsers: [DN, DN, DN, DN],
    target: "target.deny_upgrade.v1",
    priority: 0,
    fallback: true,
  },
  {
    role: "observer",
    source: "openapi",
    transport: "http",
    method: "GET",
    path: "/session/status",
    wrapper: null,
    parsers: [ROUTE_ALIASES.rs, Q0, HD, B0],
    target: "target.session_status.v1",
    priority: 500,
    fallback: false,
  },
  {
    role: "observer",
    source: "openapi",
    transport: "http",
    method: "GET",
    path: "/session/{sessionID}/message",
    wrapper: null,
    parsers: [ROUTE_ALIASES.rm, Q0, HD, B0],
    target: "target.session_messages.v1",
    priority: 400,
    fallback: false,
  },
  {
    role: "observer",
    source: "openapi",
    transport: "http",
    method: "GET",
    path: "/session/{sessionID}",
    wrapper: null,
    parsers: [ROUTE_ALIASES.rg, Q0, HD, B0],
    target: "target.session_get.v1",
    priority: 300,
    fallback: false,
  },
  {
    role: "observer",
    source: "openapi",
    transport: "http",
    method: "GET",
    path: "/session",
    wrapper: null,
    parsers: [ROUTE_ALIASES.rl, Q0, HD, B0],
    target: "target.session_list.v1",
    priority: 200,
    fallback: false,
  },
  {
    role: "observer",
    source: "openapi",
    transport: "stream",
    method: "GET",
    path: "/event",
    wrapper: null,
    parsers: [ROUTE_ALIASES.re, Q0, HD, B0],
    target: "target.legacy_event.v1",
    priority: 100,
    fallback: false,
  },
  {
    role: "observer",
    source: "fallback",
    transport: "http",
    method: "*",
    path: "*",
    wrapper: "http_fallback_deny",
    parsers: [DN, DN, DN, DN],
    target: "target.deny_http.v1",
    priority: 0,
    fallback: true,
  },
  {
    role: "observer",
    source: "upgrade",
    transport: "websocket",
    method: "*",
    path: "*",
    wrapper: "websocket_upgrade_deny",
    parsers: [DN, DN, DN, DN],
    target: "target.deny_upgrade.v1",
    priority: 0,
    fallback: true,
  },
]);

function captureBuildSurfaceBinding(value: unknown, field: string): BuildRouteSurfaceBindingV1 {
  if (typeof value !== "object" || value === null) reject(field, "must be an object");
  let kind: unknown;
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, "kind");
    if (descriptor === undefined || !Object.hasOwn(descriptor, "value"))
      reject(field, "must contain own data properties");
    kind = descriptor.value;
  } catch (error) {
    if (error instanceof HostStateContractError) throw error;
    reject(field, "could not be inspected safely");
  }
  if (kind === "wrapper") {
    const row = parseExactRecord(value, ["kind", "wrapperKind"], field);
    return frozen({
      kind: parseLiteral(row.kind, "wrapper", `${field}.kind`),
      wrapperKind: parseEnum(
        row.wrapperKind,
        ["http_fallback_deny", "websocket_upgrade_deny"] as const,
        `${field}.wrapperKind`,
      ),
    });
  }
  const row = parseExactRecord(value, ["kind", "operationIndex", "operationDigest"], field);
  return frozen({
    kind: parseLiteral(row.kind, "openapi_operation", `${field}.kind`),
    operationIndex: parseNonNegativeSafeInteger(row.operationIndex, `${field}.operationIndex`),
    operationDigest: digest(row.operationDigest, `${field}.operationDigest`),
  });
}

function captureDispositions(
  value: unknown,
  count: number,
): readonly NativeListenerSurfaceDispositionV1[] {
  return Object.freeze(
    snapshotExactArray(value, count, "buildRouteRegistry.surfaceDispositions").map(
      (candidate, index) => {
        const field = `buildRouteRegistry.surfaceDispositions[${index}]`;
        if (typeof candidate !== "object" || candidate === null) reject(field, "must be an object");
        const kindDescriptor = Object.getOwnPropertyDescriptor(candidate, "disposition");
        if (kindDescriptor === undefined || !Object.hasOwn(kindDescriptor, "value"))
          reject(field, "must contain own data properties");
        const disposition = kindDescriptor.value;
        const base =
          disposition === "exposed"
            ? parseExactRecord(
                candidate,
                ["operationIndex", "operationDigest", "disposition", "entryIndex"],
                field,
              )
            : parseExactRecord(
                candidate,
                ["operationIndex", "operationDigest", "disposition", "reason"],
                field,
              );
        const operationIndex = parseNonNegativeSafeInteger(
          base.operationIndex,
          `${field}.operationIndex`,
        );
        if (operationIndex !== index) reject(`${field}.operationIndex`, `must equal ${index}`);
        const operationDigest = digest(base.operationDigest, `${field}.operationDigest`);
        if (disposition === "exposed") {
          return frozen({
            operationIndex,
            operationDigest,
            disposition: parseLiteral(base.disposition, "exposed", `${field}.disposition`),
            entryIndex: parseNonNegativeSafeInteger(base.entryIndex, `${field}.entryIndex`),
          });
        }
        return frozen({
          operationIndex,
          operationDigest,
          disposition: parseLiteral(
            base.disposition,
            "not_front_door_exposed",
            `${field}.disposition`,
          ),
          reason: parseLiteral(base.reason, "not_selected_e1c_surface", `${field}.reason`),
        });
      },
    ),
  );
}

function captureBuildRouteEntries(value: unknown): readonly FrontDoorBuildRouteEntryV1[] {
  return Object.freeze(
    snapshotExactArray(value, 14, "buildRouteRegistry.entries").map((candidate, index) => {
      const field = `buildRouteRegistry.entries[${index}]`;
      const row = parseExactRecord(candidate, BUILD_ROUTE_ENTRY_KEYS, field);
      const entryIndex = parseNonNegativeSafeInteger(row.entryIndex, `${field}.entryIndex`);
      if (entryIndex !== index) reject(`${field}.entryIndex`, `must equal ${index}`);
      const registrationOrder = parseNonNegativeSafeInteger(
        row.registrationOrder,
        `${field}.registrationOrder`,
      );
      if (registrationOrder !== index) reject(`${field}.registrationOrder`, `must equal ${index}`);
      return frozen({
        entryIndex,
        frontDoorKind: parseEnum(
          row.frontDoorKind,
          E1B3_FRONT_DOOR_KINDS,
          `${field}.frontDoorKind`,
        ),
        source: parseEnum(
          row.source,
          ["openapi", "fallback", "upgrade"] as const,
          `${field}.source`,
        ),
        transport: parseEnum(
          row.transport,
          ["http", "websocket", "stream"] as const,
          `${field}.transport`,
        ),
        nativeMethod: scalarString(row.nativeMethod, `${field}.nativeMethod`, 32),
        canonicalPathTemplate: scalarString(
          row.canonicalPathTemplate,
          `${field}.canonicalPathTemplate`,
          4_095,
        ),
        routeParserSchemaId: scalarString(
          row.routeParserSchemaId,
          `${field}.routeParserSchemaId`,
          1_024,
        ),
        pathNormalizationSchemaId: scalarString(
          row.pathNormalizationSchemaId,
          `${field}.pathNormalizationSchemaId`,
          1_024,
        ),
        queryParserSchemaId: scalarString(
          row.queryParserSchemaId,
          `${field}.queryParserSchemaId`,
          1_024,
        ),
        headerParserSchemaId: scalarString(
          row.headerParserSchemaId,
          `${field}.headerParserSchemaId`,
          1_024,
        ),
        bodyParserSchemaId: scalarString(
          row.bodyParserSchemaId,
          `${field}.bodyParserSchemaId`,
          1_024,
        ),
        surfaceBinding: captureBuildSurfaceBinding(row.surfaceBinding, `${field}.surfaceBinding`),
        listenerSymbolId: scalarString(row.listenerSymbolId, `${field}.listenerSymbolId`, 512),
        listenerClosureDigest: digest(row.listenerClosureDigest, `${field}.listenerClosureDigest`),
        authorizationSymbolId: scalarString(
          row.authorizationSymbolId,
          `${field}.authorizationSymbolId`,
          512,
        ),
        authorizationClosureDigest: digest(
          row.authorizationClosureDigest,
          `${field}.authorizationClosureDigest`,
        ),
        targetSymbolId: scalarString(row.targetSymbolId, `${field}.targetSymbolId`, 512),
        targetHandlerClosureDigest: digest(
          row.targetHandlerClosureDigest,
          `${field}.targetHandlerClosureDigest`,
        ),
        registrationOrder,
        matchPriority: parseNonNegativeSafeInteger(row.matchPriority, `${field}.matchPriority`),
        fallbackOnly:
          typeof row.fallbackOnly === "boolean"
            ? row.fallbackOnly
            : reject(`${field}.fallbackOnly`, "must be a boolean"),
        buildRouteEntryDigest: digest(row.buildRouteEntryDigest, `${field}.buildRouteEntryDigest`),
      });
    }),
  );
}

function captureBuildRouteRegistry(value: unknown): NativeListenerBuildRouteRegistryV1 {
  const row = parseExactRecord(value, REGISTRY_KEYS, "buildRouteRegistry");
  const descriptor = parseExactRecord(
    row.descriptor,
    DESCRIPTOR_KEYS,
    "buildRouteRegistry.descriptor",
  );
  const dispositionCount = parseBoundedPositive(
    row.dispositionCount,
    4_096,
    "buildRouteRegistry.dispositionCount",
  );
  const surfaceDispositions = captureDispositions(row.surfaceDispositions, dispositionCount);
  const entryCount = parseLiteral(row.entryCount, 14, "buildRouteRegistry.entryCount");
  const entries = captureBuildRouteEntries(row.entries);
  return frozen({
    schemaId: parseLiteral(
      row.schemaId,
      NATIVE_LISTENER_BUILD_ROUTE_REGISTRY_SCHEMA_ID,
      "buildRouteRegistry.schemaId",
    ),
    schemaVersion: parseLiteral(row.schemaVersion, 1, "buildRouteRegistry.schemaVersion"),
    descriptor: frozen({
      product: parseLiteral(
        descriptor.product,
        "opencode",
        "buildRouteRegistry.descriptor.product",
      ),
      access: parseLiteral(descriptor.access, "server", "buildRouteRegistry.descriptor.access"),
    }),
    engineVersion: parseLiteral(
      row.engineVersion,
      E1B3_ENGINE_VERSION,
      "buildRouteRegistry.engineVersion",
    ),
    targetOperatingSystem: parseLiteral(
      row.targetOperatingSystem,
      "linux",
      "buildRouteRegistry.targetOperatingSystem",
    ),
    targetArchitecture: parseLiteral(
      row.targetArchitecture,
      "arm64",
      "buildRouteRegistry.targetArchitecture",
    ),
    frontDoorBuildTargetId: parseLiteral(
      row.frontDoorBuildTargetId,
      E1B3_FRONT_DOOR_BUILD_TARGET_ID,
      "buildRouteRegistry.frontDoorBuildTargetId",
    ),
    surfaceSchemaKind: parseLiteral(
      row.surfaceSchemaKind,
      "openapi",
      "buildRouteRegistry.surfaceSchemaKind",
    ),
    generatedSurfaceArtifactDigest: digest(
      row.generatedSurfaceArtifactDigest,
      "buildRouteRegistry.generatedSurfaceArtifactDigest",
    ),
    routeResolutionSchemaId: parseLiteral(
      row.routeResolutionSchemaId,
      E1B3_ROUTE_RESOLUTION_SCHEMA_ID,
      "buildRouteRegistry.routeResolutionSchemaId",
    ),
    dispositionCount,
    surfaceDispositions,
    dispositionVectorDigest: digest(
      row.dispositionVectorDigest,
      "buildRouteRegistry.dispositionVectorDigest",
    ),
    entryCount,
    entries,
    orderedBuildRouteEntryVectorDigest: digest(
      row.orderedBuildRouteEntryVectorDigest,
      "buildRouteRegistry.orderedBuildRouteEntryVectorDigest",
    ),
  });
}

function writeBuildSurfaceBinding(
  writer: CanonicalWriter,
  value: BuildRouteSurfaceBindingV1,
): void {
  writer.str(value.kind);
  if (value.kind === "wrapper") writer.str(value.wrapperKind);
  else {
    writer.uint(value.operationIndex);
    writeDigest(writer, value.operationDigest);
  }
}

function writeCompiledSurfaceBinding(
  writer: CanonicalWriter,
  value: CompiledRouteSurfaceBindingV1,
): void {
  writer.str(value.kind);
  if (value.kind === "wrapper") writer.str(value.wrapperKind);
}

function writeBuildRouteEntryPreimage(
  writer: CanonicalWriter,
  row: FrontDoorBuildRouteEntryV1,
): void {
  writer.str(BUILD_ROUTE_ENTRY_DIGEST_DOMAIN);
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
  writeBuildSurfaceBinding(writer, row.surfaceBinding);
  writer.str(row.listenerSymbolId);
  writeDigest(writer, row.listenerClosureDigest);
  writer.str(row.authorizationSymbolId);
  writeDigest(writer, row.authorizationClosureDigest);
  writer.str(row.targetSymbolId);
  writeDigest(writer, row.targetHandlerClosureDigest);
  writer.uint(row.registrationOrder);
  writer.uint(row.matchPriority);
  writeBoolean(writer, row.fallbackOnly);
}

async function buildRouteEntryDigest(row: FrontDoorBuildRouteEntryV1): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writeBuildRouteEntryPreimage(writer, row);
  return rawDigest(writer.finish());
}

function writeDisposition(writer: CanonicalWriter, row: NativeListenerSurfaceDispositionV1): void {
  writer.uint(row.operationIndex);
  writeDigest(writer, row.operationDigest);
  writer.str(row.disposition);
  if (row.disposition === "exposed") writer.uint(row.entryIndex);
  else writer.str(row.reason);
}

async function dispositionVectorDigest(
  rows: readonly NativeListenerSurfaceDispositionV1[],
): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writer.str(SURFACE_DISPOSITION_VECTOR_DIGEST_DOMAIN);
  writer.uint(rows.length);
  for (const row of rows) writeDisposition(writer, row);
  return rawDigest(writer.finish());
}

async function buildRouteVectorDigest(
  rows: readonly FrontDoorBuildRouteEntryV1[],
): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writer.str(BUILD_ROUTE_VECTOR_DIGEST_DOMAIN);
  writer.uint(rows.length);
  for (const row of rows) writeDigest(writer, row.buildRouteEntryDigest);
  return rawDigest(writer.finish());
}

function exactSymbol(kind: "listener" | "authorization", role: E1b3FrontDoorKind): string {
  return `${kind}.${role}.v1`;
}

async function validateBuildRouteRegistry(
  value: NativeListenerBuildRouteRegistryV1,
): Promise<NativeListenerBuildRouteRegistryV1> {
  const exposed = new Map<
    number,
    NativeListenerSurfaceDispositionV1 & { disposition: "exposed" }
  >();
  for (const disposition of value.surfaceDispositions) {
    if (disposition.disposition === "exposed") {
      if (exposed.has(disposition.entryIndex))
        reject("buildRouteRegistry.surfaceDispositions", "must expose each entry at most once");
      exposed.set(disposition.entryIndex, disposition);
    }
  }
  if (exposed.size !== 6)
    reject("buildRouteRegistry.surfaceDispositions", "must expose exactly six selected operations");
  for (let index = 0; index < value.entries.length; index++) {
    const row = value.entries[index];
    const exact = EXACT_ROUTES[index];
    if (row === undefined || exact === undefined)
      reject("buildRouteRegistry.entries", "is incomplete");
    const expected = {
      frontDoorKind: exact.role,
      source: exact.source,
      transport: exact.transport,
      nativeMethod: exact.method,
      canonicalPathTemplate: exact.path,
      routeParserSchemaId: exact.parsers[0],
      pathNormalizationSchemaId: PN,
      queryParserSchemaId: exact.parsers[1],
      headerParserSchemaId: exact.parsers[2],
      bodyParserSchemaId: exact.parsers[3],
      listenerSymbolId: exactSymbol("listener", exact.role),
      authorizationSymbolId: exactSymbol("authorization", exact.role),
      targetSymbolId: exact.target,
      matchPriority: exact.priority,
      fallbackOnly: exact.fallback,
    };
    for (const key of Object.keys(expected) as Array<keyof typeof expected>) {
      sameValue(row[key], expected[key], `buildRouteRegistry.entries[${index}].${key}`);
    }
    if (exact.wrapper === null) {
      if (row.surfaceBinding.kind !== "openapi_operation")
        reject(
          `buildRouteRegistry.entries[${index}].surfaceBinding`,
          "must bind an OpenAPI operation",
        );
      const selectedDisposition = exposed.get(index);
      if (
        selectedDisposition === undefined ||
        selectedDisposition.operationIndex !== row.surfaceBinding.operationIndex ||
        selectedDisposition.operationDigest !== row.surfaceBinding.operationDigest
      )
        reject(
          `buildRouteRegistry.entries[${index}].surfaceBinding`,
          "must equal its exposed disposition",
        );
    } else {
      if (
        row.surfaceBinding.kind !== "wrapper" ||
        row.surfaceBinding.wrapperKind !== exact.wrapper
      ) {
        reject(
          `buildRouteRegistry.entries[${index}].surfaceBinding`,
          `must equal wrapper ${exact.wrapper}`,
        );
      }
      if (exposed.has(index))
        reject(
          `buildRouteRegistry.entries[${index}]`,
          "wrapper entries cannot be exposed dispositions",
        );
    }
    sameDigest(
      row.buildRouteEntryDigest,
      await buildRouteEntryDigest(row),
      `buildRouteRegistry.entries[${index}].buildRouteEntryDigest`,
    );
  }
  sameDigest(
    value.dispositionVectorDigest,
    await dispositionVectorDigest(value.surfaceDispositions),
    "buildRouteRegistry.dispositionVectorDigest",
  );
  sameDigest(
    value.orderedBuildRouteEntryVectorDigest,
    await buildRouteVectorDigest(value.entries),
    "buildRouteRegistry.orderedBuildRouteEntryVectorDigest",
  );
  return value;
}

function writeBuildRouteEntry(writer: CanonicalWriter, row: FrontDoorBuildRouteEntryV1): void {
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
  writeBuildSurfaceBinding(writer, row.surfaceBinding);
  writer.str(row.listenerSymbolId);
  writeDigest(writer, row.listenerClosureDigest);
  writer.str(row.authorizationSymbolId);
  writeDigest(writer, row.authorizationClosureDigest);
  writer.str(row.targetSymbolId);
  writeDigest(writer, row.targetHandlerClosureDigest);
  writer.uint(row.registrationOrder);
  writer.uint(row.matchPriority);
  writeBoolean(writer, row.fallbackOnly);
  writeDigest(writer, row.buildRouteEntryDigest);
}

function encodeParsedBuildRouteRegistry(
  value: NativeListenerBuildRouteRegistryV1,
): Uint8Array<ArrayBuffer> {
  const writer = new CanonicalWriter();
  writer.str(value.schemaId);
  writer.uint(value.schemaVersion);
  writer.str(value.descriptor.product);
  writer.str(value.descriptor.access);
  writer.str(value.engineVersion);
  writer.str(value.targetOperatingSystem);
  writer.str(value.targetArchitecture);
  writer.str(value.frontDoorBuildTargetId);
  writer.str(value.surfaceSchemaKind);
  writeDigest(writer, value.generatedSurfaceArtifactDigest);
  writer.str(value.routeResolutionSchemaId);
  writer.uint(value.dispositionCount);
  for (const row of value.surfaceDispositions) writeDisposition(writer, row);
  writeDigest(writer, value.dispositionVectorDigest);
  writer.uint(value.entryCount);
  for (const row of value.entries) writeBuildRouteEntry(writer, row);
  writeDigest(writer, value.orderedBuildRouteEntryVectorDigest);
  const bytes = canonicalByteSnapshot(writer.finish());
  if (bytes.byteLength > MAX_NATIVE_LISTENER_BUILD_ROUTE_REGISTRY_BYTES)
    reject("buildRouteRegistryBytes", "is oversized");
  return bytes;
}

export async function parseNativeListenerBuildRouteRegistry(
  value: unknown,
): Promise<NativeListenerBuildRouteRegistryV1> {
  return validateBuildRouteRegistry(captureBuildRouteRegistry(value));
}

export async function encodeNativeListenerBuildRouteRegistry(
  value: unknown,
): Promise<Uint8Array<ArrayBuffer>> {
  return encodeParsedBuildRouteRegistry(await parseNativeListenerBuildRouteRegistry(value));
}

function readBuildSurfaceBinding(reader: StrictReader, field: string): BuildRouteSurfaceBindingV1 {
  const kind = reader.str(`${field}.kind`);
  if (kind === "wrapper")
    return {
      kind,
      wrapperKind: reader.str(`${field}.wrapperKind`) as
        | "http_fallback_deny"
        | "websocket_upgrade_deny",
    };
  return {
    kind: kind as "openapi_operation",
    operationIndex: reader.uint(`${field}.operationIndex`),
    operationDigest: reader.digest(`${field}.operationDigest`),
  };
}

function readBuildRouteEntry(reader: StrictReader, index: number): FrontDoorBuildRouteEntryV1 {
  const field = `buildRouteRegistry.entries[${index}]`;
  return {
    entryIndex: reader.uint(`${field}.entryIndex`),
    frontDoorKind: reader.str(`${field}.frontDoorKind`) as E1b3FrontDoorKind,
    source: reader.str(`${field}.source`) as FrontDoorBuildRouteEntryV1["source"],
    transport: reader.str(`${field}.transport`) as FrontDoorBuildRouteEntryV1["transport"],
    nativeMethod: reader.str(`${field}.nativeMethod`, 32),
    canonicalPathTemplate: reader.str(`${field}.canonicalPathTemplate`, 4_095),
    routeParserSchemaId: reader.str(`${field}.routeParserSchemaId`),
    pathNormalizationSchemaId: reader.str(`${field}.pathNormalizationSchemaId`),
    queryParserSchemaId: reader.str(`${field}.queryParserSchemaId`),
    headerParserSchemaId: reader.str(`${field}.headerParserSchemaId`),
    bodyParserSchemaId: reader.str(`${field}.bodyParserSchemaId`),
    surfaceBinding: readBuildSurfaceBinding(reader, `${field}.surfaceBinding`),
    listenerSymbolId: reader.str(`${field}.listenerSymbolId`, 512),
    listenerClosureDigest: reader.digest(`${field}.listenerClosureDigest`),
    authorizationSymbolId: reader.str(`${field}.authorizationSymbolId`, 512),
    authorizationClosureDigest: reader.digest(`${field}.authorizationClosureDigest`),
    targetSymbolId: reader.str(`${field}.targetSymbolId`, 512),
    targetHandlerClosureDigest: reader.digest(`${field}.targetHandlerClosureDigest`),
    registrationOrder: reader.uint(`${field}.registrationOrder`),
    matchPriority: reader.uint(`${field}.matchPriority`),
    fallbackOnly: reader.str(`${field}.fallbackOnly`) === "true",
    buildRouteEntryDigest: reader.digest(`${field}.buildRouteEntryDigest`),
  };
}

export async function decodeNativeListenerBuildRouteRegistry(
  value: Uint8Array,
): Promise<NativeListenerBuildRouteRegistryV1> {
  const source = boundedBytes(
    value,
    1,
    MAX_NATIVE_LISTENER_BUILD_ROUTE_REGISTRY_BYTES,
    "buildRouteRegistryBytes",
  );
  const reader = new StrictReader(
    source,
    MAX_NATIVE_LISTENER_BUILD_ROUTE_REGISTRY_BYTES,
    "buildRouteRegistryBytes",
  );
  const prefix = {
    schemaId: reader.str("buildRouteRegistry.schemaId"),
    schemaVersion: reader.uint("buildRouteRegistry.schemaVersion"),
    descriptor: {
      product: reader.str("buildRouteRegistry.descriptor.product"),
      access: reader.str("buildRouteRegistry.descriptor.access"),
    },
    engineVersion: reader.str("buildRouteRegistry.engineVersion", 256),
    targetOperatingSystem: reader.str("buildRouteRegistry.targetOperatingSystem"),
    targetArchitecture: reader.str("buildRouteRegistry.targetArchitecture"),
    frontDoorBuildTargetId: reader.str("buildRouteRegistry.frontDoorBuildTargetId"),
    surfaceSchemaKind: reader.str("buildRouteRegistry.surfaceSchemaKind"),
    generatedSurfaceArtifactDigest: reader.digest(
      "buildRouteRegistry.generatedSurfaceArtifactDigest",
    ),
    routeResolutionSchemaId: reader.str("buildRouteRegistry.routeResolutionSchemaId"),
  };
  const dispositionCount = reader.count("buildRouteRegistry.dispositionCount", 4_096, 81);
  const surfaceDispositions: NativeListenerSurfaceDispositionV1[] = [];
  for (let index = 0; index < dispositionCount; index++) {
    const operationIndex = reader.uint(
      `buildRouteRegistry.surfaceDispositions[${index}].operationIndex`,
    );
    const operationDigest = reader.digest(
      `buildRouteRegistry.surfaceDispositions[${index}].operationDigest`,
    );
    const disposition = reader.str(`buildRouteRegistry.surfaceDispositions[${index}].disposition`);
    if (disposition === "exposed")
      surfaceDispositions.push({
        operationIndex,
        operationDigest,
        disposition,
        entryIndex: reader.uint(`buildRouteRegistry.surfaceDispositions[${index}].entryIndex`),
      });
    else
      surfaceDispositions.push({
        operationIndex,
        operationDigest,
        disposition: disposition as "not_front_door_exposed",
        reason: reader.str(
          `buildRouteRegistry.surfaceDispositions[${index}].reason`,
        ) as "not_selected_e1c_surface",
      });
  }
  const dispositionVectorDigestValue = reader.digest("buildRouteRegistry.dispositionVectorDigest");
  const entryCount = reader.count("buildRouteRegistry.entryCount", 14, 300);
  const entries: FrontDoorBuildRouteEntryV1[] = [];
  for (let index = 0; index < entryCount; index++) entries.push(readBuildRouteEntry(reader, index));
  const orderedBuildRouteEntryVectorDigest = reader.digest(
    "buildRouteRegistry.orderedBuildRouteEntryVectorDigest",
  );
  reader.finish();
  const parsed = await parseNativeListenerBuildRouteRegistry({
    ...prefix,
    dispositionCount,
    surfaceDispositions,
    dispositionVectorDigest: dispositionVectorDigestValue,
    entryCount,
    entries,
    orderedBuildRouteEntryVectorDigest,
  });
  if (!timingSafeEqual(encodeParsedBuildRouteRegistry(parsed), source))
    reject("buildRouteRegistryBytes", "must use the exact canonical encoding");
  return parsed;
}

export interface MeasuredFrontDoorDispatchEntryV1 extends CompiledRouteDeclarationV1 {
  readonly manifestPosition: number;
  readonly buildRouteEntryDigest: A1Digest;
  readonly frontDoorListenerIdentityDigest: A1Digest;
  readonly authorizationHandlerIdentityDigest: A1Digest;
  readonly handlerIdentityDigest: A1Digest;
  readonly manifestEntryDigest: A1Digest;
}

export interface NativeListenerMeasuredDispatchTableV1 {
  readonly schemaId: typeof NATIVE_LISTENER_MEASURED_DISPATCH_TABLE_SCHEMA_ID;
  readonly schemaVersion: 1;
  readonly descriptor: typeof E1B3_DESCRIPTOR;
  readonly engineVersion: typeof E1B3_ENGINE_VERSION;
  readonly targetOperatingSystem: typeof E1B3_TARGET_OPERATING_SYSTEM;
  readonly targetArchitecture: typeof E1B3_TARGET_ARCHITECTURE;
  readonly frontDoorBuildTargetId: typeof E1B3_FRONT_DOOR_BUILD_TARGET_ID;
  readonly measurementProtocolSchemaId: typeof E1B3_MEASUREMENT_PROTOCOL_SCHEMA_ID;
  readonly routeResolutionSchemaId: typeof E1B3_ROUTE_RESOLUTION_SCHEMA_ID;
  readonly frontDoorExecutableManifestArtifactDigest: A1Digest;
  readonly frontDoorExecutableRawSha256: A1Digest;
  readonly frontDoorBuildManifestArtifactDigest: A1Digest;
  readonly generatedSurfaceArtifactDigest: A1Digest;
  readonly buildRouteRegistryArtifactDigest: A1Digest;
  readonly buildInputRootDigest: A1Digest;
  readonly entryCount: 14;
  readonly entries: readonly MeasuredFrontDoorDispatchEntryV1[];
  readonly orderedEntryVectorDigest: A1Digest;
  readonly measuredDispatchTableDigest: A1Digest;
}

const MEASURED_ENTRY_KEYS = [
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
const MEASURED_TABLE_KEYS = [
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

function captureCompiledSurfaceBinding(
  value: unknown,
  field: string,
): CompiledRouteSurfaceBindingV1 {
  if (typeof value !== "object" || value === null) reject(field, "must be an object");
  const descriptor = Object.getOwnPropertyDescriptor(value, "kind");
  if (descriptor === undefined || !Object.hasOwn(descriptor, "value"))
    reject(field, "must contain own data properties");
  if (descriptor.value === "wrapper") {
    const row = parseExactRecord(value, ["kind", "wrapperKind"], field);
    return frozen({
      kind: parseLiteral(row.kind, "wrapper", `${field}.kind`),
      wrapperKind: parseEnum(
        row.wrapperKind,
        ["http_fallback_deny", "websocket_upgrade_deny"] as const,
        `${field}.wrapperKind`,
      ),
    });
  }
  const row = parseExactRecord(value, ["kind"], field);
  return frozen({ kind: parseLiteral(row.kind, "openapi_operation", `${field}.kind`) });
}

function captureMeasuredEntries(value: unknown): readonly MeasuredFrontDoorDispatchEntryV1[] {
  return Object.freeze(
    snapshotExactArray(value, 14, "measuredDispatch.entries").map((candidate, index) => {
      const field = `measuredDispatch.entries[${index}]`;
      const row = parseExactRecord(candidate, MEASURED_ENTRY_KEYS, field);
      const manifestPosition = parseNonNegativeSafeInteger(
        row.manifestPosition,
        `${field}.manifestPosition`,
      );
      const entryIndex = parseNonNegativeSafeInteger(row.entryIndex, `${field}.entryIndex`);
      const registrationOrder = parseNonNegativeSafeInteger(
        row.registrationOrder,
        `${field}.registrationOrder`,
      );
      if (manifestPosition !== index || entryIndex !== index || registrationOrder !== index) {
        reject(
          field,
          "manifestPosition, entryIndex, and registrationOrder must equal vector position",
        );
      }
      if (typeof row.fallbackOnly !== "boolean")
        reject(`${field}.fallbackOnly`, "must be a boolean");
      return frozen({
        manifestPosition,
        buildRouteEntryDigest: digest(row.buildRouteEntryDigest, `${field}.buildRouteEntryDigest`),
        entryIndex,
        frontDoorKind: parseEnum(
          row.frontDoorKind,
          E1B3_FRONT_DOOR_KINDS,
          `${field}.frontDoorKind`,
        ),
        source: parseEnum(
          row.source,
          ["openapi", "fallback", "upgrade"] as const,
          `${field}.source`,
        ),
        transport: parseEnum(
          row.transport,
          ["http", "websocket", "stream"] as const,
          `${field}.transport`,
        ),
        nativeMethod: scalarString(row.nativeMethod, `${field}.nativeMethod`, 32),
        canonicalPathTemplate: scalarString(
          row.canonicalPathTemplate,
          `${field}.canonicalPathTemplate`,
          4_095,
        ),
        routeParserSchemaId: scalarString(
          row.routeParserSchemaId,
          `${field}.routeParserSchemaId`,
          1_024,
        ),
        pathNormalizationSchemaId: scalarString(
          row.pathNormalizationSchemaId,
          `${field}.pathNormalizationSchemaId`,
          1_024,
        ),
        queryParserSchemaId: scalarString(
          row.queryParserSchemaId,
          `${field}.queryParserSchemaId`,
          1_024,
        ),
        headerParserSchemaId: scalarString(
          row.headerParserSchemaId,
          `${field}.headerParserSchemaId`,
          1_024,
        ),
        bodyParserSchemaId: scalarString(
          row.bodyParserSchemaId,
          `${field}.bodyParserSchemaId`,
          1_024,
        ),
        surfaceBinding: captureCompiledSurfaceBinding(
          row.surfaceBinding,
          `${field}.surfaceBinding`,
        ),
        listenerSymbolId: scalarString(row.listenerSymbolId, `${field}.listenerSymbolId`, 512),
        authorizationSymbolId: scalarString(
          row.authorizationSymbolId,
          `${field}.authorizationSymbolId`,
          512,
        ),
        targetSymbolId: scalarString(row.targetSymbolId, `${field}.targetSymbolId`, 512),
        registrationOrder,
        matchPriority: parseNonNegativeSafeInteger(row.matchPriority, `${field}.matchPriority`),
        fallbackOnly: row.fallbackOnly,
        frontDoorListenerIdentityDigest: digest(
          row.frontDoorListenerIdentityDigest,
          `${field}.frontDoorListenerIdentityDigest`,
        ),
        authorizationHandlerIdentityDigest: digest(
          row.authorizationHandlerIdentityDigest,
          `${field}.authorizationHandlerIdentityDigest`,
        ),
        handlerIdentityDigest: digest(row.handlerIdentityDigest, `${field}.handlerIdentityDigest`),
        manifestEntryDigest: digest(row.manifestEntryDigest, `${field}.manifestEntryDigest`),
      });
    }),
  );
}

function captureMeasuredDispatch(value: unknown): NativeListenerMeasuredDispatchTableV1 {
  const row = parseExactRecord(value, MEASURED_TABLE_KEYS, "measuredDispatch");
  const descriptor = parseExactRecord(
    row.descriptor,
    DESCRIPTOR_KEYS,
    "measuredDispatch.descriptor",
  );
  const entryCount = parseLiteral(row.entryCount, 14, "measuredDispatch.entryCount");
  return frozen({
    schemaId: parseLiteral(
      row.schemaId,
      NATIVE_LISTENER_MEASURED_DISPATCH_TABLE_SCHEMA_ID,
      "measuredDispatch.schemaId",
    ),
    schemaVersion: parseLiteral(row.schemaVersion, 1, "measuredDispatch.schemaVersion"),
    descriptor: frozen({
      product: parseLiteral(descriptor.product, "opencode", "measuredDispatch.descriptor.product"),
      access: parseLiteral(descriptor.access, "server", "measuredDispatch.descriptor.access"),
    }),
    engineVersion: parseLiteral(
      row.engineVersion,
      E1B3_ENGINE_VERSION,
      "measuredDispatch.engineVersion",
    ),
    targetOperatingSystem: parseLiteral(
      row.targetOperatingSystem,
      "linux",
      "measuredDispatch.targetOperatingSystem",
    ),
    targetArchitecture: parseLiteral(
      row.targetArchitecture,
      "arm64",
      "measuredDispatch.targetArchitecture",
    ),
    frontDoorBuildTargetId: parseLiteral(
      row.frontDoorBuildTargetId,
      E1B3_FRONT_DOOR_BUILD_TARGET_ID,
      "measuredDispatch.frontDoorBuildTargetId",
    ),
    measurementProtocolSchemaId: parseLiteral(
      row.measurementProtocolSchemaId,
      E1B3_MEASUREMENT_PROTOCOL_SCHEMA_ID,
      "measuredDispatch.measurementProtocolSchemaId",
    ),
    routeResolutionSchemaId: parseLiteral(
      row.routeResolutionSchemaId,
      E1B3_ROUTE_RESOLUTION_SCHEMA_ID,
      "measuredDispatch.routeResolutionSchemaId",
    ),
    frontDoorExecutableManifestArtifactDigest: digest(
      row.frontDoorExecutableManifestArtifactDigest,
      "measuredDispatch.frontDoorExecutableManifestArtifactDigest",
    ),
    frontDoorExecutableRawSha256: digest(
      row.frontDoorExecutableRawSha256,
      "measuredDispatch.frontDoorExecutableRawSha256",
    ),
    frontDoorBuildManifestArtifactDigest: digest(
      row.frontDoorBuildManifestArtifactDigest,
      "measuredDispatch.frontDoorBuildManifestArtifactDigest",
    ),
    generatedSurfaceArtifactDigest: digest(
      row.generatedSurfaceArtifactDigest,
      "measuredDispatch.generatedSurfaceArtifactDigest",
    ),
    buildRouteRegistryArtifactDigest: digest(
      row.buildRouteRegistryArtifactDigest,
      "measuredDispatch.buildRouteRegistryArtifactDigest",
    ),
    buildInputRootDigest: digest(row.buildInputRootDigest, "measuredDispatch.buildInputRootDigest"),
    entryCount,
    entries: captureMeasuredEntries(row.entries),
    orderedEntryVectorDigest: digest(
      row.orderedEntryVectorDigest,
      "measuredDispatch.orderedEntryVectorDigest",
    ),
    measuredDispatchTableDigest: digest(
      row.measuredDispatchTableDigest,
      "measuredDispatch.measuredDispatchTableDigest",
    ),
  });
}

function writeListenerRoutePreimage(
  writer: CanonicalWriter,
  row: MeasuredFrontDoorDispatchEntryV1,
): void {
  writer.str(LISTENER_ROUTE_ENTRY_DIGEST_DOMAIN);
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
  writeBoolean(writer, row.fallbackOnly);
}

async function manifestEntryDigest(row: MeasuredFrontDoorDispatchEntryV1): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writeListenerRoutePreimage(writer, row);
  return rawDigest(writer.finish());
}

async function orderedEntryVectorDigest(
  rows: readonly MeasuredFrontDoorDispatchEntryV1[],
): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writer.str(LISTENER_ENTRY_VECTOR_DIGEST_DOMAIN);
  writer.uint(rows.length);
  for (const row of rows) writeDigest(writer, row.manifestEntryDigest);
  return rawDigest(writer.finish());
}

async function measuredDispatchDigest(
  rows: readonly MeasuredFrontDoorDispatchEntryV1[],
): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writer.str(MEASURED_DISPATCH_DIGEST_DOMAIN);
  writer.uint(rows.length);
  for (const row of rows) writeListenerRoutePreimage(writer, row);
  return rawDigest(writer.finish());
}

async function validateMeasuredDispatch(
  value: NativeListenerMeasuredDispatchTableV1,
): Promise<NativeListenerMeasuredDispatchTableV1> {
  for (let index = 0; index < value.entries.length; index++) {
    const row = value.entries[index];
    const exact = EXACT_ROUTES[index];
    if (row === undefined || exact === undefined)
      reject("measuredDispatch.entries", "is incomplete");
    const expected = {
      frontDoorKind: exact.role,
      source: exact.source,
      transport: exact.transport,
      nativeMethod: exact.method,
      canonicalPathTemplate: exact.path,
      routeParserSchemaId: exact.parsers[0],
      pathNormalizationSchemaId: PN,
      queryParserSchemaId: exact.parsers[1],
      headerParserSchemaId: exact.parsers[2],
      bodyParserSchemaId: exact.parsers[3],
      listenerSymbolId: exactSymbol("listener", exact.role),
      authorizationSymbolId: exactSymbol("authorization", exact.role),
      targetSymbolId: exact.target,
      matchPriority: exact.priority,
      fallbackOnly: exact.fallback,
    };
    for (const key of Object.keys(expected) as Array<keyof typeof expected>) {
      sameValue(row[key], expected[key], `measuredDispatch.entries[${index}].${key}`);
    }
    if (exact.wrapper === null) {
      if (row.surfaceBinding.kind !== "openapi_operation")
        reject(`measuredDispatch.entries[${index}].surfaceBinding`, "must be openapi_operation");
    } else if (
      row.surfaceBinding.kind !== "wrapper" ||
      row.surfaceBinding.wrapperKind !== exact.wrapper
    ) {
      reject(
        `measuredDispatch.entries[${index}].surfaceBinding`,
        `must equal wrapper ${exact.wrapper}`,
      );
    }
    sameDigest(
      row.manifestEntryDigest,
      await manifestEntryDigest(row),
      `measuredDispatch.entries[${index}].manifestEntryDigest`,
    );
  }
  sameDigest(
    value.orderedEntryVectorDigest,
    await orderedEntryVectorDigest(value.entries),
    "measuredDispatch.orderedEntryVectorDigest",
  );
  sameDigest(
    value.measuredDispatchTableDigest,
    await measuredDispatchDigest(value.entries),
    "measuredDispatch.measuredDispatchTableDigest",
  );
  return value;
}

function writeMeasuredEntry(writer: CanonicalWriter, row: MeasuredFrontDoorDispatchEntryV1): void {
  writer.str(MEASURED_ENTRY_DIGEST_DOMAIN);
  writer.uint(row.manifestPosition);
  writeDigest(writer, row.buildRouteEntryDigest);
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
  writeCompiledSurfaceBinding(writer, row.surfaceBinding);
  writer.str(row.listenerSymbolId);
  writer.str(row.authorizationSymbolId);
  writer.str(row.targetSymbolId);
  writer.uint(row.registrationOrder);
  writer.uint(row.matchPriority);
  writeBoolean(writer, row.fallbackOnly);
  writeDigest(writer, row.frontDoorListenerIdentityDigest);
  writeDigest(writer, row.authorizationHandlerIdentityDigest);
  writeDigest(writer, row.handlerIdentityDigest);
  writeDigest(writer, row.manifestEntryDigest);
}

function encodeParsedMeasuredDispatch(
  value: NativeListenerMeasuredDispatchTableV1,
): Uint8Array<ArrayBuffer> {
  const writer = new CanonicalWriter();
  writer.str(value.schemaId);
  writer.uint(value.schemaVersion);
  writer.str(value.descriptor.product);
  writer.str(value.descriptor.access);
  writer.str(value.engineVersion);
  writer.str(value.targetOperatingSystem);
  writer.str(value.targetArchitecture);
  writer.str(value.frontDoorBuildTargetId);
  writer.str(value.measurementProtocolSchemaId);
  writer.str(value.routeResolutionSchemaId);
  writeDigest(writer, value.frontDoorExecutableManifestArtifactDigest);
  writeDigest(writer, value.frontDoorExecutableRawSha256);
  writeDigest(writer, value.frontDoorBuildManifestArtifactDigest);
  writeDigest(writer, value.generatedSurfaceArtifactDigest);
  writeDigest(writer, value.buildRouteRegistryArtifactDigest);
  writeDigest(writer, value.buildInputRootDigest);
  writer.uint(value.entryCount);
  for (const row of value.entries) writeMeasuredEntry(writer, row);
  writeDigest(writer, value.orderedEntryVectorDigest);
  writeDigest(writer, value.measuredDispatchTableDigest);
  const bytes = canonicalByteSnapshot(writer.finish());
  if (bytes.byteLength > MAX_NATIVE_LISTENER_MEASURED_DISPATCH_TABLE_BYTES)
    reject("measuredDispatchBytes", "is oversized");
  return bytes;
}

export async function parseNativeListenerMeasuredDispatchTable(
  value: unknown,
): Promise<NativeListenerMeasuredDispatchTableV1> {
  return validateMeasuredDispatch(captureMeasuredDispatch(value));
}

export async function encodeNativeListenerMeasuredDispatchTable(
  value: unknown,
): Promise<Uint8Array<ArrayBuffer>> {
  return encodeParsedMeasuredDispatch(await parseNativeListenerMeasuredDispatchTable(value));
}

function readCompiledSurfaceBinding(
  reader: StrictReader,
  field: string,
): CompiledRouteSurfaceBindingV1 {
  const kind = reader.str(`${field}.kind`);
  if (kind === "wrapper")
    return {
      kind,
      wrapperKind: reader.str(`${field}.wrapperKind`) as
        | "http_fallback_deny"
        | "websocket_upgrade_deny",
    };
  return { kind: kind as "openapi_operation" };
}

function readMeasuredEntry(reader: StrictReader, index: number): MeasuredFrontDoorDispatchEntryV1 {
  const field = `measuredDispatch.entries[${index}]`;
  const domain = reader.str(`${field}.domain`);
  if (domain !== MEASURED_ENTRY_DIGEST_DOMAIN)
    reject(`${field}.domain`, `must equal ${MEASURED_ENTRY_DIGEST_DOMAIN}`);
  return {
    manifestPosition: reader.uint(`${field}.manifestPosition`),
    buildRouteEntryDigest: reader.digest(`${field}.buildRouteEntryDigest`),
    entryIndex: reader.uint(`${field}.entryIndex`),
    frontDoorKind: reader.str(`${field}.frontDoorKind`) as E1b3FrontDoorKind,
    source: reader.str(`${field}.source`) as CompiledRouteDeclarationV1["source"],
    transport: reader.str(`${field}.transport`) as CompiledRouteDeclarationV1["transport"],
    nativeMethod: reader.str(`${field}.nativeMethod`, 32),
    canonicalPathTemplate: reader.str(`${field}.canonicalPathTemplate`, 4_095),
    routeParserSchemaId: reader.str(`${field}.routeParserSchemaId`),
    pathNormalizationSchemaId: reader.str(`${field}.pathNormalizationSchemaId`),
    queryParserSchemaId: reader.str(`${field}.queryParserSchemaId`),
    headerParserSchemaId: reader.str(`${field}.headerParserSchemaId`),
    bodyParserSchemaId: reader.str(`${field}.bodyParserSchemaId`),
    surfaceBinding: readCompiledSurfaceBinding(reader, `${field}.surfaceBinding`),
    listenerSymbolId: reader.str(`${field}.listenerSymbolId`, 512),
    authorizationSymbolId: reader.str(`${field}.authorizationSymbolId`, 512),
    targetSymbolId: reader.str(`${field}.targetSymbolId`, 512),
    registrationOrder: reader.uint(`${field}.registrationOrder`),
    matchPriority: reader.uint(`${field}.matchPriority`),
    fallbackOnly: reader.str(`${field}.fallbackOnly`) === "true",
    frontDoorListenerIdentityDigest: reader.digest(`${field}.frontDoorListenerIdentityDigest`),
    authorizationHandlerIdentityDigest: reader.digest(
      `${field}.authorizationHandlerIdentityDigest`,
    ),
    handlerIdentityDigest: reader.digest(`${field}.handlerIdentityDigest`),
    manifestEntryDigest: reader.digest(`${field}.manifestEntryDigest`),
  };
}

export async function decodeNativeListenerMeasuredDispatchTable(
  value: Uint8Array,
): Promise<NativeListenerMeasuredDispatchTableV1> {
  const source = boundedBytes(
    value,
    1,
    MAX_NATIVE_LISTENER_MEASURED_DISPATCH_TABLE_BYTES,
    "measuredDispatchBytes",
  );
  const reader = new StrictReader(
    source,
    MAX_NATIVE_LISTENER_MEASURED_DISPATCH_TABLE_BYTES,
    "measuredDispatchBytes",
  );
  const prefix = {
    schemaId: reader.str("measuredDispatch.schemaId"),
    schemaVersion: reader.uint("measuredDispatch.schemaVersion"),
    descriptor: {
      product: reader.str("measuredDispatch.descriptor.product"),
      access: reader.str("measuredDispatch.descriptor.access"),
    },
    engineVersion: reader.str("measuredDispatch.engineVersion", 256),
    targetOperatingSystem: reader.str("measuredDispatch.targetOperatingSystem"),
    targetArchitecture: reader.str("measuredDispatch.targetArchitecture"),
    frontDoorBuildTargetId: reader.str("measuredDispatch.frontDoorBuildTargetId"),
    measurementProtocolSchemaId: reader.str("measuredDispatch.measurementProtocolSchemaId"),
    routeResolutionSchemaId: reader.str("measuredDispatch.routeResolutionSchemaId"),
    frontDoorExecutableManifestArtifactDigest: reader.digest(
      "measuredDispatch.frontDoorExecutableManifestArtifactDigest",
    ),
    frontDoorExecutableRawSha256: reader.digest("measuredDispatch.frontDoorExecutableRawSha256"),
    frontDoorBuildManifestArtifactDigest: reader.digest(
      "measuredDispatch.frontDoorBuildManifestArtifactDigest",
    ),
    generatedSurfaceArtifactDigest: reader.digest(
      "measuredDispatch.generatedSurfaceArtifactDigest",
    ),
    buildRouteRegistryArtifactDigest: reader.digest(
      "measuredDispatch.buildRouteRegistryArtifactDigest",
    ),
    buildInputRootDigest: reader.digest("measuredDispatch.buildInputRootDigest"),
  };
  const entryCount = reader.count("measuredDispatch.entryCount", 14, 380);
  const entries: MeasuredFrontDoorDispatchEntryV1[] = [];
  for (let index = 0; index < entryCount; index++) entries.push(readMeasuredEntry(reader, index));
  const orderedEntryVectorDigestValue = reader.digest("measuredDispatch.orderedEntryVectorDigest");
  const measuredDispatchTableDigest = reader.digest("measuredDispatch.measuredDispatchTableDigest");
  reader.finish();
  const parsed = await parseNativeListenerMeasuredDispatchTable({
    ...prefix,
    entryCount,
    entries,
    orderedEntryVectorDigest: orderedEntryVectorDigestValue,
    measuredDispatchTableDigest,
  });
  if (!timingSafeEqual(encodeParsedMeasuredDispatch(parsed), source))
    reject("measuredDispatchBytes", "must use the exact canonical encoding");
  return parsed;
}

export interface FrontDoorBuildToolchainExecutableEntryV1 {
  readonly relativePosixPath: string;
  readonly normalizedMode: 292 | 365;
  readonly fileByteLength: number;
  readonly rawFileSha256: A1Digest;
}

export interface FrontDoorBuildToolchainItemV1 {
  readonly itemIndex: number;
  readonly role:
    | "node_release_runtime"
    | "node_ci_runtime"
    | "pnpm_release_package"
    | "esbuild_js_api"
    | "esbuild_release_native"
    | "esbuild_ci_native"
    | "dependency_lock"
    | "build_driver"
    | "private_root_gate_source"
    | "private_root_gate_release"
    | "private_root_gate_ci"
    | "private_root_release_platform"
    | "private_root_ci_platform";
  readonly version: string;
  readonly platform: "linux-arm64" | "linux-x64" | "platform-independent";
  readonly contentKind: "file" | "package_tree" | "runtime_manifest";
  readonly contentByteLength: number;
  readonly contentSha256: A1Digest;
  readonly selectedExecutableEntryCount: number;
  readonly selectedExecutableEntries: readonly FrontDoorBuildToolchainExecutableEntryV1[];
  readonly itemDigest: A1Digest;
}

export interface FrontDoorBuildModuleV1 {
  readonly moduleIndex: number;
  readonly moduleKind: "source" | "generated" | "dependency" | "static_asset" | "runtime_builtin";
  readonly moduleId: string;
  readonly mediaType:
    | "text/typescript"
    | "text/javascript"
    | "application/json"
    | "application/octet-stream"
    | "application/x-node-builtin";
  readonly contentByteLength: number;
  readonly contentBytes: Uint8Array<ArrayBuffer>;
  readonly dependencyCount: number;
  readonly dependencyIndexes: readonly number[];
  readonly moduleDigest: A1Digest;
}

export interface FrontDoorCodeClosureV1 {
  readonly closureIndex: number;
  readonly closureKind: "listener" | "authorization" | "target";
  readonly rootModuleIndex: number;
  readonly exportSymbol: string;
  readonly reachableModuleCount: number;
  readonly reachableModuleIndexes: readonly number[];
  readonly closureDigest: A1Digest;
}

export interface NormalizedMetafileImportV1 {
  readonly importIndex: number;
  readonly dependencyModuleIndex: number;
  readonly importKind: "import-statement";
}

export interface NormalizedMetafileInputV1 {
  readonly inputIndex: number;
  readonly moduleIndex: number;
  readonly sourceByteLength: number;
  readonly importCount: number;
  readonly imports: readonly NormalizedMetafileImportV1[];
}

export interface NormalizedMetafileOutputContributionV1 {
  readonly contributionIndex: number;
  readonly moduleIndex: number;
  readonly bytesInOutput: number;
}

export interface NormalizedEsbuildMetafileV1 {
  readonly schemaId: "remote-claw/normalized-esbuild-metafile/v1";
  readonly schemaVersion: 1;
  readonly inputCount: number;
  readonly inputs: readonly NormalizedMetafileInputV1[];
  readonly outputLogicalPath: "front-door.mjs";
  readonly entryModuleIndex: number;
  readonly outputByteLength: number;
  readonly contributionCount: number;
  readonly contributions: readonly NormalizedMetafileOutputContributionV1[];
}

export interface FrontDoorBuildClosureManifestV1 {
  readonly schemaId: typeof FRONT_DOOR_BUILD_CLOSURE_MANIFEST_SCHEMA_ID;
  readonly schemaVersion: 1;
  readonly descriptor: typeof E1B3_DESCRIPTOR;
  readonly engineVersion: typeof E1B3_ENGINE_VERSION;
  readonly targetOperatingSystem: typeof E1B3_TARGET_OPERATING_SYSTEM;
  readonly targetArchitecture: typeof E1B3_TARGET_ARCHITECTURE;
  readonly frontDoorBuildTargetId: typeof E1B3_FRONT_DOOR_BUILD_TARGET_ID;
  readonly frontDoorExecutableFormat: typeof E1B3_FRONT_DOOR_EXECUTABLE_FORMAT;
  readonly nodeRuntimeVersion: typeof E1B3_NODE_RUNTIME_VERSION;
  readonly pnpmVersion: typeof E1B3_PNPM_VERSION;
  readonly esbuildVersion: typeof E1B3_ESBUILD_VERSION;
  readonly toolchainItemCount: 13;
  readonly toolchainItems: readonly FrontDoorBuildToolchainItemV1[];
  readonly toolchainVectorDigest: A1Digest;
  readonly privateRootReleasePlatformManifestByteLength: number;
  readonly privateRootReleasePlatformManifestRawSha256: A1Digest;
  readonly privateRootReleasePlatformManifestBytes: Uint8Array<ArrayBuffer>;
  readonly privateRootCiPlatformManifestByteLength: number;
  readonly privateRootCiPlatformManifestRawSha256: A1Digest;
  readonly privateRootCiPlatformManifestBytes: Uint8Array<ArrayBuffer>;
  readonly moduleCount: number;
  readonly modules: readonly FrontDoorBuildModuleV1[];
  readonly moduleVectorDigest: A1Digest;
  readonly entryModuleIndex: number;
  readonly closureCount: number;
  readonly closures: readonly FrontDoorCodeClosureV1[];
  readonly closureVectorDigest: A1Digest;
  readonly generatedSurfaceArtifactDigest: A1Digest;
  readonly buildRouteRegistryArtifactDigest: A1Digest;
  readonly normalizedMetafileByteLength: number;
  readonly normalizedMetafileRawSha256: A1Digest;
  readonly normalizedMetafileBytes: Uint8Array<ArrayBuffer>;
  readonly frontDoorExecutableByteLength: number;
  readonly frontDoorExecutableRawSha256: A1Digest;
  readonly frontDoorExecutableManifestArtifactDigest: A1Digest;
  readonly buildInputRootDigest: A1Digest;
}

const TOOLCHAIN_EXECUTABLE_KEYS = [
  "relativePosixPath",
  "normalizedMode",
  "fileByteLength",
  "rawFileSha256",
] as const;
const TOOLCHAIN_ITEM_KEYS = [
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
const MODULE_KEYS = [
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
const CLOSURE_KEYS = [
  "closureIndex",
  "closureKind",
  "rootModuleIndex",
  "exportSymbol",
  "reachableModuleCount",
  "reachableModuleIndexes",
  "closureDigest",
] as const;
const BUILD_MANIFEST_KEYS = [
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

const TOOLCHAIN_TABLE = Object.freeze([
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
] as const);

function safeRelativePath(value: unknown, field: string, maximum = 4_095): string {
  const path = scalarString(value, field, maximum);
  if (path.startsWith("/") || path.endsWith("/") || path.includes("//") || path.includes("\\")) {
    reject(field, "must be a canonical relative POSIX path");
  }
  if (
    path.split("/").some((component) => component === "." || component === ".." || component === "")
  ) {
    reject(field, "must not contain empty or dot components");
  }
  return path;
}

function numericLiteral<T extends number>(value: unknown, allowed: readonly T[], field: string): T {
  if (typeof value !== "number" || !allowed.includes(value as T))
    reject(field, "is not a selected value");
  return value as T;
}

function captureToolchainItems(value: unknown): readonly FrontDoorBuildToolchainItemV1[] {
  return Object.freeze(
    snapshotExactArray(value, 13, "buildManifest.toolchainItems").map((candidate, index) => {
      const field = `buildManifest.toolchainItems[${index}]`;
      const row = parseExactRecord(candidate, TOOLCHAIN_ITEM_KEYS, field);
      const exact = TOOLCHAIN_TABLE[index];
      if (exact === undefined) reject(field, "has no frozen inventory row");
      const itemIndex = parseNonNegativeSafeInteger(row.itemIndex, `${field}.itemIndex`);
      if (itemIndex !== index) reject(`${field}.itemIndex`, `must equal ${index}`);
      const selectedExecutableEntryCount = parseNonNegativeSafeInteger(
        row.selectedExecutableEntryCount,
        `${field}.selectedExecutableEntryCount`,
      );
      const expectedSelectedCount = index === 4 || index === 5 ? 1 : 0;
      if (selectedExecutableEntryCount !== expectedSelectedCount) {
        reject(`${field}.selectedExecutableEntryCount`, `must equal ${expectedSelectedCount}`);
      }
      const selectedExecutableEntries = Object.freeze(
        snapshotExactArray(
          row.selectedExecutableEntries,
          selectedExecutableEntryCount,
          `${field}.selectedExecutableEntries`,
        ).map((entryCandidate, entryIndex) => {
          const entryField = `${field}.selectedExecutableEntries[${entryIndex}]`;
          const entry = parseExactRecord(entryCandidate, TOOLCHAIN_EXECUTABLE_KEYS, entryField);
          return frozen({
            relativePosixPath: parseLiteral(
              entry.relativePosixPath,
              "bin/esbuild",
              `${entryField}.relativePosixPath`,
            ),
            normalizedMode: parseLiteral(entry.normalizedMode, 365, `${entryField}.normalizedMode`),
            fileByteLength: parseBoundedPositive(
              entry.fileByteLength,
              268_435_456,
              `${entryField}.fileByteLength`,
            ),
            rawFileSha256: digest(entry.rawFileSha256, `${entryField}.rawFileSha256`),
          });
        }),
      );
      const itemMaximum =
        index === 6
          ? 4_194_304
          : index >= 8
            ? index <= 10
              ? 1_048_576
              : MAX_E1B3_PRIVATE_ROOT_PLATFORM_MANIFEST_BYTES
            : index === 7
              ? 1_048_576
              : index === 0 || index === 1 || index === 3
                ? 268_435_456
                : 536_870_912;
      return frozen({
        itemIndex,
        role: parseLiteral(row.role, exact[0], `${field}.role`),
        version: parseLiteral(row.version, exact[1], `${field}.version`),
        platform: parseLiteral(row.platform, exact[2], `${field}.platform`),
        contentKind: parseLiteral(row.contentKind, exact[3], `${field}.contentKind`),
        contentByteLength: parseBoundedPositive(
          row.contentByteLength,
          itemMaximum,
          `${field}.contentByteLength`,
        ),
        contentSha256: digest(row.contentSha256, `${field}.contentSha256`),
        selectedExecutableEntryCount,
        selectedExecutableEntries,
        itemDigest: digest(row.itemDigest, `${field}.itemDigest`),
      });
    }),
  );
}

function captureModules(value: unknown, count: number): readonly FrontDoorBuildModuleV1[] {
  let aggregateContent = 0;
  let aggregateEdges = 0;
  const ids = new Set<string>();
  return Object.freeze(
    snapshotExactArray(value, count, "buildManifest.modules").map((candidate, index) => {
      const field = `buildManifest.modules[${index}]`;
      const row = parseExactRecord(candidate, MODULE_KEYS, field);
      const moduleIndex = parseNonNegativeSafeInteger(row.moduleIndex, `${field}.moduleIndex`);
      if (moduleIndex !== index) reject(`${field}.moduleIndex`, `must equal ${index}`);
      const moduleKind = parseEnum(
        row.moduleKind,
        ["source", "generated", "dependency", "static_asset", "runtime_builtin"] as const,
        `${field}.moduleKind`,
      );
      const moduleId =
        moduleKind === "runtime_builtin"
          ? parseEnum(
              row.moduleId,
              ["node:fs", "node:http", "node:net"] as const,
              `${field}.moduleId`,
            )
          : safeRelativePath(row.moduleId, `${field}.moduleId`, 512);
      if (moduleKind !== "runtime_builtin" && !moduleId.startsWith("src/")) {
        reject(`${field}.moduleId`, "must be below src/");
      }
      if (ids.has(moduleId)) reject(`${field}.moduleId`, "must be unique");
      ids.add(moduleId);
      const mediaType = parseEnum(
        row.mediaType,
        [
          "text/typescript",
          "text/javascript",
          "application/json",
          "application/octet-stream",
          "application/x-node-builtin",
        ] as const,
        `${field}.mediaType`,
      );
      if ((moduleKind === "runtime_builtin") !== (mediaType === "application/x-node-builtin")) {
        reject(`${field}.mediaType`, "must be x-node-builtin exactly for runtime builtin modules");
      }
      const contentByteLength = parseNonNegativeSafeInteger(
        row.contentByteLength,
        `${field}.contentByteLength`,
      );
      if (contentByteLength > 1_048_576)
        reject(`${field}.contentByteLength`, "must be at most 1048576");
      const contentBytes = boundedBytes(
        row.contentBytes,
        contentByteLength === 0 ? 0 : 1,
        1_048_576,
        `${field}.contentBytes`,
      );
      if (contentBytes.byteLength !== contentByteLength)
        reject(`${field}.contentByteLength`, "must equal contentBytes length");
      if ((moduleKind === "runtime_builtin") !== (contentByteLength === 0)) {
        reject(`${field}.contentByteLength`, "must be zero exactly for runtime builtins");
      }
      aggregateContent += contentByteLength;
      if (aggregateContent > 6_291_456)
        reject("buildManifest.modules", "aggregate content must be at most 6291456 bytes");
      const dependencyCount = parseNonNegativeSafeInteger(
        row.dependencyCount,
        `${field}.dependencyCount`,
      );
      if (dependencyCount > 256) reject(`${field}.dependencyCount`, "must be at most 256");
      aggregateEdges += dependencyCount;
      if (aggregateEdges > 65_536)
        reject("buildManifest.modules", "must contain at most 65536 edges");
      if (moduleKind === "runtime_builtin" && dependencyCount !== 0) {
        reject(`${field}.dependencyCount`, "runtime builtins must have no dependencies");
      }
      const dependencySnapshot = snapshotExactArray(
        row.dependencyIndexes,
        dependencyCount,
        `${field}.dependencyIndexes`,
      );
      let previousDependencyIndex = -1;
      const dependencyIndexes = Object.freeze(
        dependencySnapshot.map((dependency, dependencyIndex) => {
          const parsed = parseNonNegativeSafeInteger(
            dependency,
            `${field}.dependencyIndexes[${dependencyIndex}]`,
          );
          if (parsed >= index)
            reject(
              `${field}.dependencyIndexes[${dependencyIndex}]`,
              "must be less than moduleIndex",
            );
          if (parsed <= previousDependencyIndex) {
            reject(`${field}.dependencyIndexes`, "must be unique and ascending");
          }
          previousDependencyIndex = parsed;
          return parsed;
        }),
      );
      return frozen({
        moduleIndex,
        moduleKind,
        moduleId,
        mediaType,
        contentByteLength,
        contentBytes,
        dependencyCount,
        dependencyIndexes,
        moduleDigest: digest(row.moduleDigest, `${field}.moduleDigest`),
      });
    }),
  );
}

function captureClosures(
  value: unknown,
  count: number,
  modules: readonly FrontDoorBuildModuleV1[],
): readonly FrontDoorCodeClosureV1[] {
  const kindOrder = { listener: 0, authorization: 1, target: 2 } as const;
  const rows = snapshotExactArray(value, count, "buildManifest.closures").map(
    (candidate, index) => {
      const field = `buildManifest.closures[${index}]`;
      const row = parseExactRecord(candidate, CLOSURE_KEYS, field);
      const closureIndex = parseNonNegativeSafeInteger(row.closureIndex, `${field}.closureIndex`);
      if (closureIndex !== index) reject(`${field}.closureIndex`, `must equal ${index}`);
      const closureKind = parseEnum(
        row.closureKind,
        ["listener", "authorization", "target"] as const,
        `${field}.closureKind`,
      );
      const rootModuleIndex = parseNonNegativeSafeInteger(
        row.rootModuleIndex,
        `${field}.rootModuleIndex`,
      );
      const root = modules[rootModuleIndex];
      if (root === undefined) reject(`${field}.rootModuleIndex`, "must select an existing module");
      const expectedPrefix =
        closureKind === "listener"
          ? "src/listeners/"
          : closureKind === "authorization"
            ? "src/authorization/"
            : "src/targets/";
      if (!root.moduleId.startsWith(expectedPrefix))
        reject(`${field}.rootModuleIndex`, `must select a module under ${expectedPrefix}`);
      const exportSymbol = scalarString(row.exportSymbol, `${field}.exportSymbol`, 256);
      const reachableModuleCount = parseBoundedPositive(
        row.reachableModuleCount,
        4_096,
        `${field}.reachableModuleCount`,
      );
      const reachableModuleIndexes = Object.freeze(
        snapshotExactArray(
          row.reachableModuleIndexes,
          reachableModuleCount,
          `${field}.reachableModuleIndexes`,
        ).map((value, reachableIndex) => {
          const parsed = parseNonNegativeSafeInteger(
            value,
            `${field}.reachableModuleIndexes[${reachableIndex}]`,
          );
          if (modules[parsed] === undefined)
            reject(
              `${field}.reachableModuleIndexes[${reachableIndex}]`,
              "must select an existing module",
            );
          const previous =
            reachableIndex > 0
              ? parseNonNegativeSafeInteger(
                  (row.reachableModuleIndexes as unknown[])[reachableIndex - 1],
                  `${field}.reachableModuleIndexes[${reachableIndex - 1}]`,
                )
              : -1;
          if (parsed <= previous)
            reject(`${field}.reachableModuleIndexes`, "must be unique ascending indexes");
          return parsed;
        }),
      );
      return frozen({
        closureIndex,
        closureKind,
        rootModuleIndex,
        exportSymbol,
        reachableModuleCount,
        reachableModuleIndexes,
        closureDigest: digest(row.closureDigest, `${field}.closureDigest`),
      });
    },
  );
  for (let index = 1; index < rows.length; index++) {
    const previous = rows[index - 1];
    const current = rows[index];
    if (previous === undefined || current === undefined) continue;
    const order =
      kindOrder[previous.closureKind] - kindOrder[current.closureKind] ||
      bytewiseCompare(
        modules[previous.rootModuleIndex]?.moduleId ?? "",
        modules[current.rootModuleIndex]?.moduleId ?? "",
      ) ||
      bytewiseCompare(previous.exportSymbol, current.exportSymbol);
    if (order >= 0)
      reject(
        "buildManifest.closures",
        "must use exact kind/module/export order with unique coordinates",
      );
  }
  return Object.freeze(rows);
}

function captureBuildManifest(value: unknown): FrontDoorBuildClosureManifestV1 {
  const row = parseExactRecord(value, BUILD_MANIFEST_KEYS, "buildManifest");
  const descriptor = parseExactRecord(row.descriptor, DESCRIPTOR_KEYS, "buildManifest.descriptor");
  const releaseLength = parseBoundedPositive(
    row.privateRootReleasePlatformManifestByteLength,
    MAX_E1B3_PRIVATE_ROOT_PLATFORM_MANIFEST_BYTES,
    "buildManifest.privateRootReleasePlatformManifestByteLength",
  );
  const releaseBytes = boundedBytes(
    row.privateRootReleasePlatformManifestBytes,
    1,
    MAX_E1B3_PRIVATE_ROOT_PLATFORM_MANIFEST_BYTES,
    "buildManifest.privateRootReleasePlatformManifestBytes",
  );
  if (releaseBytes.byteLength !== releaseLength)
    reject(
      "buildManifest.privateRootReleasePlatformManifestByteLength",
      "must equal embedded bytes length",
    );
  const ciLength = parseBoundedPositive(
    row.privateRootCiPlatformManifestByteLength,
    MAX_E1B3_PRIVATE_ROOT_PLATFORM_MANIFEST_BYTES,
    "buildManifest.privateRootCiPlatformManifestByteLength",
  );
  const ciBytes = boundedBytes(
    row.privateRootCiPlatformManifestBytes,
    1,
    MAX_E1B3_PRIVATE_ROOT_PLATFORM_MANIFEST_BYTES,
    "buildManifest.privateRootCiPlatformManifestBytes",
  );
  if (ciBytes.byteLength !== ciLength)
    reject(
      "buildManifest.privateRootCiPlatformManifestByteLength",
      "must equal embedded bytes length",
    );
  const moduleCount = parseBoundedPositive(row.moduleCount, 4_096, "buildManifest.moduleCount");
  const modules = captureModules(row.modules, moduleCount);
  const closureCount = parseBoundedPositive(row.closureCount, 12_288, "buildManifest.closureCount");
  const closures = captureClosures(row.closures, closureCount, modules);
  const metafileLength = parseBoundedPositive(
    row.normalizedMetafileByteLength,
    1_048_576,
    "buildManifest.normalizedMetafileByteLength",
  );
  const metafileBytes = boundedBytes(
    row.normalizedMetafileBytes,
    1,
    1_048_576,
    "buildManifest.normalizedMetafileBytes",
  );
  if (metafileBytes.byteLength !== metafileLength)
    reject(
      "buildManifest.normalizedMetafileByteLength",
      "must equal normalizedMetafileBytes length",
    );
  return frozen({
    schemaId: parseLiteral(
      row.schemaId,
      FRONT_DOOR_BUILD_CLOSURE_MANIFEST_SCHEMA_ID,
      "buildManifest.schemaId",
    ),
    schemaVersion: parseLiteral(row.schemaVersion, 1, "buildManifest.schemaVersion"),
    descriptor: frozen({
      product: parseLiteral(descriptor.product, "opencode", "buildManifest.descriptor.product"),
      access: parseLiteral(descriptor.access, "server", "buildManifest.descriptor.access"),
    }),
    engineVersion: parseLiteral(
      row.engineVersion,
      E1B3_ENGINE_VERSION,
      "buildManifest.engineVersion",
    ),
    targetOperatingSystem: parseLiteral(
      row.targetOperatingSystem,
      "linux",
      "buildManifest.targetOperatingSystem",
    ),
    targetArchitecture: parseLiteral(
      row.targetArchitecture,
      "arm64",
      "buildManifest.targetArchitecture",
    ),
    frontDoorBuildTargetId: parseLiteral(
      row.frontDoorBuildTargetId,
      E1B3_FRONT_DOOR_BUILD_TARGET_ID,
      "buildManifest.frontDoorBuildTargetId",
    ),
    frontDoorExecutableFormat: parseLiteral(
      row.frontDoorExecutableFormat,
      "node_esm_bundle",
      "buildManifest.frontDoorExecutableFormat",
    ),
    nodeRuntimeVersion: parseLiteral(
      row.nodeRuntimeVersion,
      E1B3_NODE_RUNTIME_VERSION,
      "buildManifest.nodeRuntimeVersion",
    ),
    pnpmVersion: parseLiteral(row.pnpmVersion, E1B3_PNPM_VERSION, "buildManifest.pnpmVersion"),
    esbuildVersion: parseLiteral(
      row.esbuildVersion,
      E1B3_ESBUILD_VERSION,
      "buildManifest.esbuildVersion",
    ),
    toolchainItemCount: parseLiteral(
      row.toolchainItemCount,
      13,
      "buildManifest.toolchainItemCount",
    ),
    toolchainItems: captureToolchainItems(row.toolchainItems),
    toolchainVectorDigest: digest(row.toolchainVectorDigest, "buildManifest.toolchainVectorDigest"),
    privateRootReleasePlatformManifestByteLength: releaseLength,
    privateRootReleasePlatformManifestRawSha256: digest(
      row.privateRootReleasePlatformManifestRawSha256,
      "buildManifest.privateRootReleasePlatformManifestRawSha256",
    ),
    privateRootReleasePlatformManifestBytes: releaseBytes,
    privateRootCiPlatformManifestByteLength: ciLength,
    privateRootCiPlatformManifestRawSha256: digest(
      row.privateRootCiPlatformManifestRawSha256,
      "buildManifest.privateRootCiPlatformManifestRawSha256",
    ),
    privateRootCiPlatformManifestBytes: ciBytes,
    moduleCount,
    modules,
    moduleVectorDigest: digest(row.moduleVectorDigest, "buildManifest.moduleVectorDigest"),
    entryModuleIndex: parseNonNegativeSafeInteger(
      row.entryModuleIndex,
      "buildManifest.entryModuleIndex",
    ),
    closureCount,
    closures,
    closureVectorDigest: digest(row.closureVectorDigest, "buildManifest.closureVectorDigest"),
    generatedSurfaceArtifactDigest: digest(
      row.generatedSurfaceArtifactDigest,
      "buildManifest.generatedSurfaceArtifactDigest",
    ),
    buildRouteRegistryArtifactDigest: digest(
      row.buildRouteRegistryArtifactDigest,
      "buildManifest.buildRouteRegistryArtifactDigest",
    ),
    normalizedMetafileByteLength: metafileLength,
    normalizedMetafileRawSha256: digest(
      row.normalizedMetafileRawSha256,
      "buildManifest.normalizedMetafileRawSha256",
    ),
    normalizedMetafileBytes: metafileBytes,
    frontDoorExecutableByteLength: parseBoundedPositive(
      row.frontDoorExecutableByteLength,
      8_388_608,
      "buildManifest.frontDoorExecutableByteLength",
    ),
    frontDoorExecutableRawSha256: digest(
      row.frontDoorExecutableRawSha256,
      "buildManifest.frontDoorExecutableRawSha256",
    ),
    frontDoorExecutableManifestArtifactDigest: digest(
      row.frontDoorExecutableManifestArtifactDigest,
      "buildManifest.frontDoorExecutableManifestArtifactDigest",
    ),
    buildInputRootDigest: digest(row.buildInputRootDigest, "buildManifest.buildInputRootDigest"),
  });
}

async function toolchainItemDigest(row: FrontDoorBuildToolchainItemV1): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writer.str(TOOLCHAIN_ITEM_DIGEST_DOMAIN);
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
  return rawDigest(writer.finish());
}

async function toolchainVectorDigest(
  rows: readonly FrontDoorBuildToolchainItemV1[],
): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writer.str(TOOLCHAIN_VECTOR_DIGEST_DOMAIN);
  writer.uint(13);
  for (const row of rows) writeDigest(writer, row.itemDigest);
  return rawDigest(writer.finish());
}

async function moduleDigest(row: FrontDoorBuildModuleV1): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writer.str(MODULE_DIGEST_DOMAIN);
  writer.uint(row.moduleIndex);
  writer.str(row.moduleKind);
  writer.str(row.moduleId);
  writer.str(row.mediaType);
  writer.uint(row.contentByteLength);
  writer.bytes(row.contentBytes);
  writer.uint(row.dependencyCount);
  for (const dependency of row.dependencyIndexes) writer.uint(dependency);
  return rawDigest(writer.finish());
}

async function moduleVectorDigest(rows: readonly FrontDoorBuildModuleV1[]): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writer.str(MODULE_VECTOR_DIGEST_DOMAIN);
  writer.uint(rows.length);
  for (const row of rows) writeDigest(writer, row.moduleDigest);
  return rawDigest(writer.finish());
}

async function closureDigest(
  row: FrontDoorCodeClosureV1,
  toolchainDigest: A1Digest,
  modules: readonly FrontDoorBuildModuleV1[],
): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writer.str(CLOSURE_DIGEST_DOMAIN);
  writer.uint(row.closureIndex);
  writer.str(row.closureKind);
  writer.uint(row.rootModuleIndex);
  writer.str(row.exportSymbol);
  writeDigest(writer, toolchainDigest);
  writer.uint(row.reachableModuleCount);
  for (const index of row.reachableModuleIndexes) {
    const module = modules[index];
    if (module === undefined) reject("buildManifest.closures", "selects a missing module");
    writer.uint(index);
    writeDigest(writer, module.moduleDigest);
  }
  return rawDigest(writer.finish());
}

async function closureVectorDigest(rows: readonly FrontDoorCodeClosureV1[]): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writer.str(CLOSURE_VECTOR_DIGEST_DOMAIN);
  writer.uint(rows.length);
  for (const row of rows) writeDigest(writer, row.closureDigest);
  return rawDigest(writer.finish());
}

function decodeNormalizedMetafile(value: Uint8Array<ArrayBuffer>): NormalizedEsbuildMetafileV1 {
  const reader = new StrictReader(value, 1_048_576, "normalizedMetafileBytes");
  const schemaId = reader.str("normalizedMetafile.schemaId");
  const schemaVersion = reader.uint("normalizedMetafile.schemaVersion");
  const inputCount = reader.count("normalizedMetafile.inputCount", 4_096, 60);
  const inputs: NormalizedMetafileInputV1[] = [];
  for (let inputIndex = 0; inputIndex < inputCount; inputIndex++) {
    const encodedInputIndex = reader.uint(`normalizedMetafile.inputs[${inputIndex}].inputIndex`);
    const moduleIndex = reader.uint(`normalizedMetafile.inputs[${inputIndex}].moduleIndex`);
    const sourceByteLength = reader.uint(
      `normalizedMetafile.inputs[${inputIndex}].sourceByteLength`,
    );
    const importCount = reader.count(
      `normalizedMetafile.inputs[${inputIndex}].importCount`,
      256,
      44,
    );
    const imports: NormalizedMetafileImportV1[] = [];
    for (let importIndex = 0; importIndex < importCount; importIndex++) {
      imports.push({
        importIndex: reader.uint(
          `normalizedMetafile.inputs[${inputIndex}].imports[${importIndex}].importIndex`,
        ),
        dependencyModuleIndex: reader.uint(
          `normalizedMetafile.inputs[${inputIndex}].imports[${importIndex}].dependencyModuleIndex`,
        ),
        importKind: reader.str(
          `normalizedMetafile.inputs[${inputIndex}].imports[${importIndex}].importKind`,
        ) as "import-statement",
      });
    }
    inputs.push({
      inputIndex: encodedInputIndex,
      moduleIndex,
      sourceByteLength,
      importCount,
      imports,
    });
  }
  const outputLogicalPath = reader.str("normalizedMetafile.outputLogicalPath");
  const entryModuleIndex = reader.uint("normalizedMetafile.entryModuleIndex");
  const outputByteLength = reader.uint("normalizedMetafile.outputByteLength");
  const contributionCount = reader.count("normalizedMetafile.contributionCount", 4_096, 36);
  const contributions: NormalizedMetafileOutputContributionV1[] = [];
  for (let contributionIndex = 0; contributionIndex < contributionCount; contributionIndex++) {
    contributions.push({
      contributionIndex: reader.uint(
        `normalizedMetafile.contributions[${contributionIndex}].contributionIndex`,
      ),
      moduleIndex: reader.uint(
        `normalizedMetafile.contributions[${contributionIndex}].moduleIndex`,
      ),
      bytesInOutput: reader.uint(
        `normalizedMetafile.contributions[${contributionIndex}].bytesInOutput`,
      ),
    });
  }
  reader.finish();
  if (
    schemaId !== "remote-claw/normalized-esbuild-metafile/v1" ||
    schemaVersion !== 1 ||
    outputLogicalPath !== "front-door.mjs"
  ) {
    reject("normalizedMetafile", "must use the selected schema/version/output path");
  }
  return frozen({
    schemaId,
    schemaVersion,
    inputCount,
    inputs: Object.freeze(
      inputs.map((input) =>
        frozen({ ...input, imports: Object.freeze(input.imports.map(frozen)) }),
      ),
    ),
    outputLogicalPath,
    entryModuleIndex,
    outputByteLength,
    contributionCount,
    contributions: Object.freeze(contributions.map(frozen)),
  }) as NormalizedEsbuildMetafileV1;
}

function validateModuleGraph(value: FrontDoorBuildClosureManifestV1): void {
  const entry = value.modules[value.entryModuleIndex];
  if (entry?.moduleId !== "src/front-door.ts")
    reject("buildManifest.entryModuleIndex", "must select src/front-door.ts");
  const ready = new Set<number>();
  const indegrees = value.modules.map((module) => module.dependencyCount);
  for (const module of value.modules)
    if (module.dependencyCount === 0) ready.add(module.moduleIndex);
  const order: number[] = [];
  while (ready.size > 0) {
    let selected: number | undefined;
    for (const candidate of ready) {
      if (
        selected === undefined ||
        bytewiseCompare(
          value.modules[candidate]?.moduleId ?? "",
          value.modules[selected]?.moduleId ?? "",
        ) < 0
      )
        selected = candidate;
    }
    if (selected === undefined) break;
    ready.delete(selected);
    order.push(selected);
    for (const dependent of value.modules) {
      if (dependent.dependencyIndexes.includes(selected)) {
        const next = (indegrees[dependent.moduleIndex] ?? 0) - 1;
        indegrees[dependent.moduleIndex] = next;
        if (next === 0) ready.add(dependent.moduleIndex);
      }
    }
  }
  if (
    order.length !== value.modules.length ||
    order.some((moduleIndex, index) => moduleIndex !== index)
  ) {
    reject("buildManifest.modules", "must use the unique bytewise Kahn topological order");
  }
  const reachable = new Set<number>();
  const pending = [value.entryModuleIndex];
  while (pending.length > 0) {
    const index = pending.pop();
    if (index === undefined || reachable.has(index)) continue;
    reachable.add(index);
    for (const dependency of value.modules[index]?.dependencyIndexes ?? [])
      pending.push(dependency);
  }
  if (reachable.size !== value.modules.length)
    reject("buildManifest.modules", "every module must be reachable from the entry module");
}

function validateClosureGraph(value: FrontDoorBuildClosureManifestV1): void {
  for (const closure of value.closures) {
    const reachable = new Set<number>();
    const pending = [closure.rootModuleIndex];
    while (pending.length > 0) {
      const index = pending.pop();
      if (index === undefined || reachable.has(index)) continue;
      reachable.add(index);
      for (const dependency of value.modules[index]?.dependencyIndexes ?? [])
        pending.push(dependency);
    }
    const expected = [...reachable].sort((left, right) => left - right);
    if (
      expected.length !== closure.reachableModuleIndexes.length ||
      expected.some((selected, index) => selected !== closure.reachableModuleIndexes[index])
    ) {
      reject(
        `buildManifest.closures[${closure.closureIndex}].reachableModuleIndexes`,
        "must equal the exact transitive dependency closure",
      );
    }
  }
}

function validateNormalizedMetafile(
  value: FrontDoorBuildClosureManifestV1,
): NormalizedEsbuildMetafileV1 {
  const metafile = decodeNormalizedMetafile(value.normalizedMetafileBytes);
  const nonBuiltin = value.modules.filter((module) => module.moduleKind !== "runtime_builtin");
  if (
    metafile.inputCount !== nonBuiltin.length ||
    metafile.contributionCount !== nonBuiltin.length
  ) {
    reject("normalizedMetafile", "must contain every non-builtin module exactly once");
  }
  for (let inputIndex = 0; inputIndex < nonBuiltin.length; inputIndex++) {
    const module = nonBuiltin[inputIndex];
    const input = metafile.inputs[inputIndex];
    const contribution = metafile.contributions[inputIndex];
    if (module === undefined || input === undefined || contribution === undefined)
      reject("normalizedMetafile", "is incomplete");
    if (
      input.inputIndex !== inputIndex ||
      input.moduleIndex !== module.moduleIndex ||
      input.sourceByteLength !== module.contentByteLength
    ) {
      reject(`normalizedMetafile.inputs[${inputIndex}]`, "must equal its selected module");
    }
    if (
      input.importCount !== module.dependencyCount ||
      input.imports.length !== module.dependencyIndexes.length
    ) {
      reject(
        `normalizedMetafile.inputs[${inputIndex}].imports`,
        "must equal module dependency count",
      );
    }
    for (let importIndex = 0; importIndex < input.imports.length; importIndex++) {
      const selected = input.imports[importIndex];
      if (
        selected?.importIndex !== importIndex ||
        selected.dependencyModuleIndex !== module.dependencyIndexes[importIndex] ||
        selected.importKind !== "import-statement"
      ) {
        reject(
          `normalizedMetafile.inputs[${inputIndex}].imports[${importIndex}]`,
          "must equal its module dependency edge",
        );
      }
    }
    if (
      contribution.contributionIndex !== inputIndex ||
      contribution.moduleIndex !== module.moduleIndex
    ) {
      reject(`normalizedMetafile.contributions[${inputIndex}]`, "must equal its selected module");
    }
  }
  if (
    metafile.entryModuleIndex !== value.entryModuleIndex ||
    metafile.outputByteLength !== value.frontDoorExecutableByteLength
  ) {
    reject("normalizedMetafile", "entry and output length must equal B");
  }
  return metafile;
}

async function buildInputRootDigest(value: FrontDoorBuildClosureManifestV1): Promise<A1Digest> {
  const writer = new CanonicalWriter();
  writer.str(BUILD_INPUT_ROOT_DIGEST_DOMAIN);
  writer.str(value.frontDoorBuildTargetId);
  writer.str(value.frontDoorExecutableFormat);
  writer.str(value.nodeRuntimeVersion);
  writer.str(value.pnpmVersion);
  writer.str(value.esbuildVersion);
  writeDigest(writer, value.toolchainVectorDigest);
  writeDigest(writer, value.moduleVectorDigest);
  writeDigest(writer, value.closureVectorDigest);
  writeDigest(writer, value.generatedSurfaceArtifactDigest);
  writeDigest(writer, value.buildRouteRegistryArtifactDigest);
  writer.uint(value.normalizedMetafileByteLength);
  writeDigest(writer, value.normalizedMetafileRawSha256);
  writer.uint(value.frontDoorExecutableByteLength);
  writeDigest(writer, value.frontDoorExecutableRawSha256);
  writeDigest(writer, value.frontDoorExecutableManifestArtifactDigest);
  return rawDigest(writer.finish());
}

async function validateBuildManifest(
  value: FrontDoorBuildClosureManifestV1,
): Promise<FrontDoorBuildClosureManifestV1> {
  validateModuleGraph(value);
  validateClosureGraph(value);
  validateNormalizedMetafile(value);
  for (const item of value.toolchainItems)
    sameDigest(
      item.itemDigest,
      await toolchainItemDigest(item),
      `buildManifest.toolchainItems[${item.itemIndex}].itemDigest`,
    );
  sameDigest(
    value.toolchainVectorDigest,
    await toolchainVectorDigest(value.toolchainItems),
    "buildManifest.toolchainVectorDigest",
  );
  for (const module of value.modules)
    sameDigest(
      module.moduleDigest,
      await moduleDigest(module),
      `buildManifest.modules[${module.moduleIndex}].moduleDigest`,
    );
  sameDigest(
    value.moduleVectorDigest,
    await moduleVectorDigest(value.modules),
    "buildManifest.moduleVectorDigest",
  );
  for (const closure of value.closures)
    sameDigest(
      closure.closureDigest,
      await closureDigest(closure, value.toolchainVectorDigest, value.modules),
      `buildManifest.closures[${closure.closureIndex}].closureDigest`,
    );
  sameDigest(
    value.closureVectorDigest,
    await closureVectorDigest(value.closures),
    "buildManifest.closureVectorDigest",
  );
  sameDigest(
    value.privateRootReleasePlatformManifestRawSha256,
    await rawDigest(value.privateRootReleasePlatformManifestBytes),
    "buildManifest.privateRootReleasePlatformManifestRawSha256",
  );
  sameDigest(
    value.privateRootCiPlatformManifestRawSha256,
    await rawDigest(value.privateRootCiPlatformManifestBytes),
    "buildManifest.privateRootCiPlatformManifestRawSha256",
  );
  sameDigest(
    value.normalizedMetafileRawSha256,
    await rawDigest(value.normalizedMetafileBytes),
    "buildManifest.normalizedMetafileRawSha256",
  );
  const release = await decodeE1b3PrivateRootPlatformManifest(
    value.privateRootReleasePlatformManifestBytes,
  );
  const ci = await decodeE1b3PrivateRootPlatformManifest(value.privateRootCiPlatformManifestBytes);
  if (release.targetArchitecture !== "arm64" || ci.targetArchitecture !== "x64")
    reject(
      "buildManifest.privateRootPlatformManifestBytes",
      "must contain arm64 then x64 manifests",
    );
  const sourceItem = value.toolchainItems[8];
  const releaseItem = value.toolchainItems[9];
  const ciItem = value.toolchainItems[10];
  const releaseManifestItem = value.toolchainItems[11];
  const ciManifestItem = value.toolchainItems[12];
  if (
    sourceItem === undefined ||
    releaseItem === undefined ||
    ciItem === undefined ||
    releaseManifestItem === undefined ||
    ciManifestItem === undefined
  )
    reject("buildManifest.toolchainItems", "is incomplete");
  for (const manifest of [release, ci]) {
    if (
      manifest.gateSourceByteLength !== sourceItem.contentByteLength ||
      manifest.gateSourceRawSha256 !== sourceItem.contentSha256
    )
      reject("buildManifest.toolchainItems[8]", "must equal both platform gate-source tuples");
  }
  if (
    release.gateExecutableByteLength !== releaseItem.contentByteLength ||
    release.gateExecutableRawSha256 !== releaseItem.contentSha256
  )
    reject("buildManifest.toolchainItems[9]", "must equal release gate tuple");
  if (
    ci.gateExecutableByteLength !== ciItem.contentByteLength ||
    ci.gateExecutableRawSha256 !== ciItem.contentSha256
  )
    reject("buildManifest.toolchainItems[10]", "must equal CI gate tuple");
  if (
    releaseManifestItem.contentByteLength !== value.privateRootReleasePlatformManifestByteLength ||
    releaseManifestItem.contentSha256 !== value.privateRootReleasePlatformManifestRawSha256
  )
    reject("buildManifest.toolchainItems[11]", "must equal release platform bytes");
  if (
    ciManifestItem.contentByteLength !== value.privateRootCiPlatformManifestByteLength ||
    ciManifestItem.contentSha256 !== value.privateRootCiPlatformManifestRawSha256
  )
    reject("buildManifest.toolchainItems[12]", "must equal CI platform bytes");
  const nodeRelease = value.toolchainItems[0];
  const nodeCi = value.toolchainItems[1];
  const nativeArm = value.toolchainItems[4];
  const nativeCi = value.toolchainItems[5];
  if (
    nodeRelease === undefined ||
    nodeCi === undefined ||
    nativeArm === undefined ||
    nativeCi === undefined
  )
    reject("buildManifest.toolchainItems", "is incomplete");
  const selfLinks = [
    [release.elfConsumers[0], nodeRelease.contentByteLength, nodeRelease.contentSha256],
    [
      release.elfConsumers[2],
      nativeArm.selectedExecutableEntries[0]?.fileByteLength,
      nativeArm.selectedExecutableEntries[0]?.rawFileSha256,
    ],
    [ci.elfConsumers[0], nodeCi.contentByteLength, nodeCi.contentSha256],
    [
      ci.elfConsumers[1],
      nativeCi.selectedExecutableEntries[0]?.fileByteLength,
      nativeCi.selectedExecutableEntries[0]?.rawFileSha256,
    ],
  ] as const;
  for (const [consumer, length, hash] of selfLinks)
    if (
      consumer === undefined ||
      consumer.executableByteLength !== length ||
      consumer.executableRawSha256 !== hash
    )
      reject(
        "buildManifest.privateRootPlatformManifestBytes",
        "must bind each self-contained consumer tuple",
      );
  sameDigest(
    value.buildInputRootDigest,
    await buildInputRootDigest(value),
    "buildManifest.buildInputRootDigest",
  );
  return value;
}

function writeToolchainItem(writer: CanonicalWriter, row: FrontDoorBuildToolchainItemV1): void {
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
  writeDigest(writer, row.itemDigest);
}

function writeModule(writer: CanonicalWriter, row: FrontDoorBuildModuleV1): void {
  writer.uint(row.moduleIndex);
  writer.str(row.moduleKind);
  writer.str(row.moduleId);
  writer.str(row.mediaType);
  writer.uint(row.contentByteLength);
  writer.bytes(row.contentBytes);
  writer.uint(row.dependencyCount);
  for (const dependency of row.dependencyIndexes) writer.uint(dependency);
  writeDigest(writer, row.moduleDigest);
}

function writeClosure(writer: CanonicalWriter, row: FrontDoorCodeClosureV1): void {
  writer.uint(row.closureIndex);
  writer.str(row.closureKind);
  writer.uint(row.rootModuleIndex);
  writer.str(row.exportSymbol);
  writer.uint(row.reachableModuleCount);
  for (const index of row.reachableModuleIndexes) writer.uint(index);
  writeDigest(writer, row.closureDigest);
}

function encodeParsedBuildManifest(
  value: FrontDoorBuildClosureManifestV1,
): Uint8Array<ArrayBuffer> {
  const writer = new CanonicalWriter();
  writer.str(value.schemaId);
  writer.uint(value.schemaVersion);
  writer.str(value.descriptor.product);
  writer.str(value.descriptor.access);
  writer.str(value.engineVersion);
  writer.str(value.targetOperatingSystem);
  writer.str(value.targetArchitecture);
  writer.str(value.frontDoorBuildTargetId);
  writer.str(value.frontDoorExecutableFormat);
  writer.str(value.nodeRuntimeVersion);
  writer.str(value.pnpmVersion);
  writer.str(value.esbuildVersion);
  writer.uint(value.toolchainItemCount);
  for (const item of value.toolchainItems) writeToolchainItem(writer, item);
  writeDigest(writer, value.toolchainVectorDigest);
  writer.uint(value.privateRootReleasePlatformManifestByteLength);
  writeDigest(writer, value.privateRootReleasePlatformManifestRawSha256);
  writer.bytes(value.privateRootReleasePlatformManifestBytes);
  writer.uint(value.privateRootCiPlatformManifestByteLength);
  writeDigest(writer, value.privateRootCiPlatformManifestRawSha256);
  writer.bytes(value.privateRootCiPlatformManifestBytes);
  writer.uint(value.moduleCount);
  for (const module of value.modules) writeModule(writer, module);
  writeDigest(writer, value.moduleVectorDigest);
  writer.uint(value.entryModuleIndex);
  writer.uint(value.closureCount);
  for (const closure of value.closures) writeClosure(writer, closure);
  writeDigest(writer, value.closureVectorDigest);
  writeDigest(writer, value.generatedSurfaceArtifactDigest);
  writeDigest(writer, value.buildRouteRegistryArtifactDigest);
  writer.uint(value.normalizedMetafileByteLength);
  writeDigest(writer, value.normalizedMetafileRawSha256);
  writer.bytes(value.normalizedMetafileBytes);
  writer.uint(value.frontDoorExecutableByteLength);
  writeDigest(writer, value.frontDoorExecutableRawSha256);
  writeDigest(writer, value.frontDoorExecutableManifestArtifactDigest);
  writeDigest(writer, value.buildInputRootDigest);
  const bytes = canonicalByteSnapshot(writer.finish());
  if (bytes.byteLength > MAX_FRONT_DOOR_BUILD_CLOSURE_MANIFEST_BYTES)
    reject("buildManifestBytes", "is oversized");
  return bytes;
}

export async function parseFrontDoorBuildClosureManifest(
  value: unknown,
): Promise<FrontDoorBuildClosureManifestV1> {
  return validateBuildManifest(captureBuildManifest(value));
}

export async function encodeFrontDoorBuildClosureManifest(
  value: unknown,
): Promise<Uint8Array<ArrayBuffer>> {
  return encodeParsedBuildManifest(await parseFrontDoorBuildClosureManifest(value));
}

function readToolchainItems(
  reader: StrictReader,
  count: number,
): readonly FrontDoorBuildToolchainItemV1[] {
  const rows: FrontDoorBuildToolchainItemV1[] = [];
  for (let index = 0; index < count; index++) {
    const field = `buildManifest.toolchainItems[${index}]`;
    const itemIndex = reader.uint(`${field}.itemIndex`);
    const role = reader.str(`${field}.role`);
    const version = reader.str(`${field}.version`);
    const platform = reader.str(`${field}.platform`);
    const contentKind = reader.str(`${field}.contentKind`);
    const contentByteLength = reader.uint(`${field}.contentByteLength`);
    const contentSha256 = reader.digest(`${field}.contentSha256`);
    const selectedExecutableEntryCount = reader.count(
      `${field}.selectedExecutableEntryCount`,
      1,
      80,
    );
    const selectedExecutableEntries: FrontDoorBuildToolchainExecutableEntryV1[] = [];
    for (let entryIndex = 0; entryIndex < selectedExecutableEntryCount; entryIndex++) {
      selectedExecutableEntries.push({
        relativePosixPath: reader.str(
          `${field}.selectedExecutableEntries[${entryIndex}].relativePosixPath`,
          4_095,
        ),
        normalizedMode: reader.uint(
          `${field}.selectedExecutableEntries[${entryIndex}].normalizedMode`,
        ) as 292 | 365,
        fileByteLength: reader.uint(
          `${field}.selectedExecutableEntries[${entryIndex}].fileByteLength`,
        ),
        rawFileSha256: reader.digest(
          `${field}.selectedExecutableEntries[${entryIndex}].rawFileSha256`,
        ),
      });
    }
    rows.push({
      itemIndex,
      role: role as FrontDoorBuildToolchainItemV1["role"],
      version,
      platform: platform as FrontDoorBuildToolchainItemV1["platform"],
      contentKind: contentKind as FrontDoorBuildToolchainItemV1["contentKind"],
      contentByteLength,
      contentSha256,
      selectedExecutableEntryCount,
      selectedExecutableEntries,
      itemDigest: reader.digest(`${field}.itemDigest`),
    });
  }
  return rows;
}

function readModules(reader: StrictReader, count: number): readonly FrontDoorBuildModuleV1[] {
  const rows: FrontDoorBuildModuleV1[] = [];
  for (let index = 0; index < count; index++) {
    const field = `buildManifest.modules[${index}]`;
    const moduleIndex = reader.uint(`${field}.moduleIndex`);
    const moduleKind = reader.str(`${field}.moduleKind`);
    const moduleId = reader.str(`${field}.moduleId`, 512);
    const mediaType = reader.str(`${field}.mediaType`);
    const contentByteLength = reader.uint(`${field}.contentByteLength`);
    const contentBytes = reader.bytes(`${field}.contentBytes`, { max: 1_048_576 });
    const dependencyCount = reader.count(`${field}.dependencyCount`, 256, 12);
    const dependencyIndexes: number[] = [];
    for (let dependencyIndex = 0; dependencyIndex < dependencyCount; dependencyIndex++)
      dependencyIndexes.push(reader.uint(`${field}.dependencyIndexes[${dependencyIndex}]`));
    rows.push({
      moduleIndex,
      moduleKind: moduleKind as FrontDoorBuildModuleV1["moduleKind"],
      moduleId,
      mediaType: mediaType as FrontDoorBuildModuleV1["mediaType"],
      contentByteLength,
      contentBytes,
      dependencyCount,
      dependencyIndexes,
      moduleDigest: reader.digest(`${field}.moduleDigest`),
    });
  }
  return rows;
}

function readClosures(reader: StrictReader, count: number): readonly FrontDoorCodeClosureV1[] {
  const rows: FrontDoorCodeClosureV1[] = [];
  for (let index = 0; index < count; index++) {
    const field = `buildManifest.closures[${index}]`;
    const closureIndex = reader.uint(`${field}.closureIndex`);
    const closureKind = reader.str(`${field}.closureKind`);
    const rootModuleIndex = reader.uint(`${field}.rootModuleIndex`);
    const exportSymbol = reader.str(`${field}.exportSymbol`, 256);
    const reachableModuleCount = reader.count(`${field}.reachableModuleCount`, 4_096, 12);
    const reachableModuleIndexes: number[] = [];
    for (let reachableIndex = 0; reachableIndex < reachableModuleCount; reachableIndex++)
      reachableModuleIndexes.push(
        reader.uint(`${field}.reachableModuleIndexes[${reachableIndex}]`),
      );
    rows.push({
      closureIndex,
      closureKind: closureKind as FrontDoorCodeClosureV1["closureKind"],
      rootModuleIndex,
      exportSymbol,
      reachableModuleCount,
      reachableModuleIndexes,
      closureDigest: reader.digest(`${field}.closureDigest`),
    });
  }
  return rows;
}

export async function decodeFrontDoorBuildClosureManifest(
  value: Uint8Array,
): Promise<FrontDoorBuildClosureManifestV1> {
  const source = boundedBytes(
    value,
    1,
    MAX_FRONT_DOOR_BUILD_CLOSURE_MANIFEST_BYTES,
    "buildManifestBytes",
  );
  const reader = new StrictReader(
    source,
    MAX_FRONT_DOOR_BUILD_CLOSURE_MANIFEST_BYTES,
    "buildManifestBytes",
  );
  const prefix = {
    schemaId: reader.str("buildManifest.schemaId"),
    schemaVersion: reader.uint("buildManifest.schemaVersion"),
    descriptor: {
      product: reader.str("buildManifest.descriptor.product"),
      access: reader.str("buildManifest.descriptor.access"),
    },
    engineVersion: reader.str("buildManifest.engineVersion", 256),
    targetOperatingSystem: reader.str("buildManifest.targetOperatingSystem"),
    targetArchitecture: reader.str("buildManifest.targetArchitecture"),
    frontDoorBuildTargetId: reader.str("buildManifest.frontDoorBuildTargetId"),
    frontDoorExecutableFormat: reader.str("buildManifest.frontDoorExecutableFormat"),
    nodeRuntimeVersion: reader.str("buildManifest.nodeRuntimeVersion"),
    pnpmVersion: reader.str("buildManifest.pnpmVersion"),
    esbuildVersion: reader.str("buildManifest.esbuildVersion"),
  };
  const toolchainItemCount = reader.count("buildManifest.toolchainItemCount", 13, 120);
  const toolchainItems = readToolchainItems(reader, toolchainItemCount);
  const toolchainVectorDigestValue = reader.digest("buildManifest.toolchainVectorDigest");
  const privateRootReleasePlatformManifestByteLength = reader.uint(
    "buildManifest.privateRootReleasePlatformManifestByteLength",
  );
  const privateRootReleasePlatformManifestRawSha256 = reader.digest(
    "buildManifest.privateRootReleasePlatformManifestRawSha256",
  );
  const privateRootReleasePlatformManifestBytes = reader.bytes(
    "buildManifest.privateRootReleasePlatformManifestBytes",
    { min: 1, max: MAX_E1B3_PRIVATE_ROOT_PLATFORM_MANIFEST_BYTES },
  );
  const privateRootCiPlatformManifestByteLength = reader.uint(
    "buildManifest.privateRootCiPlatformManifestByteLength",
  );
  const privateRootCiPlatformManifestRawSha256 = reader.digest(
    "buildManifest.privateRootCiPlatformManifestRawSha256",
  );
  const privateRootCiPlatformManifestBytes = reader.bytes(
    "buildManifest.privateRootCiPlatformManifestBytes",
    { min: 1, max: MAX_E1B3_PRIVATE_ROOT_PLATFORM_MANIFEST_BYTES },
  );
  const moduleCount = reader.count("buildManifest.moduleCount", 4_096, 100);
  const modules = readModules(reader, moduleCount);
  const moduleVectorDigestValue = reader.digest("buildManifest.moduleVectorDigest");
  const entryModuleIndex = reader.uint("buildManifest.entryModuleIndex");
  const closureCount = reader.count("buildManifest.closureCount", 12_288, 100);
  const closures = readClosures(reader, closureCount);
  const closureVectorDigestValue = reader.digest("buildManifest.closureVectorDigest");
  const suffix = {
    generatedSurfaceArtifactDigest: reader.digest("buildManifest.generatedSurfaceArtifactDigest"),
    buildRouteRegistryArtifactDigest: reader.digest(
      "buildManifest.buildRouteRegistryArtifactDigest",
    ),
    normalizedMetafileByteLength: reader.uint("buildManifest.normalizedMetafileByteLength"),
    normalizedMetafileRawSha256: reader.digest("buildManifest.normalizedMetafileRawSha256"),
    normalizedMetafileBytes: reader.bytes("buildManifest.normalizedMetafileBytes", {
      min: 1,
      max: 1_048_576,
    }),
    frontDoorExecutableByteLength: reader.uint("buildManifest.frontDoorExecutableByteLength"),
    frontDoorExecutableRawSha256: reader.digest("buildManifest.frontDoorExecutableRawSha256"),
    frontDoorExecutableManifestArtifactDigest: reader.digest(
      "buildManifest.frontDoorExecutableManifestArtifactDigest",
    ),
    buildInputRootDigest: reader.digest("buildManifest.buildInputRootDigest"),
  };
  reader.finish();
  const parsed = await parseFrontDoorBuildClosureManifest({
    ...prefix,
    toolchainItemCount,
    toolchainItems,
    toolchainVectorDigest: toolchainVectorDigestValue,
    privateRootReleasePlatformManifestByteLength,
    privateRootReleasePlatformManifestRawSha256,
    privateRootReleasePlatformManifestBytes,
    privateRootCiPlatformManifestByteLength,
    privateRootCiPlatformManifestRawSha256,
    privateRootCiPlatformManifestBytes,
    moduleCount,
    modules,
    moduleVectorDigest: moduleVectorDigestValue,
    entryModuleIndex,
    closureCount,
    closures,
    closureVectorDigest: closureVectorDigestValue,
    ...suffix,
  });
  if (!timingSafeEqual(encodeParsedBuildManifest(parsed), source))
    reject("buildManifestBytes", "must use the exact canonical encoding");
  return parsed;
}

export interface CanonicalListenerEvidenceArtifact<
  Role extends
    | "listener.front_door_build_manifest"
    | "listener.generated_surface"
    | "listener.build_route_registry"
    | "listener.measured_dispatch_table",
  Evidence,
> {
  readonly canonicalBytes: ProtectedByteSnapshot;
  readonly evidence: Evidence;
  readonly commitment: NativeEvidenceArtifactCommitmentV1<Role>;
}

async function canonicalListenerArtifact<
  Role extends
    | "listener.front_door_build_manifest"
    | "listener.generated_surface"
    | "listener.build_route_registry"
    | "listener.measured_dispatch_table",
  Evidence,
>(
  value: unknown,
  role: Role,
  encode: (input: unknown) => Promise<Uint8Array<ArrayBuffer>>,
  decode: (input: Uint8Array) => Promise<Evidence>,
): Promise<CanonicalListenerEvidenceArtifact<Role, Evidence>> {
  const canonicalBytes = await encode(value);
  const evidence = await decode(canonicalBytes);
  const artifactDigest = await nativeBindingAuthorityArtifactDigest(canonicalBytes);
  const commitment = parseNativeEvidenceArtifactCommitment(
    {
      role,
      artifactSchemaId: NATIVE_BINDING_AUTHORITY_ARTIFACT_SPECS[role].artifactSchemaId,
      artifactDigest,
      byteLength: canonicalBytes.byteLength,
    },
    role,
  );
  return frozen({
    canonicalBytes: ProtectedByteSnapshot.from(canonicalBytes),
    evidence,
    commitment,
  });
}

export function canonicalFrontDoorBuildClosureManifestArtifact(
  value: unknown,
): Promise<
  CanonicalListenerEvidenceArtifact<
    "listener.front_door_build_manifest",
    FrontDoorBuildClosureManifestV1
  >
> {
  return canonicalListenerArtifact(
    value,
    "listener.front_door_build_manifest",
    encodeFrontDoorBuildClosureManifest,
    decodeFrontDoorBuildClosureManifest,
  );
}

export function canonicalNativeGeneratedOpenApiSurfaceArtifact(
  value: unknown,
): Promise<
  CanonicalListenerEvidenceArtifact<"listener.generated_surface", NativeGeneratedOpenApiSurfaceV1>
> {
  return canonicalListenerArtifact(
    value,
    "listener.generated_surface",
    encodeNativeGeneratedOpenApiSurface,
    decodeNativeGeneratedOpenApiSurface,
  );
}

export function canonicalNativeListenerBuildRouteRegistryArtifact(
  value: unknown,
): Promise<
  CanonicalListenerEvidenceArtifact<
    "listener.build_route_registry",
    NativeListenerBuildRouteRegistryV1
  >
> {
  return canonicalListenerArtifact(
    value,
    "listener.build_route_registry",
    encodeNativeListenerBuildRouteRegistry,
    decodeNativeListenerBuildRouteRegistry,
  );
}

export function canonicalNativeListenerMeasuredDispatchTableArtifact(
  value: unknown,
): Promise<
  CanonicalListenerEvidenceArtifact<
    "listener.measured_dispatch_table",
    NativeListenerMeasuredDispatchTableV1
  >
> {
  return canonicalListenerArtifact(
    value,
    "listener.measured_dispatch_table",
    encodeNativeListenerMeasuredDispatchTable,
    decodeNativeListenerMeasuredDispatchTable,
  );
}

// Compile-time closure: E1b3's implemented schema literals and strict bounds equal E1a's registry.
const _buildSchemaClosure: (typeof NATIVE_BINDING_AUTHORITY_ARTIFACT_SPECS)["listener.front_door_build_manifest"]["artifactSchemaId"] =
  FRONT_DOOR_BUILD_CLOSURE_MANIFEST_SCHEMA_ID;
const _surfaceSchemaClosure: (typeof NATIVE_BINDING_AUTHORITY_ARTIFACT_SPECS)["listener.generated_surface"]["artifactSchemaId"] =
  NATIVE_GENERATED_OPENAPI_SURFACE_SCHEMA_ID;
const _registrySchemaClosure: (typeof NATIVE_BINDING_AUTHORITY_ARTIFACT_SPECS)["listener.build_route_registry"]["artifactSchemaId"] =
  NATIVE_LISTENER_BUILD_ROUTE_REGISTRY_SCHEMA_ID;
const _dispatchSchemaClosure: (typeof NATIVE_BINDING_AUTHORITY_ARTIFACT_SPECS)["listener.measured_dispatch_table"]["artifactSchemaId"] =
  NATIVE_LISTENER_MEASURED_DISPATCH_TABLE_SCHEMA_ID;
const _buildBoundClosure: (typeof NATIVE_BINDING_AUTHORITY_ARTIFACT_SPECS)["listener.front_door_build_manifest"]["maxByteLength"] =
  MAX_FRONT_DOOR_BUILD_CLOSURE_MANIFEST_BYTES;
const _surfaceBoundClosure: (typeof NATIVE_BINDING_AUTHORITY_ARTIFACT_SPECS)["listener.generated_surface"]["maxByteLength"] =
  MAX_NATIVE_GENERATED_OPENAPI_SURFACE_BYTES;
const _registryBoundClosure: (typeof NATIVE_BINDING_AUTHORITY_ARTIFACT_SPECS)["listener.build_route_registry"]["maxByteLength"] =
  MAX_NATIVE_LISTENER_BUILD_ROUTE_REGISTRY_BYTES;
const _dispatchBoundClosure: (typeof NATIVE_BINDING_AUTHORITY_ARTIFACT_SPECS)["listener.measured_dispatch_table"]["maxByteLength"] =
  MAX_NATIVE_LISTENER_MEASURED_DISPATCH_TABLE_BYTES;
void _buildSchemaClosure;
void _surfaceSchemaClosure;
void _registrySchemaClosure;
void _dispatchSchemaClosure;
void _buildBoundClosure;
void _surfaceBoundClosure;
void _registryBoundClosure;
void _dispatchBoundClosure;
