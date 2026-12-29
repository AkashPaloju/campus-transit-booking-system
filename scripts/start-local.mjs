import { spawn } from "node:child_process";
import { access, mkdir, readFile } from "node:fs/promises";
import { connect } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));

const host = "127.0.0.1";
const mongoPort = 37017;
const redisPort = 6380;
const frontendPort = 5173;
const children = [];
let stopping = false;
let fail;
const interrupted = new Promise((_, reject) => { fail = reject; });

for (const [signal, code] of [["SIGINT", 130], ["SIGTERM", 143]]) {
  process.once(signal, () => {
    process.exitCode = code;
    fail(new Error("Stopping local services."));
  });
}

function start(name, command, args, cwd = ".") {
  const child = spawn(command, args, { cwd, stdio: "inherit" });
  const finished = new Promise((resolve) => {
    child.once("error", (error) => fail(new Error(`${name}: ${error.message}`)));
    child.once("close", (code, signal) => resolve({ code, signal }));
  });
  children.push({ child, finished });
  return finished;
}

function service(name, command, args, cwd) {
  void start(name, command, args, cwd).then(({ code, signal }) => {
    if (!stopping) fail(new Error(`${name} stopped (${signal ?? `exit ${code}`}).`));
  });
}

function portOpen(port) {
  return new Promise((resolve) => {
    const socket = connect({ host, port });
    const done = (open) => {
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(500);
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
    socket.once("timeout", () => done(false));
  });
}

async function waitForPort(name, port) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await portOpen(port)) return;
    await delay(150, undefined, { ref: false });
  }
  throw new Error(`Timed out waiting for ${name} on port ${port}.`);
}

async function launch() {
  const env = { ...parseEnv(await readFile("backend/.env", "utf8")), ...process.env };
  const backendPort = Number(env.PORT || "5000");
  if (!/^mongodb:\/\/127\.0\.0\.1:37017\/shuttle_demo_[a-z0-9_]+\?replicaSet=shuttle-local$/.test(env.MONGODB_URI ?? "")) {
    throw new Error("Set MONGODB_URI to the repository's local shuttle-local replica set in backend/.env.");
  }
  if (env.HOST !== host || !env.JWT_SECRET || !Number.isInteger(backendPort) || backendPort < 1 || backendPort > 65535) {
    throw new Error("Set HOST=127.0.0.1, a valid PORT, and JWT_SECRET in backend/.env.");
  }
  const useRedis = Boolean(env.REDIS_URL);
  if (useRedis && env.REDIS_URL !== `redis://${host}:${redisPort}`) {
    throw new Error(`Set REDIS_URL=redis://${host}:${redisPort} or leave it empty in backend/.env.`);
  }

  await Promise.all([
    access(".local-demo/mongodb/bin/mongod"),
    access("backend/node_modules/mongoose"),
    access("frontend/node_modules/vite/bin/vite.js"),
    access("frontend/.env"),
  ]);

  const ports = [mongoPort, backendPort, frontendPort, ...(useRedis ? [redisPort] : [])];
  if (new Set(ports).size !== ports.length) throw new Error("Local services need distinct ports.");
  for (const port of ports) {
    if (await portOpen(port)) {
      throw new Error(`Port ${port} is already in use. Stop the manually started local stack before using this launcher.`);
    }
  }

  await mkdir(".local-demo/data", { recursive: true });
  if (stopping) return;
  service("MongoDB", ".local-demo/mongodb/bin/mongod", [
    "--bind_ip", host, "--port", String(mongoPort), "--replSet", "shuttle-local",
    "--dbpath", ".local-demo/data", "--logpath", ".local-demo/mongod.log", "--logappend",
  ]);
  await waitForPort("MongoDB", mongoPort);
  if (stopping) return;
  const init = await start("MongoDB setup", process.execPath, ["scripts/initLocalReplicaSet.js"], "backend");
  if (init.code !== 0) throw new Error("MongoDB replica set initialization failed.");

  if (useRedis) {
    await mkdir(".local-demo/redis", { recursive: true });
    if (stopping) return;
    service("Redis", "redis-server", [
      "--bind", host, "--port", String(redisPort), "--dir", ".local-demo/redis", "--save", "", "--appendonly", "no",
    ]);
    await waitForPort("Redis", redisPort);
  }

  if (stopping) return;
  service("Express", process.execPath, ["server.js"], "backend");
  service("React", process.execPath, ["node_modules/vite/bin/vite.js", "--host", host, "--port", String(frontendPort), "--strictPort"], "frontend");
  await Promise.all([waitForPort("Express", backendPort), waitForPort("React", frontendPort)]);
  if (stopping) return;
  console.log(`\nCampus Transit Booking System is ready at http://${host}:${frontendPort}/. Press Ctrl+C to stop.\n`);
  await interrupted;
}

try {
  await Promise.race([launch(), interrupted]);
} catch (error) {
  console.error(error.message);
  process.exitCode ||= 1;
} finally {
  stopping = true;
  for (const { child } of children) {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGTERM");
  }
  await Promise.all(children.map(({ finished }) => finished));
}
