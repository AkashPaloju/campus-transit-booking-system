import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
import { reset } from "./seed.mjs";

export function percentile(sorted, fraction) {
  return sorted.length ? sorted[Math.ceil(sorted.length * fraction) - 1] : null;
}

export function quantiles(samples) {
  samples.sort((a, b) => a - b);
  return { p50: percentile(samples, .50), p95: percentile(samples, .95), p99: percentile(samples, .99) };
}

function cannon() {
  const path = process.env.AUTOCANNON_PATH;
  if (!path) throw new Error("Set AUTOCANNON_PATH to the autocannon package directory");
  const require = createRequire(import.meta.url);
  return { run: require(path), version: require(`${path}/package.json`).version };
}

function sample(run, apiUrl, users, connections, payload, duration) {
  let index = 0;
  const accepted = [];
  return new Promise((resolve, reject) => {
    const instance = run({
      url: apiUrl, connections, pipelining: 1, duration, timeout: 10,
      setupClient(client) {
        const lane = index++;
        const body = JSON.stringify(payload(lane + 1));
        client.setRequests([{
          method: "POST", path: "/api/booking", body,
          headers: { authorization: `Bearer ${users[lane].token}`, "content-type": "application/json" },
        }]);
      },
    }, (error, result) => {
      if (error) return reject(error);
      const statuses = Object.fromEntries(Object.entries(result.statusCodeStats).map(([code, stat]) => [code, stat.count]));
      const completed = Object.values(statuses).reduce((a, b) => a + b, 0);
      const failures = completed - accepted.length + result.errors;
      resolve({
        duration: result.duration, completed, successful: accepted.length, statuses,
        reqSec: completed / result.duration, successSec: accepted.length / result.duration,
        errors: failures, transportErrors: result.errors - result.timeouts, timeouts: result.timeouts,
        errorRate: (completed + result.errors) ? failures / (completed + result.errors) : null,
        ...quantiles(accepted),
      });
    });
    instance.on("response", (_client, statusCode, _bytes, elapsed) => {
      if (statusCode === 201) accepted.push(elapsed);
    });
  });
}

export async function speed(f, apiUrl, payload, emit) {
  const { run, version } = cannon();
  emit({ stage: "tool", tool: "autocannon", version });
  for (const connections of [10, 50, 100, 200]) {
    for (let trial = 1; trial <= 3; trial++) {
      await reset(f);
      const warm = await sample(run, apiUrl, f.students, connections, payload, 10);
      await delay(1000);
      const data = await sample(run, apiUrl, f.students, connections, payload, 60);
      emit({ stage: "B", connections, trial, warmupCompleted: warm.completed, warmupErrors: warm.errors, ...data });
      await delay(2000);
    }
  }
}
