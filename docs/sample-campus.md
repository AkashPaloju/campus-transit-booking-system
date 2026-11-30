# Sample campus data

## Prepare a sample database

Install dependencies, [start local MongoDB, and create the backend environment file](local-setup.md#run-the-local-servers) first. Run these commands from the repository root once for a new database.

```sh
demo_uri="$(node --env-file=.local-demo/backend.env -p 'process.env.MONGODB_URI')"
(cd backend && node scripts/seedSampleCampus.js "$demo_uri")
```

The seed accepts a fresh `shuttle_demo_*` database on `127.0.0.1:37017` and refuses to write to one with existing collections. Regular restarts reuse that database. If you deliberately want a separate rehearsal database, choose a different name in `.local-demo/backend.env` before seeding. The older `npm run seed` command clears collections.

After the sample seed succeeds, [start Express](local-setup.md#run-the-local-servers). It uses the MongoDB URI from the same environment file.

## Edit the demo data

The seed uses [the example fixture](../backend/fixtures/sample-campus.json) by default. It contains the university, fictional accounts, stops, schedules, routes, and shuttle capacities. Route `stopKeys` reference stops in travel order. Each shuttle's `routeKey` references a route. Stop coordinates, schedules, and capacities are demo values.

For a custom setup, copy the example to the ignored `.local-demo/fixture.json` and edit it there. To load it, use the following seed command in place of the default seed command above.

```sh
(cd backend && node scripts/seedSampleCampus.js "$demo_uri" ../.local-demo/fixture.json)
```

Read the account names and passwords from the fixture you selected.

## Rehearse the seat update

Open `http://127.0.0.1:5173/login` in separate browser profiles or use one regular window and one private window. Tabs in the same browser session share login storage.

| Account | Email | Local demo password |
|---|---|---|
| Alice | `alice@iiitdmj.ac.in` | `Test@123` |
| Bob | `bob@iiitdmj.ac.in` | `Test@123` |
| John Doe | `john.doe@iiitdmj.ac.in` | `Test@123` |
| Campus Admin | `admin@iiitdmj.ac.in` | `Test@123` |

1. Sign in as Alice and Bob in separate sessions. In both, search **Panini Hostel → LHTC**. **LHTC Express** costs 10 points and has **12/12** seats. **SAC Connector** costs 20 points and has **3/3**.
2. As Alice, book **SAC Connector**. Open **Booking History** and **Wallet** to show the route, the 20-point debit and a balance of **480 points**.
3. As Bob, click **Find Best Routes** again. SAC Connector now has **2/3** seats. John Doe can independently confirm the same count. This demonstrates shared inventory on a fresh search after a completed booking. The current app has no push refresh and simultaneous last-seat reservations have not been verified.

## Rehearse the admin dashboard

1. Sign in as Campus Admin. Admin login opens **Manage Users**.
2. Open Alice's details after the student booking to show her **480-point** balance and **SAC Connector** booking.
3. Use **Admin Dashboard** in the navbar to open **Manage Stops**, **Manage Routes**, and **Manage Shuttles**.

After restarting against a newly seeded database, sign in again to pick up the new account IDs.
