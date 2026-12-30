(async () => {
  const inventory = document.querySelector("[data-inventory]");
  if (!inventory) {
    return;
  }

  const namespace = window.JSToprecon;
  const requiredSelectors = {
    form: "[data-filter-form]",
    sortSelect: "#inventory-sort",
    grid: "[data-vehicle-grid]",
    pagination: "[data-pagination]",
    emptyState: "[data-empty-state]",
    summary: "[data-results-summary]",
    activeFilters: "[data-active-filters]",
    activeFilterCount: "[data-active-filter-count]",
    totalCount: "[data-total-count]",
    rangeError: "[data-range-error]"
  };
  const elements = Object.fromEntries(
    Object.entries(requiredSelectors).map(([name, selector]) => [name, inventory.querySelector(selector)])
  );
  const missingElements = Object.entries(elements)
    .filter(([, element]) => !element)
    .map(([name]) => name);

  if (missingElements.length > 0) {
    console.error(`Inventory initialization aborted; missing required elements: ${missingElements.join(", ")}.`);
    return;
  }

  const form = elements.form;
  if (!(form instanceof HTMLFormElement)) {
    console.error("Inventory initialization aborted; the filter form is not a form element.");
    return;
  }

  const controlNames = [
    "search",
    "brand",
    "model",
    "yearMin",
    "yearMax",
    "priceMin",
    "priceMax",
    "mileageMin",
    "mileageMax",
    "transmission",
    "status"
  ];
  const controls = Object.fromEntries(
    controlNames.map((name) => [name, form.elements.namedItem(name)])
  );
  const missingControls = Object.entries(controls)
    .filter(([, control]) => !control)
    .map(([name]) => name);
  const viewButtons = [...inventory.querySelectorAll(".inventory-view__button")];
  const resetButtons = [...inventory.querySelectorAll("[data-reset-filters]")];
  const hasGridButton = viewButtons.some((button) => button.dataset.view === "grid");
  const hasListButton = viewButtons.some((button) => button.dataset.view === "list");

  if (missingControls.length > 0 || !hasGridButton || !hasListButton || resetButtons.length === 0) {
    const missing = [...missingControls];
    if (!hasGridButton) {
      missing.push("Grid View button");
    }
    if (!hasListButton) {
      missing.push("List View button");
    }
    if (resetButtons.length === 0) {
      missing.push("reset filter button");
    }
    console.error(`Inventory initialization aborted; missing required controls: ${missing.join(", ")}.`);
    return;
  }

  const i18n = window.JSToprecon && window.JSToprecon.i18n;
  if (!i18n) {
    console.error("Inventory translations are unavailable; load js/language.js before js/inventory.js.");
  }
  const translate = (key, values) => i18n ? i18n.t(key, values) : key;
  const imageUrlCache = new Map();
  const failedImagePaths = new Set();
  const resolveImageUrl = (storagePath) => {
    if (typeof storagePath !== "string" || !storagePath.trim()) {
      return null;
    }
    if (imageUrlCache.has(storagePath)) {
      return imageUrlCache.get(storagePath);
    }

    const resolver = window.JSToprecon?.resolveVehicleImageUrl;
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
  const { sortSelect, grid, pagination, emptyState, summary, activeFilters, activeFilterCount, rangeError, totalCount } = elements;
  let inventoryDataState = "loading";
  const showDataStatus = (status) => {
    inventoryDataState = status;
    inventory.dataset.vehicleState = status;
    document.documentElement.dataset.vehicleDataState = status;
    inventory.setAttribute("aria-busy", String(status === "loading"));
    grid.replaceChildren();
    grid.hidden = true;
    emptyState.hidden = true;
    pagination.replaceChildren();
    pagination.hidden = true;
    activeFilters.replaceChildren();
    activeFilterCount.textContent = "";
    totalCount.textContent = "—";
    summary.textContent = translate(
      status === "loading" ? "inventory.loadingVehicles" : "inventory.loadError"
    );
  };
  const updatePendingStatusLanguage = () => {
    if (inventoryDataState === "loading" || inventoryDataState === "error") {
      summary.textContent = translate(
        inventoryDataState === "loading" ? "inventory.loadingVehicles" : "inventory.loadError"
      );
    }
  };

  showDataStatus("loading");
  document.addEventListener("languagechange", updatePendingStatusLanguage);

  let sharedVehicles;
  try {
    const vehiclesReady = window.JSToprecon?.vehiclesReady;
    if (!vehiclesReady || typeof vehiclesReady.then !== "function") {
      throw new Error("The shared vehicle data promise is unavailable.");
    }
    sharedVehicles = await vehiclesReady;
    if (!Array.isArray(sharedVehicles)) {
      throw new Error("The shared vehicle data promise did not return a record array.");
    }
  } catch (error) {
    showDataStatus("error");
    console.error("[JSToprecon] Inventory could not load live vehicle data.", error);
    return;
  }

  const validStatuses = new Set(["available", "reserved", "sold"]);
  const validTransmissions = new Set(["Automatic", "Manual"]);
  const seenVehicleIds = new Set();
  const invalidVehicleIndexes = [];
  const vehicles = sharedVehicles.filter((vehicle, index) => {
    const normalizedId = typeof vehicle?.id === "string"
      ? vehicle.id.trim().toLowerCase()
      : "";
    const isValid = vehicle !== null
      && typeof vehicle === "object"
      && typeof vehicle.id === "string"
      && vehicle.id.trim() !== ""
      && typeof vehicle.brand === "string"
      && vehicle.brand.trim() !== ""
      && typeof vehicle.model === "string"
      && vehicle.model.trim() !== ""
      && Number.isInteger(vehicle.year)
      && vehicle.year >= 1900
      && vehicle.year <= 2100
      && Number.isFinite(vehicle.priceMyr)
      && vehicle.priceMyr >= 0
      && Number.isFinite(vehicle.mileageKm)
      && vehicle.mileageKm >= 0
      && validTransmissions.has(vehicle.transmission)
      && validStatuses.has(vehicle.status)
      && !seenVehicleIds.has(normalizedId);

    if (!isValid) {
      invalidVehicleIndexes.push(index);
      return false;
    }

    seenVehicleIds.add(normalizedId);
    return true;
  });
  if (invalidVehicleIndexes.length > 0) {
    console.warn(`Ignoring invalid shared vehicle records at indexes: ${invalidVehicleIndexes.join(", ")}.`);
  }
  if (sharedVehicles.length > 0 && vehicles.length === 0) {
    showDataStatus("error");
    console.error("[JSToprecon] Inventory data contained no valid vehicle records.");
    return;
  }
  inventoryDataState = vehicles.length === 0 ? "empty" : "ready";
  inventory.dataset.vehicleState = inventoryDataState;
  inventory.setAttribute("aria-busy", "false");
  document.documentElement.dataset.vehicleDataState = inventoryDataState;
  document.removeEventListener("languagechange", updatePendingStatusLanguage);
  const demoNotice = inventory.querySelector(".inventory-demo-notice");
  if (demoNotice) {
    demoNotice.hidden = true;
  }

  const pageSize = 6;
  const { brand: brandSelect, model: modelSelect } = controls;
  const currencyLocales = { en: "en-MY", zh: "zh-CN", ms: "ms-MY" };
  const createCurrencyFormat = () => new Intl.NumberFormat(
    currencyLocales[i18n?.getLanguage?.()] || "en-MY",
    {
      style: "currency",
      currency: "MYR",
      maximumFractionDigits: 0
    }
  );
  const rangeFields = [
    { labelKey: "inventory.year", minimumKey: "yearMin", maximumKey: "yearMax", minimum: controls.yearMin, maximum: controls.yearMax },
    { labelKey: "inventory.priceMyr", minimumKey: "priceMin", maximumKey: "priceMax", minimum: controls.priceMin, maximum: controls.priceMax },
    { labelKey: "inventory.mileageKm", minimumKey: "mileageMin", maximumKey: "mileageMax", minimum: controls.mileageMin, maximum: controls.mileageMax }
  ];
  const numberFormat = new Intl.NumberFormat("en-MY");
  let currencyFormat = createCurrencyFormat();
  const transmissionKeys = {
    Automatic: "inventory.automatic",
    Manual: "inventory.manual"
  };
  const translateTransmission = (value) => {
    const key = transmissionKeys[value];
    return key ? translate(key) : value;
  };

  const state = {
    filters: {},
    sort: "newest",
    page: 1,
    view: "grid"
  };
  let rangeValidationShown = false;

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

  const populateSelect = (select, values, placeholder, selectedValue = "") => {
    select.replaceChildren(new Option(placeholder, ""));
    values.forEach((value) => select.add(new Option(value, value)));
    select.value = values.includes(selectedValue) ? selectedValue : "";
  };

  const populateBrandOptions = () => {
    const brands = [...new Set(vehicles.map((vehicle) => vehicle.brand))].sort((a, b) => a.localeCompare(b));
    populateSelect(brandSelect, brands, translate("inventory.allBrands"));
    populateModelOptions();
  };

  const populateModelOptions = (selectedValue = modelSelect.value) => {
    const selectedBrand = brandSelect.value;
    const models = [...new Set(
      vehicles
        .filter((vehicle) => !selectedBrand || vehicle.brand === selectedBrand)
        .map((vehicle) => vehicle.model)
    )].sort((a, b) => a.localeCompare(b));
    populateSelect(modelSelect, models, translate("inventory.allModels"), selectedValue);
  };

  const readFilters = () => ({
    search: controls.search.value.trim(),
    brand: brandSelect.value,
    model: modelSelect.value,
    yearMin: controls.yearMin.value,
    yearMax: controls.yearMax.value,
    priceMin: controls.priceMin.value,
    priceMax: controls.priceMax.value,
    mileageMin: controls.mileageMin.value,
    mileageMax: controls.mileageMax.value,
    transmission: controls.transmission.value,
    status: controls.status.value
  });

  const clearRangeValidation = () => {
    rangeError.textContent = "";
    rangeError.hidden = true;
    rangeFields.forEach(({ minimum, maximum }) => {
      minimum.removeAttribute("aria-invalid");
      maximum.removeAttribute("aria-invalid");
    });
  };

  const validateRanges = (filters) => {
    const invalidRanges = rangeFields.filter(({ minimumKey, maximumKey }) => (
      filters[minimumKey] !== ""
      && filters[maximumKey] !== ""
      && Number(filters[minimumKey]) > Number(filters[maximumKey])
    ));

    clearRangeValidation();

    invalidRanges.forEach(({ minimum, maximum }) => {
      minimum.setAttribute("aria-invalid", "true");
      maximum.setAttribute("aria-invalid", "true");
    });

    rangeError.textContent = invalidRanges
      .map(({ labelKey }) => translate("inventory.rangeError", { label: translate(labelKey) }))
      .join(" ");
    rangeError.hidden = invalidRanges.length === 0;
    return invalidRanges.length === 0;
  };

  const withinRange = (value, minimum, maximum) => {
    if (minimum !== "" && value < Number(minimum)) {
      return false;
    }
    if (maximum !== "" && value > Number(maximum)) {
      return false;
    }
    return true;
  };

  const filterVehicles = (filters) => vehicles.filter((vehicle) => {
    const searchText = `${vehicle.brand} ${vehicle.model}`.toLocaleLowerCase();
    return (!filters.search || searchText.includes(filters.search.toLocaleLowerCase()))
      && (!filters.brand || vehicle.brand === filters.brand)
      && (!filters.model || vehicle.model === filters.model)
      && withinRange(vehicle.year, filters.yearMin, filters.yearMax)
      && withinRange(vehicle.priceMyr, filters.priceMin, filters.priceMax)
      && withinRange(vehicle.mileageKm, filters.mileageMin, filters.mileageMax)
      && (!filters.transmission || vehicle.transmission === filters.transmission)
      && (!filters.status || vehicle.status === filters.status);
  });

  const sortVehicles = (vehicles) => {
    const sortKeys = {
      newest: (a, b) => b.year - a.year,
      oldest: (a, b) => a.year - b.year,
      "price-low": (a, b) => a.priceMyr - b.priceMyr,
      "price-high": (a, b) => b.priceMyr - a.priceMyr,
      "mileage-low": (a, b) => a.mileageKm - b.mileageKm
    };
    const compare = sortKeys[state.sort] || sortKeys.newest;
    return [...vehicles].sort((a, b) => compare(a, b) || a.id.localeCompare(b.id));
  };

  const appendSpec = (list, label, value) => {
    const item = createElement("div");
    item.append(createElement("dt", "", label), createElement("dd", "", value));
    list.append(item);
  };

  const createImagePlaceholder = (vehicleName) => {
    const placeholder = createElement("div", "vehicle-image-placeholder inventory-card__image");
    placeholder.setAttribute("role", "img");
    placeholder.setAttribute("aria-label", translate("inventory.cardImage", { vehicle: vehicleName }));
    placeholder.append(createElement("span", "", translate("inventory.imageUnavailable")));
    return placeholder;
  };

  const createVehicleImage = (vehicle) => {
    const vehicleName = `${vehicle.brand} ${vehicle.model}`;
    const storagePath = vehicle.mainImage;
    const url = resolveImageUrl(storagePath);
    if (!url || failedImagePaths.has(storagePath)) {
      return createImagePlaceholder(vehicleName);
    }

    const image = createElement("img", "vehicle-image inventory-card__image");
    image.alt = translate("inventory.vehiclePhotoAlt", { vehicle: vehicleName });
    image.loading = "lazy";
    image.decoding = "async";
    image.addEventListener("error", () => {
      failedImagePaths.add(storagePath);
      image.replaceWith(createImagePlaceholder(vehicleName));
    }, { once: true });
    image.src = url;
    return image;
  };

  const createVehicleCard = (vehicle) => {
    const card = createElement("article", "card inventory-card");
    const image = createVehicleImage(vehicle);

    const content = createElement("div", "inventory-card__content");

    const heading = createElement("div", "inventory-card__heading");
    heading.append(createElement("h3", "inventory-card__title", `${vehicle.brand} ${vehicle.model}`));
    heading.append(createElement("span", `vehicle-status vehicle-status--${vehicle.status}`, translate(`vehicleStatus.${vehicle.status}`)));
    content.append(heading);

    const specs = createElement("dl", "inventory-card__specs");
    appendSpec(specs, translate("common.year"), String(vehicle.year));
    appendSpec(specs, translate("common.transmission"), translateTransmission(vehicle.transmission));
    appendSpec(specs, translate("common.mileage"), `${numberFormat.format(vehicle.mileageKm)} ${translate("common.km")}`);
    content.append(specs);

    const footer = createElement("div", "inventory-card__footer");
    const price = createElement("p", "inventory-card__price");
    price.append(
      createElement("span", "inventory-card__price-label", translate("common.price")),
      createElement("strong", "inventory-card__price-value", currencyFormat.format(vehicle.priceMyr))
    );
    const details = createElement("a", "button button--secondary inventory-card__details", translate("inventory.viewDetails"));
    details.href = `car-details.html?vehicle=${encodeURIComponent(vehicle.id)}`;
    details.setAttribute("aria-label", translate("inventory.viewVehicle", { vehicle: `${vehicle.brand} ${vehicle.model}` }));
    const enquiry = createElement("a", "button button--gold inventory-card__enquiry", translate("common.whatsapp"));
    enquiry.dataset.whatsappVehicleLink = "";
    enquiry.dataset.whatsappVehicleId = vehicle.id;
    enquiry.hidden = true;
    enquiry.setAttribute("aria-label", translate("whatsapp.vehicleLinkLabel", { vehicle: `${vehicle.brand} ${vehicle.model}` }));
    footer.append(price, details, enquiry);
    content.append(footer);
    card.append(image, content);
    return card;
  };

  const renderActiveFilters = (filters) => {
    const labels = [
      ["search", "filterSearch"],
      ["brand", "filterBrand"],
      ["model", "filterModel"],
      ["yearMin", "yearFrom"],
      ["yearMax", "yearTo"],
      ["priceMin", "priceFrom"],
      ["priceMax", "priceTo"],
      ["mileageMin", "mileageFrom"],
      ["mileageMax", "mileageTo"],
      ["transmission", "filterTransmission"],
      ["status", "filterStatus"]
    ];
    const selected = labels
      .filter(([key]) => filters[key] !== "")
      .map(([key, labelKey]) => [key, translate(`inventory.${labelKey}`)]);

    activeFilterCount.textContent = translate("inventory.activeCount", { count: selected.length });
    activeFilterCount.classList.toggle("is-active", selected.length > 0);
    activeFilters.replaceChildren();

    selected.forEach(([key, label]) => {
      let value = filters[key];
      const control = form.elements.namedItem(key);
      if (control instanceof HTMLSelectElement) {
        value = control.selectedOptions[0]?.textContent || value;
      }
      if (key === "priceMin" || key === "priceMax") {
        value = currencyFormat.format(Number(value));
      } else if (key === "mileageMin" || key === "mileageMax") {
        value = `${numberFormat.format(Number(value))} ${translate("common.km")}`;
      }

      const chip = createElement("span", "filter-chip", `${label}: ${value}`);
      const remove = createElement("button", "", "×");
      remove.type = "button";
      remove.setAttribute("aria-label", translate("inventory.clearFilter", { label }));
      remove.dataset.clearFilter = key;
      chip.append(remove);
      activeFilters.append(chip);
    });
  };

  const renderPagination = (resultCount) => {
    pagination.replaceChildren();
    const pageCount = Math.ceil(resultCount / pageSize);
    pagination.hidden = pageCount <= 1;
    if (pageCount <= 1) {
      return;
    }

    const addPageButton = (label, page, ariaLabel, options = {}) => {
      const button = createElement("button", "pagination-button", label);
      button.type = "button";
      button.disabled = Boolean(options.disabled);
      button.dataset.page = String(page);
      if (options.current) {
        button.setAttribute("aria-current", "page");
      }
      button.setAttribute("aria-label", ariaLabel);
      pagination.append(button);
    };

    addPageButton(translate("inventory.previous"), state.page - 1, translate("inventory.previousPage"), { disabled: state.page === 1 });
    const pageNumbers = [];
    if (pageCount <= 7) {
      for (let page = 1; page <= pageCount; page += 1) {
        pageNumbers.push(page);
      }
    } else {
      const firstVisiblePage = Math.max(2, state.page - 2);
      const lastVisiblePage = Math.min(pageCount - 1, state.page + 2);
      pageNumbers.push(1);
      if (firstVisiblePage > 2) {
        pageNumbers.push("ellipsis");
      }
      for (let page = firstVisiblePage; page <= lastVisiblePage; page += 1) {
        pageNumbers.push(page);
      }
      if (lastVisiblePage < pageCount - 1) {
        pageNumbers.push("ellipsis");
      }
      pageNumbers.push(pageCount);
    }

    pageNumbers.forEach((page) => {
      if (page === "ellipsis") {
        const ellipsis = createElement("span", "pagination-ellipsis", "...");
        ellipsis.setAttribute("aria-hidden", "true");
        pagination.append(ellipsis);
        return;
      }
      addPageButton(
        String(page),
        page,
        page === state.page
          ? translate("inventory.currentPage", { page })
          : translate("inventory.page", { page }),
        { current: page === state.page }
      );
    });

    addPageButton(translate("inventory.next"), state.page + 1, translate("inventory.nextPage"), { disabled: state.page === pageCount });
  };

  const applyFilters = (event) => {
    if (event) {
      event.preventDefault();
    }

    if (!form.reportValidity()) {
      return;
    }

    const filters = readFilters();
    rangeValidationShown = true;
    if (!validateRanges(filters)) {
      const invalidRange = rangeFields.find(({ minimumKey, maximumKey }) => (
        filters[minimumKey] !== ""
        && filters[maximumKey] !== ""
        && Number(filters[minimumKey]) > Number(filters[maximumKey])
      ));
      invalidRange.minimum.focus();
      return;
    }

    state.filters = filters;
    state.page = 1;
    render();
  };

  const render = () => {
    const filtered = sortVehicles(filterVehicles(state.filters));
    const pageCount = Math.ceil(filtered.length / pageSize);
    state.page = Math.min(state.page, Math.max(pageCount, 1));
    const start = (state.page - 1) * pageSize;
    const pageVehicles = filtered.slice(start, start + pageSize);

    grid.dataset.view = state.view;
    grid.replaceChildren(...pageVehicles.map(createVehicleCard));
    namespace.whatsapp?.refresh(grid);
    grid.hidden = filtered.length === 0;
    emptyState.hidden = filtered.length !== 0;
    renderActiveFilters(state.filters);

    const emptyTitle = emptyState.querySelector("h3");
    const emptyDescription = emptyState.querySelector("p");
    if (filtered.length > 0) {
      summary.textContent = translate("inventory.resultsSummary", {
        start: start + 1,
        end: Math.min(start + pageSize, filtered.length),
        count: filtered.length,
        total: vehicles.length
      });
    } else {
      summary.textContent = translate("inventory.resultsEmpty", { total: vehicles.length });
      if (emptyTitle && emptyDescription) {
        emptyTitle.textContent = translate(
          vehicles.length === 0 ? "inventory.noLiveVehicles" : "inventory.noVehicles"
        );
        emptyDescription.textContent = translate(
          vehicles.length === 0 ? "inventory.noLiveVehiclesDescription" : "inventory.noVehiclesDescription"
        );
      }
    }

    renderPagination(filtered.length);
  };

  const resetFilters = () => {
    form.reset();
    brandSelect.value = "";
    modelSelect.value = "";
    populateModelOptions("");
    sortSelect.value = "newest";
    state.view = "grid";
    state.filters = readFilters();
    state.sort = "newest";
    state.page = 1;
    rangeValidationShown = false;
    clearRangeValidation();
    viewButtons.forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.view === state.view));
    });
    render();
  };

  populateBrandOptions();
  totalCount.textContent = String(vehicles.length);
  state.filters = readFilters();
  render();

  form.addEventListener("submit", applyFilters);

  brandSelect.addEventListener("change", () => {
    modelSelect.value = "";
    populateModelOptions("");
    applyFilters();
  });

  modelSelect.addEventListener("change", () => {
    applyFilters();
  });

  rangeFields.forEach(({ minimum, maximum }) => {
    [minimum, maximum].forEach((input) => {
      input.addEventListener("input", () => {
        if (rangeValidationShown && validateRanges(readFilters())) {
          rangeValidationShown = false;
        }
      });
    });
  });

  sortSelect.addEventListener("change", () => {
    state.sort = sortSelect.value;
    state.page = 1;
    render();
  });

  resetButtons.forEach((button) => {
    button.addEventListener("click", resetFilters);
  });

  viewButtons.forEach((button) => {
    button.addEventListener("click", () => {
      state.view = button.dataset.view;
      viewButtons.forEach((viewButton) => {
        viewButton.setAttribute("aria-pressed", String(viewButton === button));
      });
      render();
    });
  });

  activeFilters.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) {
      return;
    }
    const removeButton = event.target.closest("[data-clear-filter]");
    if (!removeButton) {
      return;
    }

    const key = removeButton.dataset.clearFilter;
    const control = form.elements.namedItem(key);
    if (!control) {
      console.error(`Unable to clear unknown inventory filter: ${key}.`);
      return;
    }
    control.value = "";
    if (key === "brand") {
      populateModelOptions("");
      controls.model.value = "";
    }
    applyFilters();
  });

  pagination.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) {
      return;
    }
    const pageButton = event.target.closest("[data-page]");
    if (!pageButton || pageButton.disabled) {
      return;
    }
    state.page = Number(pageButton.dataset.page);
    render();
  });

  document.addEventListener("languagechange", () => {
    currencyFormat = createCurrencyFormat();
    brandSelect.options[0].textContent = translate("inventory.allBrands");
    modelSelect.options[0].textContent = translate("inventory.allModels");
    render();
    if (rangeValidationShown) {
      validateRanges(readFilters());
    }
  });
})();
