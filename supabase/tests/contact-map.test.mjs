import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../../js/site-settings.js", import.meta.url), "utf8");
const markup = await readFile(new URL("../../contact.html", import.meta.url), "utf8");
const legacyMap = "https://maps.app.goo.gl/K7MUtXirZtwBCoYB6";

function makePreview(storedContact) {
  let stored = storedContact ? JSON.stringify({ contact: storedContact }) : null;
  const selectors = new Map();
  for (const name of ["maps-link", "directions-link", "map-embed", "map-preview-unavailable"]) {
    const attributes = new Map();
    selectors.set(`[data-site-${name}]`, {
      hidden: true,
      getAttribute: (name) => attributes.get(name) ?? null,
      setAttribute: (name, value) => attributes.set(name, value),
      removeAttribute: (name) => attributes.delete(name)
    });
  }
  const window = {
    localStorage: {
      getItem: () => stored,
      setItem: (_, value) => { stored = value; },
      removeItem: () => { stored = null; }
    },
    addEventListener() {}
  };
  const document = {
    title: "Contact | JS TOPRECON",
    documentElement: { style: { setProperty() {} } },
    querySelector: () => null,
    querySelectorAll: (selector) => selectors.has(selector) ? [selectors.get(selector)] : [],
    addEventListener() {},
    dispatchEvent() {}
  };
  vm.runInNewContext(source, { window, document, URL, console, CustomEvent: class {} });
  return { api: window.JSToprecon.siteSettings, node: name => selectors.get(`[data-site-${name}]`) };
}

test("Gmail button opens the functioning enquiry form without exposing the recipient", () => {
  assert.match(markup, /class="contact-card__gmail" href="#contact-enquiry"/);
  assert.match(markup, /id="contact-enquiry"/);
  assert.match(markup, /name="customer-enquiry"/);
  assert.doesNotMatch(markup, /data-site-email|mailto:/);
});

test("default contact page embeds a Google Maps share URL and offers navigation", () => {
  const { api, node } = makePreview();
  const { contact } = api.getSettings();
  const frame = node("map-embed");
  const url = new URL(frame.getAttribute("src"));
  assert.equal(url.origin, "https://www.google.com");
  assert.equal(url.pathname, "/maps/embed");
  assert.ok(url.searchParams.get("pb").includes("38, Jalan Kemajuan, Seksyen 13"));
  assert.equal(frame.hidden, false);
  assert.equal(node("map-preview-unavailable").hidden, true);
  assert.equal(node("maps-link").href, contact.googleMapsUrl);
  assert.match(new URL(node("directions-link").href).searchParams.get("destination"), /38, Jalan Kemajuan, Seksyen 13/);
  assert.match(markup, /<iframe[^>]*data-site-map-embed[^>]*loading="lazy"/);
});

test("legacy incorrect default maps link is replaced even in an existing local preview", () => {
  const { api, node } = makePreview({ googleMapsUrl: legacyMap });
  assert.notEqual(api.getSettings().contact.googleMapsUrl, legacyMap);
  assert.equal(node("map-embed").hidden, false);
});

test("changing company address clears the old default map and preserves address-based directions", () => {
  const { api, node } = makePreview();
  const contact = api.saveLocalPreview({ contact: { address: "New business location" } }).contact;
  assert.equal(contact.googleMapsEmbedUrl, "");
  assert.equal(contact.googleMapsUrl, "");
  assert.equal(node("map-embed").hidden, true);
  assert.equal(node("map-embed").getAttribute("src"), null);
  assert.equal(node("maps-link").hidden, false);
  assert.equal(new URL(node("maps-link").href).searchParams.get("query"), "New business location");
  assert.equal(node("map-preview-unavailable").hidden, false);
});

test("changing the default map link does not leave the default embed in place", () => {
  const { api, node } = makePreview();
  api.saveLocalPreview({ contact: { googleMapsUrl: "https://www.google.com/maps/search/?api=1&query=NewLocation" } });
  assert.equal(node("map-embed").hidden, true);
});

test("custom valid embed is retained and an arbitrary frame URL is rejected", () => {
  const { api, node } = makePreview({
    address: "New business location",
    googleMapsEmbedUrl: "https://www.google.com/maps/embed?pb=custom"
  });
  assert.equal(node("map-embed").hidden, false);
  assert.throws(() => api.saveLocalPreview({ contact: { googleMapsEmbedUrl: "https://example.org/maps/embed?pb=custom" } }), /Google Maps embed URL/);
  const invalid = makePreview({ googleMapsEmbedUrl: "https://example.org/maps/embed?pb=custom" });
  assert.equal(invalid.node("map-embed").hidden, true);
});
