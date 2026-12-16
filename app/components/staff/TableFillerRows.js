import { pagedTableRowClass } from "./staffStyles";

// Blank rows that top a short page up to pageSize rows, so the table keeps
// the size of a full page and the paging bar under it doesn't jump (the
// professor asked for one fixed-size table). aria-hidden stops screen
// readers from announcing empty rows. Shared by the Dashboard and Patient
// Records tables, like Pagination.
export default function TableFillerRows({ rowsShown, pageSize, columnCount }) {
  const fillerCount = Math.max(0, pageSize - rowsShown);

  const fillerRows = [];
  for (let index = 0; index < fillerCount; index++) {
    fillerRows.push(
      <tr key={`filler-${index}`} aria-hidden="true" className={pagedTableRowClass}>
        <td colSpan={columnCount} />
      </tr>,
    );
  }

  return <>{fillerRows}</>;
}
