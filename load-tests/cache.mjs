import assert from "node:assert/strict";
import { quantiles } from "./speed.mjs";

export async function cache(f, request, emit) {
  const user = f.students[0];
  const stop = f.stops[0];
  const edit = async (name) => {
    const response = await request("PUT", `/stop/${stop._id}`, f.admin, {
      name, location: stop.location, campusZone: stop.campusZone,
    });
    assert.equal(response.status, 200);
  };
  const read = () => request("GET", "/stop/", user);
  // Warm the client keep-alive connection and verify the edit path end to end.
  await read();
  assert.equal((await read()).json.cached, true);
  const updated = `${stop.name} Updated`;
  await edit(updated);
  const next = await read();
  assert.equal(next.status, 200);
  assert.equal(next.json.cached, false);
  assert.ok(next.json.stops.some(entry => entry._id === String(stop._id) && entry.name === updated));
  assert.equal((await read()).json.cached, true);
  await edit(stop.name);
  emit({ stage: "C-invalidation", missAfterEdit: true, updatedStop: true, followingReadHit: true });

  for (let trial = 1; trial <= 3; trial++) {
    for (const mode of trial === 2 ? ["warm", "cold"] : ["cold", "warm"]) {
      const samples = [];
      if (mode === "warm") await read();
      for (let n = 0; n < 200; n++) {
        // Use the cache's normal invalidation path, and exclude edit latency from samples.
        if (mode === "cold") await edit(stop.name);
        const result = await read();
        assert.equal(result.status, 200);
        assert.equal(result.json.cached, mode === "warm");
        assert.equal(result.json.stops.length, f.stops.length);
        samples.push(result.ms);
      }
      emit({ stage: "C", mode, trial, samples: samples.length, ...quantiles(samples) });
    }
  }
}
