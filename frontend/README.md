# Frontend: Next.js (React)

```bash
npm install
npm run dev          # http://localhost:3000
```

The app plans every trip through the Django API, so start the [backend](../backend/README.md)
first. The development server calls `http://localhost:8000/api`. Production builds need
`NEXT_PUBLIC_API_URL` (see `.env.example`); it is fixed at build time, so set it before
`npm run build`.

| Script              | Purpose                              |
|---------------------|--------------------------------------|
| `npm run dev`       | Development server                   |
| `npm run build`     | Production build                     |
| `npm run typecheck` | Generate route types and run `tsc`   |
| `npm run lint`      | ESLint                               |
| `npm test`          | Vitest unit tests                    |

Code lives in `src/features/route-planner/` (`api/`, `components/`, `hooks/`, `lib/`).
See `../docs/design/` for the design.
