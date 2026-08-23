import { runFrontDoor } from "./bootstrap.ts";

void runFrontDoor().catch(() => {
  process.exitCode = 1;
});
