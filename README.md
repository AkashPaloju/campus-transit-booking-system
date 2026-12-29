# Campus Transit Booking System

A Smart Campus Transit Solution for Universities

---

## Overview

This project is a full-stack Campus Transit Booking System designed to provide efficient, cost-effective, and seamless transportation for students and staff across a university campus. It features shuttle booking, direct-route search, a points-based wallet, booking history, and an admin dashboard for managing routes, shuttles, and users.

---

## Features

### Student/User

- Register and login with university email authentication
- View and recharge digital wallet
- Book shuttles between campus stops
- Compare direct routes, estimated pickup times, fares, and available seats
- Cancel upcoming bookings and view booking and transaction history

### Admin

- Manage shuttle routes and stops
- Add, edit, or remove shuttles
- Assign or adjust wallet points for students
- Monitor all users' wallet balances and ride history
- Dynamic stop and route management based on demand

### System

- JWT-based authentication and role-based access control
- Caching with Redis for fast stop lookup
- MongoDB for persistent data storage
- Error handling and input validation throughout

---

Demo Video link: [ Link](https://drive.google.com/file/d/16QNrHsNQ1RA4oFZqcZhY_He4FguhHYTM/view?usp=drive_link)

---



## Tech Stack

- **Backend:** Node.js, Express.js, MongoDB (Mongoose), Redis
- **Frontend:** React.js, Material UI (MUI)
- **Authentication:** JWT

---

## Project Structure

```
backend/
  controllers/      # Express route controllers
  models/           # Mongoose models (User, Shuttle, Route, Stop, etc.)
  routes/           # Express route definitions
  middlewares/      # Auth, admin, and other middleware
  config/           # DB and Redis config
  fixtures/         # Seed data for campuses, users, stops, routes, and shuttles
  scripts/          # Database setup and seed scripts
  server.js         # Main Express server
frontend/
  src/
    components/     # Reusable React components
    context/        # React context (Auth, etc.)
    pages/          # Main app pages (Booking, Wallet, Admin, etc.)
    constants.js    # API base URLs, etc.
    App.jsx         # Main app entry
  public/
  package.json
```

---

## Getting Started

See [Local setup](docs/local-setup.md) to start MongoDB, Express, and React. The [sample campus guide](docs/sample-campus.md) covers seeding accounts and routes and rehearsing the booking and admin flows.

Use Node 22 and a MongoDB replica set. Redis is optional. Copy [backend/.env.example](backend/.env.example) to `backend/.env` and [frontend/.env.example](frontend/.env.example) to `frontend/.env`, then fill in the backend signing key and connection settings as needed.

After installing the dependencies and local MongoDB binary, start the stack from the repository root.

```sh
node scripts/start-local.mjs
```

Seed the sample data from a second terminal on first run, then open the app. [Seed instructions](docs/sample-campus.md#load-both-campuses) · [Local app](http://127.0.0.1:5173/login)

### Try the campus demo

| Campus | Trip to search | Direct options on a fresh seed |
| --- | --- | --- |
| IIIT Jabalpur | Panini Hostel → LHTC | 4 |
| IIT Kharagpur | Tech Market → Main Building | 3 |

Book SAC Connector as Alice, then search again as Bob in a separate browser session to see one fewer available seat. Cancel Alice's booking to see the fare refunded and the seat released. Sign in as an admin from each campus to compare their listings. [Demo accounts and steps](docs/sample-campus.md#rehearse-booking-and-tenant-views)

---

## Run the integration tests

Install backend dependencies and the repo-local MongoDB binary using the setup guide. The tests also need `redis-server` on your PATH. To supply a different binary, set `TEST_MONGOD_BIN` or `TEST_REDIS_BIN` to its absolute path. [Local setup guide](docs/local-setup.md)

From the repository root, run

```sh
npm --prefix backend test
```

The suite starts MongoDB as a single-member replica set, Redis, and Express on temporary loopback ports. It seeds both campuses in a throwaway database and cleans up the services and data afterward. The checks cover campus-scoped reads and writes, rejected requests leaving stored data intact, booking and refund behavior, the concurrent last-seat race, and campus-specific Redis invalidation. [Integration tests](backend/test/tenant-isolation.test.js)

---

## API Endpoints

- **Auth:** `/api/auth/register`, `/api/auth/login`
- **Wallet:** `GET /api/wallet/get`, `/api/wallet/recharge`, `/api/wallet/statement`
- **Shuttles:** `/api/shuttle` (admin CRUD)
- **Routes:** `POST /api/route/best-routes` (search direct routes)
- **Stops:** `/api/stop` (CRUD)
- **Booking:** `POST /api/booking`, `GET /api/booking`, `POST /api/booking/cancel`

---

## Key Implementation Details

- **Authentication:** JWT tokens, role-based middleware
- **Caching:** Redis caches the stop list per campus. Successful admin changes clear that campus's cached list.
- **Booking consistency:** MongoDB transactions keep seats, bookings, wallet balances, and ledger entries in sync during booking and cancellation.
- **Error Handling:** Consistent error responses and logging
- **OOP Principles:** Modular code, Mongoose models, and controllers
- **System Monitoring:** Console logs, error tracking (add more as needed)

---

## Contribution

Pull requests are welcome! For major changes, please open an issue first to discuss what you would like to change.

---

## License

[MIT](LICENSE)

---

## Acknowledgements

- Inspired by real-world campus shuttle needs
- Built with Node.js, Express, MongoDB, React, and MUI
