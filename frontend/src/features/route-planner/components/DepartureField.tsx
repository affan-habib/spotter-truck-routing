import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { formatDeparture } from "../lib/departure";
import { isCompactLayout } from "../lib/layout";
import { DeparturePicker } from "./DeparturePicker";
import { FieldIcon } from "./FieldIcon";

interface Props {
  /** Epoch milliseconds, or null to leave at the moment the trip is planned. */
  value: number | null;
  onChange: (value: number | null) => void;
  /** The id and styling shared by every field of the form. */
  id: string;
  className: string;
  error: ReactNode;
  errorId: string;
  /** Receives the field, which takes focus when the departure is not valid. */
  buttonRef: (el: HTMLButtonElement | null) => void;
}

/** Room to keep between the picker and the edge of the window, in pixels. */
const MARGIN = 12;
/** The picker's height on large screens, and the least width its columns need. */
const PICKER_HEIGHT = 290;
const PICKER_WIDTH = 320;

/**
 * One field that shows when the trip leaves: the current time, or the time that was set. It opens a picker in a modal dialog: under the field
 * on large screens, and as a sheet at the bottom of the screen on small ones.
 */
export function DepartureField({ value, onChange, id, className, error, errorId, buttonRef }: Props) {
  // The time when the picker was opened; it offers what is still to come from then on.
  const [openedAt, setOpenedAt] = useState<number | null>(null);
  const [position, setPosition] = useState<CSSProperties>({});
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const isOpen = openedAt !== null;
  const minute = useCurrentMinute();

  // Before the picker's own effects, which scroll its wheels: nothing scrolls in a closed dialog.
  useLayoutEffect(() => {
    if (isOpen) dialogRef.current?.showModal();
  }, [isOpen]);

  function open(field: HTMLElement) {
    setOpenedAt(Date.now());
    if (isCompactLayout()) return setPosition({});
    const box = field.getBoundingClientRect();
    const top = Math.max(MARGIN, Math.min(box.bottom + 6, window.innerHeight - MARGIN - PICKER_HEIGHT));
    setPosition({ top, left: box.left, width: Math.max(box.width, PICKER_WIDTH) });
  }

  function close() {
    dialogRef.current?.close(); // gives the focus back to the field
    setOpenedAt(null); // at once, because the close event comes later and the field can be pressed before it
  }

  return (
    <div className="text-sm font-medium text-ink">
      <span id={`${id}-label`}>Departure</span>
      <FieldIcon icon="departure">
        <button type="button" id={id} ref={buttonRef} onClick={(e) => open(e.currentTarget)}
          aria-haspopup="dialog" aria-labelledby={`${id}-label ${id}-value`} aria-describedby={error ? errorId : undefined}
          data-invalid={error ? true : undefined} // aria-invalid is not for buttons
          className={`${className} cursor-pointer truncate text-left`}>
          <span id={`${id}-value`}>{formatDeparture(value ?? minute, minute)}</span>
        </button>
      </FieldIcon>
      {error}
      {isOpen && (
        <dialog ref={dialogRef} aria-label="Departure" style={position} onClose={() => setOpenedAt(null)}
          // A click outside the picker lands on the <dialog> itself.
          onClick={(e) => e.target === e.currentTarget && close()}
          className="departure-dialog bg-white p-0 text-ink shadow-2xl">
          <DeparturePicker value={value} now={openedAt}
            onChoose={(chosen) => {
              onChange(chosen);
              close();
            }} />
        </dialog>
      )}
    </div>
  );
}

/** The current time, in steps of one minute. */
function useCurrentMinute(): number {
  const [minute, setMinute] = useState(currentMinute);
  useEffect(() => {
    const timer = window.setInterval(() => setMinute(currentMinute()), 1_000); // renders only when the minute changes
    return () => window.clearInterval(timer);
  }, []);
  return minute;
}

const currentMinute = () => Math.floor(Date.now() / 60_000) * 60_000;
