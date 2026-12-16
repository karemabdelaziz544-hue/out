/**
 * RFC-4180 CSV builder with UTF-8 BOM so Arabic strings open cleanly in Excel.
 */

function neutralizeFormulaInjection(raw: string): string {
  // Preserve valid signed numbers like -150 or -12.5; neutralize formula triggers.
  if (/^[=+@\t\r]/.test(raw) || (/^-/.test(raw) && !/^-\d+(\.\d+)?$/.test(raw))) {
    return `'${raw}`;
  }
  return raw;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) {
    return "";
  }
  const str = typeof value === "number" ? String(value) : neutralizeFormulaInjection(String(value));
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvContent(
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
): string {
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(",");
  const dataLines = rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(","));
  return `\uFEFF${[headerLine, ...dataLines].join("\r\n")}`;
}

export function triggerCsvDownload(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
