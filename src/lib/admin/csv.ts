/** Quote every cell and neutralise spreadsheet formulas. */
export function csv(rows: (string | number | null)[][]): string {
  return rows.map((row) => row.map((value) => {
    let text = value === null ? "" : String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
    return `"${text.replace(/"/g, '""')}"`;
  }).join(",")).join("\r\n") + "\r\n";
}
