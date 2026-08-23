import { makeAuthorization } from "./core.ts";

const implementation = makeAuthorization("server_creation", [
  "target.deny_http.v1",
  "target.deny_upgrade.v1",
]);

export { implementation as "authorization.server_creation.v1" };
