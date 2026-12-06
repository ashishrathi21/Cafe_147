# Cafe 147

Cafe 147 is a web-based management system for a gaming lounge and cafe. The project is split into a React/Vite client and an Express/Prisma API.

## MVP features

- Staff sign-in with administrator/staff roles and protected sessions.
- Live dashboard, gaming session timers and configurable rates.
- Counter sales, customer QR ordering, product inventory and low-stock alerts.
- Bills, split payers, cash/UPI payments, reversals and voids.
- Expense tracking, daily cash closing and staff account management.

### Requirements

- Node.js 20.19+ and npm
- PostgreSQL 14+ (a Neon PostgreSQL database works)

### Database and server configuration

The server reads its private settings from `server\.env`. If that file does not exist, create it from the example in PowerShell:

```powershell
Copy-Item .\server\.env.example .\server\.env
```

Set `DATABASE_URL` to your PostgreSQL connection string, `JWT_SECRET` to a unique random value of at least 32 characters, and `BOOTSTRAP_ADMIN_PASSWORD` to a strong password of at least 12 characters. Set the bootstrap admin name and email too. Do not paste database credentials into chat or `client\.env`; keep them only in `server\.env`.

If you use Neon, copy the **pooled** connection string from Neon Console → your project → Connect into `DATABASE_URL`. Keep the connection string private. The repo's root `.env.local` is not read by the API; the API uses `server\.env`.

Business dates, reports, and day closing use the `Asia/Kolkata` timezone. Set `BUSINESS_DAY_CUTOFF_HOUR` in `server\.env` to an integer from `0` to `23` (default `0`). For example, set it to `5` to count sales before 05:00 IST toward the previous business date.

Install dependencies, generate the Prisma client, apply migrations, then seed the default catalog and initial administrator:

```powershell
Set-Location .\server
npm install
npm run db:generate
npm run db:deploy
npm run db:seed-defaults
npm run db:seed-admin
npm run dev
```

The API listens on `http://localhost:4000`; `GET /api/health` is the health check. The admin bootstrap creates only a new account and refuses to overwrite an existing one.

### Run the client

In another PowerShell terminal from the project root:

```powershell
Set-Location .\client
npm install
npm run dev
```

Open the Vite URL (normally `http://localhost:5173`) and sign in using the bootstrap admin credentials. The development server proxies `/api` to the local API. For a separate production deployment, set `VITE_API_URL` to the API's public base URL and configure `CLIENT_ORIGIN` to the exact client origin.

### Main screens

- `/` — operations dashboard.
- `/gaming`, `/orders`, `/bills`, `/catalog`, `/finance` — staff workflows.
- `/team` — administrator-only account management.
- `/qr-order` — public customer menu and order submission.

Passwords are hashed with bcrypt. Login attempts are rate-limited, request bodies are validated, role authorization runs on the server, and write requests require the configured client origin. Administrator creation is not exposed as public registration.

### Gaming pricing setup

Gaming pricing supports time-based rates per minute, 30-minute interval, or hour, and a fixed per-session price. Partial time intervals round up; an optional minimum charge applies only to time-based pricing. The server calculates the final charge from the pricing snapshot captured when the session starts.

The gaming pricing migration preserves existing session snapshots, marks old pricing rules as demo-only and inactive, and makes any minimum-charge/rounding difference explicit in historical gaming bills. Apply it from `server` with `npm run db:generate` followed by `npm run db:deploy`, then use the Admin Pricing Rules screen to save confirmed business rates. Demo rules cannot start sessions.