# Local load tests

Run from the repository root with Node 22, installed backend dependencies, and a local MongoDB binary and redis-server. The default MongoDB binary is `.local-demo/mongodb/bin/mongod`. Set `TEST_MONGOD_BIN` or `TEST_REDIS_BIN` to override the binary paths. The benchmark uses a disposable MongoDB replica set, an in-memory Redis instance, and Express on separate loopback ports. The launcher overrides the app's MongoDB, Redis, and JWT settings for each run.

Install the pinned load tool in a temporary directory if autocannon 8.0.0 is unavailable.

```sh
tool_dir="$(mktemp -d)"
npm install --prefix "$tool_dir" --no-audit --no-fund autocannon@8.0.0
export AUTOCANNON_PATH="$tool_dir/node_modules/autocannon"
output="$(mktemp -d)"
set -o pipefail
node load-tests/run.mjs all | tee "$output/results.jsonl"
```

Replace `all` with `A`, `B`, or `C` to run one scenario. A and C use the Node HTTP client for per-request assertions and timing. B uses autocannon for the sustained load. Login takes place before any measurement. The script seeds 500 students, one admin, 50 stops, and 201 routes and shuttles. A uses the 40-seat shuttle. B uses a dedicated rider, route, and high-capacity shuttle per connection. Each worker makes consecutive booking requests. B has a 10-second warm-up and a separate 60-second measurement, repeated three times per concurrency level.

Test A sends a single burst of 500 HTTP requests and audits the stored data after each round. Mixed rounds start with 20 booked seats, then send 480 new booking requests and 20 cancellations in the same burst. The private benchmark database resets before each round. Test C measures 200 sequential stop-list requests per run on the same keep-alive connection. Cold reads follow a successful admin edit that invalidates the key. The edit runs outside the timed read. Each response must report the expected cache state.

A run that fails a correctness assertion prints the observed results up to that point and exits. The runner terminates its services and removes their temporary data.
