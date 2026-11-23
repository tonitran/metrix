// Ask the dev server for a company's size bucket (researched table → Wikidata).
// Resolves to { size, employees, source } or { size: null, error }.
export async function lookupCompanySize(company) {
  try {
    const r = await fetch(`/api/company-size?name=${encodeURIComponent(company)}`);
    return await r.json();
  } catch (e) {
    return { size: null, error: e.message };
  }
}
