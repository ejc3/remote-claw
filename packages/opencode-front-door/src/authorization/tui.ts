import { makeAuthorization } from "./core.ts";

const implementation = makeAuthorization("tui", ["target.deny_http.v1", "target.deny_upgrade.v1"]);

export { implementation as "authorization.tui.v1" };
