import { describe, expect, it } from "vitest";
import {
  CanonicalReader,
  CanonicalWriter,
  canonicalLoopbackOrigin,
  decodeBootstrapControl,
  encodeBootstrapControl,
  encodeMeasurementResponse,
  encodeServeReady,
} from "../src/canonical.ts";
import { ROUTE_REGISTRY } from "../src/routes.ts";

describe("front-door bootstrap canonical records", () => {
  const challenge = Uint8Array.from({ length: 32 }, (_, index) => index);

  it("round-trips exact measure and serve controls", () => {
    const measure = {
      schemaId: "remote-claw/opencode-front-door-bootstrap-control/v1",
      schemaVersion: 1,
      mode: "measure",
      role: "observer",
      challenge,
      targetOrigin: null,
    } as const;
    expect(decodeBootstrapControl(encodeBootstrapControl(measure))).toEqual(measure);

    const serve = {
      schemaId: "remote-claw/opencode-front-door-bootstrap-control/v1",
      schemaVersion: 1,
      mode: "serve",
      role: "binding_adapter",
      challenge,
      targetOrigin: "http://127.0.0.1:3210",
    } as const;
    expect(decodeBootstrapControl(encodeBootstrapControl(serve))).toEqual(serve);
    expect(canonicalLoopbackOrigin(serve.targetOrigin)).toEqual({
      origin: serve.targetOrigin,
      port: 3210,
    });
  });

  it("rejects noncanonical origins, truncation, trailing bytes, and wrong field arms", () => {
    for (const origin of [
      "https://127.0.0.1:1",
      "http://localhost:1",
      "http://127.0.0.1:0",
      "http://127.0.0.1:01",
      "http://127.0.0.1:65536",
      "http://127.0.0.1:1/",
    ]) {
      expect(() => canonicalLoopbackOrigin(origin), origin).toThrow();
    }
    const bytes = encodeBootstrapControl({
      schemaId: "remote-claw/opencode-front-door-bootstrap-control/v1",
      schemaVersion: 1,
      mode: "measure",
      role: "tui",
      challenge,
      targetOrigin: null,
    });
    expect(() => decodeBootstrapControl(bytes.slice(0, -1))).toThrow(/truncated/u);
    const trailing = new Uint8Array(bytes.length + 1);
    trailing.set(bytes);
    expect(() => decodeBootstrapControl(trailing)).toThrow(/trailing/u);
    expect(() =>
      encodeBootstrapControl({
        schemaId: "remote-claw/opencode-front-door-bootstrap-control/v1",
        schemaVersion: 1,
        mode: "measure",
        role: "tui",
        challenge,
        targetOrigin: "http://127.0.0.1:1",
      } as never),
    ).toThrow(/null/u);
  });

  it("emits bounded role-specific measurement and ready records", () => {
    for (const role of ["tui", "binding_adapter", "server_creation", "observer"] as const) {
      const bytes = encodeMeasurementResponse(
        challenge,
        role,
        ROUTE_REGISTRY.declarationsForRole(role),
      );
      expect(bytes.length).toBeGreaterThan(0);
      expect(bytes.length).toBeLessThanOrEqual(1_048_576);
    }
    const ready = encodeServeReady(challenge, "observer", "http://127.0.0.1:3210");
    expect(ready.length).toBeLessThanOrEqual(4_096);
  });
});

describe("canonical primitives", () => {
  it("uses u32 length prefixes and length-prefixed big-endian u64 integers", () => {
    const writer = new CanonicalWriter();
    writer.str("A");
    writer.uint(256);
    writer.bytes(Uint8Array.of(1, 2));
    const bytes = writer.finish();
    expect([...bytes]).toEqual([
      0, 0, 0, 1, 65, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 2, 1, 2,
    ]);
    const reader = new CanonicalReader(bytes, bytes.length);
    expect(reader.str()).toBe("A");
    expect(reader.uint()).toBe(256);
    expect(reader.bytes()).toEqual(Uint8Array.of(1, 2));
    reader.finish();
  });

  it("rejects negative zero, unsafe integers, and lone surrogates", () => {
    const writer = new CanonicalWriter();
    expect(() => writer.uint(-0)).toThrow();
    expect(() => writer.uint(Number.MAX_SAFE_INTEGER + 1)).toThrow();
    expect(() => writer.str("\ud800")).toThrow();
  });
});
