# Local setup

Run these commands from the repository root in separate terminal tabs. Use Node 22 and the npm version that comes with it. Demo tooling, data and npm cache live under the ignored `.local-demo/` directory. The servers bind to loopback only.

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

**Terminal 1 — MongoDB**

```sh
.local-demo/mongodb/bin/mongod --bind_ip 127.0.0.1 --port 37017 \
  --dbpath .local-demo/data --logpath .local-demo/mongod.log --logappend
```

**Terminal 2 — Express**

Keep the MongoDB URI and signing key in the ignored `.local-demo/backend.env` file. If the file already exists, use it. For a fresh checkout, create it once from the repository root.

```sh
if [ ! -f .local-demo/backend.env ]; then
  (umask 077
   printf 'MONGODB_URI=mongodb://127.0.0.1:37017/shuttle_demo_local\nJWT_SECRET=%s\nREDIS_URL=redis://127.0.0.1:6380\nHOST=127.0.0.1\nPORT=5001\n' \
     "$(openssl rand -hex 32)" > .local-demo/backend.env)
fi
```

If this is a new database, [seed the sample campus once](sample-campus.md#prepare-a-sample-database). For regular startup, connect to the existing database with the same environment file.

```sh
(cd backend && node --env-file=../.local-demo/backend.env server.js)
```

**Terminal 3 — React**

```sh
cd frontend
VITE_API_BASE_URL=http://127.0.0.1:5001/api \
  npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open [the application](http://127.0.0.1:5173/). Use Ctrl+C in each server terminal to stop it.

## Run and inspect Redis

From the repository root, run Redis in a separate terminal. This uses a dedicated loopback port and keeps the cache in memory.

```sh
mkdir -p .local-demo/redis
redis-server --bind 127.0.0.1 --port 6380 --dir .local-demo/redis --save "" --appendonly no
```

Set `REDIS_URL=redis://127.0.0.1:6380` in `.local-demo/backend.env` and restart Express if needed. Leave the value empty to start without Redis.

Sign in and open **Book a Shuttle** to populate the cache. Use another terminal to inspect it.

```sh
redis-cli -p 6380 PING
redis-cli -p 6380 --scan --pattern 'stops:*'
redis-cli -p 6380 --raw GET 'stops:<university-id>'
redis-cli -p 6380 TTL 'stops:<university-id>'
```

Replace `stops:<university-id>` with the key printed by the scan. `GET` shows the stored stop list and `TTL` shows the seconds until expiry. In the browser's Network panel, inspect the `/api/stop/` response. An uncached read returns `cached: false`. Reload the page to request it again. While the key is present, the next read returns `cached: true`. Seat availability is read from MongoDB.
