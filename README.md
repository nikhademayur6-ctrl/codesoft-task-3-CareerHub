# CareerHub — Professional Full-Stack Job Portal

**Tagline:** *"Your Career. Your Future. Your Opportunity."*  
**Developed by:** Mayur Nikhade

CareerHub is a full-stack recruitment platform connecting **Job Seekers**, **Recruiters**, and **Administrators** with dynamic job search, resume management, application tracking, interview scheduling, and recruitment analytics.

---

## Architecture & Technology Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Motion, Recharts, Lucide Icons
- **Backend:** Node.js, Express REST API (`/api/*`), Zod input validation, Multer file uploads
- **Security:** `scrypt` password hashing, HMAC-SHA256 Bearer session verification, RBAC middleware, rate limiting, path-confined file storage
- **Database & Schema Ready:**
  - Normalized PostgreSQL schema in `supabase/schema.sql` (for **Supabase**)
  - Normalized Prisma schema in `prisma/schema.prisma` (16 models)
  - Built-in persistent local development store (`.data/careerhub-db.json`) so the platform runs end-to-end immediately without external credentials

---

## Local Development

```bash
npm install
npm run dev
```

The application listens on `http://localhost:3000`.

### First-Run Administrator Setup
When `ADMIN_PASSCODE` is not set in environment variables, visit **Login → Administrator** in the UI to claim the initial Administrator account with your chosen email and password.

---

## Connecting Supabase (PostgreSQL + Storage)

1. Create a project on [Supabase](https://supabase.com).
2. Open the **SQL Editor** in your Supabase dashboard and run `supabase/schema.sql` to create all 16+ normalized tables, foreign keys, unique constraints, and indexes.
3. Create a Storage bucket named `careerhub-assets` (private for resumes).
4. Set the following secrets in your deployment environment (`.env`):
   ```env
   SUPABASE_URL="https://your-project.supabase.co"
   SUPABASE_SERVICE_ROLE_KEY="your-service-role-key"
   SUPABASE_STORAGE_BUCKET="careerhub-assets"
   DATABASE_URL="postgresql://postgres:password@db.your-project.supabase.co:5432/postgres?schema=public"
   ```
5. Optionally run Prisma migrations against your Supabase PostgreSQL `DATABASE_URL`:
   ```bash
   npx prisma generate
   npx prisma db push
   ```

---

## Production Build

```bash
npm run build
NODE_ENV=production npm start
```
