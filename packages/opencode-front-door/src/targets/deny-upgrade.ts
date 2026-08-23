import { makeDenyTarget } from "./core.ts";

const implementation = makeDenyTarget("target.deny_upgrade.v1");

export { implementation as "target.deny_upgrade.v1" };
