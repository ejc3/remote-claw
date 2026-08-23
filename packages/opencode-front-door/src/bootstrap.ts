import { closeSync, fstatSync, readSync, writeSync } from "node:fs";
import {
  decodeBootstrapControl,
  encodeMeasurementResponse,
  encodeServeReady,
} from "./canonical.ts";
import { reject } from "./contracts.ts";
import { ROUTE_REGISTRY } from "./routes.ts";
import { createInheritedFrontDoorServer } from "./server.ts";

function readBoundedRecord(fd: number, maximum: number): Uint8Array<ArrayBuffer> {
  const chunks: Buffer[] = [];
  let length = 0;
  const buffer = Buffer.allocUnsafe(4_096);
  for (;;) {
    const count = readSync(fd, buffer, 0, buffer.length, null);
    if (count === 0) break;
    length += count;
    if (length > maximum) reject(`inherited FD ${fd} record exceeds ${maximum} bytes`);
    chunks.push(Buffer.from(buffer.subarray(0, count)));
  }
  return new Uint8Array(Buffer.concat(chunks, length));
}

function writeComplete(fd: number, value: Uint8Array): void {
  let offset = 0;
  while (offset < value.length) {
    const count = writeSync(fd, value, offset, value.length - offset);
    if (count <= 0) reject(`inherited FD ${fd} made no write progress`);
    offset += count;
  }
}

function requireFdAbsent(fd: number): void {
  try {
    fstatSync(fd);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EBADF") return;
    throw error;
  }
  reject(`inherited FD ${fd} must be absent`);
}

export async function runFrontDoor(): Promise<void> {
  let controlOpen = true;
  let responseOpen = true;
  try {
    const controlBytes = readBoundedRecord(3, 4_096);
    closeSync(3);
    controlOpen = false;
    const control = decodeBootstrapControl(controlBytes);
    const declarations = ROUTE_REGISTRY.declarationsForRole(control.role);
    if (control.mode === "measure") {
      requireFdAbsent(5);
      writeComplete(4, encodeMeasurementResponse(control.challenge, control.role, declarations));
      closeSync(4);
      responseOpen = false;
      return;
    }

    fstatSync(5);
    const activation = createInheritedFrontDoorServer(
      control.role,
      control.targetOrigin,
      ROUTE_REGISTRY,
    );
    const { server } = activation;
    await new Promise<void>((resolve, rejectPromise) => {
      const onError = (error: Error): void => rejectPromise(error);
      server.once("error", onError);
      server.listen({ fd: 5, exclusive: true }, () => {
        try {
          server.off("error", onError);
          writeComplete(4, encodeServeReady(control.challenge, control.role, control.targetOrigin));
          closeSync(4);
          responseOpen = false;
          activation.markReady();
          resolve();
        } catch (error) {
          server.close();
          rejectPromise(error);
        }
      });
    });
  } finally {
    if (controlOpen) {
      try {
        closeSync(3);
      } catch {
        // Process exit remains the final fail-closed cleanup for an already-invalid control FD.
      }
    }
    if (responseOpen) {
      try {
        closeSync(4);
      } catch {
        // The rejection contract is a closed response FD and nonzero exit, even after prior close.
      }
    }
  }
}
