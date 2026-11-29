import { Router } from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_FRONTEND_ORIGIN, Server } from "../src/server.js";

const newApp = () => new Server({ port: 0, routes: Router() }).server;

describe("Server", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("answers unknown routes with a JSON 404", async () => {
    const res = await request(newApp()).get("/api/v1/does-not-exist");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Route not found" });
  });

  it("sends the security headers of helmet", async () => {
    const res = await request(newApp()).get("/api/v1/does-not-exist");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBe("SAMEORIGIN");
    expect(res.headers["strict-transport-security"]).toBeDefined();
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });

  it("only allows the frontend origin (CORS)", async () => {
    const res = await request(newApp()).get("/api/v1/does-not-exist").set("Origin", "https://evil.example");
    expect(res.headers["access-control-allow-origin"]).toBe(DEFAULT_FRONTEND_ORIGIN);
  });

  it("reads the allowed origin from FRONTEND_ORIGIN", async () => {
    vi.stubEnv("FRONTEND_ORIGIN", "https://carweb.example");
    const res = await request(newApp()).get("/api/v1/does-not-exist");
    expect(res.headers["access-control-allow-origin"]).toBe("https://carweb.example");
  });
});
