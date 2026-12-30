import { Agent, request as httpRequest } from "node:http";
import { startTestStack } from "../backend/test/support/local-stack.js";
import { mongoose, seed } from "./seed.mjs";
import { correctness } from "./correctness.mjs";
import { speed } from "./speed.mjs";
import { cache } from "./cache.mjs";

const mode = process.argv[2] ?? "all";
if (!["all", "A", "B", "C"].includes(mode)) throw new Error("Use all, A, B, or C");
const emit = (row) => console.log(JSON.stringify(row));
const agent = new Agent({ keepAlive: true, maxSockets: 500, maxFreeSockets: 500 });
let f;
let stack;

function request(method, path, user, data) {
  const started = performance.now();
  return new Promise((resolve) => {
    const body = data === undefined ? undefined : JSON.stringify(data);
    const headers = {
      ...(body && { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) }),
      ...(user?.token && { Authorization: `Bearer ${user.token}` }),
    };
    const req = httpRequest(new URL(`${stack.apiUrl}${path}`), { method, headers, agent }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (part) => { text += part; });
      res.on("error", (error) => resolve({ error: error.code ?? "response error" }));
      res.on("end", () => {
        let json;
        try { json = JSON.parse(text); } catch { /* Keep the HTTP status for non-JSON failures. */ }
        resolve({ status: res.statusCode, json, ms: performance.now() - started });
      });
    });
    req.setTimeout(90000, () => req.destroy(Object.assign(new Error("Request timeout"), { code: "BENCH_TIMEOUT" })));
    req.on("error", (error) => resolve({ error: error.code ?? "request error", timeout: error.code === "BENCH_TIMEOUT" }));
    req.end(body);
  });
}

try {
  stack = await startTestStack(async (uri) => { f = await seed(uri); });
  if (new URL(stack.apiUrl).hostname !== "127.0.0.1") throw new Error("Expected a loopback API");
  const body = (i) => ({ sourceStopId: f.source, destinationStopId: f.destination, routeId: f.routes[i]._id });
  emit({ stage: "setup", timestamp: new Date().toISOString(), mode,
    students: f.students.length, adminAccounts: 1, stops: f.stops.length,
    shuttles: f.shuttles.length, routes: f.routes.length, mongo: "loopback disposable single-member replica set",
    redis: "loopback disposable", bookingFare: 10 });
  const accounts = [...f.students, f.admin];
  for (let i = 0; i < accounts.length; i += 10) {
    await Promise.all(accounts.slice(i, i + 10).map(async (user) => {
      const result = await request("POST", "/auth/login", null, { email: user.email, password: f.password });
      if (result.status !== 200 || !result.json?.token) throw new Error(`Preflight login failed (HTTP ${result.status})`);
      user.token = result.json.token;
    }));
  }
  emit({ stage: "preflight", tokens: accounts.length, timestamp: new Date().toISOString() });
  if (mode === "all" || mode === "A") await correctness(f, request, body, emit);
  if (mode === "all" || mode === "B") await speed(f, stack.apiUrl, body, emit);
  if (mode === "all" || mode === "C") await cache(f, request, emit);
  emit({ stage: "complete", timestamp: new Date().toISOString() });
} finally {
  agent.destroy();
  try { await mongoose.disconnect(); } finally { await stack?.stop(); }
}
