const stateCodes = new Set([
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "FL", "GA",
  "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD",
  "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ",
  "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC",
  "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY",
]);

const stateNames: Record<string, string> = {
  ALABAMA: "AL",
  ALASKA: "AK",
  ARIZONA: "AZ",
  ARKANSAS: "AR",
  CALIFORNIA: "CA",
  COLORADO: "CO",
  CONNECTICUT: "CT",
  DELAWARE: "DE",
  FLORIDA: "FL",
  GEORGIA: "GA",
  HAWAII: "HI",
  IDAHO: "ID",
  ILLINOIS: "IL",
  INDIANA: "IN",
  IOWA: "IA",
  KANSAS: "KS",
  KENTUCKY: "KY",
  LOUISIANA: "LA",
  MAINE: "ME",
  MARYLAND: "MD",
  MASSACHUSETTS: "MA",
  MICHIGAN: "MI",
  MINNESOTA: "MN",
  MISSISSIPPI: "MS",
  MISSOURI: "MO",
  MONTANA: "MT",
  NEBRASKA: "NE",
  NEVADA: "NV",
  "NEW HAMPSHIRE": "NH",
  "NEW JERSEY": "NJ",
  "NEW MEXICO": "NM",
  "NEW YORK": "NY",
  "NORTH CAROLINA": "NC",
  "NORTH DAKOTA": "ND",
  OHIO: "OH",
  OKLAHOMA: "OK",
  OREGON: "OR",
  PENNSYLVANIA: "PA",
  "RHODE ISLAND": "RI",
  "SOUTH CAROLINA": "SC",
  "SOUTH DAKOTA": "SD",
  TENNESSEE: "TN",
  TEXAS: "TX",
  UTAH: "UT",
  VERMONT: "VT",
  VIRGINIA: "VA",
  WASHINGTON: "WA",
  "WEST VIRGINIA": "WV",
  WISCONSIN: "WI",
  WYOMING: "WY",
};

// State grocery-tax portions for 2026; local taxes are not included.
const taxableGroceryRates: Record<string, number> = {
  AL: 0.02,
  HI: 0.04,
  ID: 0.06,
  MS: 0.04,
  OK: 0.045,
  SD: 0.042,
  TN: 0.04,
  UT: 0.03,
  VA: 0.01,
};

export function extractState(location: string): string | null {
  const parts = location.split(",").map((part) => part.trim()).filter(Boolean);
  let lastPart = parts.at(-1);
  if (lastPart && /^\d{5}(?:-\d{4})?$/.test(lastPart) && parts.length > 1) {
    lastPart = parts.at(-2);
  }
  const candidate = lastPart
    ?.replace(/\s+\d{5}(?:-\d{4})?$/, "")
    .trim()
    .toUpperCase();
  if (!candidate) return null;

  if (stateCodes.has(candidate)) return candidate;
  return stateNames[candidate] ?? null;
}

export function groceryTaxRate(state: string | null): number | null {
  if (!state) return null;
  const code = state.trim().toUpperCase();
  if (!stateCodes.has(code)) return null;
  return taxableGroceryRates[code] ?? 0;
}

export function amountAfterGroceryTax(
  amount: number,
  rate: number | null
): number | null {
  if (rate === null || !Number.isFinite(amount)) return null;
  return Math.round((amount * (1 + rate) + Number.EPSILON) * 100) / 100;
}
