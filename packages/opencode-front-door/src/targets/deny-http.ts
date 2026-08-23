import { makeDenyTarget } from "./core.ts";

const implementation = makeDenyTarget("target.deny_http.v1");

export { implementation as "target.deny_http.v1" };
