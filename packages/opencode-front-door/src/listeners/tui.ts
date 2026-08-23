import { makeListener } from "./core.ts";

const implementation = makeListener("tui");

export { implementation as "listener.tui.v1" };
