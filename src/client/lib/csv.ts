// playbook-seam: pure RFC 4180 CSV serializer avoids bundling papaparse into the root chunk
export type CsvValue = string | number | boolean | null | undefined;

export type ExportValue = string | number | boolean;

function quoteCsvCell(value: ExportValue): string {
  return `"${String(value).replaceAll('"', '""')}"`;
}

export function buildCsv(headers: string[], rows: CsvValue[][]): string {
  const headerLine = headers.map((header) => quoteCsvCell(header)).join(",");
  const dataLines = rows.map((row) =>
    row
      .map((value) => quoteCsvCell(normalizeExportValue(value ?? "")))
      .join(","),
  );
  return dataLines.length > 0
    ? `${headerLine}\n${dataLines.join("\n")}`
    : headerLine;
}

export function normalizeExportValue(value: CsvValue): ExportValue {
  const normalized =
    typeof value === "number" ? roundExportNumber(value) : value;
  return sanitizeCsvValue(normalized ?? "");
}

function roundExportNumber(value: number): number {
  if (!Number.isFinite(value)) return value;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

// Prevent CSV/TSV injection (formula injection) by prefixing dangerous
// characters with a single quote. See OWASP guidance:
// https://owasp.org/www-community/attacks/CSV_Injection
function sanitizeCsvValue(
  value: string | number | boolean,
): string | number | boolean {
  if (typeof value !== "string" || value.length === 0) {
    return value;
  }

  if (["=", "+", "-", "@", "\t", "\r", "\n"].includes(value[0])) {
    return `'${value}`;
  }

  return value;
}
