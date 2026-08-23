import type { Socket } from "node:net";
import type { CapturedRequestHead, RawHeaderPair } from "./contracts.ts";

const HEADER_LIMIT = 16_384;
const HEADER_TERMINATOR = Uint8Array.of(13, 10, 13, 10);

export class RawCaptureError extends TypeError {
  constructor(message: string) {
    super(message);
    this.name = "RawCaptureError";
  }
}

function captureReject(message: string): never {
  throw new RawCaptureError(message);
}

function findTerminator(bytes: Uint8Array): number {
  for (let index = 0; index <= bytes.length - HEADER_TERMINATOR.length; index++) {
    if (
      bytes[index] === 13 &&
      bytes[index + 1] === 10 &&
      bytes[index + 2] === 13 &&
      bytes[index + 3] === 10
    ) {
      return index;
    }
  }
  return -1;
}

function visibleAscii(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const unit = value.charCodeAt(index);
    if (unit < 0x21 || unit > 0x7e) return false;
  }
  return true;
}

export function parseCapturedRequestHead(bytes: Uint8Array): CapturedRequestHead {
  if (bytes.length < 4 || bytes.length > HEADER_LIMIT)
    captureReject("raw header block is out of bounds");
  const terminator = findTerminator(bytes);
  if (terminator !== bytes.length - 4) captureReject("raw header block has wrong framing");
  const text = Buffer.from(bytes.subarray(0, terminator)).toString("latin1");
  const lines = text.split("\r\n");
  const requestLine = lines.shift();
  if (requestLine === undefined) captureReject("raw request line is missing");
  const firstSpace = requestLine.indexOf(" ");
  const secondSpace = requestLine.indexOf(" ", firstSpace + 1);
  if (
    firstSpace <= 0 ||
    secondSpace <= firstSpace + 1 ||
    requestLine.indexOf(" ", secondSpace + 1) !== -1
  ) {
    captureReject("raw request line must contain exactly two framing spaces");
  }
  const method = requestLine.slice(0, firstSpace);
  const rawTarget = requestLine.slice(firstSpace + 1, secondSpace);
  const httpVersion = requestLine.slice(secondSpace + 1);
  if (!visibleAscii(method) || !visibleAscii(rawTarget) || httpVersion !== "HTTP/1.1") {
    captureReject("raw request line is not selected HTTP/1.1 origin framing");
  }

  const rawHeaders: RawHeaderPair[] = [];
  for (const line of lines) {
    if (line.length === 0) captureReject("raw header block contains an early empty line");
    const colon = line.indexOf(":");
    if (colon <= 0 || line[colon + 1] !== " ") {
      captureReject("raw header line requires exactly one framing SP after colon");
    }
    const name = line.slice(0, colon);
    const value = line.slice(colon + 2);
    if (
      value.startsWith(" ") ||
      value.startsWith("\t") ||
      value.endsWith(" ") ||
      value.endsWith("\t") ||
      /[\0\r\n]/u.test(value)
    ) {
      captureReject("raw header value has forbidden whitespace or framing bytes");
    }
    rawHeaders.push(Object.freeze({ name, value }));
    if (rawHeaders.length > 8) captureReject("raw header block has more than eight pairs");
  }
  return Object.freeze({
    method,
    rawTarget,
    httpVersion: "HTTP/1.1",
    rawHeaders: Object.freeze(rawHeaders),
  });
}

export class RawRequestCapture {
  #headBuffer = new Uint8Array(0);
  #head: CapturedRequestHead | null = null;
  #observedBodyBytes = 0;
  #expectedBodyBytes: number | null = null;
  #failed: RawCaptureError | null = null;

  get head(): CapturedRequestHead | null {
    return this.#head;
  }

  get failure(): RawCaptureError | null {
    return this.#failed;
  }

  get observedBodyBytes(): number {
    return this.#observedBodyBytes;
  }

  get hasExcessBody(): boolean {
    return this.#expectedBodyBytes !== null && this.#observedBodyBytes > this.#expectedBodyBytes;
  }

  push(chunk: Uint8Array): void {
    if (this.#failed !== null) throw this.#failed;
    try {
      if (this.#head !== null) {
        this.#observedBodyBytes += chunk.byteLength;
        if (this.hasExcessBody)
          captureReject("raw socket carries body or pipelined bytes past the boundary");
        return;
      }
      const combined = new Uint8Array(this.#headBuffer.length + chunk.length);
      combined.set(this.#headBuffer);
      combined.set(chunk, this.#headBuffer.length);
      const terminator = findTerminator(combined);
      if (terminator < 0) {
        if (combined.length > HEADER_LIMIT) captureReject("raw header block exceeds 16,384 bytes");
        this.#headBuffer = combined;
        return;
      }
      const headEnd = terminator + 4;
      if (headEnd > HEADER_LIMIT) captureReject("raw header block exceeds 16,384 bytes");
      this.#head = parseCapturedRequestHead(combined.slice(0, headEnd));
      this.#observedBodyBytes = combined.length - headEnd;
      this.#headBuffer = new Uint8Array(0);
    } catch (error) {
      this.#failed =
        error instanceof RawCaptureError
          ? error
          : new RawCaptureError("raw request capture failed");
      throw this.#failed;
    }
  }

  setExpectedBodyLength(length: number): void {
    if (!Number.isSafeInteger(length) || length < 0 || this.#expectedBodyBytes !== null) {
      captureReject("raw body boundary may be fixed exactly once");
    }
    this.#expectedBodyBytes = length;
    if (this.hasExcessBody)
      captureReject("raw socket carries body or pipelined bytes past the boundary");
  }
}

export function installRawRequestCapture(socket: Socket): RawRequestCapture {
  const capture = new RawRequestCapture();
  socket.on("data", (chunk: Buffer) => {
    try {
      capture.push(chunk);
    } catch {
      socket.destroy();
    }
  });
  return capture;
}
