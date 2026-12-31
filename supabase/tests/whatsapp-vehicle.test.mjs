import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const languageSource = await readFile(new URL("../../js/language.js", import.meta.url), "utf8");
const whatsappSource = await readFile(new URL("../../js/whatsapp.js", import.meta.url), "utf8");
const vehicle = { id: " AB&/车? 42 ", brand: "Toyota", model: "Alphard", year: 2023, priceMyr: 247000, mileageKm: 24000, transmission: "Automatic", status: "available" };
const settings = { contact: { whatsappEnabled: true, whatsappNumber: "60000000000", defaultWhatsAppMessage: "Hello, general enquiry." } };
function setup(language = "en") {
  const general = { removeAttribute(name) { delete this[name]; } };
  const inventory = { ...general, dataset: { whatsappVehicleId: vehicle.id } };
  const detail = { ...general };
  const selectors = { "[data-whatsapp]": [general], "[data-whatsapp-vehicle-link]": [inventory], "[data-whatsapp-vehicle-details]": [detail] };
  const listeners = new Map();
  const document = {
    documentElement: {},
    querySelectorAll: (selector) => selectors[selector] || [],
    addEventListener: (name, callback) => listeners.set(name, callback),
    dispatchEvent: (event) => listeners.get(event.type)?.(event)
  };
  const window = { localStorage: { getItem: () => language, setItem() {} }, JSToprecon: { getVehicleById: (id) => id === vehicle.id ? vehicle : undefined, siteSettings: { getSettings: () => settings } } };
  const sandbox = vm.createContext({window, document, Element: class {}, CustomEvent: class { constructor(type) { this.type = type; } }, URL, Intl, console});
  vm.runInContext(languageSource, sandbox);
  vm.runInContext(whatsappSource, sandbox);
  return { whatsapp: window.JSToprecon.whatsapp, i18n: window.JSToprecon.i18n, general, inventory, detail };
}
const messageOf = (href) => new URL(href).searchParams.get("text");
const getVehicleUrlFromMessage = (message) => new URL(message.split("\n").at(-1));

test("inventory and detail buttons prefill identical vehicle-specific messages with a public link", () => {
  const { whatsapp, inventory, detail, general } = setup();
  whatsapp.setVehicleDetails(vehicle);
  assert.equal(inventory.href, detail.href);
  assert.equal(new URL(inventory.href).pathname, "/60000000000");
  const msg = messageOf(inventory.href);
  for (const value of ["Toyota Alphard", "2023", "247,000", "24,000", "Automatic", "Available", "Vehicle link"]) assert.ok(msg.includes(value), value);
  const detailUrl = getVehicleUrlFromMessage(msg);
  assert.equal(detailUrl.origin, "https://js-toprecon.netlify.app");
  assert.equal(detailUrl.pathname, "/car-details.html");
  assert.equal(detailUrl.searchParams.get("vehicle"), vehicle.id);
  assert.equal(detailUrl.searchParams.size, 1);
  assert.equal(messageOf(general.href), "Hello, general enquiry.");
});

test("language refresh localizes the message but preserves the exact direct link", () => {
  const { whatsapp, i18n, inventory, detail } = setup();
  whatsapp.setVehicleDetails(vehicle);
  for (const [language, label] of [["zh", "车辆链接"], ["ms", "Pautan kenderaan"], ["en", "Vehicle link"]]) {
    i18n.setLanguage(language);
    const message = messageOf(inventory.href);
    assert.ok(message.includes(label));
    assert.equal(messageOf(detail.href), message);
    assert.equal(getVehicleUrlFromMessage(message).searchParams.get("vehicle"), vehicle.id);
  }
});

test("missing vehicle IDs or disabled / invalid WhatsApp settings do not produce misleading links", () => {
  const { whatsapp } = setup();
  assert.equal(whatsapp.createVehicleUrl({...vehicle, id:" "}), "");
  assert.equal(whatsapp.createVehicleUrl({...vehicle, id:null}), "");
  assert.equal(whatsapp.createVehicleUrl(vehicle, {contact:{whatsappEnabled:false, whatsappNumber:"60000000000"}}), "");
  assert.equal(whatsapp.createVehicleUrl(vehicle, {contact:{whatsappEnabled:true, whatsappNumber:"bad"}}), "");
});
