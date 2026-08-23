import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  closeSync,
  constants,
  fchmodSync,
  fsyncSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const DRIVER_PATH = new URL("../build/build-driver.mjs", import.meta.url);
const DRIVER_BYTES = readFileSync(DRIVER_PATH);
const SOURCE_SCHEMA = "remote-claw/front-door-build-source-snapshot/v1";
const RESULT_SCHEMA = "remote-claw/front-door-build-result/v1";
const METAFILE_SCHEMA = "remote-claw/normalized-esbuild-metafile/v1";

class Writer {
  chunks = [];

  raw(value) {
    this.chunks.push(Buffer.from(value));
  }

  bytes(value) {
    const prefix = Buffer.alloc(4);
    prefix.writeUInt32BE(value.length);
    this.raw(prefix);
    this.raw(value);
  }

  str(value) {
    this.bytes(Buffer.from(value));
  }

  uint(value) {
    const encoded = Buffer.alloc(8);
    encoded.writeBigUInt64BE(BigInt(value));
    this.bytes(encoded);
  }

  finish() {
    return Buffer.concat(this.chunks);
  }
}

class Reader {
  constructor(value) {
    this.value = Buffer.from(value);
    this.offset = 0;
  }

  raw(length) {
    assert.ok(length <= this.value.length - this.offset);
    const result = this.value.subarray(this.offset, this.offset + length);
    this.offset += length;
    return result;
  }

  bytes(length) {
    const actual = this.raw(4).readUInt32BE();
    if (length !== undefined) assert.equal(actual, length);
    return this.raw(actual);
  }

  str() {
    return new TextDecoder("utf-8", { fatal: true }).decode(this.bytes());
  }

  uint() {
    return Number(this.bytes(8).readBigUInt64BE());
  }

  finish() {
    assert.equal(this.offset, this.value.length);
  }
}

function sourceSnapshot(files) {
  const writer = new Writer();
  writer.str(SOURCE_SCHEMA);
  writer.uint(1);
  writer.str("src/front-door.ts");
  writer.uint(files.length);
  files.forEach((file, fileIndex) => {
    writer.uint(fileIndex);
    writer.str(file.moduleId);
    writer.str("text/typescript");
    writer.uint(file.bytes.length);
    writer.bytes(file.bytes);
  });
  return writer.finish();
}

function anonymousReadOnlyCapsule(bytes) {
  const flags = 0x400000 | constants.O_DIRECTORY | 0x2 | 0x80000;
  const expectedFlags = process.arch === "arm64" ? 0x484002 : 0x490002;
  assert.equal(flags, expectedFlags);
  const writerFd = openSync("/tmp", flags, 0o600);
  let readerFd;
  try {
    fchmodSync(writerFd, 0o600);
    let offset = 0;
    while (offset < bytes.length) {
      const count = writeSync(writerFd, bytes, offset, bytes.length - offset, offset);
      assert.ok(count > 0);
      offset += count;
    }
    fsyncSync(writerFd);
    readerFd = openSync(`/proc/self/fd/${writerFd}`, constants.O_RDONLY | 0x80000);
  } finally {
    closeSync(writerFd);
  }
  return readerFd;
}

function withInputCapsules(apiBytes, snapshotBytes, callback) {
  const apiFd = anonymousReadOnlyCapsule(apiBytes);
  const snapshotFd = anonymousReadOnlyCapsule(snapshotBytes);
  try {
    return callback(apiFd, snapshotFd);
  } finally {
    closeSync(apiFd);
    closeSync(snapshotFd);
  }
}

function exactBuildEnvironment() {
  const environment = Object.create(null);
  environment.ESBUILD_BINARY_PATH = "/runtime/target";
  environment.ESBUILD_WORKER_THREADS = "0";
  return environment;
}

function invokeInner(apiBytes, snapshotBytes, environment = exactBuildEnvironment()) {
  return withInputCapsules(apiBytes, snapshotBytes, (apiFd, snapshotFd) =>
    spawnSync(process.execPath, ["--input-type=module", "-"], {
      cwd: "/",
      env: environment,
      input: DRIVER_BYTES,
      encoding: null,
      shell: false,
      maxBuffer: 9_500_000,
      stdio: ["pipe", "pipe", "pipe", apiFd, snapshotFd],
    }),
  );
}

function spawnInnerWithFds(apiFd, snapshotFd, environment = exactBuildEnvironment()) {
  const stdio = ["pipe", "pipe", "pipe", apiFd];
  if (snapshotFd !== undefined) stdio.push(snapshotFd);
  return spawnSync(process.execPath, ["--input-type=module", "-"], {
    cwd: "/",
    env: environment,
    input: DRIVER_BYTES,
    encoding: null,
    shell: false,
    maxBuffer: 9_500_000,
    stdio,
  });
}

function invokeInnerWithLinkedFiles(apiBytes, snapshotBytes) {
  const directory = mkdtempSync(join(tmpdir(), "remote-claw-linked-build-input-"));
  const apiPath = join(directory, "main.js");
  const snapshotPath = join(directory, "snapshot.bin");
  writeFileSync(apiPath, apiBytes, { mode: 0o600 });
  writeFileSync(snapshotPath, snapshotBytes, { mode: 0o600 });
  const apiFd = openSync(apiPath, constants.O_RDONLY | 0x80000);
  const snapshotFd = openSync(snapshotPath, constants.O_RDONLY | 0x80000);
  try {
    return spawnInnerWithFds(apiFd, snapshotFd);
  } finally {
    closeSync(apiFd);
    closeSync(snapshotFd);
    rmSync(directory, { recursive: true, force: true });
  }
}

const DEPENDENCY_BYTES = Buffer.from('export const value = "safe";\n');
const ENTRY_BYTES = Buffer.from(
  'import { readFileSync } from "node:fs";\nimport { value } from "./dep.ts";\nexport { value };\nvoid readFileSync;\n',
);
const SNAPSHOT_BYTES = sourceSnapshot([
  { moduleId: "src/dep.ts", bytes: DEPENDENCY_BYTES },
  { moduleId: "src/front-door.ts", bytes: ENTRY_BYTES },
]);

function fakeEsbuildApi(options = {}) {
  const forbiddenRequire = options.forbiddenRequire ?? false;
  return Buffer.from(String.raw`
${forbiddenRequire ? 'require("worker_threads");' : 'const fs = require("fs"); if (typeof fs.readFileSync !== "function") throw new Error("bad fs");'}
module.exports.build = async function build(recipe) {
  const callbacks = {};
  recipe.plugins[0].setup({
    onResolve(_options, callback) { callbacks.resolve = callback; },
    onLoad(_options, callback) { callbacks.load = callback; },
  });
  const entry = callbacks.resolve({kind:"entry-point",path:"src/front-door.ts",importer:"",namespace:""});
  if (entry.path !== "src/front-door.ts" || entry.namespace !== "remote-claw-snapshot-v1") throw new Error("entry");
  const dependency = callbacks.resolve({kind:"import-statement",path:"./dep.ts",importer:"src/front-door.ts",namespace:"remote-claw-snapshot-v1"});
  if (dependency.path !== "src/dep.ts") throw new Error("dependency");
  const builtin = callbacks.resolve({kind:"import-statement",path:"node:fs",importer:"src/front-door.ts",namespace:"remote-claw-snapshot-v1"});
  if (!builtin.external) throw new Error("builtin");
  const loadedEntry = callbacks.load({path:"src/front-door.ts"});
  const loadedDependency = callbacks.load({path:"src/dep.ts"});
  if (loadedEntry.loader !== "ts" || loadedDependency.loader !== "ts") throw new Error("loader");
  const contents = Buffer.from("#!/usr/bin/env node\nconst value = 'safe';\nexport { value };\n");
  return {
    errors: [],
    warnings: [],
    outputFiles: [{path:"/front-door.mjs",contents}],
    metafile: {
      inputs: {
        "remote-claw-snapshot-v1:src/dep.ts": {bytes:${DEPENDENCY_BYTES.length},imports:[],format:"esm"},
        "remote-claw-snapshot-v1:src/front-door.ts": {bytes:${ENTRY_BYTES.length},imports:[
          {path:"remote-claw-snapshot-v1:src/dep.ts",kind:"import-statement"},
          {path:"node:fs",kind:"import-statement",external:true}
        ],format:"esm"}
      },
      outputs: {
        "front-door.mjs": {
          imports:[{path:"node:fs",kind:"import-statement",external:true}],
          exports:["value"],
          entryPoint:"remote-claw-snapshot-v1:src/front-door.ts",
          inputs:{
            "remote-claw-snapshot-v1:src/dep.ts":{bytesInOutput:21},
            "remote-claw-snapshot-v1:src/front-door.ts":{bytesInOutput:18}
          },
          bytes:contents.length
        }
      }
    }
  };
};
`);
}

test("the exact inherited-FD inner build emits one canonical bounded result", () => {
  const child = invokeInner(fakeEsbuildApi(), SNAPSHOT_BYTES);
  assert.equal(child.status, 0, child.stderr.toString());
  assert.equal(child.signal, null);
  assert.equal(child.stderr.length, 0);
  const repeated = invokeInner(fakeEsbuildApi(), SNAPSHOT_BYTES);
  assert.equal(repeated.status, 0, repeated.stderr.toString());
  assert.deepEqual(repeated.stdout, child.stdout);

  const reader = new Reader(child.stdout);
  assert.equal(reader.str(), RESULT_SCHEMA);
  assert.equal(reader.uint(), 1);
  const bundleLength = reader.uint();
  const bundleHash = reader.bytes(32);
  const bundle = reader.bytes();
  assert.equal(bundle.length, bundleLength);
  assert.deepEqual(bundleHash, createHash("sha256").update(bundle).digest());
  assert.match(bundle.toString(), /^#!\/usr\/bin\/env node\n/);
  const metafileLength = reader.uint();
  const metafileHash = reader.bytes(32);
  const metafile = reader.bytes();
  assert.equal(metafile.length, metafileLength);
  assert.deepEqual(metafileHash, createHash("sha256").update(metafile).digest());
  reader.finish();

  const normalized = new Reader(metafile);
  assert.equal(normalized.str(), METAFILE_SCHEMA);
  assert.equal(normalized.uint(), 1);
  assert.equal(normalized.uint(), 2);
  assert.equal(normalized.uint(), 0);
  assert.equal(normalized.uint(), 1);
  assert.equal(normalized.uint(), DEPENDENCY_BYTES.length);
  assert.equal(normalized.uint(), 0);
  assert.equal(normalized.uint(), 1);
  assert.equal(normalized.uint(), 2);
  assert.equal(normalized.uint(), ENTRY_BYTES.length);
  assert.equal(normalized.uint(), 2);
  assert.equal(normalized.uint(), 0);
  assert.equal(normalized.uint(), 0);
  assert.equal(normalized.str(), "import-statement");
  assert.equal(normalized.uint(), 1);
  assert.equal(normalized.uint(), 1);
  assert.equal(normalized.str(), "import-statement");
  assert.equal(normalized.str(), "front-door.mjs");
  assert.equal(normalized.uint(), 2);
  assert.equal(normalized.uint(), bundle.length);
  assert.equal(normalized.uint(), 2);
  assert.equal(normalized.uint(), 0);
  assert.equal(normalized.uint(), 1);
  assert.equal(normalized.uint(), 21);
  assert.equal(normalized.uint(), 1);
  assert.equal(normalized.uint(), 2);
  assert.equal(normalized.uint(), 18);
  normalized.finish();
});

test("the inner build rejects inherited environment and forbidden require surfaces", () => {
  const inherited = exactBuildEnvironment();
  inherited.NODE_OPTIONS = "--trace-warnings";
  const environmentChild = invokeInner(fakeEsbuildApi(), SNAPSHOT_BYTES, inherited);
  assert.notEqual(environmentChild.status, 0);
  assert.equal(environmentChild.stdout.length, 0);

  const requireChild = invokeInner(fakeEsbuildApi({ forbiddenRequire: true }), SNAPSHOT_BYTES);
  assert.notEqual(requireChild.status, 0);
  assert.equal(requireChild.stdout.length, 0);

  const linkedChild = invokeInnerWithLinkedFiles(fakeEsbuildApi(), SNAPSHOT_BYTES);
  assert.notEqual(linkedChild.status, 0);
  assert.equal(linkedChild.stdout.length, 0);

  withInputCapsules(fakeEsbuildApi(), SNAPSHOT_BYTES, (apiFd, snapshotFd) => {
    const swappedChild = spawnInnerWithFds(snapshotFd, apiFd);
    assert.notEqual(swappedChild.status, 0);
    assert.equal(swappedChild.stdout.length, 0);

    const aliasedChild = spawnInnerWithFds(apiFd, apiFd);
    assert.notEqual(aliasedChild.status, 0);
    assert.equal(aliasedChild.stdout.length, 0);

    const missingChild = spawnInnerWithFds(apiFd, undefined);
    assert.notEqual(missingChild.status, 0);
    assert.equal(missingChild.stdout.length, 0);
  });
});

test("every non-build invocation is rejected without output", () => {
  const emptyEnvironment = Object.create(null);
  const child = spawnSync(process.execPath, ["--input-type=module", "-", "--unsupported"], {
    cwd: "/",
    env: emptyEnvironment,
    input: DRIVER_BYTES,
    encoding: null,
    shell: false,
    maxBuffer: 65_536,
  });
  assert.notEqual(child.status, 0);
  assert.equal(child.stdout.length, 0);
  assert.equal(child.stderr.toString(), "remote-claw build driver rejected input\n");
});
