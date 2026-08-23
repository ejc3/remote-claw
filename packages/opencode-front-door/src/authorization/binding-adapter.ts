import { makeAuthorization } from "./core.ts";

const implementation = makeAuthorization("binding_adapter", [
  "target.prompt_async.v1",
  "target.deny_http.v1",
  "target.deny_upgrade.v1",
]);

export { implementation as "authorization.binding_adapter.v1" };
