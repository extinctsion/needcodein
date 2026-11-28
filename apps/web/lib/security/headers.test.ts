import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, r2UploadOrigin, securityHeaders } from "./headers";

const prod = {
  NODE_ENV: "production",
  R2_PUBLIC_URL: "https://media.needcode.in/",
  R2_ACCOUNT_ID: "abc123",
};

function directives(policy: string): Record<string, string> {
  return Object.fromEntries(
    policy.split("; ").map((part) => {
      const [name, ...values] = part.split(" ");
      return [name, values.join(" ")];
    }),
  );
}

describe("contentSecurityPolicy", () => {
  it("allows only our origin, R2 and Google", () => {
    const csp = directives(contentSecurityPolicy(prod));
    expect(csp["default-src"]).toBe("'self'");
    expect(csp["script-src"]).toBe("'self' 'unsafe-inline'");
    expect(csp["img-src"]).toBe(
      "'self' data: blob: https://media.needcode.in https://lh3.googleusercontent.com",
    );
    expect(csp["connect-src"]).toBe("'self' https://abc123.r2.cloudflarestorage.com");
    expect(csp["form-action"]).toBe("'self' https://accounts.google.com");
    expect(csp["frame-ancestors"]).toBe("'none'");
    expect(csp["object-src"]).toBe("'none'");
    expect(csp["base-uri"]).toBe("'self'");
    expect("upgrade-insecure-requests" in csp).toBe(true);
  });

  it("never allows eval or websockets outside development", () => {
    const csp = contentSecurityPolicy(prod);
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toContain("ws:");
  });

  it("relaxes only what next dev needs", () => {
    const csp = directives(contentSecurityPolicy({ NODE_ENV: "development" }));
    expect(csp["script-src"]).toBe("'self' 'unsafe-inline' 'unsafe-eval'");
    expect(csp["connect-src"]).toBe("'self' ws:");
    expect("upgrade-insecure-requests" in csp).toBe(false);
  });

  it("leaves out R2 when it isn't configured or the values are malformed", () => {
    const csp = directives(
      contentSecurityPolicy({ NODE_ENV: "production", R2_PUBLIC_URL: "not a url" }),
    );
    expect(csp["img-src"]).toBe("'self' data: blob: https://lh3.googleusercontent.com");
    expect(csp["connect-src"]).toBe("'self'");
    expect(r2UploadOrigin({ R2_ACCOUNT_ID: "evil.com/x" })).toBeUndefined();
  });

  it("uses R2_ENDPOINT for uploads when set", () => {
    expect(r2UploadOrigin({ R2_ACCOUNT_ID: "abc", R2_ENDPOINT: "http://localhost:9000/" })).toBe(
      "http://localhost:9000",
    );
  });
});

describe("securityHeaders", () => {
  const names = (env: Record<string, string>) => securityHeaders(env).map((h) => h.key);

  it("sends the full set in production", () => {
    expect(names(prod)).toEqual([
      "Content-Security-Policy",
      "X-Content-Type-Options",
      "X-Frame-Options",
      "Referrer-Policy",
      "Permissions-Policy",
      "Cross-Origin-Opener-Policy",
      "X-DNS-Prefetch-Control",
      "Strict-Transport-Security",
    ]);
  });

  it("skips HSTS in development", () => {
    expect(names({ NODE_ENV: "development" })).not.toContain("Strict-Transport-Security");
  });
});
