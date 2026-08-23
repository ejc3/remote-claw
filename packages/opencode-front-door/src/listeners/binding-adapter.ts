import { makeListener } from "./core.ts";

const implementation = makeListener("binding_adapter");

export { implementation as "listener.binding_adapter.v1" };
