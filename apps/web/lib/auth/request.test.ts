import { describe, expect, it } from "vitest";
import { clientIp, isSameOriginRequest } from "./request";

const env = { APP_URL: "https://needcode.in" };
const post = (headers: Record<string, string>, url = "https://needcode.in/api/auth/sign-out") =>
  new Request(url, { method: "POST", headers });

describe("isSameOriginRequest", () => {
  it("accepts our own origin", () => {
    expect(isSameOriginRequest(post({ origin: "https://needcode.in" }), env)).toBe(true);
    expect(
      isSameOriginRequest(
        post({ origin: "http://localhost:3000" }, "http://localhost:3000/api/auth/sign-out"),
        {},
      ),
    ).toBe(true);
  });

  it("refuses other origins, including subdomains", () => {
    expect(isSameOriginRequest(post({ origin: "https://evil.example" }), env)).toBe(false);
    expect(isSameOriginRequest(post({ origin: "https://admin.needcode.in" }), env)).toBe(false);
    expect(isSameOriginRequest(post({ origin: "null" }), env)).toBe(false);
  });

  it("falls back to Sec-Fetch-Site without an Origin header", () => {
    expect(isSameOriginRequest(post({ "sec-fetch-site": "same-origin" }), env)).toBe(true);
    expect(isSameOriginRequest(post({ "sec-fetch-site": "cross-site" }), env)).toBe(false);
    expect(isSameOriginRequest(post({}), env)).toBe(false);
  });
});

describe("clientIp", () => {
  it("prefers Netlify's header, then the first forwarded address", () => {
    expect(
      clientIp(
        new Headers({ "x-nf-client-connection-ip": "1.1.1.1", "x-forwarded-for": "2.2.2.2" }),
      ),
    ).toBe("1.1.1.1");
    expect(clientIp(new Headers({ "x-forwarded-for": "3.3.3.3, 4.4.4.4" }))).toBe("3.3.3.3");
    expect(clientIp(new Headers())).toBeNull();
  });
});
