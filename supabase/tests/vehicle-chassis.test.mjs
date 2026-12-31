import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../../js/vehicle-details.js", import.meta.url), "utf8");
const html = await readFile(new URL("../../car-details.html", import.meta.url), "utf8");
const language = await readFile(new URL("../../js/language.js", import.meta.url), "utf8");
const vehicle = {id: " ChAsSiS-001<& ", brand: "Test", model: "Vehicle", year: 2023, priceMyr: 100000, mileageKm: 20000, transmission: "Automatic", status: "available", features: [], images: []};

const run = async (candidate) => {
  class Element {
    constructor() { this.dataset = {}; this.hidden = false; this.textContent = ""; this.classList = {add(){}, remove(){}}; }
    addEventListener() {}
    setAttribute() {}
    replaceWith() {}
    replaceChildren() {}
    append() {}
  }
  const selectors = new Map();
  const handlers = new Map();
  const page = {querySelector(s) { if (!selectors.has(s)) selectors.set(s, new Element()); return selectors.get(s); }};
  const document = {
    querySelector(s) { return s === ".details-page" ? page : null; },
    createElement() { return new Element(); },
    addEventListener(type, callback) { handlers.set(type, callback); }
  };
  const logs = [], starts = [];
  const window = {location: {search:"?vehicle=lookup-alias"}, JSToprecon: {
    i18n: {t:key => key, getLanguage:() => "en"},
    vehiclesReady: Promise.resolve([candidate]), getVehicleById:() => candidate,
    siteAnalytics: {startVehicleViewTimer:id => starts.push(id)}
  }};
  await vm.runInNewContext(source, {window, document, Element, URLSearchParams, Intl, console:{error:(...args)=>logs.push(args)}});
  return {selectors, handlers, logs, starts};
};

test("vehicle detail summary contains a localized chassis label and renders the exact database ID", async () => {
  const summary = html.split('<div class="details-summary">')[1].split('</div>')[0];
  assert.ok(summary.includes('data-i18n="details.chassisNumber"'));
  assert.ok(summary.includes('data-vehicle-chassis'));
  for (const label of ["Chassis Number:", "车架号：", "Nombor casis:"]) assert.ok(language.includes(`chassisNumber: "${label}"`));
  const page = await run(vehicle);
  assert.equal(page.logs.length, 0);
  assert.equal(page.selectors.get("[data-vehicle-chassis]").textContent, vehicle.id);
  assert.equal(page.selectors.get("[data-vehicle-content]").hidden, false);
  assert.deepEqual(page.starts, [vehicle.id]);
  page.handlers.get("languagechange")();
  assert.equal(page.selectors.get("[data-vehicle-chassis]").textContent, vehicle.id);
});

test("invalid vehicle data does not display a chassis ID or start tracking", async () => {
  const page = await run({...vehicle, id: " "});
  assert.equal(page.selectors.get("[data-vehicle-chassis]").textContent, "");
  assert.equal(page.selectors.get("[data-vehicle-content]").hidden, true);
  assert.deepEqual(page.starts, []);
});
