#!/usr/bin/env node

/*
 * remote-claw/opencode-front-door-build/v1
 *
 * This self-contained deterministic build recipe accepts only the exact
 * inherited-FD build ABI below. It does not provide or claim private-root,
 * process, or socket isolation.
 */

import * as childProcess from "node:child_process";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import * as tty from "node:tty";
import { compileFunction } from "node:vm";

const BUILD_RECIPE_ID = "remote-claw/opencode-front-door-build/v1";
const SOURCE_SNAPSHOT_SCHEMA = "remote-claw/front-door-build-source-snapshot/v1";
const BUILD_RESULT_SCHEMA = "remote-claw/front-door-build-result/v1";
const NORMALIZED_METAFILE_SCHEMA = "remote-claw/normalized-esbuild-metafile/v1";

const MAX_SOURCE_FILE_BYTES = 1_048_576;
const MAX_SOURCE_CONTENT_BYTES = 6_291_456;
const MAX_SOURCE_FILES = 4_096;
const MAX_SOURCE_SNAPSHOT_BYTES = 8_519_680;
const MAX_BUNDLE_BYTES = 8_388_608;
const MAX_METAFILE_BYTES = 1_048_576;
const MAX_BUILD_RESULT_BYTES = 9_500_000;
const MAX_ESBUILD_JS_BYTES = 1_048_576;
const MAX_NATIVE_ESBUILD_BYTES = 268_435_456;
const LINUX_O_CLOEXEC = 0x80000;

const ENTRY_MODULE_ID = "src/front-door.ts";
const SNAPSHOT_NAMESPACE = "remote-claw-snapshot-v1";
const OUTPUT_LOGICAL_PATH = "front-door.mjs";
const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const ALLOWED_BUILTINS = Object.freeze(["node:fs", "node:http", "node:net"]);
const ALLOWED_BUILTIN_SET = new Set(ALLOWED_BUILTINS);

function reject(message = "rejected") {
  throw new Error(message);
}

function assert(condition, message) {
  if (!condition) reject(message);
}

function assertScalarString(value) {
  assert(typeof value === "string", "expected a string");
  for (let index = 0; index < value.length; index += 1) {
    const unit = value.charCodeAt(index);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const trailing = value.charCodeAt(index + 1);
      assert(trailing >= 0xdc00 && trailing <= 0xdfff, "string contains a lone surrogate");
      index += 1;
    } else {
      assert(!(unit >= 0xdc00 && unit <= 0xdfff), "string contains a lone surrogate");
    }
  }
}

function copyBytes(value) {
  assert(value instanceof Uint8Array, "expected bytes");
  const result = new Uint8Array(value.byteLength);
  result.set(value);
  return result;
}

function equalBytes(left, right) {
  if (left.byteLength !== right.byteLength) return false;
  for (let index = 0; index < left.byteLength; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

function compareBytes(left, right) {
  return Buffer.compare(Buffer.from(left), Buffer.from(right));
}

function utf8(value) {
  assertScalarString(value);
  return TEXT_ENCODER.encode(value);
}

function decodeUtf8(value) {
  let decoded;
  try {
    decoded = TEXT_DECODER.decode(value);
  } catch {
    return reject("bytes are not fatal UTF-8");
  }
  assertScalarString(decoded);
  assert(equalBytes(utf8(decoded), value), "UTF-8 is not canonical");
  return decoded;
}

function sha256(value) {
  return new Uint8Array(crypto.createHash("sha256").update(value).digest());
}

class CanonicalWriter {
  constructor() {
    this.chunks = [];
    this.length = 0;
    this.finished = false;
  }

  raw(value) {
    assert(!this.finished, "writer is sealed");
    const snapshot = copyBytes(value);
    this.length += snapshot.byteLength;
    assert(Number.isSafeInteger(this.length), "canonical record is too large");
    this.chunks.push(snapshot);
  }

  bytes(value) {
    assert(value.byteLength <= 0xffff_ffff, "byte field is too large");
    const prefix = new Uint8Array(4);
    new DataView(prefix.buffer).setUint32(0, value.byteLength, false);
    this.raw(prefix);
    this.raw(value);
  }

  str(value) {
    this.bytes(utf8(value));
  }

  uint(value) {
    assert(
      Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0),
      "uint is not a non-negative safe integer",
    );
    const encoded = new Uint8Array(8);
    new DataView(encoded.buffer).setBigUint64(0, BigInt(value), false);
    this.bytes(encoded);
  }

  optionalStr(value) {
    assert(value === null || typeof value === "string", "optional string is malformed");
    this.raw(Uint8Array.of(value === null ? 0 : 1));
    if (value !== null) this.str(value);
  }

  finish(maximum = Number.MAX_SAFE_INTEGER) {
    assert(!this.finished, "writer is sealed");
    this.finished = true;
    assert(this.length > 0 && this.length <= maximum, "canonical record exceeds its bound");
    const result = new Uint8Array(this.length);
    let offset = 0;
    for (const chunk of this.chunks) {
      result.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return result;
  }
}

class CanonicalReader {
  constructor(value, maximum) {
    assert(value instanceof Uint8Array, "canonical input is not bytes");
    assert(
      value.byteLength > 0 && value.byteLength <= maximum,
      "canonical record exceeds its bound",
    );
    this.input = copyBytes(value);
    this.offset = 0;
  }

  raw(length) {
    assert(Number.isSafeInteger(length) && length >= 0, "invalid raw length");
    assert(length <= this.input.byteLength - this.offset, "canonical record is truncated");
    const result = this.input.slice(this.offset, this.offset + length);
    this.offset += length;
    return result;
  }

  bytes(exactLength, maximum = 0xffff_ffff) {
    const prefix = this.raw(4);
    const length = new DataView(prefix.buffer, prefix.byteOffset, 4).getUint32(0, false);
    if (exactLength !== undefined) assert(length === exactLength, "byte length differs");
    assert(length <= maximum, "byte field exceeds its bound");
    return this.raw(length);
  }

  str(maximum = 0xffff_ffff) {
    const bytes = this.bytes(undefined, maximum);
    return decodeUtf8(bytes);
  }

  uint() {
    const encoded = this.bytes(8, 8);
    const value = new DataView(encoded.buffer, encoded.byteOffset, encoded.byteLength).getBigUint64(
      0,
      false,
    );
    assert(value <= BigInt(Number.MAX_SAFE_INTEGER), "uint exceeds safe integer range");
    return Number(value);
  }

  optionalStr(maximum = 0xffff_ffff) {
    const presence = this.raw(1)[0];
    if (presence === 0) return null;
    assert(presence === 1, "optional-string presence is malformed");
    return this.str(maximum);
  }

  finish() {
    assert(this.offset === this.input.byteLength, "canonical record has trailing bytes");
  }
}

function writeAll(fd, value) {
  let offset = 0;
  while (offset < value.byteLength) {
    const count = fs.writeSync(fd, value, offset, value.byteLength - offset);
    assert(count > 0, "write made no progress");
    offset += count;
  }
}

function readBounded(fd, maximum) {
  const chunks = [];
  const scratch = Buffer.allocUnsafe(65_536);
  let length = 0;
  for (;;) {
    const count = fs.readSync(fd, scratch, 0, scratch.byteLength, null);
    if (count === 0) break;
    length += count;
    assert(length <= maximum, "input exceeds its bound");
    chunks.push(Buffer.from(scratch.subarray(0, count)));
  }
  return new Uint8Array(Buffer.concat(chunks, length));
}

function readFdInfo(fd) {
  const text = fs.readFileSync(`/proc/self/fdinfo/${fd}`, "utf8");
  assert(!text.includes("\r"), "fdinfo contains CR");
  const values = new Map();
  for (const line of text.split("\n")) {
    if (line === "") continue;
    const match = /^([a-z_]+):\t([^\n]+)$/.exec(line);
    assert(match !== null, "fdinfo line is malformed");
    assert(!values.has(match[1]), "fdinfo field is duplicated");
    values.set(match[1], match[2]);
  }
  return values;
}

function requireReadOnlyRegularFdAtZero(fd) {
  const stat = fs.fstatSync(fd, { bigint: true });
  assert(stat.isFile(), `FD ${fd} must be regular`);
  const info = readFdInfo(fd);
  assert(info.get("pos") === "0", `FD ${fd} must start at offset zero`);
  const flagsText = info.get("flags");
  assert(flagsText !== undefined && /^[0-7]+$/.test(flagsText), `FD ${fd} flags are malformed`);
  const flags = Number.parseInt(flagsText, 8);
  assert((flags & 3) === 0, `FD ${fd} must be read-only`);
  return stat;
}

function requireExactBuildDescriptors(requiredDescriptors) {
  const required = new Set(requiredDescriptors);
  const observed = new Set();
  const nodePrivate = [];
  for (const entry of fs.readdirSync("/proc/self/fd", { encoding: "utf8" })) {
    assert(/^(0|[1-9][0-9]*)$/.test(entry), "descriptor inventory is malformed");
    const fd = Number(entry);
    let infoText;
    try {
      infoText = fs.readFileSync(`/proc/self/fdinfo/${fd}`, "utf8");
    } catch (error) {
      if (error && (error.code === "ENOENT" || error.code === "EBADF")) continue;
      throw error;
    }
    observed.add(fd);
    if (required.has(fd)) continue;
    const flagsMatch = /(?:^|\n)flags:\t([0-7]+)(?:\n|$)/.exec(infoText);
    assert(flagsMatch !== null, "descriptor flags are malformed");
    const flags = Number.parseInt(flagsMatch[1], 8);
    assert((flags & LINUX_O_CLOEXEC) !== 0, "unexpected descriptor is not Node-private");
    const stat = fs.fstatSync(fd, { bigint: true });
    const link = fs.readlinkSync(`/proc/self/fd/${fd}`, "utf8");
    assertScalarString(link);
    nodePrivate.push(Object.freeze({ fd, flags, stat, link }));
  }
  for (const fd of required) assert(observed.has(fd), `required FD ${fd} is absent`);

  /*
   * Pinned Node creates only these CLOEXEC libuv handles before this module
   * runs. This is descriptor-shape validation, not a process-isolation claim.
   * Any unexpected regular, block, directory, or socket descriptor rejects.
   */
  const anonymousCounts = new Map([
    ["anon_inode:[eventpoll]", 0],
    ["anon_inode:[eventfd]", 0],
    ["anon_inode:[io_uring]", 0],
  ]);
  const pipes = new Map();
  const nullStat = fs.statSync("/dev/null", { bigint: true });
  let nullCount = 0;
  for (const descriptor of nodePrivate) {
    if (descriptor.stat.isFIFO()) {
      assert(/^pipe:\[[1-9][0-9]*\]$/.test(descriptor.link), "Node-private pipe is malformed");
      const pair = pipes.get(descriptor.link) ?? [];
      pair.push(descriptor.flags & 3);
      pipes.set(descriptor.link, pair);
      continue;
    }
    if (descriptor.stat.isCharacterDevice()) {
      assert(
        descriptor.link === "/dev/null" &&
          descriptor.stat.dev === nullStat.dev &&
          descriptor.stat.ino === nullStat.ino &&
          descriptor.stat.rdev === nullStat.rdev &&
          (descriptor.flags & 3) === 0,
        "Node-private null descriptor differs",
      );
      nullCount += 1;
      continue;
    }
    const expectedCount = anonymousCounts.get(descriptor.link);
    assert(expectedCount !== undefined, "unexpected inherited descriptor survived exec");
    assert((descriptor.flags & 3) === 2, "Node-private anonymous descriptor differs");
    anonymousCounts.set(descriptor.link, expectedCount + 1);
  }
  assert(nodePrivate.length === 18, "Node-private descriptor count differs");
  assert(pipes.size === 4, "Node-private pipe count differs");
  for (const accessModes of pipes.values()) {
    accessModes.sort((left, right) => left - right);
    assert(
      accessModes.length === 2 && accessModes[0] === 0 && accessModes[1] === 1,
      "Node-private pipe pair differs",
    );
  }
  assert(nullCount === 1, "Node-private null descriptor count differs");
  assert(
    anonymousCounts.get("anon_inode:[eventpoll]") === 3 &&
      anonymousCounts.get("anon_inode:[eventfd]") === 3 &&
      anonymousCounts.get("anon_inode:[io_uring]") === 3,
    "Node-private anonymous descriptor count differs",
  );
}

function requireDistinctFiles(left, right, message) {
  assert(left.dev !== right.dev || left.ino !== right.ino, message);
}

function isCanonicalRelativeModuleId(moduleId) {
  const encoded = utf8(moduleId);
  if (encoded.byteLength < 1 || encoded.byteLength > 512) return false;
  if (!moduleId.startsWith("src/") || moduleId.endsWith("/")) return false;
  if (moduleId.includes("\\") || moduleId.includes("\0") || moduleId.includes("//")) return false;
  const components = moduleId.split("/");
  return components.every(
    (component) =>
      component.length > 0 &&
      component !== "." &&
      component !== ".." &&
      utf8(component).byteLength <= 255,
  );
}

function decodeSourceSnapshot(value) {
  const reader = new CanonicalReader(value, MAX_SOURCE_SNAPSHOT_BYTES);
  assert(reader.str(1_024) === SOURCE_SNAPSHOT_SCHEMA, "wrong source-snapshot schema");
  assert(reader.uint() === 1, "wrong source-snapshot version");
  assert(reader.str(512) === ENTRY_MODULE_ID, "wrong source-snapshot entry");
  const fileCount = reader.uint();
  assert(fileCount >= 1 && fileCount <= MAX_SOURCE_FILES, "source file count is out of bounds");
  const files = [];
  let aggregate = 0;
  let previousIdBytes = null;
  for (let fileIndex = 0; fileIndex < fileCount; fileIndex += 1) {
    assert(reader.uint() === fileIndex, "source file index is not dense");
    const moduleId = reader.str(512);
    assert(isCanonicalRelativeModuleId(moduleId), "source module ID is not canonical");
    const moduleIdBytes = utf8(moduleId);
    if (previousIdBytes !== null) {
      assert(compareBytes(previousIdBytes, moduleIdBytes) < 0, "source module IDs are not ordered");
    }
    previousIdBytes = moduleIdBytes;
    const mediaType = reader.str(64);
    assert(
      mediaType === "text/typescript" ||
        mediaType === "text/javascript" ||
        mediaType === "application/json" ||
        mediaType === "application/octet-stream",
      "source media type is not admitted",
    );
    const declaredLength = reader.uint();
    assert(declaredLength <= MAX_SOURCE_FILE_BYTES, "source file exceeds its bound");
    const contentBytes = reader.bytes(declaredLength, MAX_SOURCE_FILE_BYTES);
    aggregate += contentBytes.byteLength;
    assert(aggregate <= MAX_SOURCE_CONTENT_BYTES, "source content aggregate exceeds its bound");
    if (mediaType !== "application/octet-stream") decodeUtf8(contentBytes);
    files.push(Object.freeze({ fileIndex, moduleId, mediaType, contentBytes }));
  }
  reader.finish();
  assert(
    files.some((file) => file.moduleId === ENTRY_MODULE_ID),
    "source entry is missing",
  );

  const writer = new CanonicalWriter();
  writer.str(SOURCE_SNAPSHOT_SCHEMA);
  writer.uint(1);
  writer.str(ENTRY_MODULE_ID);
  writer.uint(files.length);
  for (const file of files) {
    writer.uint(file.fileIndex);
    writer.str(file.moduleId);
    writer.str(file.mediaType);
    writer.uint(file.contentBytes.byteLength);
    writer.bytes(file.contentBytes);
  }
  assert(
    equalBytes(writer.finish(MAX_SOURCE_SNAPSHOT_BYTES), value),
    "source snapshot is noncanonical",
  );
  return Object.freeze(files);
}

function loaderForMediaType(mediaType) {
  if (mediaType === "text/typescript") return "ts";
  if (mediaType === "text/javascript") return "js";
  if (mediaType === "application/json") return "json";
  if (mediaType === "application/octet-stream") return "binary";
  return reject("unsupported source media type");
}

function decodeSnapshotKey(value) {
  const prefix = `${SNAPSHOT_NAMESPACE}:`;
  assert(value.startsWith(prefix), "metafile input has the wrong namespace");
  const moduleId = value.slice(prefix.length);
  assert(isCanonicalRelativeModuleId(moduleId), "metafile input has a malformed module ID");
  return moduleId;
}

function resolveSnapshotImport(specifier, importer, filesById) {
  assert(typeof specifier === "string", "import specifier is malformed");
  assert(!specifier.includes("\\"), "backslash import is forbidden");
  assert(!specifier.includes("?"), "query import is forbidden");
  assert(!specifier.includes("#"), "fragment import is forbidden");
  assert(!specifier.includes("%"), "percent import is forbidden");
  assert(!specifier.startsWith("/"), "absolute import is forbidden");
  assert(!specifier.startsWith("data:"), "data import is forbidden");
  if (ALLOWED_BUILTIN_SET.has(specifier)) {
    return Object.freeze({ path: specifier, external: true });
  }
  assert(specifier.startsWith("./") || specifier.startsWith("../"), "package import is forbidden");
  assert(importer !== "", "entry import must be selected by the build recipe");
  const joined = path.posix.normalize(path.posix.join(path.posix.dirname(importer), specifier));
  assert(isCanonicalRelativeModuleId(joined), "relative import escapes the source snapshot");
  assert(filesById.has(joined), "relative import is not an exact snapshot module");
  return Object.freeze({ path: joined, namespace: SNAPSHOT_NAMESPACE });
}

function createSnapshotPlugin(files) {
  const filesById = new Map(files.map((file) => [file.moduleId, file]));
  return Object.freeze({
    name: SNAPSHOT_NAMESPACE,
    setup(build) {
      build.onResolve({ filter: /.*/ }, (args) => {
        assert(args && typeof args.path === "string", "esbuild resolve request is malformed");
        if (args.kind === "entry-point") {
          assert(args.importer === "", "entry-point importer is not empty");
          assert(args.path === ENTRY_MODULE_ID, "entry point differs from the recipe");
          return { path: ENTRY_MODULE_ID, namespace: SNAPSHOT_NAMESPACE };
        }
        assert(args.kind === "import-statement", "only static import statements are admitted");
        assert(args.namespace === SNAPSHOT_NAMESPACE, "importer namespace differs");
        return resolveSnapshotImport(args.path, args.importer, filesById);
      });
      build.onLoad({ filter: /.*/, namespace: SNAPSHOT_NAMESPACE }, (args) => {
        assert(args && typeof args.path === "string", "esbuild load request is malformed");
        const file = filesById.get(args.path);
        assert(file !== undefined, "esbuild requested a module outside the snapshot");
        return {
          contents:
            file.mediaType === "application/octet-stream"
              ? copyBytes(file.contentBytes)
              : decodeUtf8(file.contentBytes),
          loader: loaderForMediaType(file.mediaType),
          resolveDir: path.posix.dirname(`/${file.moduleId}`),
        };
      });
    },
  });
}

function restrictedRequire(request) {
  if (request === "child_process") return childProcess;
  if (request === "crypto") return crypto;
  if (request === "fs") return fs;
  if (request === "os") return os;
  if (request === "path") return path;
  if (request === "tty") return tty;
  return reject("esbuild JS API requested a forbidden module");
}

Object.defineProperty(restrictedRequire, "resolve", {
  configurable: false,
  enumerable: false,
  writable: false,
  value() {
    return reject("esbuild JS API attempted ambient resolution");
  },
});
Object.freeze(restrictedRequire);

function loadEsbuildApi(sourceBytes) {
  const source = decodeUtf8(sourceBytes);
  const module = { exports: {} };
  const wrapper = compileFunction(
    source,
    ["exports", "require", "module", "__filename", "__dirname"],
    { filename: "/remote-claw/esbuild/lib/main.js" },
  );
  wrapper(
    module.exports,
    restrictedRequire,
    module,
    "/remote-claw/esbuild/lib/main.js",
    "/remote-claw/esbuild/lib",
  );
  assert(module.exports && typeof module.exports.build === "function", "esbuild API lacks build()");
  return module.exports;
}

function ownRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function ownKeysExact(value, expected) {
  if (!ownRecord(value)) return false;
  const keys = Object.keys(value);
  return keys.length === expected.length && keys.every((key, index) => key === expected[index]);
}

function parseEsbuildMetafile(metafile, files) {
  assert(ownKeysExact(metafile, ["inputs", "outputs"]), "esbuild metafile outer shape differs");
  assert(ownRecord(metafile.inputs), "esbuild metafile inputs are malformed");
  assert(ownRecord(metafile.outputs), "esbuild metafile outputs are malformed");
  const filesById = new Map(files.map((file) => [file.moduleId, file]));
  const dependenciesById = new Map();
  const usedBuiltins = new Set();
  const inputFactsById = new Map();

  for (const [rawInputId, rawInput] of Object.entries(metafile.inputs)) {
    const moduleId = decodeSnapshotKey(rawInputId);
    const file = filesById.get(moduleId);
    assert(file !== undefined, "metafile names an undeclared source input");
    assert(!inputFactsById.has(moduleId), "metafile input is duplicated");
    assert(
      ownKeysExact(rawInput, ["bytes", "imports", "format"]) ||
        ownKeysExact(rawInput, ["bytes", "imports"]),
      "metafile input shape differs",
    );
    assert(rawInput.bytes === file.contentBytes.byteLength, "metafile input byte length differs");
    assert(Array.isArray(rawInput.imports), "metafile imports are malformed");
    if (Object.hasOwn(rawInput, "format")) {
      assert(rawInput.format === "esm", "metafile input format differs");
    }
    const dependencyIds = [];
    for (const rawImport of rawInput.imports) {
      assert(ownRecord(rawImport), "metafile import is malformed");
      const importKeys = Object.keys(rawImport);
      assert(
        importKeys.length >= 2 &&
          importKeys.length <= 3 &&
          importKeys[0] === "path" &&
          importKeys[1] === "kind" &&
          (importKeys.length === 2 || importKeys[2] === "external"),
        "metafile import shape differs",
      );
      assert(rawImport.kind === "import-statement", "metafile import kind differs");
      assert(typeof rawImport.path === "string", "metafile import path is malformed");
      if (rawImport.external === true) {
        assert(ALLOWED_BUILTIN_SET.has(rawImport.path), "metafile external is not admitted");
        usedBuiltins.add(rawImport.path);
        dependencyIds.push(rawImport.path);
      } else {
        assert(rawImport.external === undefined, "metafile external marker is noncanonical");
        const dependencyId = decodeSnapshotKey(rawImport.path);
        assert(filesById.has(dependencyId), "metafile dependency is undeclared");
        dependencyIds.push(dependencyId);
      }
    }
    assert(
      new Set(dependencyIds).size === dependencyIds.length,
      "metafile dependency is duplicated",
    );
    dependenciesById.set(moduleId, dependencyIds);
    inputFactsById.set(moduleId, rawInput);
  }

  assert(inputFactsById.size === files.length, "metafile omits a source snapshot file");
  for (const file of files) assert(inputFactsById.has(file.moduleId), "source file is unreachable");

  const allModuleIds = [...filesById.keys(), ...usedBuiltins];
  const allIdSet = new Set(allModuleIds);
  const unresolvedCounts = new Map();
  const dependants = new Map(allModuleIds.map((moduleId) => [moduleId, []]));
  for (const moduleId of allModuleIds) {
    const dependencies = dependenciesById.get(moduleId) ?? [];
    assert(
      dependencies.every((dependency) => allIdSet.has(dependency)),
      "dependency is missing",
    );
    unresolvedCounts.set(moduleId, dependencies.length);
    for (const dependency of dependencies) dependants.get(dependency).push(moduleId);
  }
  const ready = allModuleIds
    .filter((moduleId) => unresolvedCounts.get(moduleId) === 0)
    .sort((left, right) => compareBytes(utf8(left), utf8(right)));
  const orderedModuleIds = [];
  while (ready.length > 0) {
    const moduleId = ready.shift();
    orderedModuleIds.push(moduleId);
    for (const dependant of dependants.get(moduleId)) {
      const remaining = unresolvedCounts.get(dependant) - 1;
      unresolvedCounts.set(dependant, remaining);
      if (remaining === 0) {
        ready.push(dependant);
        ready.sort((left, right) => compareBytes(utf8(left), utf8(right)));
      }
    }
  }
  assert(orderedModuleIds.length === allModuleIds.length, "source module graph contains a cycle");
  const moduleIndexById = new Map(orderedModuleIds.map((moduleId, index) => [moduleId, index]));

  const outputEntries = Object.entries(metafile.outputs);
  assert(outputEntries.length === 1, "esbuild must report exactly one output");
  const [rawOutputPath, rawOutput] = outputEntries[0];
  assert(
    rawOutputPath === OUTPUT_LOGICAL_PATH || rawOutputPath === `/${OUTPUT_LOGICAL_PATH}`,
    "esbuild output path differs",
  );
  assert(ownRecord(rawOutput), "esbuild output record is malformed");
  const outputKeys = Object.keys(rawOutput);
  assert(
    outputKeys.length >= 4 &&
      outputKeys.length <= 6 &&
      outputKeys[0] === "imports" &&
      outputKeys[1] === "exports" &&
      outputKeys.includes("entryPoint") &&
      outputKeys.includes("inputs") &&
      outputKeys.includes("bytes"),
    "esbuild output shape differs",
  );
  assert(
    Array.isArray(rawOutput.imports) && rawOutput.imports.length >= 0,
    "output imports differ",
  );
  for (const rawImport of rawOutput.imports) {
    assert(
      ownRecord(rawImport) &&
        rawImport.external === true &&
        rawImport.kind === "import-statement" &&
        ALLOWED_BUILTIN_SET.has(rawImport.path),
      "output import is not an admitted builtin",
    );
  }
  assert(Array.isArray(rawOutput.exports), "output exports are malformed");
  assert(
    rawOutput.entryPoint === `${SNAPSHOT_NAMESPACE}:${ENTRY_MODULE_ID}`,
    "output entry differs",
  );
  assert(Number.isSafeInteger(rawOutput.bytes) && rawOutput.bytes > 0, "output byte count differs");
  assert(ownRecord(rawOutput.inputs), "output contributions are malformed");
  const contributionsById = new Map();
  for (const [rawInputId, rawContribution] of Object.entries(rawOutput.inputs)) {
    const moduleId = decodeSnapshotKey(rawInputId);
    assert(filesById.has(moduleId), "output contribution is undeclared");
    assert(
      ownKeysExact(rawContribution, ["bytesInOutput"]) &&
        Number.isSafeInteger(rawContribution.bytesInOutput) &&
        rawContribution.bytesInOutput >= 0,
      "output contribution is malformed",
    );
    assert(!contributionsById.has(moduleId), "output contribution is duplicated");
    contributionsById.set(moduleId, rawContribution.bytesInOutput);
  }
  assert(contributionsById.size === files.length, "output contribution vector is incomplete");

  const normalizedInputs = [];
  const sourceIdsInModuleOrder = orderedModuleIds.filter((moduleId) => filesById.has(moduleId));
  for (let inputIndex = 0; inputIndex < sourceIdsInModuleOrder.length; inputIndex += 1) {
    const moduleId = sourceIdsInModuleOrder[inputIndex];
    const dependencyIndexes = (dependenciesById.get(moduleId) ?? [])
      .map((dependencyId) => moduleIndexById.get(dependencyId))
      .sort((left, right) => left - right);
    assert(
      new Set(dependencyIndexes).size === dependencyIndexes.length,
      "dependency index repeats",
    );
    const moduleIndex = moduleIndexById.get(moduleId);
    assert(
      dependencyIndexes.every((index) => index < moduleIndex),
      "dependency order is not topological",
    );
    normalizedInputs.push(
      Object.freeze({
        inputIndex,
        moduleIndex,
        sourceByteLength: filesById.get(moduleId).contentBytes.byteLength,
        dependencyIndexes: Object.freeze(dependencyIndexes),
      }),
    );
  }

  const contributions = sourceIdsInModuleOrder.map((moduleId, contributionIndex) =>
    Object.freeze({
      contributionIndex,
      moduleIndex: moduleIndexById.get(moduleId),
      bytesInOutput: contributionsById.get(moduleId),
    }),
  );

  return Object.freeze({
    inputs: Object.freeze(normalizedInputs),
    outputLogicalPath: OUTPUT_LOGICAL_PATH,
    entryModuleIndex: moduleIndexById.get(ENTRY_MODULE_ID),
    outputByteLength: rawOutput.bytes,
    contributions: Object.freeze(contributions),
  });
}

function encodeNormalizedMetafile(value) {
  const writer = new CanonicalWriter();
  writer.str(NORMALIZED_METAFILE_SCHEMA);
  writer.uint(1);
  writer.uint(value.inputs.length);
  for (const input of value.inputs) {
    writer.uint(input.inputIndex);
    writer.uint(input.moduleIndex);
    writer.uint(input.sourceByteLength);
    writer.uint(input.dependencyIndexes.length);
    for (let importIndex = 0; importIndex < input.dependencyIndexes.length; importIndex += 1) {
      writer.uint(importIndex);
      writer.uint(input.dependencyIndexes[importIndex]);
      writer.str("import-statement");
    }
  }
  writer.str(value.outputLogicalPath);
  writer.uint(value.entryModuleIndex);
  writer.uint(value.outputByteLength);
  writer.uint(value.contributions.length);
  for (const contribution of value.contributions) {
    writer.uint(contribution.contributionIndex);
    writer.uint(contribution.moduleIndex);
    writer.uint(contribution.bytesInOutput);
  }
  return writer.finish(MAX_METAFILE_BYTES);
}

function encodeBuildResult(bundleBytes, normalizedMetafileBytes) {
  assert(
    bundleBytes.byteLength > 0 && bundleBytes.byteLength <= MAX_BUNDLE_BYTES,
    "bundle is out of bounds",
  );
  assert(
    normalizedMetafileBytes.byteLength > 0 &&
      normalizedMetafileBytes.byteLength <= MAX_METAFILE_BYTES,
    "normalized metafile is out of bounds",
  );
  const writer = new CanonicalWriter();
  writer.str(BUILD_RESULT_SCHEMA);
  writer.uint(1);
  writer.uint(bundleBytes.byteLength);
  writer.bytes(sha256(bundleBytes));
  writer.bytes(bundleBytes);
  writer.uint(normalizedMetafileBytes.byteLength);
  writer.bytes(sha256(normalizedMetafileBytes));
  writer.bytes(normalizedMetafileBytes);
  return writer.finish(MAX_BUILD_RESULT_BYTES);
}

async function runInnerBuild() {
  assert(process.platform === "linux", "inner build requires Linux");
  assert(process.version === "v22.23.2", "inner build requires Node 22.23.2");
  assert(process.argv.length === 2 && process.argv[1] === "-", "inner build argv differs");
  assert(
    process.execArgv.length === 1 && process.execArgv[0] === "--input-type=module",
    "inner build Node flags differ",
  );
  const environmentKeys = Object.keys(process.env);
  assert(
    environmentKeys.length === 2 &&
      environmentKeys[0] === "ESBUILD_BINARY_PATH" &&
      environmentKeys[1] === "ESBUILD_WORKER_THREADS",
    "inner build environment differs",
  );
  assert(process.env.ESBUILD_BINARY_PATH === "/proc/self/fd/5", "esbuild target path differs");
  assert(process.env.ESBUILD_WORKER_THREADS === "0", "esbuild workers must be disabled");
  requireExactBuildDescriptors([0, 1, 2, 3, 4, 5]);
  const jsStat = requireReadOnlyRegularFdAtZero(3);
  const snapshotStat = requireReadOnlyRegularFdAtZero(4);
  const nativeStat = requireReadOnlyRegularFdAtZero(5);
  assert(jsStat.nlink > 0n, "esbuild JS input is not the held linked toolchain file");
  assert(
    nativeStat.nlink > 0n &&
      nativeStat.size > 0n &&
      nativeStat.size <= BigInt(MAX_NATIVE_ESBUILD_BYTES) &&
      (nativeStat.mode & 0o111n) !== 0n,
    "native esbuild input is not a held executable",
  );
  requireDistinctFiles(jsStat, snapshotStat, "build inputs must not alias");
  requireDistinctFiles(jsStat, nativeStat, "build inputs must not alias");
  requireDistinctFiles(snapshotStat, nativeStat, "build inputs must not alias");
  const esbuildJsBytes = readBounded(3, MAX_ESBUILD_JS_BYTES);
  const sourceSnapshotBytes = readBounded(4, MAX_SOURCE_SNAPSHOT_BYTES);
  assert(esbuildJsBytes.byteLength > 0, "esbuild JS API is empty");
  assert(sourceSnapshotBytes.byteLength > 0, "source snapshot is empty");
  fs.closeSync(3);
  fs.closeSync(4);
  const files = decodeSourceSnapshot(sourceSnapshotBytes);
  const esbuild = loadEsbuildApi(esbuildJsBytes);
  const result = await esbuild.build({
    entryPoints: [ENTRY_MODULE_ID],
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    treeShaking: true,
    metafile: true,
    sourcemap: false,
    legalComments: "none",
    charset: "utf8",
    write: false,
    minify: false,
    outfile: OUTPUT_LOGICAL_PATH,
    banner: { js: "#!/usr/bin/env node" },
    absWorkingDir: "/",
    logLevel: "silent",
    plugins: [createSnapshotPlugin(files)],
  });
  assert(ownRecord(result), "esbuild result is malformed");
  assert(Array.isArray(result.errors) && result.errors.length === 0, "esbuild reported errors");
  assert(
    Array.isArray(result.warnings) && result.warnings.length === 0,
    "esbuild reported warnings",
  );
  assert(
    Array.isArray(result.outputFiles) && result.outputFiles.length === 1,
    "esbuild output count differs",
  );
  const outputFile = result.outputFiles[0];
  assert(
    outputFile && outputFile.contents instanceof Uint8Array,
    "esbuild output bytes are missing",
  );
  assert(
    outputFile.path === `/${OUTPUT_LOGICAL_PATH}` || outputFile.path === OUTPUT_LOGICAL_PATH,
    "esbuild output file path differs",
  );
  const bundleBytes = copyBytes(outputFile.contents);
  assert(
    bundleBytes.byteLength > 0 && bundleBytes.byteLength <= MAX_BUNDLE_BYTES,
    "bundle is out of bounds",
  );
  assert(bundleBytes[0] === 35 && bundleBytes[1] === 33, "bundle lacks the exact shebang");
  assert(!bundleBytes.includes(13), "bundle contains CR");
  assert(result.metafile !== undefined, "esbuild metafile is missing");
  const normalized = parseEsbuildMetafile(result.metafile, files);
  assert(normalized.outputByteLength === bundleBytes.byteLength, "metafile output length differs");
  const normalizedMetafileBytes = encodeNormalizedMetafile(normalized);
  writeAll(1, encodeBuildResult(bundleBytes, normalizedMetafileBytes));
}

function isInnerBuildInvocation() {
  return (
    process.argv.length === 2 &&
    process.argv[1] === "-" &&
    process.execArgv.length === 1 &&
    process.execArgv[0] === "--input-type=module"
  );
}

async function main() {
  if (isInnerBuildInvocation()) return runInnerBuild();
  return reject(`${BUILD_RECIPE_ID} received an unsupported invocation`);
}

try {
  await main();
} catch {
  /* Never echo an input byte or child diagnostic. */
  try {
    fs.writeSync(2, "remote-claw build driver rejected input\n");
  } catch {
    // Process status is the final rejection signal when stderr is unavailable.
  }
  process.exitCode = 1;
}
