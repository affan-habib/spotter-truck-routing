# Frontend: Next.js (React)

```bash
npm install
cp .env.example .env.local   # optional: set NEXT_PUBLIC_API_URL to use the Django API
npm run dev
```

Without `NEXT_PUBLIC_API_URL` the app runs on **simulated demo data** (a banner says so).

| Script              | Purpose                              |
|---------------------|--------------------------------------|
| `npm run dev`       | Development server                   |
| `npm run build`     | Production build                     |
| `npm run typecheck` | Generate route types and run `tsc`   |
| `npm run lint`      | ESLint                               |
| `npm test`          | Vitest unit tests                    |

Code lives in `src/features/route-planner/` (`api/`, `components/`, `hooks/`, `lib/`).
See `../docs/design/` for the design.
