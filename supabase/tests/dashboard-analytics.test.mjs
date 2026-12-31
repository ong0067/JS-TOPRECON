import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const trackerUrl = new URL("../../js/site-analytics.js", import.meta.url);

const createTrackingPage = async (href, invocationError = null) => {
  const source = await readFile(trackerUrl, "utf8");
  const calls = [];
  const errors = [];
  const timers = new Map();
  const documentListeners = new Map();
  const windowListeners = new Map();
  let now = 0;
  let nextTimerId = 0;
  const document = {
    visibilityState: "visible",
    addEventListener(name, callback) {
      documentListeners.set(name, callback);
    }
  };
  const window = {
    location: { href },
    performance: { now: () => now },
    addEventListener(name, callback) {
      windowListeners.set(name, callback);
    },
    setTimeout(callback, delay) {
      const id = ++nextTimerId;
      timers.set(id, { callback, due: now + delay });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    JSToprecon: {
      supabaseClient: {
        functions: {
          async invoke(name, options) {
            calls.push({ name, body: options.body });
            return { data: null, error: invocationError };
          }
        },
        rpc() {
          throw new Error("The browser tracker must not call tracking RPCs directly.");
        }
      }
    }
  };

  vm.runInNewContext(source, {
    window,
    document,
    URL,
    console: { error: (...args) => errors.push(args) }
  });

  const advance = async (milliseconds) => {
    const target = now + milliseconds;
    while (true) {
      const next = [...timers.entries()]
        .sort((first, second) => first[1].due - second[1].due)[0];
      if (!next || next[1].due > target) {
        break;
      }
      now = next[1].due;
      timers.delete(next[0]);
      next[1].callback();
      await Promise.resolve();
    }
    now = target;
    await Promise.resolve();
  };

  const setVisibility = async (state) => {
    document.visibilityState = state;
    documentListeners.get("visibilitychange")?.();
    await Promise.resolve();
  };

  return {
    calls,
    errors,
    timers,
    tracker: window.JSToprecon.siteAnalytics,
    advance,
    setVisibility,
    pagehide: () => windowListeners.get("pagehide")?.(),
    pageshow: (persisted = true) => windowListeners.get("pageshow")?.({ persisted })
  };
};

const getVehicleTrackingStarts = async (vehicle) => {
  const detailsUrl = new URL("../../js/vehicle-details.js", import.meta.url);
  const source = await readFile(detailsUrl, "utf8");
  const starts = [];
  const page = {
    querySelector() {
      return {
        hidden: false,
        textContent: "",
        addEventListener() {}
      };
    }
  };
  const document = {
    querySelector(selector) {
      return selector === ".details-page" ? page : null;
    },
    addEventListener() {}
  };
  const window = {
    location: { search: "?vehicle=vehicle-42" },
    JSToprecon: {
      i18n: { t: (key) => key },
      vehiclesReady: Promise.resolve([vehicle]),
      getVehicleById: () => vehicle,
      siteAnalytics: {
        startVehicleViewTimer(vehicleId) {
          starts.push(vehicleId);
        }
      }
    }
  };

  await vm.runInNewContext(source, {
    window,
    document,
    URLSearchParams,
    console: { error() {} }
  });
  return starts;
};

test("ordinary pages record once only after 60 visible seconds", async () => {
  const page = await createTrackingPage("https://dealer.example/index.html");
  await page.advance(59_000);
  assert.equal(page.calls.length, 0);
  await page.advance(1_000);
  assert.equal(page.calls.length, 1);
  assert.equal(page.calls[0].name, "record-analytics");
  assert.equal(page.calls[0].body.eventType, "page_view");
  await page.advance(120_000);
  assert.equal(page.calls.length, 1);
});

test("all four public page routes qualify while vehicle details do not count as a page view", async () => {
  for (const [pagePath, pageType] of [
    ["index.html", "home"],
    ["inventory.html", "inventory"],
    ["about.html", "about"],
    ["contact.html", "contact"]
  ]) {
    const page = await createTrackingPage(`https://dealer.example/${pagePath}`);
    await page.advance(60_000);
    assert.equal(page.calls.length, 1, pagePath);
    assert.equal(page.calls[0].body.pageType, pageType);
    assert.equal(page.calls[0].body.pagePath, pagePath);
  }

  const root = await createTrackingPage("https://dealer.example/");
  await root.advance(60_000);
  assert.equal(root.calls.length, 1);
  assert.equal(root.calls[0].body.pageType, "home");
  assert.equal(root.calls[0].body.pagePath, "index.html");

  const details = await createTrackingPage("https://dealer.example/car-details.html?vehicle=vehicle-42");
  await details.advance(60_000);
  assert.equal(details.calls.length, 0);

  const inventory = await createTrackingPage("https://dealer.example/inventory.html");
  assert.equal(inventory.tracker.startVehicleViewTimer("vehicle-42"), false);
  await inventory.advance(20_000);
  assert.equal(inventory.calls.filter((call) => call.body.eventType === "vehicle_view").length, 0);
});

test("extensionless hosted routes send the same canonical analytics payloads", async () => {
  for (const [route, pageType] of [
    ["index", "home"], ["inventory", "inventory"], ["about", "about"], ["contact", "contact"]
  ]) {
    const page = await createTrackingPage(`https://dealer.example/${route}`);
    await page.advance(60_000);
    assert.equal(page.calls.length, 1, route);
    assert.equal(page.calls[0].body.pagePath, `${route}.html`);
    assert.equal(page.calls[0].body.pageType, pageType);
  }
  const details = await createTrackingPage("https://dealer.example/car-details?vehicle=vehicle-42");
  assert.equal(details.tracker.startVehicleViewTimer("vehicle-42"), true);
  await details.advance(60_000);
  assert.equal(details.calls.length, 1);
  assert.equal(details.calls[0].body.eventType, "vehicle_view");
  assert.equal(details.calls[0].body.pagePath, "car-details.html");
  const unknown = await createTrackingPage("https://dealer.example/admin/");
  await unknown.advance(60_000);
  assert.equal(unknown.calls.length, 0);
});

test("vehicle views require 10 visible seconds and only one call per page entry", async () => {
  const page = await createTrackingPage("https://dealer.example/car-details.html?vehicle=vehicle-42");
  assert.equal(page.tracker.startVehicleViewTimer(" vehicle-42 "), true);
  assert.equal(page.tracker.startVehicleViewTimer(" vehicle-42 "), false);
  await page.advance(9_000);
  assert.equal(page.calls.filter((call) => call.body.eventType === "vehicle_view").length, 0);
  await page.advance(1_000);
  const vehicleCalls = page.calls.filter((call) => call.body.eventType === "vehicle_view");
  assert.equal(vehicleCalls.length, 1);
  assert.equal(vehicleCalls[0].body.vehicleId, " vehicle-42 ");
  assert.equal(vehicleCalls[0].body.pagePath, "car-details.html");
  await page.advance(30_000);
  assert.equal(page.calls.filter((call) => call.body.eventType === "vehicle_view").length, 1);
});

test("hidden time pauses both page and vehicle qualification timers", async () => {
  const page = await createTrackingPage("https://dealer.example/index.html");
  await page.advance(30_000);
  await page.setVisibility("hidden");
  await page.advance(90_000);
  assert.equal(page.calls.length, 0);
  await page.setVisibility("visible");
  await page.advance(29_999);
  assert.equal(page.calls.length, 0);
  await page.advance(1);
  assert.equal(page.calls.filter((call) => call.body.eventType === "page_view").length, 1);

  const details = await createTrackingPage("https://dealer.example/car-details.html?vehicle=vehicle-42");
  details.tracker.startVehicleViewTimer("vehicle-42");
  await details.advance(4_000);
  await details.setVisibility("hidden");
  await details.advance(60_000);
  assert.equal(details.calls.length, 0);
  await details.setVisibility("visible");
  await details.advance(5_999);
  assert.equal(details.calls.length, 0);
  await details.advance(1);
  assert.equal(details.calls.filter((call) => call.body.eventType === "vehicle_view").length, 1);
});

test("pagehide clears pending qualification and a refreshed detail page starts over", async () => {
  const previousEntry = await createTrackingPage("https://dealer.example/car-details.html?vehicle=vehicle-42");
  previousEntry.tracker.startVehicleViewTimer("vehicle-42");
  await previousEntry.advance(9_000);
  previousEntry.pagehide();
  assert.equal(previousEntry.timers.size, 0);
  assert.equal(previousEntry.calls.length, 0);

  const refreshedEntry = await createTrackingPage("https://dealer.example/car-details.html?vehicle=vehicle-42");
  refreshedEntry.tracker.startVehicleViewTimer("vehicle-42");
  await refreshedEntry.advance(9_000);
  assert.equal(refreshedEntry.calls.length, 0);
  await refreshedEntry.advance(1_000);
  assert.equal(refreshedEntry.calls.filter((call) => call.body.eventType === "vehicle_view").length, 1);
});

test("failed vehicle data load does not arm a vehicle view timer", async () => {
  const invalidVehicle = {
    id: "vehicle-42",
    brand: "",
    model: "Model",
    year: 2020,
    priceMyr: 1000,
    mileageKm: 1000,
    transmission: "Automatic",
    status: "available",
    features: []
  };
  assert.deepEqual(await getVehicleTrackingStarts(invalidVehicle), []);
});

test("Edge Function failure is logged without throwing or blocking page use", async () => {
  const page = await createTrackingPage(
    "https://dealer.example/about.html",
    { message: "mock unavailable" }
  );
  await page.advance(60_000);
  for (let tick = 0; tick < 4; tick += 1) {
    await Promise.resolve();
  }
  assert.equal(page.calls.length, 1);
  assert.equal(page.errors.length, 1);
});

test("a different vehicle ID cannot restart tracking within the same detail entry", async () => {
  const page = await createTrackingPage("https://dealer.example/car-details.html?vehicle=vehicle-42");
  assert.equal(page.tracker.startVehicleViewTimer("vehicle-42"), true);
  await page.advance(10_000);
  assert.equal(page.tracker.startVehicleViewTimer("vehicle-99"), false);
  await page.advance(30_000);
  assert.equal(page.calls.length, 1);
  assert.equal(page.calls[0].body.vehicleId, "vehicle-42");
});

test("pagehide prevents a visibility event from restarting pending tracking; BFCache re-entry qualifies anew", async () => {
  const page = await createTrackingPage("https://dealer.example/JS-TOPRECON/");
  await page.advance(59_000);
  page.pagehide();
  await page.setVisibility("visible");
  await page.advance(120_000);
  assert.equal(page.calls.length, 0);
  page.pageshow();
  await page.advance(59_999);
  assert.equal(page.calls.length, 0);
  await page.advance(1);
  assert.equal(page.calls.length, 1);
  page.pagehide();
  page.pageshow();
  await page.advance(60_000);
  assert.equal(page.calls.length, 2);
});
