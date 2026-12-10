interface Props<T extends string | number> {
  legend: string;
  name: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

/** A row of choices with one selected. They are radio buttons, so the arrow keys move between them. */
export function SegmentedControl<T extends string | number>({ legend, name, options, value, onChange }: Props<T>) {
  return (
    <fieldset className="text-sm font-medium text-ink">
      <legend>{legend}</legend>
      <div className="mt-1 flex rounded-lg bg-neutral-100 p-1">
        {options.map((option) => (
          <label key={option.value} className={`flex min-h-10 flex-1 cursor-pointer items-center justify-center rounded-md text-sm
            has-focus-visible:ring-2 has-focus-visible:ring-blue-600
            ${value === option.value ? "bg-white text-ink shadow-sm" : "text-neutral-600 hover:text-ink"}`}>
            <input type="radio" name={name} value={option.value} checked={value === option.value}
              onChange={() => onChange(option.value)} className="sr-only" />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
