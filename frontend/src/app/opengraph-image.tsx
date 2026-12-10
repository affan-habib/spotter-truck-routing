import { ImageResponse } from "next/og";
import { SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";

export const alt = `${SITE_NAME}: a truck on a route coloured by weather risk`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The picture shown when the site is shared as a link. */
export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between",
        background: "#0b0f17", color: "#fff", padding: 80 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          <div style={{ fontSize: 76, letterSpacing: -2 }}>{SITE_NAME}</div>
          <div style={{ fontSize: 36, lineHeight: 1.4, color: "#d4d4d4", maxWidth: 900 }}>{SITE_DESCRIPTION}</div>
        </div>
        {/* A route in the app's risk colours: Low, Moderate, High, Low. */}
        <svg width="1040" height="200" viewBox="0 0 1040 200" fill="none" strokeWidth="18" strokeLinecap="round">
          <path d="M24 160C120 160 180 60 300 60" stroke="#16a34a" />
          <path d="M300 60C380 60 410 110 480 120" stroke="#eab308" />
          <path d="M480 120C560 130 590 80 660 70" stroke="#f97316" />
          <path d="M660 70C780 50 860 120 1016 100" stroke="#16a34a" />
          <circle cx="24" cy="160" r="16" fill="#0b0f17" stroke="#fff" strokeWidth="10" />
          <rect x="1000" y="84" width="32" height="32" fill="#0b0f17" stroke="#fff" strokeWidth="10" />
          <circle cx="300" cy="60" r="50" fill="#fff" stroke="#16a34a" strokeWidth="10" />
          <path d="M270 44h34v26h-34zM307 51h11l10 10v9h-21z" fill="#0b0f17" stroke="none" />
          <circle cx="281" cy="73" r="7" fill="#0b0f17" stroke="#fff" strokeWidth="3" />
          <circle cx="316" cy="73" r="7" fill="#0b0f17" stroke="#fff" strokeWidth="3" />
        </svg>
      </div>
    ),
    size,
  );
}
