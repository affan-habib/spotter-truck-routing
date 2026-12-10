const COMPACT_LAYOUT = "(max-width: 1023.98px)"; // below Tailwind's lg breakpoint

/** True when everything is stacked in one scrolling column (phones and small tablets). */
export const isCompactLayout = () => window.matchMedia(COMPACT_LAYOUT).matches;
