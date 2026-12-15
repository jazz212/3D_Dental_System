import { useId } from "react";
import { emptySelectClass, fieldClass, labelClass, selectOptionClass } from "./staffStyles";

// "2026-11-20" -> "Nov 20, 2026". "T00:00" makes the browser read the date
// as local time; a bare "YYYY-MM-DD" is read as UTC.
export function formatChartDate(dateString) {
  return new Date(`${dateString}T00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

// Chooses which date's chart the 3D Chart page shows. Any date between
// minDate and maxDate can be typed or picked in the calendar (no minDate:
// no lower limit); "Saved charts" lists the dates that already have a chart
// (chartDates, newest first) as quick choices.
// onChange(dateString) gets "YYYY-MM-DD"; the page checks it.
export default function ChartDatePicker({ date, chartDates, minDate, maxDate, onChange }) {
  const dateInputId = useId();
  const savedChartsId = useId();
  // The list shows the date only when that date has a chart of its own;
  // otherwise it shows its first line, which can't be chosen.
  const savedChoice = chartDates.includes(date) ? date : "";

  // Two columns, label above each field (DESIGN.md: labels always visible).
  return (
    <div className="grid grid-cols-2 gap-x-2 gap-y-1">
      <label htmlFor={dateInputId} className={labelClass}>
        Chart date
      </label>
      <label htmlFor={savedChartsId} className={labelClass}>
        Saved charts
      </label>
      <input
        id={dateInputId}
        type="date"
        value={date}
        min={minDate}
        max={maxDate}
        onChange={(event) => onChange(event.target.value)}
        className={`${fieldClass()} min-w-0`}
      />
      <select
        id={savedChartsId}
        value={savedChoice}
        onChange={(event) => onChange(event.target.value)}
        disabled={chartDates.length === 0}
        className={`${fieldClass()} min-w-0 cursor-pointer disabled:cursor-not-allowed ${
          savedChoice ? "" : emptySelectClass
        }`}
      >
        {/* Hidden too, so the open list holds only saved dates. */}
        <option value="" disabled hidden>
          {chartDates.length === 0 ? "None yet" : "Choose a date"}
        </option>
        {chartDates.map((chartDate) => (
          <option key={chartDate} value={chartDate} className={selectOptionClass}>
            {formatChartDate(chartDate)}
          </option>
        ))}
      </select>
    </div>
  );
}
