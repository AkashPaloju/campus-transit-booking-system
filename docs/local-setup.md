# Local setup

Run these commands from the repository root. Use Node 22 and the npm version that comes with it. Demo tooling, data and npm cache live under the ignored `.local-demo/` directory. The servers bind to loopback only.

## One-time setup on Apple Silicon

```sh
mkdir -p .local-demo/mongodb .local-demo/data
(cd backend && npm ci --cache ../.local-demo/npm-cache --no-audit --no-fund)
(cd frontend && npm ci --cache ../.local-demo/npm-cache --no-audit --no-fund)
```

If `.local-demo/mongodb/bin/mongod` is missing, download the macOS ARM64 Community Server tarball and extract it in this repository. [MongoDB Community downloads](https://www.mongodb.com/try/download/community-edition/releases)

```sh
curl --fail --location --output .local-demo/mongodb/community.tgz \
  https://fastdl.mongodb.org/osx/mongodb-macos-arm64-9.0.8.tgz
tar -xzf .local-demo/mongodb/community.tgz -C .local-demo/mongodb --strip-components 1
```

## Run the local servers

Once dependencies, MongoDB, and both `.env` files are set up, start the stack in one terminal.

```sh
node scripts/start-local.mjs
```

The launcher starts MongoDB, waits for the replica set, starts Redis if its local URL is configured in `backend/.env`, and starts Express and React. It uses the same database on each run. Press Ctrl+C to stop the services it started. If you started the servers manually, stop those processes before switching to the launcher.

For one-time environment setup or to run the services separately, use the commands below.

**Terminal 1 — MongoDB**

```sh
.local-demo/mongodb/bin/mongod --bind_ip 127.0.0.1 --port 37017 --replSet shuttle-local \
  --dbpath .local-demo/data --logpath .local-demo/mongod.log --logappend
```

This single-member replica set supports transactions for local development. After MongoDB starts, initialize it once from a separate terminal, or rerun this command to check that the primary is ready.

```sh
(cd backend && node scripts/initLocalReplicaSet.js)
```

For Compass, use the same MongoDB URI as Express, including `?replicaSet=shuttle-local`.

**Terminal 2 — Express**

For a fresh checkout, copy the backend template from the repository root. Keep using the same `backend/.env` on future runs.

```sh
cp -n backend/.env.example backend/.env
```

Set `JWT_SECRET` in `backend/.env` to a random value from `openssl rand -hex 32`. The template points to the local replica set. If you already have rehearsal data, keep the database name in your existing URI. For a new database, [seed both campuses once](sample-campus.md#load-both-campuses).

```sh
(cd backend && npm start)
```

**Terminal 3 — React**

```sh
cp -n frontend/.env.example frontend/.env
(cd frontend && npm run dev -- --host 127.0.0.1 --port 5173 --strictPort)
```

Open [the application](http://127.0.0.1:5173/). Use Ctrl+C in each server terminal to stop it.

## Run and inspect Redis

From the repository root, run Redis in a separate terminal. This uses a dedicated loopback port and keeps the cache in memory.

```sh
mkdir -p .local-demo/redis
redis-server --bind 127.0.0.1 --port 6380 --dir .local-demo/redis --save "" --appendonly no
```

Set `REDIS_URL=redis://127.0.0.1:6380` in `backend/.env` and restart Express if needed. Leave the value empty to start without Redis.

Sign in and open **Book a Shuttle** to populate the cache. Use another terminal to inspect it.

```sh
redis-cli -p 6380 PING
redis-cli -p 6380 --scan --pattern 'stops:*'
redis-cli -p 6380 --raw GET 'stops:<university-id>'
redis-cli -p 6380 TTL 'stops:<university-id>'
```

Replace `stops:<university-id>` with the key printed by the scan. `GET` shows the stored stop list and `TTL` shows the seconds until expiry. In the browser's Network panel, inspect the `/api/stop/` response. An uncached read returns `cached: false`. Reload the page to request it again. While the key is present, the next read returns `cached: true`. Seat availability is read from MongoDB.
