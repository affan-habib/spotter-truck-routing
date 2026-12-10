import { Fragment } from "react";
import type { DataSource } from "../api/types";

/** Notes from the API that change how the results should be read, such as a missing route. */
export function PlanNotices({ notices }: { notices: string[] }) {
  if (notices.length === 0) return null;
  return (
    <ul aria-label="Notes about these routes" className="space-y-1.5">
      {notices.map((notice) => (
        <li key={notice} className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950">
          {notice}
        </li>
      ))}
    </ul>
  );
}

const ROLE_LABEL: Record<DataSource["role"], string> = {
  routing: "Routes",
  geocoding: "Places",
  weather: "Weather",
};

/** Credits the services behind the plan. Open-Meteo's CC BY 4.0 licence requires this. */
export function DataSources({ sources }: { sources: DataSource[] }) {
  if (sources.length === 0) return null;
  return (
    <p className="text-xs leading-relaxed text-neutral-600">
      {sources.map((source, i) => (
        <Fragment key={source.role}>
          {i > 0 && " · "}
          {ROLE_LABEL[source.role] ?? source.role}:{" "}
          <a href={source.url} target="_blank" rel="noreferrer"
            className="underline decoration-neutral-400 underline-offset-2 hover:text-ink focus-ring">
            {source.name}
          </a>
        </Fragment>
      ))}
    </p>
  );
}
