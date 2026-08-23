import { makeListener } from "./core.ts";

const implementation = makeListener("observer");

export { implementation as "listener.observer.v1" };
