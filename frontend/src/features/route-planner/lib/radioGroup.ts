import type { KeyboardEvent } from "react";

/**
 * Keyboard model of the WAI-ARIA radio group pattern for custom `role="radio"` elements:
 * arrows move and select (wrapping), Home/End jump, Space/Enter select. Radios must be
 * descendants of the same `role="radiogroup"` element, in `ids` order.
 */
export function handleRadioGroupKey(
  event: KeyboardEvent<HTMLElement>,
  ids: string[],
  index: number,
  select: (id: string) => void,
) {
  let next: number;
  switch (event.key) {
    case "ArrowDown":
    case "ArrowRight":
      next = (index + 1) % ids.length;
      break;
    case "ArrowUp":
    case "ArrowLeft":
      next = (index - 1 + ids.length) % ids.length;
      break;
    case "Home":
      next = 0;
      break;
    case "End":
      next = ids.length - 1;
      break;
    case " ":
    case "Enter":
      event.preventDefault();
      select(ids[index]);
      return;
    default:
      return;
  }
  event.preventDefault();
  select(ids[next]);
  const group = event.currentTarget.closest('[role="radiogroup"]');
  group?.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus();
}
