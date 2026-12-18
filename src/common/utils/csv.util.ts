const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/**
 * Escapes a value for RFC 4180 CSV and neutralizes spreadsheet formula injection
 * (Excel / Google Sheets / LibreOffice) by prefixing cells starting with =, +, -, @, tab, or CR.
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let str = String(value);
  if (FORMULA_PREFIX.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvRow(values: unknown[]): string {
  return values.map((v) => escapeCsvCell(v)).join(",");
}
