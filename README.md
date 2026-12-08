# Claims-Book Team — Netlify + Supabase

A small multi-user Claims-Book starter. Netlify hosts the website and one protected serverless function. Supabase provides shared PostgreSQL storage and individual staff sign-in. All active staff can view the same customers, claims and collections; administrators manage staff accounts.

## Included in this simplified edition

- Individual staff sign-in (Supabase Auth)
- Shared customer register
- Claims register with status
- Collections register with sequential receipt numbers
- Customer balances by each customer's own currency
- Administrator-created staff accounts and activate/deactivate controls
- Database audit trail for customer, claim and collection changes
- Row-level security so unauthenticated visitors cannot access records

## Important simplifications

This is a lightweight operational starter, not a certified accounting package. The report is a basic opening balance + claims - collections calculation. It does not yet include adjudications, WHT accounting, FIFO receipt allocation, dated FX conversion, ageing buckets, customer statements, branch-level workflows, MFA, password reset flows or full audit detail screens. Do not use the report as a statutory ledger without finance review. Test backups and restore before loading live records.

## 1. Create the shared database

1. Create a project at [Supabase](https://supabase.com/).
2. Open **SQL Editor** in the Supabase dashboard.
3. Run the complete contents of `supabase/schema.sql`.
4. Open **Project Settings → API** and copy the Project URL, anon/public key and service_role key.
5. In **Authentication → Providers → Email**, keep email/password sign-in enabled. Turn off public sign-ups after the first administrator has been created.

## 2. Create the first administrator

1. In Supabase **Authentication → Users**, add the first user with the administrator's email and a strong password. Confirm the email if the dashboard asks.
2. In SQL Editor run the following, replacing the email with the administrator's email:

```sql
update public.profiles p
set role = 'admin', full_name = 'Claims Book Administrator', active = true
from auth.users u
where p.id = u.id and lower(u.email) = lower('admin@yourcompany.com');
```

3. Keep the service_role key private. Never put it in browser code, GitHub, or a committed `.env` file.

## 3. Push to GitHub

Create an empty GitHub repository, then from this folder run:

```bash
git init
git add .
git commit -m "Initial Claims-Book Team app"
git branch -M main
git remote add origin https://github.com/YOUR-ACCOUNT/YOUR-REPOSITORY.git
git push -u origin main
```

## 4. Deploy on Netlify

1. In Netlify choose **Add new site → Import an existing project** and connect the GitHub repository.
2. Netlify reads `netlify.toml`; publish directory is `.` and functions directory is `netlify/functions`.
3. In **Site configuration → Environment variables**, add:
   - `SUPABASE_URL` = your Supabase project URL
   - `SUPABASE_ANON_KEY` = your Supabase anon/public key
   - `SUPABASE_SERVICE_ROLE_KEY` = your Supabase service_role key (server-side only)
4. Trigger a deploy.
5. Open the Netlify URL. The first browser visit asks for the Supabase project URL and anon key; this connects the website to your shared Supabase project. Staff then sign in with their own accounts.

## 5. Add staff

Sign in as the first administrator. Open **Staff** and create each person's account. Use a unique temporary password of at least 12 characters and share it securely. Staff accounts can all see and work with every customer's records. Only administrators can create staff accounts and view the audit trail.

## Security and operations

- Supabase Row Level Security is enabled on all application tables.
- The browser uses only the anon/public key; access is restricted by authenticated-user policies.
- The service_role key is used only inside the Netlify Function to create users after validating the caller's access token and administrator role.
- Do not commit secrets. Do not disable RLS. Restrict Supabase project administrators.
- Configure Supabase backups appropriate to your plan and periodically test a restore.
- Before live financial use, review accounting treatment, privacy/data protection, authentication hardening, audit retention, and the limitations above.

## Local preview

You can preview the static screens with any static file server, but staff creation requires the deployed Netlify Function. For local full testing, use Netlify CLI and set the same environment variables locally (keep `.env` out of Git).
