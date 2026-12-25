// Shared, provider-free CSV analysis. No customer identifiers or raw rows are
// retained in its result. The server action reparses the selected file.
export type IcpDimension = "industries" | "regions" | "services" | "size_bands";
export type IcpCount = { value: string; count: number };
export type IcpEvidence = {
  version: 1;
  dimensions: Record<IcpDimension, IcpCount[]>;
};
export type IcpAnalysis = {
  sample_size: number;
  source_evidence: IcpEvidence;
  suggestions: Record<IcpDimension, string>;
};

export class IcpCsvError extends Error {}

const MAX_BYTES = 256 * 1024;
const MAX_ROWS = 500;
const MAX_FIELD = 80;
const headers = ["industry", "region", "service", "size_band"] as const;

function parseRows(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let closedQuote = false;
  for (let index = 0; index < csv.length; index++) {
    const char = csv[index];
    if (quoted) {
      if (char === '"' && csv[index + 1] === '"') { field += '"'; index++; }
      else if (char === '"') { quoted = false; closedQuote = true; }
      else field += char;
    } else if (char === "," || char === "\n" || char === "\r") {
      row.push(field); field = ""; closedQuote = false;
      if (char !== ",") {
        if (row.some((part) => part.trim())) rows.push(row);
        row = [];
        if (char === "\r" && csv[index + 1] === "\n") index++;
      }
    } else if (char === '"' && field === "" && !closedQuote) {
      quoted = true;
    } else if (closedQuote && char !== " " && char !== "\t") {
      throw new IcpCsvError("A quoted CSV value has unexpected text after its closing quote.");
    } else if (char === '"') {
      throw new IcpCsvError("A CSV quote is malformed.");
    } else {
      field += char;
    }
    if (field.length > MAX_FIELD + 20) throw new IcpCsvError("A CSV value is too long.");
    if (rows.length > MAX_ROWS + 1) throw new IcpCsvError("Use at most 500 customer rows.");
  }
  if (quoted) throw new IcpCsvError("A quoted CSV value is not closed.");
  row.push(field);
  if (row.some((part) => part.trim())) rows.push(row);
  return rows;
}

function counts(values: string[]): IcpCount[] {
  const byKey = new Map<string, IcpCount>();
  for (const value of values) {
    if (!value) continue;
    const key = value.toLocaleLowerCase("en");
    const existing = byKey.get(key);
    if (existing) existing.count++;
    else byKey.set(key, { value, count: 1 });
  }
  return [...byKey.values()].sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

export function analyzeCustomerCsv(csv: string): IcpAnalysis {
  if (new TextEncoder().encode(csv).byteLength > MAX_BYTES)
    throw new IcpCsvError("The CSV must be 256 KB or smaller.");
  const rows = parseRows(csv.replace(/^\uFEFF/, ""));
  if (rows.length < 4) throw new IcpCsvError("Provide a header and at least three customer rows.");
  const header = rows.shift()!.map((item) => item.trim().toLocaleLowerCase("en"));
  if (new Set(header).size !== header.length || header.length < 3 || header.length > 4 ||
      !["industry", "region", "service"].every((item) => header.includes(item)) ||
      header.some((item) => !headers.includes(item as typeof headers[number])))
    throw new IcpCsvError("Use only the industry, region, service and optional size_band columns. Remove names, emails and other personal data.");
  if (rows.length > MAX_ROWS) throw new IcpCsvError("Use at most 500 customer rows.");

  const collected: Record<IcpDimension, string[]> = { industries: [], regions: [], services: [], size_bands: [] };
  for (const [index, row] of rows.entries()) {
    if (row.length !== header.length) throw new IcpCsvError(`Row ${index + 2} has the wrong number of columns.`);
    const values = Object.fromEntries(header.map((key, column) => [key, row[column].trim().replace(/\s+/g, " ")]));
    if (["industry", "region", "service"].some((key) => !values[key]))
      throw new IcpCsvError(`Row ${index + 2} needs industry, region and service.`);
    if (Object.values(values).some((item) => item.length > MAX_FIELD))
      throw new IcpCsvError(`Row ${index + 2} contains a value longer than 80 characters.`);
    collected.industries.push(values.industry);
    collected.regions.push(values.region);
    collected.services.push(values.service);
    if (values.size_band) collected.size_bands.push(values.size_band);
  }

  const dimensions = {
    industries: counts(collected.industries), regions: counts(collected.regions),
    services: counts(collected.services), size_bands: counts(collected.size_bands),
  };
  if (Object.values(dimensions).some((items) => items.length > 50))
    throw new IcpCsvError("A column has more than 50 distinct labels. Group similar categories and try again.");
  const suggestions = Object.fromEntries((Object.keys(dimensions) as IcpDimension[]).map((key) => [
    key,
    dimensions[key].filter((item) => item.count >= 2 && item.count / rows.length >= 0.3)
      .slice(0, 3).map((item) => item.value).join(", "),
  ])) as Record<IcpDimension, string>;
  return { sample_size: rows.length, source_evidence: { version: 1, dimensions }, suggestions };
}

export const SYNTHETIC_CUSTOMER_CSV = `industry,region,service,size_band
Retail,Mumbai,Shopify storefront,2-10
Retail,Mumbai,Shopify storefront,2-10
Hospitality,Pune,Website redesign,11-50
Retail,Mumbai,Shopify storefront,2-10
Hospitality,Pune,Website redesign,11-50`;
