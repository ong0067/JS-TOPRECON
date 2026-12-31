(async () => {
  const page = document.querySelector(".details-page");
  if (!page) {
    return;
  }

  const selectors = {
    statusMessage: "[data-detail-status]",
    content: "[data-vehicle-content]",
    notFound: "[data-not-found]",
    notFoundTitle: "#not-found-title",
    notFoundDescription: "[data-not-found-description]",
    title: "[data-vehicle-title]",
    price: "[data-vehicle-price]",
    chassis: "[data-vehicle-chassis]",
    vehicleStatus: "[data-vehicle-status]",
    specifications: "[data-vehicle-specifications]",
    features: "[data-vehicle-features]",
    emptyFeatures: "[data-empty-features]",
    mainImage: "[data-gallery-main]",
    thumbnails: "[data-gallery-thumbnails]",
    relatedVehicles: "[data-related-vehicles]"
  };
  const elements = Object.fromEntries(
    Object.entries(selectors).map(([name, selector]) => [name, page.querySelector(selector)])
  );
  const missingElements = Object.entries(elements)
    .filter(([, element]) => !element)
    .map(([name]) => name);

  if (missingElements.length > 0) {
    console.error(`Vehicle details initialization aborted; missing required elements: ${missingElements.join(", ")}.`);
    return;
  }

  const namespace = window.JSToprecon;
  const i18n = namespace && namespace.i18n;
  if (!i18n) {
    console.error("Vehicle details translations are unavailable; load js/language.js before js/vehicle-details.js.");
    return;
  }

  const translate = (key, values) => i18n.t(key, values);
  const validStatuses = new Set(["available", "reserved", "sold"]);
  const validTransmissions = new Set(["Automatic", "Manual"]);
  const localeByLanguage = { en: "en-MY", zh: "zh-CN", ms: "ms-MY" };
  const getLocale = () => localeByLanguage[i18n.getLanguage()] || "en-MY";
  const createNumberFormat = () => new Intl.NumberFormat(getLocale());
  const createCurrencyFormat = () => new Intl.NumberFormat(getLocale(), {
    style: "currency",
    currency: "MYR",
    maximumFractionDigits: 0
  });
  const normalizeVehicleId = (id) => id.trim().toLowerCase();
  const transmissionKeys = {
    Automatic: "inventory.automatic",
    Manual: "inventory.manual"
  };
  const translateTransmission = (value) => (
    transmissionKeys[value] ? translate(transmissionKeys[value]) : value
  );
  const isValidVehicleData = (candidate) => (
    candidate !== null
      && typeof candidate === "object"
      && typeof candidate.id === "string"
      && candidate.id.trim() !== ""
      && typeof candidate.brand === "string"
      && candidate.brand.trim() !== ""
      && typeof candidate.model === "string"
      && candidate.model.trim() !== ""
      && Number.isInteger(candidate.year)
      && candidate.year >= 1900
      && candidate.year <= 2100
      && Number.isFinite(candidate.priceMyr)
      && candidate.priceMyr >= 0
      && Number.isFinite(candidate.mileageKm)
      && candidate.mileageKm >= 0
      && validTransmissions.has(candidate.transmission)
      && validStatuses.has(candidate.status)
      && Array.isArray(candidate.features)
      && candidate.features.every((feature) => typeof feature === "string")
  );

  let vehicles = [];
  let vehicle = null;
  let dataState = "loading";
  let selectedImagePath = null;
  let activeImageEntries = [];
  const imageUrlCache = new Map();
  const failedImagePaths = new Set();

  const showStatusMessage = (key) => {
    elements.statusMessage.textContent = translate(key);
    elements.statusMessage.hidden = false;
    elements.content.hidden = true;
    elements.notFound.hidden = true;
  };

  const showNotFound = () => {
    const isEmpty = dataState === "empty";
    elements.statusMessage.hidden = true;
    elements.content.hidden = true;
    elements.notFound.hidden = false;
    elements.notFoundTitle.textContent = translate(
      isEmpty ? "details.emptyInventoryTitle" : "details.notFoundTitle"
    );
    elements.notFoundDescription.textContent = translate(
      isEmpty ? "details.emptyInventoryDescription" : "details.notFoundDescription"
    );
  };

  const createElement = (tagName, className, text) => {
    const element = document.createElement(tagName);
    if (className) {
      element.className = className;
    }
    if (text !== undefined) {
      element.textContent = text;
    }
    return element;
  };

  const resolveImageUrl = (storagePath) => {
    if (typeof storagePath !== "string" || !storagePath.trim()) {
      return null;
    }
    if (imageUrlCache.has(storagePath)) {
      return imageUrlCache.get(storagePath);
    }

    const resolver = namespace.resolveVehicleImageUrl;
    if (typeof resolver !== "function") {
      console.error("[JSToprecon] Vehicle image URL resolver is unavailable.");
      imageUrlCache.set(storagePath, null);
      return null;
    }

    const url = resolver(storagePath);
    const resolvedUrl = typeof url === "string" && url.trim() ? url : null;
    imageUrlCache.set(storagePath, resolvedUrl);
    return resolvedUrl;
  };

  const getVehicleImageEntries = (candidate) => {
    const paths = Array.isArray(candidate.images) ? [...candidate.images] : [];
    if (
      typeof candidate.mainImage === "string"
      && candidate.mainImage.trim()
      && !paths.includes(candidate.mainImage)
    ) {
      paths.unshift(candidate.mainImage);
    }

    const seenPaths = new Set();
    return paths.reduce((entries, storagePath) => {
      if (
        typeof storagePath !== "string"
        || !storagePath.trim()
        || seenPaths.has(storagePath)
        || failedImagePaths.has(storagePath)
      ) {
        return entries;
      }
      seenPaths.add(storagePath);
      const url = resolveImageUrl(storagePath);
      if (url) {
        entries.push({ path: storagePath, url });
      }
      return entries;
    }, []);
  };

  const replaceMainImage = (element) => {
    elements.mainImage.replaceWith(element);
    elements.mainImage = element;
  };

  const createMainImagePlaceholder = (vehicleName) => {
    const placeholder = createElement(
      "div",
      "vehicle-image-placeholder details-gallery__main",
      translate("details.imageComingSoon")
    );
    placeholder.dataset.galleryMain = "";
    placeholder.setAttribute("role", "img");
    placeholder.setAttribute("aria-label", translate("details.imageAlt", { vehicle: vehicleName }));
    return placeholder;
  };

  const createThumbnailPlaceholder = (vehicleName, index) => {
    const placeholder = createElement(
      "div",
      "vehicle-image-placeholder details-gallery__thumbnail",
      translate("details.thumbnail")
    );
    placeholder.setAttribute("role", "img");
    placeholder.setAttribute("aria-label", translate("details.thumbnailAlt", {
      number: index + 1,
      vehicle: vehicleName
    }));
    return placeholder;
  };

  const createThumbnailButton = (entry, index, vehicleName) => {
    const button = createElement("button", "details-gallery__thumbnail");
    button.type = "button";
    button.dataset.galleryImage = entry.path;
    button.setAttribute("aria-label", translate("details.thumbnailPhotoAlt", {
      number: index + 1,
      vehicle: vehicleName
    }));
    button.setAttribute("aria-pressed", String(entry.path === selectedImagePath));

    const image = createElement("img", "vehicle-image details-gallery__thumbnail-image");
    image.alt = "";
    image.setAttribute("aria-hidden", "true");
    image.loading = "lazy";
    image.decoding = "async";
    image.addEventListener("error", () => {
      failedImagePaths.add(entry.path);
      renderGallery(vehicleName);
    }, { once: true });
    image.src = entry.url;
    button.append(image);
    return button;
  };

  const renderGallery = (vehicleName) => {
    activeImageEntries = getVehicleImageEntries(vehicle);
    const selectionFailed = selectedImagePath && failedImagePaths.has(selectedImagePath);
    let selectedEntry = activeImageEntries.find((entry) => entry.path === selectedImagePath);

    if (!selectedEntry && !selectionFailed) {
      selectedEntry = activeImageEntries.find((entry) => entry.path === vehicle.mainImage)
        || activeImageEntries[0]
        || null;
      selectedImagePath = selectedEntry?.path || null;
    }

    if (!selectedEntry || selectionFailed) {
      replaceMainImage(createMainImagePlaceholder(vehicleName));
    } else {
      const image = createElement("img", "vehicle-image details-gallery__main");
      image.dataset.galleryMain = "";
      image.alt = translate("details.vehiclePhotoAlt", { vehicle: vehicleName });
      image.decoding = "async";
      image.addEventListener("error", () => {
        failedImagePaths.add(selectedEntry.path);
        renderGallery(vehicleName);
      }, { once: true });
      replaceMainImage(image);
      image.src = selectedEntry.url;
    }

    const thumbnails = activeImageEntries.length
      ? activeImageEntries.map((entry, index) => createThumbnailButton(entry, index, vehicleName))
      : Array.from({ length: 3 }, (_, index) => createThumbnailPlaceholder(vehicleName, index));
    elements.thumbnails.replaceChildren(...thumbnails);
  };

  const addSpecification = (label, value) => {
    const item = createElement("div", "details-specification");
    item.append(
      createElement("dt", "details-specification__label", label),
      createElement("dd", "details-specification__value", value)
    );
    elements.specifications.append(item);
  };

  const createRelatedImagePlaceholder = (vehicleName) => {
    const placeholder = createElement(
      "div",
      "vehicle-image-placeholder details-related__image",
      translate("details.imageComingSoonLabel")
    );
    placeholder.setAttribute("role", "img");
    placeholder.setAttribute("aria-label", translate("details.imageAlt", { vehicle: vehicleName }));
    return placeholder;
  };

  const createRelatedImage = (relatedVehicle, vehicleName) => {
    const storagePath = relatedVehicle.mainImage;
    const url = resolveImageUrl(storagePath);
    if (!url || failedImagePaths.has(storagePath)) {
      return createRelatedImagePlaceholder(vehicleName);
    }

    const image = createElement("img", "vehicle-image details-related__image");
    image.alt = translate("details.vehiclePhotoAlt", { vehicle: vehicleName });
    image.loading = "lazy";
    image.decoding = "async";
    image.addEventListener("error", () => {
      failedImagePaths.add(storagePath);
      image.replaceWith(createRelatedImagePlaceholder(vehicleName));
    }, { once: true });
    image.src = url;
    return image;
  };

  const createRelatedCard = (relatedVehicle, currencyFormat) => {
    const card = createElement("article", "card details-related__card");
    const vehicleName = `${relatedVehicle.brand} ${relatedVehicle.model}`;
    const image = createRelatedImage(relatedVehicle, vehicleName);

    const body = createElement("div", "details-related__body");
    body.append(
      createElement("h3", "details-related__name", vehicleName),
      createElement(
        "p",
        "details-related__meta",
        `${relatedVehicle.year} · ${translateTransmission(relatedVehicle.transmission)}`
      ),
      createElement("p", "details-related__price", currencyFormat.format(relatedVehicle.priceMyr))
    );

    const link = createElement("a", "button button--secondary details-related__link", translate("details.viewDetails"));
    link.href = `car-details.html?vehicle=${encodeURIComponent(relatedVehicle.id)}`;
    link.setAttribute("aria-label", translate("details.viewVehicle", { vehicle: vehicleName }));
    body.append(link);
    card.append(image, body);
    return card;
  };

  elements.thumbnails.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) {
      return;
    }
    const button = event.target.closest("button[data-gallery-image]");
    if (!button || !elements.thumbnails.contains(button)) {
      return;
    }

    const selectedEntry = activeImageEntries.find((entry) => entry.path === button.dataset.galleryImage);
    if (!selectedEntry) {
      return;
    }
    selectedImagePath = selectedEntry.path;
    renderGallery(`${vehicle.brand} ${vehicle.model}`);
  });

  const renderVehicle = () => {
    if (!vehicle) {
      return;
    }

    const numberFormat = createNumberFormat();
    const currencyFormat = createCurrencyFormat();
    const vehicleName = `${vehicle.brand} ${vehicle.model}`;
    const statusLabel = translate(`vehicleStatus.${vehicle.status}`);

    const branding = namespace.siteSettings?.getSettings()?.branding;
    document.title = branding?.browserTitle?.trim()
      || translate("seo.detailsTitleForVehicle", { vehicle: vehicleName })
        .replace(/JS TOPRECON/g, branding?.websiteName || "JS TOPRECON");
    document.querySelector('meta[name="description"]')?.setAttribute(
      "content",
      branding?.description?.trim()
        || translate("seo.detailsDescriptionForVehicle", { year: vehicle.year, vehicle: vehicleName })
    );
    namespace.whatsapp?.setVehicleDetails(vehicle);
    elements.title.textContent = vehicleName;
    elements.price.textContent = currencyFormat.format(vehicle.priceMyr);
    elements.chassis.textContent = vehicle.id;
    elements.vehicleStatus.textContent = statusLabel;
    validStatuses.forEach((status) => elements.vehicleStatus.classList.remove(`vehicle-status--${status}`));
    elements.vehicleStatus.classList.add(`vehicle-status--${vehicle.status}`);

    renderGallery(vehicleName);

    elements.specifications.replaceChildren();
    addSpecification(translate("common.year"), String(vehicle.year));
    addSpecification(translate("common.mileage"), `${numberFormat.format(vehicle.mileageKm)} ${translate("common.km")}`);
    addSpecification(translate("common.transmission"), translateTransmission(vehicle.transmission));
    addSpecification(translate("details.availability"), statusLabel);

    const features = vehicle.features;
    elements.features.replaceChildren(...features.map((feature) => (
      createElement("li", "details-features__item", feature)
    )));
    elements.features.hidden = features.length === 0;
    elements.emptyFeatures.hidden = features.length > 0;

    const currentId = normalizeVehicleId(vehicle.id);
    const related = vehicles
      .filter((candidate) => (
        isValidVehicleData(candidate)
        && normalizeVehicleId(candidate.id) !== currentId
      ))
      .slice(0, 3);
    elements.relatedVehicles.replaceChildren(...related.map((candidate) => (
      createRelatedCard(candidate, currencyFormat)
    )));

    elements.statusMessage.hidden = true;
    elements.notFound.hidden = true;
    elements.content.hidden = false;
  };

  const renderCurrentState = () => {
    if (dataState === "loading") {
      showStatusMessage("details.loading");
    } else if (dataState === "error") {
      showStatusMessage("details.loadingError");
    } else if (dataState === "invalid") {
      showStatusMessage("details.invalidData");
    } else if (dataState === "empty" || dataState === "notFound") {
      showNotFound();
    } else {
      renderVehicle();
    }
  };

  document.addEventListener("languagechange", renderCurrentState);
  document.addEventListener("site-settings-change", renderCurrentState);
  renderCurrentState();

  try {
    const vehiclesReady = window.JSToprecon.vehiclesReady;
    if (!vehiclesReady || typeof vehiclesReady.then !== "function") {
      throw new Error("The shared vehicle data promise is unavailable.");
    }

    const resolvedVehicles = await vehiclesReady;
    if (!Array.isArray(resolvedVehicles)) {
      throw new Error("The shared vehicle data promise did not return a record array.");
    }

    vehicles = resolvedVehicles;
    if (vehicles.length === 0) {
      dataState = "empty";
      renderCurrentState();
      return;
    }

    const requestedId = new URLSearchParams(window.location.search).get("vehicle");
    if (typeof requestedId !== "string" || requestedId.trim() === "") {
      dataState = "notFound";
      renderCurrentState();
      return;
    }

    if (typeof window.JSToprecon.getVehicleById !== "function") {
      throw new Error("The shared vehicle ID lookup is unavailable.");
    }
    vehicle = window.JSToprecon.getVehicleById(requestedId);
    if (!vehicle) {
      dataState = "notFound";
      renderCurrentState();
      return;
    }

    if (!isValidVehicleData(vehicle)) {
      dataState = "invalid";
      renderCurrentState();
      return;
    }

    const startVehicleViewTimer = namespace.siteAnalytics?.startVehicleViewTimer;
    if (typeof startVehicleViewTimer === "function") {
      startVehicleViewTimer(vehicle.id);
    } else {
      console.error("[JSToprecon] Vehicle view tracking is unavailable.");
    }

    dataState = "ready";
    renderCurrentState();
  } catch (error) {
    dataState = "error";
    console.error("[JSToprecon] Vehicle details could not load live vehicle data.", error);
    renderCurrentState();
  }
})();
