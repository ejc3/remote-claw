import type { ParsedPromptBody } from "./contracts.ts";

const UTF8_ENCODER = new TextEncoder();
const UTF8_DECODER = new TextDecoder("utf-8", { fatal: true });
const MESSAGE_ID = /^msg_[A-Za-z0-9_-]{22}$/;

export class RequestBodyError extends TypeError {
  readonly status: 400 | 413;

  constructor(status: 400 | 413, message: string) {
    super(message);
    this.name = "RequestBodyError";
    this.status = status;
  }
}

function bodyReject(status: 400 | 413, message: string): never {
  throw new RequestBodyError(status, message);
}

function assertUnicodeScalars(value: string): void {
  for (let index = 0; index < value.length; index++) {
    const unit = value.charCodeAt(index);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const trailing = value.charCodeAt(index + 1);
      if (!(trailing >= 0xdc00 && trailing <= 0xdfff)) bodyReject(400, "JSON has a lone surrogate");
      index++;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) {
      bodyReject(400, "JSON has a lone surrogate");
    }
  }
}

export function encodeCanonicalJsonString(value: string): Uint8Array<ArrayBuffer> {
  assertUnicodeScalars(value);
  let encoded = '"';
  for (const scalar of value) {
    const codePoint = scalar.codePointAt(0);
    if (codePoint === undefined) bodyReject(400, "JSON scalar is missing");
    if (scalar === '"') encoded += '\\"';
    else if (scalar === "\\") encoded += "\\\\";
    else if (codePoint <= 0x1f) encoded += `\\u00${codePoint.toString(16).padStart(2, "0")}`;
    else encoded += scalar;
  }
  encoded += '"';
  return UTF8_ENCODER.encode(encoded);
}

function canonicalPromptBytes(messageID: string, text: string): Uint8Array<ArrayBuffer> {
  const prefix = UTF8_ENCODER.encode('{"messageID":');
  const middle = UTF8_ENCODER.encode(',"parts":[{"type":"text","text":');
  const suffix = UTF8_ENCODER.encode("}]}");
  const message = encodeCanonicalJsonString(messageID);
  const bodyText = encodeCanonicalJsonString(text);
  const result = new Uint8Array(
    prefix.length + message.length + middle.length + bodyText.length + suffix.length,
  );
  let offset = 0;
  for (const part of [prefix, message, middle, bodyText, suffix]) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

function canonicalContentLength(value: string | null): number {
  if (value === null || !/^(0|[1-9][0-9]*)$/.test(value)) {
    bodyReject(400, "Content-Length is missing or noncanonical");
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) bodyReject(400, "Content-Length exceeds the safe range");
  if (parsed > 1_048_576) bodyReject(413, "prompt body exceeds 1,048,576 bytes");
  return parsed;
}

function exactKeys(value: object, expected: readonly string[]): void {
  const keys = Object.keys(value);
  if (keys.length !== expected.length || keys.some((key, index) => key !== expected[index])) {
    bodyReject(400, "JSON keys are missing, extra, or reordered");
  }
}

export function parsePromptBody(
  contentLengthText: string | null,
  body: Uint8Array,
): ParsedPromptBody {
  const declaredLength = canonicalContentLength(contentLengthText);
  if (body.byteLength > 1_048_576) bodyReject(413, "prompt body exceeds 1,048,576 bytes");
  if (body.byteLength !== declaredLength)
    bodyReject(400, "prompt body length differs from Content-Length");
  if (body.length >= 3 && body[0] === 0xef && body[1] === 0xbb && body[2] === 0xbf) {
    bodyReject(400, "prompt body has a UTF-8 BOM");
  }
  let textBody: string;
  try {
    textBody = UTF8_DECODER.decode(body);
  } catch {
    return bodyReject(400, "prompt body is not fatal UTF-8");
  }
  let decoded: unknown;
  try {
    decoded = JSON.parse(textBody) as unknown;
  } catch {
    return bodyReject(400, "prompt body is not JSON");
  }
  if (typeof decoded !== "object" || decoded === null || Array.isArray(decoded)) {
    bodyReject(400, "prompt body must be an object");
  }
  exactKeys(decoded, ["messageID", "parts"]);
  const outer = decoded as { readonly messageID?: unknown; readonly parts?: unknown };
  if (typeof outer.messageID !== "string" || !MESSAGE_ID.test(outer.messageID)) {
    bodyReject(400, "messageID is malformed");
  }
  const encodedId = outer.messageID.slice(4);
  const idBytes = Buffer.from(encodedId, "base64url");
  if (idBytes.length !== 16 || idBytes.toString("base64url") !== encodedId) {
    bodyReject(400, "messageID is not canonical unpadded base64url of 16 bytes");
  }
  if (!Array.isArray(outer.parts) || outer.parts.length !== 1) {
    bodyReject(400, "parts must contain exactly one item");
  }
  const part = outer.parts[0] as unknown;
  if (typeof part !== "object" || part === null || Array.isArray(part)) {
    bodyReject(400, "prompt part must be an object");
  }
  exactKeys(part, ["type", "text"]);
  const record = part as { readonly type?: unknown; readonly text?: unknown };
  if (record.type !== "text" || typeof record.text !== "string") {
    bodyReject(400, "prompt part must contain type text and scalar text");
  }
  assertUnicodeScalars(record.text);
  if (UTF8_ENCODER.encode(record.text).byteLength > 1_000_000) {
    bodyReject(400, "prompt text exceeds 1,000,000 UTF-8 bytes");
  }
  const canonicalBytes = canonicalPromptBytes(outer.messageID, record.text);
  if (
    canonicalBytes.length !== body.length ||
    canonicalBytes.some((byte, index) => byte !== body[index])
  ) {
    bodyReject(400, "prompt body is not the exact canonical JSON encoding");
  }
  return Object.freeze({ messageID: outer.messageID, text: record.text, canonicalBytes });
}

export function parseEmptyBody(contentLengthText: string | null, body: Uint8Array): null {
  if (contentLengthText !== null || body.byteLength !== 0) {
    bodyReject(400, "body-free request contains Content-Length or body bytes");
  }
  return null;
}

export function expectedBodyLength(contentLengthText: string | null): number {
  return canonicalContentLength(contentLengthText);
}
