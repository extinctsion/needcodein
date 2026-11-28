import { describe, expect, it } from "vitest";
import { rejectCrossSiteRequest } from "./csrf";

const request = (method: string, path: string, headers: Record<string, string> = {}) =>
  new Request(`http://localhost:3000${path}`, { method, headers });

describe("rejectCrossSiteRequest", () => {
  it("lets safe methods through from anywhere", () => {
    for (const method of ["GET", "HEAD", "OPTIONS"]) {
      expect(
        rejectCrossSiteRequest(request(method, "/api/x", { origin: "https://evil.example" })),
      ).toBeNull();
    }
  });

  it("refuses state-changing requests from other sites", async () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const response = rejectCrossSiteRequest(
        request(method, "/api/auth/sign-out", { origin: "https://evil.example" }),
      );
      expect(response?.status).toBe(403);
    }
    // No Origin and no Sec-Fetch-Site: refused too.
    const response = rejectCrossSiteRequest(request("POST", "/api/auth/sign-out"));
    expect(response?.status).toBe(403);
    expect(await response?.json()).toEqual({
      error: "cross_site",
      message: "Cross-site request refused.",
    });
  });

  it("accepts same-origin requests", () => {
    expect(
      rejectCrossSiteRequest(
        request("POST", "/api/auth/sign-out", { origin: "http://localhost:3000" }),
      ),
    ).toBeNull();
    expect(
      rejectCrossSiteRequest(
        request("POST", "/api/auth/sign-out", { "sec-fetch-site": "same-origin" }),
      ),
    ).toBeNull();
  });

  it("skips server-to-server routes, but only exactly those", () => {
    expect(rejectCrossSiteRequest(request("POST", "/api/revalidate"))).toBeNull();
    expect(rejectCrossSiteRequest(request("POST", "/api/revalidated"))?.status).toBe(403);
  });
});
