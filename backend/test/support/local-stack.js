import { execFile, spawn } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { connect, createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);
const backend = fileURLToPath(new URL("../../", import.meta.url));
const host = "127.0.0.1";

async function availablePorts(count) {
  const reservations = [];
  try {
    for (let i = 0; i < count; i++) {
      const server = createServer();
      await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, host, resolve);
      });
      reservations.push(server);
    }
    return reservations.map((server) => server.address().port);
  } finally {
    await Promise.all(reservations.map((server) => new Promise((resolve) => server.close(resolve))));
  }
}

function acceptsConnections(port) {
  return new Promise((resolve) => {
    const socket = connect({ host, port });
    const finish = (ready) => {
      socket.destroy();
      resolve(ready);
    };
    socket.setTimeout(250);
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
    socket.once("timeout", () => finish(false));
  });
}

export async function startTestStack(seed) {
  const [mongoPort, redisPort, apiPort] = await availablePorts(3);
  const temp = await mkdtemp(join(tmpdir(), "campus-transit-test-"));
  const mongoUri = `mongodb://${host}:${mongoPort}/shuttle_demo_integration?replicaSet=shuttle-local`;
  const apiUrl = `http://${host}:${apiPort}/api`;
  const env = {
    ...process.env,
    HOST: host,
    PORT: String(apiPort),
    MONGODB_URI: mongoUri,
    REDIS_URL: `redis://${host}:${redisPort}`,
    JWT_SECRET: "local-integration-test-key",
  };
  const services = [];

  async function start(name, command, args, port) {
    const child = spawn(command, args, { cwd: backend, env, stdio: ["ignore", "pipe", "pipe"] });
    const service = { child, output: "" };
    child.stdout.on("data", (chunk) => { service.output = (service.output + chunk).slice(-4000); });
    child.stderr.on("data", (chunk) => { service.output = (service.output + chunk).slice(-4000); });
    child.on("error", (error) => { service.error = error; });
    service.closed = new Promise((resolve) => child.once("close", resolve));
    services.push(service);

    for (let attempt = 0; attempt < 100; attempt++) {
      if (service.error || child.exitCode !== null || child.signalCode !== null) break;
      if (await acceptsConnections(port)) return;
      await delay(100);
    }
    throw new Error(`${name} did not start: ${service.error?.message ?? service.output}`);
  }

  async function stop() {
    for (const { child, closed } of [...services].reverse()) {
      child.kill("SIGTERM");
      const deadline = setTimeout(() => child.kill("SIGKILL"), 5000);
      try {
        await closed;
      } finally {
        clearTimeout(deadline);
      }
    }
    await rm(temp, { recursive: true, force: true });
  }

  try {
    const data = join(temp, "mongo");
    await mkdir(data);
    await start("MongoDB", process.env.TEST_MONGOD_BIN || resolve(backend, "../.local-demo/mongodb/bin/mongod"),
      ["--bind_ip", host, "--port", String(mongoPort), "--replSet", "shuttle-local", "--dbpath", data], mongoPort);
    await exec(process.execPath, ["scripts/initLocalReplicaSet.js", String(mongoPort)], { cwd: backend, env, timeout: 25000 });
    await seed(mongoUri);
    await start("Redis", process.env.TEST_REDIS_BIN || "redis-server",
      ["--bind", host, "--port", String(redisPort), "--dir", temp, "--save", "", "--appendonly", "no"], redisPort);
    await start("Express", process.execPath, ["server.js"], apiPort);
    return { apiUrl, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}
