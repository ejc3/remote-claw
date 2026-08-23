import { describe, expect, it } from "vitest";
import {
  encodeCanonicalJsonString,
  parseEmptyBody,
  parsePromptBody,
  RequestBodyError,
} from "../src/request-body.ts";

const messageID = `msg_${Buffer.alloc(16, 7).toString("base64url")}`;

function prompt(text: string): Uint8Array<ArrayBuffer> {
  const body = `{"messageID":"${messageID}","parts":[{"type":"text","text":${Buffer.from(
    encodeCanonicalJsonString(text),
  ).toString("utf8")}}]}`;
  return Buffer.from(body, "utf8");
}

describe("canonical prompt body", () => {
  it("accepts the one exact compact shape and snapshots it", () => {
    const bytes = prompt('quote" slash/ backslash\\ controls\u0000\u001f DEL\u007f    🙂');
    const parsed = parsePromptBody(String(bytes.length), bytes);
    expect(parsed.messageID).toBe(messageID);
    expect(parsed.text).toBe('quote" slash/ backslash\\ controls\u0000\u001f DEL\u007f    🙂');
    expect([...parsed.canonicalBytes]).toEqual([...bytes]);
    bytes.fill(0);
    expect(parsed.canonicalBytes[0]).toBe(123);
  });

  it("uses only the frozen scalar escapes", () => {
    expect(Buffer.from(encodeCanonicalJsonString('"\\\n/\u007f  ')).toString("utf8")).toBe(
      '"\\"\\\\\\u000a/\u007f  "',
    );
    expect(() => encodeCanonicalJsonString("\ud800")).toThrow(/surrogate/u);
  });

  it("rejects alternate JSON spellings, structure, IDs, and length aliases", () => {
    const valid = Buffer.from(prompt("hello")).toString("utf8");
    const malformed = [
      ` ${valid}`,
      `${valid}\n`,
      valid.replace('{"messageID":', '{ "messageID":'),
      valid.replace('"messageID"', '"parts2"'),
      valid.replace('"parts":[', '"extra":0,"parts":['),
      valid.replace('"type":"text","text"', '"text":"hello","type"'),
      valid.replace('"parts":[{', '"parts":[],'),
      valid.replace(messageID, "msg_not-base64url________"),
      valid.replace('"hello"', '"he\\u006clo"'),
    ];
    for (const candidate of malformed) {
      const bytes = Buffer.from(candidate, "utf8");
      expect(() => parsePromptBody(String(bytes.length), bytes), candidate).toThrow();
    }
    const bytes = prompt("hello");
    expect(() => parsePromptBody(`0${bytes.length}`, bytes)).toThrow(/Content-Length/u);
    expect(() => parsePromptBody(String(bytes.length + 1), bytes)).toThrow(/differs/u);
    expect(() => parsePromptBody(null, bytes)).toThrow(/Content-Length/u);
  });

  it("distinguishes the body overflow status and text ceiling", () => {
    try {
      parsePromptBody("1048577", new Uint8Array(0));
      throw new Error("expected rejection");
    } catch (error) {
      expect(error).toBeInstanceOf(RequestBodyError);
      expect((error as RequestBodyError).status).toBe(413);
    }
    const overText = prompt("a".repeat(1_000_001));
    expect(overText.length).toBeLessThan(1_048_577);
    expect(() => parsePromptBody(String(overText.length), overText)).toThrow(/text exceeds/u);
  });

  it("requires GET and stream bodies to be completely absent", () => {
    expect(parseEmptyBody(null, new Uint8Array(0))).toBeNull();
    expect(() => parseEmptyBody("0", new Uint8Array(0))).toThrow();
    expect(() => parseEmptyBody(null, Uint8Array.of(0))).toThrow();
  });
});
