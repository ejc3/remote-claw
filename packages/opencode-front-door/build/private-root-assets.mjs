#!/usr/bin/env node

import { createHash } from "node:crypto";
import {
  lstatSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = dirname(HERE);
const REPOSITORY_ROOT = resolve(PACKAGE_ROOT, "../..");
const GATE_SOURCE = join(HERE, "private-root-gate-init.c");
const MAX_MANIFEST_BYTES = 262_144;
const MAX_GATE_BYTES = 1_048_576;
const MAX_RUNTIME_BYTES = 67_108_864;
const UTF8 = new TextEncoder();
const FATAL_UTF8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

const ARCHITECTURES = Object.freeze({
  arm64: Object.freeze({
    machine: 183,
    auditArchitecture: 0xc000_00b7,
    x32SyscallBit: 0,
    compiler: "/usr/bin/aarch64-linux-gnu-gcc-13",
    compilerId: "ubuntu:gcc-13-aarch64-linux-gnu",
    compilerVersion: "13.3.0-6ubuntu2~24.04.1",
    gateFile: "private-root-gate-init-linux-arm64",
    manifestFile: "private-root-platform-manifest-linux-arm64.bin",
    libraryDirectories: Object.freeze([
      "/lib/aarch64-linux-gnu",
      "/usr/lib/aarch64-linux-gnu",
      "/lib",
      "/usr/lib",
    ]),
    syscalls: Object.freeze({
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
    }),
  }),
  x64: Object.freeze({
    machine: 62,
    auditArchitecture: 0xc000_003e,
    x32SyscallBit: 0x4000_0000,
    compiler: "/usr/bin/x86_64-linux-gnu-gcc-13",
    compilerId: "ubuntu:gcc-13-x86-64-linux-gnu",
    compilerVersion: "13.3.0-6ubuntu2~24.04.1",
    gateFile: "private-root-gate-init-linux-x64",
    manifestFile: "private-root-platform-manifest-linux-x64.bin",
    libraryDirectories: Object.freeze([
      "/lib/x86_64-linux-gnu",
      "/usr/lib/x86_64-linux-gnu",
      "/lib64",
      "/lib",
      "/usr/lib64",
      "/usr/lib",
    ]),
    syscalls: Object.freeze({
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
    }),
  }),
});

const GATE_ARGUMENT_TAIL = Object.freeze([
  "-std=c11",
  "-Os",
  "-Wall",
  "-Wextra",
  "-Werror",
  "-nostdlib",
  "-nostartfiles",
  "-nodefaultlibs",
  "-static",
  "-no-pie",
  "-fno-pie",
  "-ffreestanding",
  "-fno-builtin",
  "-fno-ident",
  "-fno-stack-protector",
  "-fno-asynchronous-unwind-tables",
  "-fno-unwind-tables",
  "-Wl,--build-id=none",
  "-Wl,--no-undefined",
  "-Wl,-z,noexecstack",
  "-Wl,-e,_start",
]);

class CanonicalWriter {
  #chunks = [];

  raw(value) {
    this.#chunks.push(Buffer.from(value));
  }

  bytes(value) {
    const bytes = Buffer.from(value);
    if (bytes.length > 0xffff_ffff) fail("canonical byte field exceeds u32");
    const prefix = Buffer.alloc(4);
    prefix.writeUInt32BE(bytes.length);
    this.raw(prefix);
    this.raw(bytes);
  }

  str(value) {
    assertScalarString(value);
    this.bytes(UTF8.encode(value));
  }

  uint(value) {
    if (!Number.isSafeInteger(value) || value < 0 || Object.is(value, -0)) {
      fail("canonical uint is not a nonnegative safe integer");
    }
    const bytes = Buffer.alloc(8);
    bytes.writeBigUInt64BE(BigInt(value));
    this.bytes(bytes);
  }

  optionalStr(value) {
    this.raw(Buffer.from([value === null ? 0 : 1]));
    if (value !== null) this.str(value);
  }

  finish() {
    return Buffer.concat(this.#chunks);
  }
}

class CanonicalReader {
  #bytes;
  #offset = 0;

  constructor(value, maximum) {
    this.#bytes = Buffer.from(value);
    if (this.#bytes.length === 0 || this.#bytes.length > maximum) {
      fail(`canonical record must contain 1..${maximum} bytes`);
    }
  }

  raw(length) {
    if (!Number.isSafeInteger(length) || length < 0 || this.#offset + length > this.#bytes.length) {
      fail("truncated canonical record");
    }
    const result = this.#bytes.subarray(this.#offset, this.#offset + length);
    this.#offset += length;
    return result;
  }

  bytes(exactLength) {
    const length = this.raw(4).readUInt32BE(0);
    if (exactLength !== undefined && length !== exactLength) fail("wrong canonical byte length");
    return Buffer.from(this.raw(length));
  }

  str() {
    const bytes = this.bytes();
    let value;
    try {
      value = FATAL_UTF8.decode(bytes);
    } catch {
      fail("canonical string is not fatal UTF-8");
    }
    assertScalarString(value);
    if (!Buffer.from(UTF8.encode(value)).equals(bytes)) fail("noncanonical UTF-8");
    return value;
  }

  uint() {
    const value = this.bytes(8).readBigUInt64BE(0);
    if (value > BigInt(Number.MAX_SAFE_INTEGER)) fail("canonical uint exceeds safe range");
    return Number(value);
  }

  finish() {
    if (this.#offset !== this.#bytes.length) fail("trailing canonical bytes");
  }
}

function fail(message) {
  throw new Error(message);
}

function assertScalarString(value) {
  if (typeof value !== "string") fail("expected string");
  for (let index = 0; index < value.length; index++) {
    const unit = value.charCodeAt(index);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = value.charCodeAt(++index);
      if (!(next >= 0xdc00 && next <= 0xdfff)) fail("lone surrogate");
    } else if (unit >= 0xdc00 && unit <= 0xdfff) {
      fail("lone surrogate");
    }
  }
}

function sha256(value) {
  return createHash("sha256").update(value).digest();
}

function digestRecord(write) {
  const writer = new CanonicalWriter();
  write(writer);
  return sha256(writer.finish());
}

function encodePredicate(predicate) {
  return digestRecord((writer) => {
    writer.str("remote-claw/e1b3-seccomp-predicate/v1");
    writer.uint(predicate.predicateIndex);
    writer.uint(predicate.argumentIndex);
    writer.str(predicate.operator);
    writer.uint(predicate.mask);
    writer.uint(predicate.value);
  });
}

function makePredicate(predicateIndex, argumentIndex, operator, mask, value) {
  const predicate = { predicateIndex, argumentIndex, operator, mask, value };
  return Object.freeze({ ...predicate, predicateDigest: encodePredicate(predicate) });
}

function makeSeccompRule(ruleIndex, syscallName, syscallNumber, action, errnoNumber, specifications) {
  const predicates = specifications.map((value, index) => makePredicate(index, ...value));
  const rule = {
    ruleIndex,
    syscallName,
    syscallNumber,
    action,
    errnoNumber,
    predicates,
  };
  const ruleDigest = digestRecord((writer) => {
    writer.str("remote-claw/e1b3-seccomp-rule/v1");
    writer.uint(ruleIndex);
    writer.str(syscallName);
    writer.uint(syscallNumber);
    writer.str(action);
    writer.uint(errnoNumber);
    writer.uint(predicates.length);
    for (const predicate of predicates) writer.bytes(predicate.predicateDigest);
  });
  return Object.freeze({ ...rule, ruleDigest });
}

function makeSeccompPolicy(architecture) {
  const target = ARCHITECTURES[architecture];
  if (target === undefined) fail("unsupported architecture");
  const rules = [];
  const socketFlags = 0x0008_0800;
  const socketTypeMask = 0x0000_000f;
  const rejectedSocketBits = (0xffff_ffff ^ (socketFlags | socketTypeMask)) >>> 0;
  const addSocket = (domain, type, protocol) => {
    rules.push(
      makeSeccompRule(rules.length, "socket", target.syscalls.socket, "allow", 0, [
        [0, "eq", 0, domain],
        [1, "masked_eq", socketTypeMask, type],
        [1, "masked_zero", rejectedSocketBits, 0],
        [2, "eq", 0, protocol],
      ]),
    );
  };
  for (const type of [1, 2, 5]) addSocket(1, type, 0);
  for (const domain of [2, 10]) {
    addSocket(domain, 1, 0);
    addSocket(domain, 1, 6);
    addSocket(domain, 2, 0);
    addSocket(domain, 2, 17);
  }
  addSocket(16, 3, 0);
  addSocket(16, 2, 0);
  rules.push(makeSeccompRule(rules.length, "socket", target.syscalls.socket, "errno", 1, []));

  for (const type of [1, 2, 5]) {
    rules.push(
      makeSeccompRule(rules.length, "socketpair", target.syscalls.socketpair, "allow", 0, [
        [0, "eq", 0, 1],
        [1, "masked_eq", socketTypeMask, type],
        [1, "masked_zero", rejectedSocketBits, 0],
        [2, "eq", 0, 0],
      ]),
    );
  }
  rules.push(
    makeSeccompRule(rules.length, "socketpair", target.syscalls.socketpair, "errno", 1, []),
  );
  rules.push(makeSeccompRule(rules.length, "clone3", target.syscalls.clone3, "errno", 38, []));
  rules.push(
    makeSeccompRule(rules.length, "clone", target.syscalls.clone, "errno", 1, [
      [0, "masked_nonzero", 0x7e02_0080, 0],
    ]),
  );
  rules.push(
    makeSeccompRule(rules.length, "io_uring_setup", target.syscalls.io_uring_setup, "errno", 38, []),
  );
  rules.push(
    makeSeccompRule(rules.length, "io_uring_enter", target.syscalls.io_uring_enter, "errno", 1, []),
  );
  rules.push(
    makeSeccompRule(
      rules.length,
      "io_uring_register",
      target.syscalls.io_uring_register,
      "errno",
      1,
      [],
    ),
  );

  const denied = [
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
  ];
  for (const name of denied) {
    rules.push(makeSeccompRule(rules.length, name, target.syscalls[name], "errno", 1, []));
  }
  const expectedCount = architecture === "arm64" ? 51 : 52;
  if (rules.length !== expectedCount) fail(`seccomp rule count ${rules.length} != ${expectedCount}`);
  const ruleVectorDigest = digestRecord((writer) => {
    writer.str("remote-claw/e1b3-seccomp-rule-vector/v1");
    writer.uint(rules.length);
    for (const rule of rules) writer.bytes(rule.ruleDigest);
  });
  const writer = new CanonicalWriter();
  writer.str("remote-claw/e1b3-seccomp-policy/v1");
  writer.uint(1);
  writer.str(architecture);
  writer.uint(target.auditArchitecture);
  writer.uint(target.x32SyscallBit);
  writer.str("allow");
  writer.uint(rules.length);
  for (const rule of rules) {
    writer.uint(rule.ruleIndex);
    writer.str(rule.syscallName);
    writer.uint(rule.syscallNumber);
    writer.str(rule.action);
    writer.uint(rule.errnoNumber);
    writer.uint(rule.predicates.length);
    for (const predicate of rule.predicates) {
      writer.uint(predicate.predicateIndex);
      writer.uint(predicate.argumentIndex);
      writer.str(predicate.operator);
      writer.uint(predicate.mask);
      writer.uint(predicate.value);
      writer.bytes(predicate.predicateDigest);
    }
    writer.bytes(rule.ruleDigest);
  }
  writer.bytes(ruleVectorDigest);
  const bytes = writer.finish();
  if (bytes.length === 0 || bytes.length > 65_536) fail("seccomp policy length out of range");
  return Object.freeze({ bytes, rules, ruleVectorDigest });
}

function makeLandlockPolicy() {
  const roleSpecifications = Object.freeze([
    ["build", [["runner_node", 5], ["operation_target", 5], ["selected_interpreter_set", 5], ["selected_dso_set", 4], ["dev_null", 6], ["dev_urandom", 4], ["own_proc", 12], ["operation_work", 25_022]]],
    ["capture", [["operation_target", 5], ["selected_interpreter_set", 5], ["selected_dso_set", 4], ["dev_null", 6], ["dev_urandom", 4], ["own_proc", 12], ["operation_work", 25_022]]],
    ["package_measure", [["runner_node", 5], ["operation_target", 4], ["selected_interpreter_set", 5], ["selected_dso_set", 4], ["dev_null", 6], ["dev_urandom", 4], ["own_proc", 12], ["operation_work", 25_022]]],
    ["measure", [["runner_node", 5], ["operation_target", 4], ["selected_interpreter_set", 5], ["selected_dso_set", 4], ["dev_null", 6], ["dev_urandom", 4], ["own_proc", 12], ["operation_work", 25_022]]],
    ["serve", [["runner_node", 5], ["operation_target", 4], ["selected_interpreter_set", 5], ["selected_dso_set", 4], ["dev_null", 6], ["dev_urandom", 4], ["own_proc", 12], ["operation_work", 25_022]]],
  ]);
  const roles = roleSpecifications.map(([role, specifications], roleIndex) => {
    const rules = specifications.map(([resourceSelector, allowedAccessFs], ruleIndex) => {
      const ruleDigest = digestRecord((writer) => {
        writer.str("remote-claw/e1b3-target-landlock-rule/v1");
        writer.uint(ruleIndex);
        writer.str(resourceSelector);
        writer.uint(allowedAccessFs);
      });
      return Object.freeze({ ruleIndex, resourceSelector, allowedAccessFs, ruleDigest });
    });
    const roleDigest = digestRecord((writer) => {
      writer.str("remote-claw/e1b3-target-landlock-role/v1");
      writer.uint(roleIndex);
      writer.str(role);
      writer.uint(rules.length);
      for (const rule of rules) writer.bytes(rule.ruleDigest);
    });
    return Object.freeze({ roleIndex, role, rules, roleDigest });
  });
  const roleVectorDigest = digestRecord((writer) => {
    writer.str("remote-claw/e1b3-target-landlock-role-vector/v1");
    writer.uint(roles.length);
    for (const role of roles) writer.bytes(role.roleDigest);
  });
  const writer = new CanonicalWriter();
  writer.str("remote-claw/e1b3-target-landlock-policy/v1");
  writer.uint(1);
  writer.uint(3);
  writer.uint(32_767);
  writer.uint(roles.length);
  for (const role of roles) {
    writer.uint(role.roleIndex);
    writer.str(role.role);
    writer.uint(role.rules.length);
    for (const rule of role.rules) {
      writer.uint(rule.ruleIndex);
      writer.str(rule.resourceSelector);
      writer.uint(rule.allowedAccessFs);
      writer.bytes(rule.ruleDigest);
    }
    writer.bytes(role.roleDigest);
  }
  writer.bytes(roleVectorDigest);
  const bytes = writer.finish();
  if (bytes.length === 0 || bytes.length > 65_536) fail("Landlock policy length out of range");
  return Object.freeze({ bytes, roles, roleVectorDigest });
}

function gateArguments(architecture, outputPath) {
  const target = ARCHITECTURES[architecture];
  if (target === undefined) fail("unsupported architecture");
  return [
    ...GATE_ARGUMENT_TAIL,
    "-o",
    outputPath,
    GATE_SOURCE,
  ];
}

function gateArgumentVector(architecture) {
  const target = ARCHITECTURES[architecture];
  if (target === undefined) fail("unsupported architecture");
  return [
    target.compiler,
    ...GATE_ARGUMENT_TAIL,
    "-o",
    target.gateFile,
    "private-root-gate-init.c",
  ];
}

function compileGate(architecture, outputPath) {
  const target = ARCHITECTURES[architecture];
  if (target === undefined) fail("unsupported architecture");
  const result = spawnSync(target.compiler, gateArguments(architecture, outputPath), {
    cwd: HERE,
    env: Object.assign(Object.create(null), {
      PATH: "/usr/bin",
      LC_ALL: "C",
      SOURCE_DATE_EPOCH: "0",
    }),
    encoding: null,
    shell: false,
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 120_000,
  });
  if (result.error !== undefined || result.status !== 0 || result.signal !== null) {
    fail(`gate compile failed for ${architecture}: ${String(result.error ?? result.stderr)}`);
  }
  if (result.stdout.length !== 0 || result.stderr.length !== 0) {
    fail(`gate compile emitted output for ${architecture}`);
  }
  const bytes = readFileSync(outputPath);
  if (bytes.length === 0 || bytes.length > MAX_GATE_BYTES) fail("gate ELF length out of range");
  return bytes;
}

function readCString(bytes, offset, limit) {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset >= limit || limit > bytes.length) {
    fail("ELF string offset out of bounds");
  }
  const end = bytes.indexOf(0, offset);
  if (end < 0 || end >= limit) fail("unterminated ELF string");
  return FATAL_UTF8.decode(bytes.subarray(offset, end));
}

function checkedNumber(value, label) {
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) fail(`${label} exceeds safe integer range`);
  return Number(value);
}

function parseElf(value, expectedArchitecture) {
  const bytes = Buffer.from(value);
  if (bytes.length < 64 || !bytes.subarray(0, 4).equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46]))) {
    fail("not an ELF file");
  }
  if (bytes[4] !== 2 || bytes[5] !== 1 || bytes[6] !== 1) fail("ELF must be 64-bit little-endian v1");
  const target = ARCHITECTURES[expectedArchitecture];
  if (target === undefined || bytes.readUInt16LE(18) !== target.machine) fail("wrong ELF machine");
  const type = bytes.readUInt16LE(16);
  const entry = checkedNumber(bytes.readBigUInt64LE(24), "ELF entry");
  const phoff = checkedNumber(bytes.readBigUInt64LE(32), "program-header offset");
  const shoff = checkedNumber(bytes.readBigUInt64LE(40), "section-header offset");
  const phentsize = bytes.readUInt16LE(54);
  const phnum = bytes.readUInt16LE(56);
  const shentsize = bytes.readUInt16LE(58);
  const shnum = bytes.readUInt16LE(60);
  const shstrndx = bytes.readUInt16LE(62);
  if (phentsize !== 56 || phnum > 4096 || phoff + phentsize * phnum > bytes.length) {
    fail("invalid ELF program-header table");
  }
  if (shentsize !== 64 || shnum > 4096 || shoff + shentsize * shnum > bytes.length || shstrndx >= shnum) {
    fail("invalid ELF section-header table");
  }
  const programs = [];
  for (let index = 0; index < phnum; index++) {
    const offset = phoff + index * phentsize;
    const record = Object.freeze({
      type: bytes.readUInt32LE(offset),
      flags: bytes.readUInt32LE(offset + 4),
      offset: checkedNumber(bytes.readBigUInt64LE(offset + 8), "segment offset"),
      vaddr: checkedNumber(bytes.readBigUInt64LE(offset + 16), "segment vaddr"),
      filesz: checkedNumber(bytes.readBigUInt64LE(offset + 32), "segment size"),
      memsz: checkedNumber(bytes.readBigUInt64LE(offset + 40), "segment memory size"),
      align: checkedNumber(bytes.readBigUInt64LE(offset + 48), "segment alignment"),
    });
    if (record.offset + record.filesz > bytes.length || record.filesz > record.memsz) fail("invalid ELF segment");
    programs.push(record);
  }
  const shstrHeader = shoff + shstrndx * shentsize;
  const shstrOffset = checkedNumber(bytes.readBigUInt64LE(shstrHeader + 24), "shstr offset");
  const shstrSize = checkedNumber(bytes.readBigUInt64LE(shstrHeader + 32), "shstr size");
  if (shstrOffset + shstrSize > bytes.length) fail("invalid ELF shstrtab");
  const sections = [];
  for (let index = 0; index < shnum; index++) {
    const offset = shoff + index * shentsize;
    const nameOffset = bytes.readUInt32LE(offset);
    const sectionType = bytes.readUInt32LE(offset + 4);
    const fileOffset = checkedNumber(bytes.readBigUInt64LE(offset + 24), "section offset");
    const size = checkedNumber(bytes.readBigUInt64LE(offset + 32), "section size");
    if (sectionType !== 8 && fileOffset + size > bytes.length) fail("invalid ELF section");
    sections.push(Object.freeze({
      index,
      name: readCString(bytes, shstrOffset + nameOffset, shstrOffset + shstrSize),
      type: sectionType,
      flags: checkedNumber(bytes.readBigUInt64LE(offset + 8), "section flags"),
      offset: fileOffset,
      size,
    }));
  }
  const virtualToFile = (address, length) => {
    for (const segment of programs) {
      if (segment.type !== 1 || address < segment.vaddr || address + length > segment.vaddr + segment.filesz) continue;
      return segment.offset + address - segment.vaddr;
    }
    fail("ELF virtual address lacks a file-backed load segment");
  };
  const interpreters = programs.filter((program) => program.type === 3);
  if (interpreters.length > 1) fail("multiple PT_INTERP segments");
  let interpreter = null;
  if (interpreters.length === 1) {
    const segment = interpreters[0];
    interpreter = readCString(bytes, segment.offset, segment.offset + segment.filesz);
    if (!interpreter.startsWith("/") || interpreter.includes("\0")) fail("invalid ELF interpreter");
  }
  const dynamicSegments = programs.filter((program) => program.type === 2);
  if (dynamicSegments.length > 1) fail("multiple PT_DYNAMIC segments");
  const neededOffsets = [];
  let stringTableAddress = null;
  let stringTableSize = null;
  let sonameOffset = null;
  let dynamicTerminated = false;
  if (dynamicSegments.length === 1) {
    const segment = dynamicSegments[0];
    if (segment.filesz % 16 !== 0) fail("unaligned ELF dynamic table");
    for (let offset = segment.offset; offset < segment.offset + segment.filesz; offset += 16) {
      const tag = bytes.readBigInt64LE(offset);
      const valueAtTag = checkedNumber(bytes.readBigUInt64LE(offset + 8), "dynamic value");
      if (tag === 0n) {
        dynamicTerminated = true;
        break;
      }
      if (tag === 1n) neededOffsets.push(valueAtTag);
      else if (tag === 5n) stringTableAddress = valueAtTag;
      else if (tag === 10n) stringTableSize = valueAtTag;
      else if (tag === 14n) sonameOffset = valueAtTag;
      else if (tag === 15n || tag === 29n) fail("ELF contains RPATH/RUNPATH");
    }
    if (!dynamicTerminated || stringTableAddress === null || stringTableSize === null) {
      fail("incomplete ELF dynamic table");
    }
  }
  let soname = null;
  const needed = [];
  if (stringTableAddress !== null && stringTableSize !== null) {
    const stringTableOffset = virtualToFile(stringTableAddress, stringTableSize);
    if (sonameOffset !== null) soname = readCString(bytes, stringTableOffset + sonameOffset, stringTableOffset + stringTableSize);
    for (const offset of neededOffsets) needed.push(readCString(bytes, stringTableOffset + offset, stringTableOffset + stringTableSize));
  }
  return Object.freeze({ bytes, type, entry, programs, sections, interpreter, needed, soname, hasDynamic: dynamicSegments.length === 1 });
}

function validateStaticGate(bytes, architecture, expectedPolicies) {
  const elf = parseElf(bytes, architecture);
  if (elf.type !== 2 || elf.interpreter !== null || elf.hasDynamic || elf.needed.length !== 0) {
    fail("gate must be static non-PIE ET_EXEC");
  }
  const executableLoads = elf.programs.filter((item) => item.type === 1 && (item.flags & 1) !== 0);
  if (!executableLoads.some((item) => elf.entry >= item.vaddr && elf.entry < item.vaddr + item.memsz)) {
    fail("gate entry is not in an executable load segment");
  }
  if (elf.programs.some((item) => item.type === 1 && (item.flags & 3) === 3)) fail("gate has a writable-executable segment");
  if (elf.programs.some((item) => item.type === 0x6474_e551 && (item.flags & 1) !== 0)) fail("gate has an executable stack");
  if (elf.sections.some((section) => section.name === ".comment" || section.name.startsWith(".note.gnu.build-id"))) {
    fail("gate contains compiler comment or build-id");
  }
  for (const [name, expected] of [[".remote_claw.seccomp", expectedPolicies.seccomp], [".remote_claw.landlock", expectedPolicies.landlock]]) {
    const matches = elf.sections.filter((section) => section.name === name);
    if (matches.length !== 1) fail(`gate requires one ${name} section`);
    const section = matches[0];
    if ((section.flags & 2) === 0 || (section.flags & 5) !== 0) fail(`${name} has wrong ELF flags`);
    if (!elf.bytes.subarray(section.offset, section.offset + section.size).equals(expected)) fail(`${name} bytes differ`);
  }
  return elf;
}

function stableRegularFile(path, maximum = 268_435_456, followSymlink = false) {
  const observe = followSymlink ? statSync : lstatSync;
  const before = observe(path, { bigint: true });
  if (!before.isFile() || before.size <= 0n || before.size > BigInt(maximum)) fail(`invalid regular file: ${path}`);
  const bytes = readFileSync(path);
  const after = observe(path, { bigint: true });
  for (const key of ["dev", "ino", "mode", "nlink", "uid", "gid", "size", "mtimeNs", "ctimeNs"]) {
    if (before[key] !== after[key]) fail(`file changed while reading: ${path}`);
  }
  return Object.freeze({ path, bytes, byteLength: bytes.length, rawFileSha256: sha256(bytes), stat: after });
}

function findNeededPath(name, architecture) {
  if (name.includes("/") || name.length === 0) fail(`invalid DT_NEEDED name ${name}`);
  const matches = [];
  for (const directory of ARCHITECTURES[architecture].libraryDirectories) {
    const candidate = `${directory}/${name}`;
    try {
      const value = statSync(candidate);
      if (value.isFile()) matches.push(candidate);
    } catch (error) {
      if (error?.code !== "ENOENT" && error?.code !== "ENOTDIR") throw error;
    }
  }
  if (matches.length === 0) fail(`unresolved DT_NEEDED ${name}`);
  const identities = new Map();
  for (const match of matches) {
    const value = statSync(match, { bigint: true });
    identities.set(`${value.dev}:${value.ino}`, match);
  }
  if (identities.size !== 1) fail(`ambiguous DT_NEEDED ${name}: ${matches.join(",")}`);
  return matches[0];
}

function elfEdges(elf, architecture) {
  return [
    ...(elf.interpreter === null
      ? []
      : [{ dependencyKind: "interpreter", neededName: "", guestPath: elf.interpreter }]),
    ...elf.needed.map((neededName) =>
      ({
        dependencyKind: "needed",
        neededName,
        guestPath: findNeededPath(neededName, architecture),
      }),
    ),
  ];
}

function collectElfClosure(architecture, consumerInputs) {
  const sources = new Map();
  const sourceIdentities = new Map();
  const rootRecords = [];
  const consumers = consumerInputs.map((input, consumerIndex) => {
    const file = stableRegularFile(input.path);
    const elf = parseElf(file.bytes, architecture);
    const linkageKind = elf.interpreter === null && !elf.hasDynamic && elf.needed.length === 0 ? "static" : "dynamic";
    if (linkageKind === "dynamic" && elf.interpreter === null) fail("dynamic root consumer lacks PT_INTERP");
    const base = {
      consumerIndex,
      consumerRole: input.role,
      linkageKind,
      executableByteLength: file.byteLength,
      executableRawSha256: file.rawFileSha256,
    };
    const consumerDigest = digestRecord((writer) => {
      writer.str("remote-claw/e1b3-private-root-elf-consumer/v1");
      writer.uint(consumerIndex);
      writer.str(input.role);
      writer.str(linkageKind);
      writer.uint(file.byteLength);
      writer.bytes(file.rawFileSha256);
    });
    rootRecords.push(Object.freeze({ elf, edges: elfEdges(elf, architecture) }));
    return Object.freeze({ ...base, consumerDigest });
  });

  const pendingEdges = rootRecords.flatMap((record) => record.edges);
  for (let pendingIndex = 0; pendingIndex < pendingEdges.length; pendingIndex++) {
    const edge = pendingEdges[pendingIndex];
    const existing = sources.get(edge.guestPath);
    if (existing !== undefined) {
      existing.purposes.add(edge.dependencyKind);
      continue;
    }
    const file = stableRegularFile(edge.guestPath, MAX_RUNTIME_BYTES, true);
    const identity = `${file.stat.dev}:${file.stat.ino}`;
    const identityPath = sourceIdentities.get(identity);
    if (identityPath !== undefined) {
      edge.guestPath = identityPath;
      sources.get(identityPath).purposes.add(edge.dependencyKind);
      continue;
    }
    const elf = parseElf(file.bytes, architecture);
    const edges = elfEdges(elf, architecture);
    const source = {
      guestPath: edge.guestPath,
      file,
      elf,
      edges,
      purposes: new Set([edge.dependencyKind]),
    };
    sources.set(edge.guestPath, source);
    sourceIdentities.set(identity, edge.guestPath);
    for (const edge of edges) {
      pendingEdges.push(edge);
    }
  }
  const sonames = new Map();
  for (const source of sources.values()) {
    if (source.elf.soname === null) continue;
    const existing = sonames.get(source.elf.soname);
    if (existing !== undefined && existing !== source.guestPath) {
      fail(`duplicate ELF SONAME ${source.elf.soname}`);
    }
    sonames.set(source.elf.soname, source.guestPath);
  }
  const runtimeFiles = [...sources.values()]
    .sort((a, b) => Buffer.compare(Buffer.from(a.guestPath), Buffer.from(b.guestPath)))
    .map((source, entryIndex) => {
      const purpose = source.purposes.has("interpreter")
        ? source.purposes.has("needed") ? "elf_interpreter_and_shared_library" : "elf_interpreter"
        : "shared_library";
      const normalizedMode = purpose === "shared_library" ? 0o444 : 0o555;
      const base = {
        entryIndex,
        guestPath: source.guestPath,
        purpose,
        normalizedMode,
        fileByteLength: source.file.byteLength,
        rawFileSha256: source.file.rawFileSha256,
      };
      const entryDigest = digestRecord((writer) => {
        writer.str("remote-claw/e1b3-private-root-runtime-file/v1");
        writer.uint(entryIndex);
        writer.str(source.guestPath);
        writer.str(purpose);
        writer.uint(normalizedMode);
        writer.uint(source.file.byteLength);
        writer.bytes(source.file.rawFileSha256);
      });
      return Object.freeze({ ...base, entryDigest, elf: source.elf, edges: source.edges });
    });
  if (runtimeFiles.length < 1 || runtimeFiles.length > 256) fail("runtime-file count out of range");
  if (runtimeFiles.reduce((sum, file) => sum + file.fileByteLength, 0) > MAX_RUNTIME_BYTES) fail("runtime aggregate exceeds cap");
  const runtimeIndex = new Map(runtimeFiles.map((file) => [file.guestPath, file.entryIndex]));
  const allRecords = [
    ...consumers.map((consumer) => ({
      kind: "root_consumer",
      index: consumer.consumerIndex,
      digest: consumer.consumerDigest,
      record: rootRecords[consumer.consumerIndex],
    })),
    ...runtimeFiles.map((file) => ({
      kind: "runtime_file",
      index: file.entryIndex,
      digest: file.entryDigest,
      record: file,
    })),
  ];
  const needs = [];
  for (const consumer of allRecords) {
    if (consumer.record === undefined) fail("missing ELF consumer record");
    for (let dependencyOrdinal = 0; dependencyOrdinal < consumer.record.edges.length; dependencyOrdinal++) {
      const edge = consumer.record.edges[dependencyOrdinal];
      const runtimeFileIndex = runtimeIndex.get(edge.guestPath);
      if (runtimeFileIndex === undefined) fail("ELF edge lacks runtime file");
      const dependency = runtimeFiles[runtimeFileIndex];
      if (edge.dependencyKind === "interpreter") {
        if (!dependency.purpose.includes("interpreter") || edge.neededName !== "") {
          fail("invalid ELF interpreter edge");
        }
      } else {
        if (dependency.purpose === "elf_interpreter" || edge.neededName.length === 0) {
          fail("invalid ELF needed edge");
        }
        const selectedName = dependency.elf.soname ?? basename(dependency.guestPath);
        if (selectedName !== edge.neededName) fail(`DT_NEEDED name mismatch: ${edge.neededName}`);
      }
      const base = {
        needIndex: needs.length,
        consumerKind: consumer.kind,
        consumerIndex: consumer.index,
        consumerDigest: consumer.digest,
        dependencyOrdinal,
        dependencyKind: edge.dependencyKind,
        neededName: edge.neededName,
        runtimeFileIndex,
      };
      const needDigest = digestRecord((writer) => {
        writer.str("remote-claw/e1b3-private-root-elf-need/v1");
        writer.uint(base.needIndex);
        writer.str(base.consumerKind);
        writer.uint(base.consumerIndex);
        writer.bytes(base.consumerDigest);
        writer.uint(base.dependencyOrdinal);
        writer.str(base.dependencyKind);
        writer.str(base.neededName);
        writer.uint(base.runtimeFileIndex);
      });
      needs.push(Object.freeze({ ...base, needDigest }));
    }
  }
  if (needs.length < 1 || needs.length > 4096) fail("ELF need count out of range");
  const runtimeFileVectorDigest = digestRecord((writer) => {
    writer.str("remote-claw/e1b3-private-root-runtime-file-vector/v1");
    writer.uint(runtimeFiles.length);
    for (const file of runtimeFiles) writer.bytes(file.entryDigest);
  });
  const elfConsumerVectorDigest = digestRecord((writer) => {
    writer.str("remote-claw/e1b3-private-root-elf-consumer-vector/v1");
    writer.uint(consumers.length);
    for (const consumer of consumers) writer.bytes(consumer.consumerDigest);
  });
  const elfNeedVectorDigest = digestRecord((writer) => {
    writer.str("remote-claw/e1b3-private-root-elf-need-vector/v1");
    writer.uint(needs.length);
    for (const need of needs) writer.bytes(need.needDigest);
  });
  return Object.freeze({ runtimeFiles, consumers, needs, runtimeFileVectorDigest, elfConsumerVectorDigest, elfNeedVectorDigest });
}

function encodePlatformManifest(architecture, gateSource, gate, policies, closure) {
  const target = ARCHITECTURES[architecture];
  const buildVector = gateArgumentVector(architecture);
  const gateBuildArgumentVectorDigest = digestRecord((writer) => {
    writer.str("remote-claw/e1b3-private-root-gate-build-argv/v1");
    writer.uint(buildVector.length);
    for (const value of buildVector) writer.str(value);
  });
  const writer = new CanonicalWriter();
  writer.str("remote-claw/e1b3-private-root-platform-manifest/v1");
  writer.uint(1);
  writer.str("linux");
  writer.str(architecture);
  writer.uint(60_000);
  writer.uint(60_000);
  writer.str("remote-claw/e1b3-private-root-gate-init/v1");
  writer.uint(gateSource.length);
  writer.bytes(sha256(gateSource));
  writer.uint(gate.length);
  writer.bytes(sha256(gate));
  writer.str(target.compilerId);
  writer.str(target.compilerVersion);
  writer.str("2.42-4ubuntu2.10");
  writer.bytes(gateBuildArgumentVectorDigest);
  writer.uint(policies.seccomp.length);
  writer.bytes(sha256(policies.seccomp));
  writer.uint(policies.landlock.length);
  writer.bytes(sha256(policies.landlock));
  writer.uint(402_653_184);
  writer.uint(4_096);
  writer.uint(67_108_864);
  writer.uint(16_384);
  writer.uint(1_048_576);
  writer.uint(16);
  writer.uint(closure.runtimeFiles.length);
  for (const file of closure.runtimeFiles) {
    writer.uint(file.entryIndex);
    writer.str(file.guestPath);
    writer.str(file.purpose);
    writer.uint(file.normalizedMode);
    writer.uint(file.fileByteLength);
    writer.bytes(file.rawFileSha256);
    writer.bytes(file.entryDigest);
  }
  writer.bytes(closure.runtimeFileVectorDigest);
  writer.uint(closure.consumers.length);
  for (const consumer of closure.consumers) {
    writer.uint(consumer.consumerIndex);
    writer.str(consumer.consumerRole);
    writer.str(consumer.linkageKind);
    writer.uint(consumer.executableByteLength);
    writer.bytes(consumer.executableRawSha256);
    writer.bytes(consumer.consumerDigest);
  }
  writer.bytes(closure.elfConsumerVectorDigest);
  writer.uint(closure.needs.length);
  for (const need of closure.needs) {
    writer.uint(need.needIndex);
    writer.str(need.consumerKind);
    writer.uint(need.consumerIndex);
    writer.bytes(need.consumerDigest);
    writer.uint(need.dependencyOrdinal);
    writer.str(need.dependencyKind);
    writer.str(need.neededName);
    writer.uint(need.runtimeFileIndex);
    writer.bytes(need.needDigest);
  }
  writer.bytes(closure.elfNeedVectorDigest);
  const bytes = writer.finish();
  if (bytes.length === 0 || bytes.length > MAX_MANIFEST_BYTES) fail("platform manifest length out of range");
  return bytes;
}

function decodePlatformManifest(value) {
  const reader = new CanonicalReader(value, MAX_MANIFEST_BYTES);
  if (reader.str() !== "remote-claw/e1b3-private-root-platform-manifest/v1" || reader.uint() !== 1) fail("wrong platform manifest header");
  const targetOperatingSystem = reader.str();
  const targetArchitecture = reader.str();
  if (targetOperatingSystem !== "linux" || !(targetArchitecture in ARCHITECTURES)) fail("wrong platform manifest target");
  const result = {
    targetOperatingSystem,
    targetArchitecture,
    runnerUid: reader.uint(),
    runnerGid: reader.uint(),
    gateAbiSchemaId: reader.str(),
    gateSourceByteLength: reader.uint(),
    gateSourceRawSha256: reader.bytes(32),
    gateExecutableByteLength: reader.uint(),
    gateExecutableRawSha256: reader.bytes(32),
    gateCompilerId: reader.str(),
    gateCompilerVersion: reader.str(),
    gateBinutilsVersion: reader.str(),
    gateBuildArgumentVectorDigest: reader.bytes(32),
    seccompPolicyByteLength: reader.uint(),
    seccompPolicyDigest: reader.bytes(32),
    targetLandlockPolicyByteLength: reader.uint(),
    targetLandlockPolicyDigest: reader.bytes(32),
    rootByteLimit: reader.uint(),
    rootInodeLimit: reader.uint(),
    workByteLimit: reader.uint(),
    workInodeLimit: reader.uint(),
    devByteLimit: reader.uint(),
    devInodeLimit: reader.uint(),
  };
  const runtimeFileCount = reader.uint();
  if (runtimeFileCount < 1 || runtimeFileCount > 256) fail("wrong runtime count");
  const runtimeFiles = [];
  for (let index = 0; index < runtimeFileCount; index++) {
    runtimeFiles.push(Object.freeze({
      entryIndex: reader.uint(),
      guestPath: reader.str(),
      purpose: reader.str(),
      normalizedMode: reader.uint(),
      fileByteLength: reader.uint(),
      rawFileSha256: reader.bytes(32),
      entryDigest: reader.bytes(32),
    }));
  }
  const runtimeFileVectorDigest = reader.bytes(32);
  const elfConsumerCount = reader.uint();
  const consumers = [];
  for (let index = 0; index < elfConsumerCount; index++) {
    consumers.push(Object.freeze({
      consumerIndex: reader.uint(),
      consumerRole: reader.str(),
      linkageKind: reader.str(),
      executableByteLength: reader.uint(),
      executableRawSha256: reader.bytes(32),
      consumerDigest: reader.bytes(32),
    }));
  }
  const elfConsumerVectorDigest = reader.bytes(32);
  const elfNeedCount = reader.uint();
  const needs = [];
  for (let index = 0; index < elfNeedCount; index++) {
    needs.push(Object.freeze({
      needIndex: reader.uint(),
      consumerKind: reader.str(),
      consumerIndex: reader.uint(),
      consumerDigest: reader.bytes(32),
      dependencyOrdinal: reader.uint(),
      dependencyKind: reader.str(),
      neededName: reader.str(),
      runtimeFileIndex: reader.uint(),
      needDigest: reader.bytes(32),
    }));
  }
  const elfNeedVectorDigest = reader.bytes(32);
  reader.finish();
  return Object.freeze({ ...result, runtimeFiles, runtimeFileVectorDigest, consumers, elfConsumerVectorDigest, needs, elfNeedVectorDigest });
}

function currentConsumerInputs(architecture) {
  if (architecture === "arm64") {
    const opencode = "/home/ubuntu/.local/share/pnpm/global/5/.pnpm/opencode-linux-arm64@1.17.5/node_modules/opencode-linux-arm64/bin/opencode";
    const esbuild = "/home/ubuntu/remote-claw-frontdoor/node_modules/.pnpm/@esbuild+linux-arm64@0.28.0/node_modules/@esbuild/linux-arm64/bin/esbuild";
    return [
      { role: "node_release_runtime", path: process.execPath },
      { role: "opencode_release_native", path: opencode },
      { role: "esbuild_release_native", path: esbuild },
    ];
  }
  const esbuild = join(REPOSITORY_ROOT, "node_modules/.pnpm/@esbuild+linux-x64@0.28.0/node_modules/@esbuild/linux-x64/bin/esbuild");
  return [
    { role: "node_ci_runtime", path: process.execPath },
    { role: "esbuild_ci_native", path: esbuild },
  ];
}

function compareOrWrite(path, bytes, write) {
  if (write) {
    const temporary = `${path}.new`;
    try {
      writeFileSync(temporary, bytes, { mode: path.includes("gate-init-linux-") ? 0o755 : 0o644, flag: "wx" });
      renameSync(temporary, path);
    } catch (error) {
      try {
        unlinkSync(temporary);
      } catch (cleanupError) {
        if (cleanupError?.code !== "ENOENT") throw cleanupError;
      }
      throw error;
    }
    return;
  }
  const retained = readFileSync(path);
  if (!retained.equals(bytes)) fail(`retained bytes differ: ${relative(REPOSITORY_ROOT, path)}`);
}

function cArray(name, bytes) {
  const rows = [];
  for (let offset = 0; offset < bytes.length; offset += 12) {
    rows.push(`  ${[...bytes.subarray(offset, offset + 12)].map((byte) => `0x${byte.toString(16).padStart(2, "0")}`).join(", ")},`);
  }
  return `static const unsigned char ${name}[] = {\n${rows.join("\n")}\n};\n`;
}

function main() {
  const mode = process.argv[2] ?? "--check";
  if (!["--check", "--write-current-platform", "--print-c-policy-arrays"].includes(mode) || process.argv.length !== (process.argv[2] === undefined ? 2 : 3)) {
    fail("usage: private-root-assets.mjs [--check|--write-current-platform|--print-c-policy-arrays]");
  }
  const seccompArm64 = makeSeccompPolicy("arm64");
  const seccompX64 = makeSeccompPolicy("x64");
  const landlock = makeLandlockPolicy();
  if (mode === "--print-c-policy-arrays") {
    process.stdout.write(cArray("POLICY_SECCOMP_ARM64", seccompArm64.bytes));
    process.stdout.write(cArray("POLICY_SECCOMP_X64", seccompX64.bytes));
    process.stdout.write(cArray("POLICY_LANDLOCK", landlock.bytes));
    return;
  }
  const gateSource = readFileSync(GATE_SOURCE);
  if (gateSource.length === 0 || gateSource.length > MAX_GATE_BYTES || gateSource.includes(0x00) || gateSource.includes(0x0d)) fail("invalid gate source bytes");
  const sourceText = FATAL_UTF8.decode(gateSource);
  if (!Buffer.from(UTF8.encode(sourceText)).equals(gateSource)) fail("gate source is not canonical UTF-8");
  const scratch = mkdtempSync("/tmp/remote-claw-e1b3-assets-");
  const gates = {};
  try {
    for (const architecture of Object.keys(ARCHITECTURES)) {
      const firstPath = join(scratch, `${architecture}.first`);
      const secondPath = join(scratch, `${architecture}.second`);
      const first = compileGate(architecture, firstPath);
      const second = compileGate(architecture, secondPath);
      if (!first.equals(second)) fail(`nondeterministic gate build for ${architecture}`);
      const policies = { seccomp: architecture === "arm64" ? seccompArm64.bytes : seccompX64.bytes, landlock: landlock.bytes };
      validateStaticGate(first, architecture, policies);
      gates[architecture] = first;
      compareOrWrite(join(HERE, ARCHITECTURES[architecture].gateFile), first, mode === "--write-current-platform");
    }
    const architecture = process.arch;
    if (!(architecture in ARCHITECTURES)) fail("current host is not arm64/x64");
    if (process.platform !== "linux" || process.version !== "v22.23.2") fail("wrong platform or Node version");
    const closure = collectElfClosure(architecture, currentConsumerInputs(architecture));
    const policies = { seccomp: architecture === "arm64" ? seccompArm64.bytes : seccompX64.bytes, landlock: landlock.bytes };
    const manifest = encodePlatformManifest(architecture, gateSource, gates[architecture], policies, closure);
    const decoded = decodePlatformManifest(manifest);
    if (decoded.targetArchitecture !== architecture) fail("platform manifest round trip failed");
    compareOrWrite(join(HERE, ARCHITECTURES[architecture].manifestFile), manifest, mode === "--write-current-platform");
    if (mode === "--check") {
      for (const other of Object.keys(ARCHITECTURES)) {
        const retained = readFileSync(join(HERE, ARCHITECTURES[other].manifestFile));
        const decodedOther = decodePlatformManifest(retained);
        if (decodedOther.targetArchitecture !== other) fail(`wrong retained ${other} manifest`);
        if (decodedOther.gateExecutableByteLength !== gates[other].length || !decodedOther.gateExecutableRawSha256.equals(sha256(gates[other]))) fail(`retained ${other} manifest gate mismatch`);
      }
    }
  } finally {
    if (!scratch.startsWith("/tmp/remote-claw-e1b3-assets-") || scratch.length <= 32) {
      fail("refusing unsafe maintainer scratch cleanup");
    }
    rmSync(scratch, { force: true, recursive: true });
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main();
}

export {
  CanonicalReader,
  CanonicalWriter,
  decodePlatformManifest,
  collectElfClosure,
  makeLandlockPolicy,
  makeSeccompPolicy,
  parseElf,
  validateStaticGate,
};
