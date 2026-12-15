# Sample campus data

## Load both campuses

Install dependencies, [start the local MongoDB replica set, and create the backend environment file](local-setup.md#run-the-local-servers). From the repository root, seed a new database once.

```sh
campus_uri="$(node --env-file=backend/.env -p 'process.env.MONGODB_URI')"
(cd backend && node scripts/seedSampleCampus.js "$campus_uri")
```

To add the expanded network and IIT Kharagpur to an existing local database, keep the URI in `backend/.env` and run this instead.

```sh
campus_uri="$(node --env-file=backend/.env -p 'process.env.MONGODB_URI')"
(cd backend && node scripts/seedSampleCampus.js "$campus_uri" --extend)
```

The script accepts the local `shuttle_demo_*` database on `127.0.0.1:37017`. With `--extend`, it adds missing campus records in one transaction and keeps existing accounts, bookings, wallet balances, and shuttle occupancy. It matches campuses by ID, stops and routes by name within the campus, and users and shuttles by email and shuttle number. Re-running it with the same fixture skips existing records. If Redis was already serving a cached stop list, the new stops appear after that key expires or is removed. Regular restarts reuse the same database. The older `npm run seed` command clears collections.

## Edit the fixture

The [checked-in fixture](../backend/fixtures/sample-campus.json) holds both campuses, fictional accounts, stops, schedules, routes, and shuttle capacities. Each campus has its own stop and route keys. Route `stopKeys` are in travel order. Each shuttle's `routeKey` refers to a route in its own campus. Use `--extend` for additions and the admin dashboard for changes to existing records.

The stop labels are based on institute landmarks. Coordinates are approximate. The route patterns, timetables and vehicle assignments are fictional. [IIITDM Jabalpur campus tour](https://360-tour.iiitdmj.ac.in/) · [IIITDM Jabalpur hostel list](https://www.iiitdmj.ac.in/students/hostels.php) · [IIITDM Jabalpur annual report](https://www.iiitdmj.ac.in/downloads/Annual%20Report/Annual%20Report%202019-20%20%28English%29.pdf#page=8) · [IIT Kharagpur campus map](https://student.iitkgp.ac.in/)

For custom data, copy the fixture to an ignored file such as `.local-demo/fixture.json`, edit it, and pass that path after the URI.

```sh
(cd backend && node scripts/seedSampleCampus.js "$campus_uri" ../.local-demo/fixture.json)
```

## Rehearse booking and tenant views

Open `http://127.0.0.1:5173/login` in separate browser profiles or use one regular window and one private window. Tabs in the same browser session share login storage. All accounts in the default fixture use `Test@123`.

| Campus | Student accounts | Admin account |
|---|---|---|
| IIIT Jabalpur | `alice@iiitdmj.ac.in`, `bob@iiitdmj.ac.in`, `john.doe@iiitdmj.ac.in` | `admin@iiitdmj.ac.in` |
| IIT Kharagpur | `maya@iitkgp.ac.in`, `arjun@iitkgp.ac.in` | `admin@iitkgp.ac.in` |

1. As Alice and Bob, search **Panini Hostel → LHTC**. A fresh seed shows **LHTC Express**, **SAC Connector**, **Core Lab Connector**, and **Campus Circle**. Book **SAC Connector** as Alice. It costs 20 points and starts with three seats. As Bob, run **Find Best Routes** again to see one fewer seat. Check the actual starting balance and seat count if the database has already been used.
2. As Maya, open the same booking screen. The stop selectors show IIT Kharagpur. Search **Tech Market → Main Building** to see **Main Building Express**, **Gymkhana Connector**, and **Library Circuit**.
3. Sign in as each campus admin in turn. Compare **Manage Users**, **Manage Stops**, **Manage Routes**, and **Manage Shuttles** to show how those screens follow the signed-in campus.
