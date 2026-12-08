const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");

const moduleExports = {};
const source = ts.transpileModule(
  readFileSync(`${__dirname}/../groceryTax.ts`, "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
).outputText;
vm.runInNewContext(source, { exports: moduleExports });

test("extracts state from store addresses and rejects unknown locations", () => {
  assert.equal(moduleExports.extractState("Kroger, 123 Main St, Norfolk, VA, 23508"), "VA");
  assert.equal(moduleExports.extractState("Norfolk, Virginia"), "VA");
  assert.equal(
    moduleExports.extractState("Synthetic sample data - not a real Kroger store, VA, 00000"),
    "VA"
  );
  assert.equal(moduleExports.extractState("Synthetic sample data - not a real store"), null);
});

test("applies state grocery tax and leaves known tax-free states untaxed", () => {
  assert.equal(moduleExports.groceryTaxRate("VA"), 0.01);
  assert.equal(moduleExports.groceryTaxRate("UT"), 0.03);
  assert.equal(moduleExports.groceryTaxRate("NY"), 0);
  assert.equal(moduleExports.groceryTaxRate(null), null);
  assert.equal(moduleExports.amountAfterGroceryTax(2.5, 0.01), 2.53);
  assert.equal(moduleExports.amountAfterGroceryTax(2.5, null), null);
});
