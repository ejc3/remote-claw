import type { BodyFreeResponsePlan } from "./contracts.ts";

const EMPTY = new Uint8Array(0);

export function bodyFreeResponse(status: 400 | 404 | 413 | 502 | 504): BodyFreeResponsePlan {
  return Object.freeze({
    kind: "body_free",
    status,
    headers: Object.freeze([
      Object.freeze(["connection", "close"] as const),
      Object.freeze(["content-length", "0"] as const),
    ]),
    body: EMPTY.slice(),
  });
}

export function rawBodyFreeResponse(status: 400 | 404): Uint8Array<ArrayBuffer> {
  const reason = status === 400 ? "Bad Request" : "Not Found";
  return Buffer.from(
    `HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`,
    "ascii",
  );
}
