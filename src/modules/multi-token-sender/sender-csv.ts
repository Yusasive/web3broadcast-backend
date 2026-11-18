/** CSV cell with RFC 4180 quoting, neutralising spreadsheet formula injection from user-supplied text. */
export const csvCell = (v: unknown): string => {
  const s = String(v ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
