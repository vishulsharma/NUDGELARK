import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeCustomerCsv, IcpCsvError, SYNTHETIC_CUSTOMER_CSV } from "../server/customer-icp-core.ts";

test("synthetic sample yields transparent frequency suggestions", () => {
  const result = analyzeCustomerCsv(SYNTHETIC_CUSTOMER_CSV);
  assert.equal(result.sample_size, 5);
  assert.equal(result.source_evidence.dimensions.industries[0].value, "Retail");
  assert.equal(result.source_evidence.dimensions.industries[0].count, 3);
  assert.equal(result.suggestions.industries, "Retail, Hospitality");
  assert.equal(result.suggestions.regions, "Mumbai, Pune");
});

test("quoted commas, escaped quotes and CRLF are parsed as data", () => {
  const csv = 'industry,region,service\r\n"Retail, apparel",Mumbai,"Web ""design"""\r\n"Retail, apparel",Mumbai,"Web ""design"""\r\nHospitality,Pune,SEO\r\n';
  const result = analyzeCustomerCsv(csv);
  assert.equal(result.sample_size, 3);
  assert.equal(result.source_evidence.dimensions.industries[0].value, "Retail, apparel");
  assert.equal(result.suggestions.services, 'Web "design"');
});

test("a unique trait or missing size band does not become a suggestion", () => {
  const result = analyzeCustomerCsv("industry,region,service,size_band\nRetail,Mumbai,SEO,\nRetail,Pune,SEO,\nHospitality,Delhi,Design,\n");
  assert.equal(result.suggestions.industries, "Retail");
  assert.equal(result.suggestions.regions, "");
  assert.equal(result.suggestions.size_bands, "");
});

test("personal-data columns, malformed rows and short samples are refused", () => {
  for (const csv of [
    "name,industry,region,service\nA,Retail,Mumbai,SEO\nB,Retail,Mumbai,SEO\nC,Retail,Mumbai,SEO",
    "industry,region,service\nRetail,Mumbai,SEO\nRetail,Mumbai,SEO",
    "industry,region,service\nRetail,Mumbai,SEO\nRetail,Mumbai\nRetail,Mumbai,SEO",
    'industry,region,service\n"Retail,Mumbai,SEO\nRetail,Mumbai,SEO\nRetail,Mumbai,SEO',
  ]) assert.throws(() => analyzeCustomerCsv(csv), IcpCsvError);
});

test("file and row limits stop overlarge inputs", () => {
  const header = "industry,region,service\n";
  assert.throws(() => analyzeCustomerCsv(header + "Retail,Mumbai,SEO\n".repeat(501)), IcpCsvError);
  assert.throws(() => analyzeCustomerCsv(header + "Retail,Mumbai," + "x".repeat(256 * 1024)), IcpCsvError);
  assert.throws(() => analyzeCustomerCsv(header + Array.from({ length: 51 }, (_, i) => `Industry ${i},Mumbai,SEO\n`).join("")), IcpCsvError);
});
