import { describe, expect, it } from "vitest";
import { isDevLoginEnabled } from "./dev-login";

describe("isDevLoginEnabled", () => {
  it.each([
    [{ NODE_ENV: "development", DEV_LOGIN_ENABLED: "true" }, true],
    [{ NODE_ENV: "development", DEV_LOGIN_ENABLED: "false" }, false],
    [{ NODE_ENV: "development", DEV_LOGIN_ENABLED: "1" }, false],
    [{ NODE_ENV: "development" }, false],
    // Every deployed build, previews included, runs with NODE_ENV=production.
    [{ NODE_ENV: "production", DEV_LOGIN_ENABLED: "true" }, false],
    [{ NODE_ENV: "test", DEV_LOGIN_ENABLED: "true" }, false],
    [{ DEV_LOGIN_ENABLED: "true" }, false],
  ])("%o → %s", (env, expected) => {
    expect(isDevLoginEnabled(env)).toBe(expected);
  });
});
