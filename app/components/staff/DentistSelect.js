"use client";
import { dentistOptions } from "@/lib/dentists";
import { emptySelectClass, fieldClass, selectOptionClass } from "./staffStyles";

// A dentist dropdown (lib/dentists.js). Only the <select>: each form keeps
// its own label, pointing at `id`. Saves the dentist's name as text, the
// same as the text box it replaced. A name typed by hand on an older
// record stays selectable as "(previous entry)" until another is chosen.
// "Select dentist" is only the closed box's hint (disabled and hidden).
export default function DentistSelect({ id, name, value, onChange, className = "" }) {
  return (
    <select
      id={id}
      name={name}
      value={value}
      onChange={onChange}
      className={`${fieldClass(false)} ${value ? "" : emptySelectClass} ${className}`}
    >
      <option value="" disabled hidden>
        Select dentist
      </option>
      {dentistOptions(value).map((option) => (
        <option key={option.value} value={option.value} className={selectOptionClass}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
