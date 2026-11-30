# Shuttle Management System (SMS)

A Smart Campus Transit Solution for Universities

---

## Overview

This project is a full-stack Shuttle Management System designed to provide efficient, cost-effective, and seamless transportation for students and staff across a university campus. It features real-time shuttle booking, route optimization, digital fare management, trip history tracking, and an admin dashboard for managing routes, shuttles, and users.

---

## Features

### Student/User

- Register and login with university email authentication
- View and recharge digital wallet
- Book shuttles between campus stops
- Get best route suggestions (with transfer support)
- View trip and transaction history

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
  dbData/           # Seed data for routes and stops
  scripts/          # Utility scripts (e.g., seed.js)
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

### Prerequisites

- Node.js (v18+ recommended)
- MongoDB
- Redis

### Backend Setup

1. `cd backend`
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create a `.env` file with:
   ```env
   PORT=5000
   MONGO_URI=your_mongodb_connection_string
   JWT_SECRET=your_jwt_secret
   REDIS_URL=redis://localhost:6379
   ```
4. Start the backend:
   ```bash
   npm start
   ```

### Frontend Setup

1. `cd frontend`
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the frontend:
   ```bash
   npm run dev
   ```

---

## API Endpoints

- **Auth:** `/api/auth/register`, `/api/auth/login`
- **Wallet:** `/api/wallet`, `/api/wallet/recharge`, `/api/wallet/statement`
- **Shuttles:** `/api/shuttle` (admin CRUD)
- **Routes:** `/api/route/best` (get best routes)
- **Stops:** `/api/stop` (CRUD)
- **Booking:** `/api/booking` (user booking, history)

---

## Key Implementation Details

- **Authentication:** JWT tokens, role-based middleware
- **Caching:** Redis for stops and other frequently accessed data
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
