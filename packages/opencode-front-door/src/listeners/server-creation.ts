import { makeListener } from "./core.ts";

const implementation = makeListener("server_creation");

export { implementation as "listener.server_creation.v1" };
