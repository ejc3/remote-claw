import {
  type CompiledRouteDeclarationV1,
  FRONT_DOOR_ROLES,
  type FrontDoorRole,
  isFrontDoorRole,
  reject,
} from "./contracts.ts";

const UTF8_ENCODER = new TextEncoder();
const UTF8_DECODER = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const CONTROL_SCHEMA_ID = "remote-claw/opencode-front-door-bootstrap-control/v1";
const MEASUREMENT_SCHEMA_ID = "remote-claw/opencode-front-door-measurement-response/v1";
const READY_SCHEMA_ID = "remote-claw/opencode-front-door-serve-ready/v1";
const DECLARATION_DOMAIN = "remote-claw/compiled-front-door-route-declaration/v1";

export type BootstrapControlV1 =
  | {
      readonly schemaId: typeof CONTROL_SCHEMA_ID;
      readonly schemaVersion: 1;
      readonly mode: "measure";
      readonly role: FrontDoorRole;
      readonly challenge: Uint8Array<ArrayBuffer>;
      readonly targetOrigin: null;
    }
  | {
      readonly schemaId: typeof CONTROL_SCHEMA_ID;
      readonly schemaVersion: 1;
      readonly mode: "serve";
      readonly role: FrontDoorRole;
      readonly challenge: Uint8Array<ArrayBuffer>;
      readonly targetOrigin: string;
    };

function assertScalarString(value: string): void {
  for (let index = 0; index < value.length; index++) {
    const unit = value.charCodeAt(index);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const trailing = value.charCodeAt(index + 1);
      if (!(trailing >= 0xdc00 && trailing <= 0xdfff)) reject("string contains a lone surrogate");
      index++;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) {
      reject("string contains a lone surrogate");
    }
  }
}

export class CanonicalWriter {
  readonly #chunks: Uint8Array<ArrayBuffer>[] = [];
  #finished = false;

  #raw(value: Uint8Array): void {
    if (this.#finished) reject("canonical writer is sealed");
    this.#chunks.push(new Uint8Array(value));
  }

  bytes(value: Uint8Array): void {
    if (value.byteLength > 0xffff_ffff) reject("canonical byte field is too large");
    const prefix = new Uint8Array(4);
    new DataView(prefix.buffer).setUint32(0, value.byteLength, false);
    this.#raw(prefix);
    this.#raw(value);
  }

  str(value: string): void {
    assertScalarString(value);
    this.bytes(UTF8_ENCODER.encode(value));
  }

  uint(value: number): void {
    if (!Number.isSafeInteger(value) || value < 0 || Object.is(value, -0)) {
      reject("canonical uint must be a non-negative safe integer");
    }
    const bytes = new Uint8Array(8);
    new DataView(bytes.buffer).setBigUint64(0, BigInt(value), false);
    this.bytes(bytes);
  }

  optionalStr(value: string | null): void {
    this.#raw(Uint8Array.of(value === null ? 0 : 1));
    if (value !== null) this.str(value);
  }

  finish(): Uint8Array<ArrayBuffer> {
    if (this.#finished) reject("canonical writer is sealed");
    this.#finished = true;
    const length = this.#chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
    const result = new Uint8Array(length);
    let offset = 0;
    for (const chunk of this.#chunks) {
      result.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return result;
  }
}

export class CanonicalReader {
  readonly #bytes: Uint8Array<ArrayBuffer>;
  #offset = 0;

  constructor(value: Uint8Array, maximumBytes: number) {
    if (value.byteLength === 0 || value.byteLength > maximumBytes) {
      reject(`canonical record must contain 1..${maximumBytes} bytes`);
    }
    this.#bytes = new Uint8Array(value);
  }

  #raw(length: number): Uint8Array<ArrayBuffer> {
    if (!Number.isSafeInteger(length) || length < 0 || this.#offset + length > this.#bytes.length) {
      reject("canonical record is truncated");
    }
    const result = this.#bytes.slice(this.#offset, this.#offset + length);
    this.#offset += length;
    return result;
  }

  bytes(exactLength?: number): Uint8Array<ArrayBuffer> {
    const prefix = this.#raw(4);
    const length = new DataView(prefix.buffer).getUint32(0, false);
    if (exactLength !== undefined && length !== exactLength)
      reject("canonical byte length differs");
    return this.#raw(length);
  }

  str(): string {
    const bytes = this.bytes();
    let value: string;
    try {
      value = UTF8_DECODER.decode(bytes);
    } catch {
      return reject("canonical string is not fatal UTF-8");
    }
    assertScalarString(value);
    const roundTrip = UTF8_ENCODER.encode(value);
    if (
      roundTrip.length !== bytes.length ||
      roundTrip.some((byte, index) => byte !== bytes[index])
    ) {
      reject("canonical string is not minimally encoded UTF-8");
    }
    return value;
  }

  uint(): number {
    const bytes = this.bytes(8);
    const value = new DataView(bytes.buffer).getBigUint64(0, false);
    if (value > BigInt(Number.MAX_SAFE_INTEGER))
      reject("canonical uint exceeds safe integer range");
    return Number(value);
  }

  optionalStr(): string | null {
    const presence = this.#raw(1)[0];
    if (presence === 0) return null;
    if (presence !== 1) reject("canonical optional presence must be zero or one");
    return this.str();
  }

  finish(): void {
    if (this.#offset !== this.#bytes.length) reject("canonical record contains trailing bytes");
  }
}

export function canonicalLoopbackOrigin(value: string): {
  readonly origin: string;
  readonly port: number;
} {
  const match = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})$/.exec(value);
  if (match === null) reject("target origin must be a canonical loopback HTTP origin");
  const portText = match[1];
  if (portText === undefined) reject("target origin lacks a port");
  const port = Number(portText);
  if (!Number.isInteger(port) || port < 1 || port > 65_535 || String(port) !== portText) {
    reject("target origin port is not canonical");
  }
  return Object.freeze({ origin: value, port });
}

export function encodeBootstrapControl(value: BootstrapControlV1): Uint8Array<ArrayBuffer> {
  if (
    value.schemaId !== CONTROL_SCHEMA_ID ||
    value.schemaVersion !== 1 ||
    (value.mode !== "measure" && value.mode !== "serve") ||
    !isFrontDoorRole(value.role) ||
    value.challenge.byteLength !== 32
  ) {
    reject("bootstrap control has an invalid fixed field");
  }
  if (value.mode === "measure" && value.targetOrigin !== null) {
    reject("measure mode requires a null target origin");
  }
  if (value.mode === "serve") canonicalLoopbackOrigin(value.targetOrigin);
  const writer = new CanonicalWriter();
  writer.str(CONTROL_SCHEMA_ID);
  writer.uint(1);
  writer.str(value.mode);
  writer.str(value.role);
  writer.bytes(value.challenge);
  writer.optionalStr(value.targetOrigin);
  const bytes = writer.finish();
  if (bytes.length > 4_096) reject("bootstrap control exceeds 4,096 bytes");
  return bytes;
}

export function decodeBootstrapControl(value: Uint8Array): BootstrapControlV1 {
  const reader = new CanonicalReader(value, 4_096);
  if (reader.str() !== CONTROL_SCHEMA_ID) reject("wrong bootstrap schema");
  if (reader.uint() !== 1) reject("wrong bootstrap version");
  const mode = reader.str();
  if (mode !== "measure" && mode !== "serve") reject("wrong bootstrap mode");
  const role = reader.str();
  if (!isFrontDoorRole(role)) reject("wrong bootstrap role");
  const challenge = reader.bytes(32);
  const targetOrigin = reader.optionalStr();
  reader.finish();
  if (mode === "measure") {
    if (targetOrigin !== null) reject("measure mode requires a null target origin");
    return Object.freeze({
      schemaId: CONTROL_SCHEMA_ID,
      schemaVersion: 1,
      mode,
      role,
      challenge,
      targetOrigin,
    });
  }
  if (targetOrigin === null) reject("serve mode requires a target origin");
  canonicalLoopbackOrigin(targetOrigin);
  return Object.freeze({
    schemaId: CONTROL_SCHEMA_ID,
    schemaVersion: 1,
    mode,
    role,
    challenge,
    targetOrigin,
  });
}

export function writeCompiledDeclaration(
  writer: CanonicalWriter,
  value: CompiledRouteDeclarationV1,
): void {
  writer.str(DECLARATION_DOMAIN);
  writer.uint(value.entryIndex);
  writer.str(value.frontDoorKind);
  writer.str(value.source);
  writer.str(value.transport);
  writer.str(value.nativeMethod);
  writer.str(value.canonicalPathTemplate);
  writer.str(value.routeParserSchemaId);
  writer.str(value.pathNormalizationSchemaId);
  writer.str(value.queryParserSchemaId);
  writer.str(value.headerParserSchemaId);
  writer.str(value.bodyParserSchemaId);
  writer.str(value.surfaceBinding.kind);
  if (value.surfaceBinding.kind === "wrapper") writer.str(value.surfaceBinding.wrapperKind);
  writer.str(value.listenerSymbolId);
  writer.str(value.authorizationSymbolId);
  writer.str(value.targetSymbolId);
  writer.uint(value.registrationOrder);
  writer.uint(value.matchPriority);
  writer.str(value.fallbackOnly ? "true" : "false");
}

export function encodeMeasurementResponse(
  challenge: Uint8Array,
  role: FrontDoorRole,
  entries: readonly CompiledRouteDeclarationV1[],
): Uint8Array<ArrayBuffer> {
  if (challenge.byteLength !== 32) reject("measurement challenge must contain 32 bytes");
  const writer = new CanonicalWriter();
  writer.str(MEASUREMENT_SCHEMA_ID);
  writer.uint(1);
  writer.bytes(challenge);
  writer.str(role);
  writer.uint(entries.length);
  for (const entry of entries) writeCompiledDeclaration(writer, entry);
  const bytes = writer.finish();
  if (bytes.length > 1_048_576) reject("measurement response exceeds 1,048,576 bytes");
  return bytes;
}

export function encodeServeReady(
  challenge: Uint8Array,
  role: FrontDoorRole,
  targetOrigin: string,
): Uint8Array<ArrayBuffer> {
  if (challenge.byteLength !== 32) reject("serve challenge must contain 32 bytes");
  canonicalLoopbackOrigin(targetOrigin);
  const writer = new CanonicalWriter();
  writer.str(READY_SCHEMA_ID);
  writer.uint(1);
  writer.bytes(challenge);
  writer.str(role);
  writer.str(targetOrigin);
  writer.str("ready");
  const bytes = writer.finish();
  if (bytes.length > 4_096) reject("serve-ready response exceeds 4,096 bytes");
  return bytes;
}

export const CANONICAL_SCHEMA_IDS = Object.freeze({
  control: CONTROL_SCHEMA_ID,
  measurement: MEASUREMENT_SCHEMA_ID,
  ready: READY_SCHEMA_ID,
  declaration: DECLARATION_DOMAIN,
  roles: FRONT_DOOR_ROLES,
});
