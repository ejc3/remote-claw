import { makeAuthorization } from "./core.ts";

const implementation = makeAuthorization("observer", [
  "target.session_status.v1",
  "target.session_messages.v1",
  "target.session_get.v1",
  "target.session_list.v1",
  "target.legacy_event.v1",
  "target.deny_http.v1",
  "target.deny_upgrade.v1",
]);

export { implementation as "authorization.observer.v1" };
