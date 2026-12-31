(() => {
  const scriptBuildMarker = "admin-vehicles-chassis-column-2026-12-31";
  console.info("[JSToprecon] Vehicle management script loaded.", {
    version: scriptBuildMarker,
    source: document.currentScript?.src || null
  });

  const tableBody = document.querySelector("[data-managed-vehicle-rows]");
  if (!tableBody) {
    return;
  }

  const tableRegion = document.querySelector(".admin-management-table-scroll");
  const emptyState = document.querySelector("[data-vehicle-empty]");
  const resultsMessage = document.querySelector("[data-vehicle-results]");
  const feedbackMessage = document.querySelector("[data-vehicle-feedback]");
  const searchInput = document.querySelector("[data-vehicle-search]");
  const statusFilter = document.querySelector("[data-vehicle-status-filter]");
  const brandFilter = document.querySelector("[data-vehicle-brand-filter]");
  const sortSelect = document.querySelector("[data-vehicle-sort]");
  const clearButton = document.querySelector("[data-vehicle-clear]");
  const statElements = new Map(
    [...document.querySelectorAll("[data-vehicle-stat]")].map((element) => [element.dataset.vehicleStat, element])
  );

  const requiredElements = [
    tableRegion,
    emptyState,
    resultsMessage,
    feedbackMessage,
    searchInput,
    statusFilter,
    brandFilter,
    sortSelect,
    clearButton
  ];
  if (requiredElements.some((element) => !element)) {
    console.error("Vehicle management initialization requires its table, filters, and status elements.");
    if (feedbackMessage) {
      feedbackMessage.textContent = "Vehicle management could not be initialized because required page elements are missing.";
      feedbackMessage.hidden = false;
    }
    return;
  }

  const validStatuses = new Set(["available", "reserved", "sold"]);
  const isValidVehicle = (vehicle) => (
    vehicle !== null
    && typeof vehicle === "object"
    && typeof vehicle.id === "string"
    && vehicle.id.trim() !== ""
    && typeof vehicle.brand === "string"
    && vehicle.brand.trim() !== ""
    && typeof vehicle.model === "string"
    && vehicle.model.trim() !== ""
    && Number.isInteger(vehicle.year)
    && Number.isFinite(vehicle.priceMyr)
    && vehicle.priceMyr >= 0
    && Number.isFinite(vehicle.mileageKm)
    && vehicle.mileageKm >= 0
    && typeof vehicle.transmission === "string"
    && vehicle.transmission.trim() !== ""
    && validStatuses.has(vehicle.status)
  );

  const sharedVehicles = window.JSToprecon && window.JSToprecon.vehicles;
  if (!Array.isArray(sharedVehicles)) {
    console.error("Vehicle management could not load the shared inventory data.");
    tableRegion.hidden = true;
    emptyState.querySelector("h3").textContent = "Vehicle data is unavailable";
    emptyState.querySelector("p").textContent = "The shared inventory could not be loaded.";
    emptyState.hidden = false;
    resultsMessage.textContent = "Vehicle data is unavailable.";
    statElements.forEach((element) => {
      element.textContent = "—";
    });
    return;
  }

  const invalidIndexes = [];
  const duplicateRecords = [];
  const seenVehicleIds = new Set();
  const vehicles = sharedVehicles.filter((vehicle, index) => {
    if (!isValidVehicle(vehicle)) {
      invalidIndexes.push(index);
      return false;
    }

    const vehicleId = vehicle.id.trim().toLowerCase();
    if (seenVehicleIds.has(vehicleId)) {
      duplicateRecords.push({ index, id: vehicle.id });
      return false;
    }

    seenVehicleIds.add(vehicleId);
    return true;
  });
  const deletingVehicleIds = new Set();

  if (invalidIndexes.length) {
    console.error(`Vehicle management omitted invalid shared records at indexes: ${invalidIndexes.join(", ")}.`);
  }
  if (duplicateRecords.length) {
    const duplicateDetails = duplicateRecords
      .map(({ index, id }) => `index ${index} (ID "${id}")`)
      .join(", ");
    console.error(`Vehicle management omitted duplicate shared records: ${duplicateDetails}.`);
  }

  const currencyFormatter = new Intl.NumberFormat("en-MY", {
    style: "currency",
    currency: "MYR",
    maximumFractionDigits: 0
  });
  const numberFormatter = new Intl.NumberFormat("en-MY");

  const setStat = (name, value) => {
    const element = statElements.get(name);
    if (!element) {
      console.error(`Missing vehicle inventory statistic for "${name}".`);
      return;
    }
    element.textContent = String(value);
  };

  const updateVehicleStats = () => {
    setStat("total", vehicles.length);
    validStatuses.forEach((status) => {
      setStat(status, vehicles.filter((vehicle) => vehicle.status === status).length);
    });
  };

  const renderBrandOptions = () => {
    const selectedBrand = brandFilter.value;
    const brands = [...new Set(vehicles.map((vehicle) => vehicle.brand))]
      .sort((first, second) => first.localeCompare(second));
    const allBrandsOption = document.createElement("option");
    allBrandsOption.value = "";
    allBrandsOption.textContent = "All brands";
    const brandOptions = brands.map((brand) => {
      const option = document.createElement("option");
      option.value = brand;
      option.textContent = brand;
      return option;
    });

    brandFilter.replaceChildren(allBrandsOption, ...brandOptions);
    brandFilter.value = brands.includes(selectedBrand) ? selectedBrand : "";
  };

  updateVehicleStats();
  renderBrandOptions();

  const createCell = (content, className = "") => {
    const cell = document.createElement("td");
    cell.textContent = content;
    if (className) {
      cell.className = className;
    }
    return cell;
  };

  const createActionButton = (label, action, vehicle, modifier = "") => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `admin-vehicle-row-action${modifier ? ` ${modifier}` : ""}`;
    button.dataset.vehicleAction = action;
    button.dataset.vehicleId = vehicle.id;
    button.setAttribute("aria-label", `${label} ${vehicle.brand} ${vehicle.model} (${vehicle.id})`);
    const isDeleting = action === "delete" && deletingVehicleIds.has(vehicle.id);
    button.disabled = isDeleting;
    button.textContent = isDeleting ? "Deleting…" : label;
    return button;
  };

  const comparators = {
    newest: (first, second) => second.year - first.year,
    oldest: (first, second) => first.year - second.year,
    "price-low": (first, second) => first.priceMyr - second.priceMyr,
    "price-high": (first, second) => second.priceMyr - first.priceMyr
  };

  const createRow = (vehicle) => {
    const row = document.createElement("tr");
    const name = `${vehicle.brand} ${vehicle.model}`;
    row.append(
      createCell(name, "admin-table__vehicle"),
      createCell(vehicle.id, "admin-table__chassis"),
      createCell(String(vehicle.year)),
      createCell(currencyFormatter.format(vehicle.priceMyr)),
      createCell(`${numberFormatter.format(vehicle.mileageKm)} km`),
      createCell(vehicle.transmission)
    );

    const statusCell = document.createElement("td");
    const status = document.createElement("span");
    status.className = `admin-status admin-status--${vehicle.status}`;
    status.textContent = vehicle.status.charAt(0).toUpperCase() + vehicle.status.slice(1);
    statusCell.append(status);
    row.append(statusCell);

    const actionsCell = document.createElement("td");
    const actions = document.createElement("div");
    actions.className = "admin-vehicle-row-actions";
    actions.append(
      createActionButton("Edit", "edit", vehicle),
      createActionButton("Delete", "delete", vehicle, "admin-vehicle-row-action--delete")
    );
    actionsCell.append(actions);
    row.append(actionsCell);
    return row;
  };

  const renderVehicles = () => {
    const query = searchInput.value.trim().toLocaleLowerCase();
    const selectedStatus = statusFilter.value;
    const selectedBrand = brandFilter.value;
    const comparator = comparators[sortSelect.value] || comparators.newest;
    const matchingVehicles = vehicles
      .filter((vehicle) => {
        const matchesQuery = !query
          || `${vehicle.brand} ${vehicle.model}`.toLocaleLowerCase().includes(query)
          || vehicle.id.toLocaleLowerCase().includes(query);
        const matchesStatus = !selectedStatus || vehicle.status === selectedStatus;
        const matchesBrand = !selectedBrand || vehicle.brand === selectedBrand;
        return matchesQuery && matchesStatus && matchesBrand;
      })
      .slice()
      .sort(comparator);

    tableBody.replaceChildren(...matchingVehicles.map(createRow));
    tableRegion.hidden = matchingVehicles.length === 0;
    emptyState.hidden = matchingVehicles.length !== 0;
    if (!matchingVehicles.length) {
      emptyState.querySelector("h3").textContent = vehicles.length
        ? "No matching vehicles"
        : "No vehicles in inventory";
      emptyState.querySelector("p").textContent = vehicles.length
        ? "Try changing your search or filters."
        : "Add a vehicle to populate the inventory.";
    }
    resultsMessage.textContent = `Showing ${matchingVehicles.length} of ${vehicles.length} vehicles.`;
  };

  const setFeedback = (message, isError = false) => {
    feedbackMessage.textContent = message;
    feedbackMessage.setAttribute("role", isError ? "alert" : "status");
    feedbackMessage.hidden = !message;
  };

  const { getVehicleRecord, getVehicleImageMetadata, deleteVehicleFromSupabase } =
    window.JSToprecon.vehicleDeletion;

  const removeVehicleFromList = (vehicleId) => {
    const vehicleIndex = vehicles.findIndex((vehicle) => vehicle.id === vehicleId);
    if (vehicleIndex >= 0) {
      vehicles.splice(vehicleIndex, 1);
    }
    if (Array.isArray(window.JSToprecon?.vehicles)) {
      window.JSToprecon.vehicles = Object.freeze(
        window.JSToprecon.vehicles.filter((vehicle) => vehicle.id !== vehicleId)
      );
    }
    updateVehicleStats();
    renderBrandOptions();
    renderVehicles();
  };

  const handleDeleteVehicle = async (button, vehicle) => {
    const vehicleId = vehicle.id;
    if (deletingVehicleIds.has(vehicleId) || button.disabled) {
      return;
    }

    const confirmed = window.confirm(
      `Delete ${vehicle.brand} ${vehicle.model} (ID: ${vehicleId})?\n\nThis permanently deletes the vehicle and its stored images. This action cannot be undone.`
    );
    if (!confirmed) {
      setFeedback(`Deletion cancelled for ${vehicle.brand} ${vehicle.model}.`);
      return;
    }

    deletingVehicleIds.add(vehicleId);
    button.disabled = true;
    button.textContent = "Deleting…";
    button.closest("tr")?.setAttribute("aria-busy", "true");
    setFeedback(`Deleting ${vehicle.brand} ${vehicle.model} and its images...`);

    try {
      const result = await deleteVehicleFromSupabase(vehicle);
      if (result.status === "not-found") {
        removeVehicleFromList(vehicleId);
        setFeedback(`Vehicle "${vehicleId}" no longer exists in Supabase and was removed from this list.`);
      } else {
        removeVehicleFromList(vehicleId);
        setFeedback(`${vehicle.brand} ${vehicle.model} (ID: ${vehicleId}) and its images were deleted successfully.`);
      }
    } catch (error) {
      console.error("[JSToprecon] Vehicle deletion failed.", error);
      const removedPaths = error?.removedStoragePaths || [];
      const uncertainPath = error?.uncertainStoragePath;

      if (error?.stage === "database" || error?.stage === "post-storage") {
        try {
          const client = window.JSToprecon?.supabaseClient;
          const database = client?.schema?.("public");
          if (!database) {
            throw new Error("The Supabase client is unavailable for deletion verification.");
          }
          const [remainingVehicle, remainingImages] = await Promise.all([
            getVehicleRecord(database, vehicleId),
            getVehicleImageMetadata(database, vehicleId)
          ]);
          if (!remainingVehicle) {
            removeVehicleFromList(vehicleId);
            if (!remainingImages.length) {
              setFeedback(
                `Deletion of ${vehicle.brand} ${vehicle.model} was confirmed by rechecking Supabase after a response error.`
              );
            } else {
              const remainingPaths = remainingImages
                .map((record) => record.storage_path)
                .filter((path) => typeof path === "string");
              setFeedback(
                `The vehicle record is gone, but image metadata remains. Review these paths: ${remainingPaths.join(", ")}.`,
                true
              );
            }
            return;
          }

          const removedPathDetails = removedPaths.length
            ? ` Storage objects already removed: ${removedPaths.join(", ")}.`
            : "";
          const missingImageDetails = removedPaths.length
            ? " The remaining image metadata may reference missing Storage objects."
            : "";
          setFeedback(
            `The vehicle record remains in Supabase, but its deletion did not complete: ${error.message}.${removedPathDetails}${missingImageDetails}`,
            true
          );
        } catch (verificationError) {
          const pathDetails = removedPaths.length
            ? ` Storage objects may already have been removed: ${removedPaths.join(", ")}.`
            : "";
          setFeedback(
            `Could not verify whether vehicle "${vehicleId}" was deleted: ${verificationError?.message || error.message}.${pathDetails} Reload the list and inspect the vehicle before retrying.`,
            true
          );
        }
      } else if (error?.stage === "storage") {
        const removedPathDetails = removedPaths.length
          ? ` Confirmed removed before the failure: ${removedPaths.join(", ")}.`
          : "";
        const uncertainPathDetails = uncertainPath
          ? ` The result for "${uncertainPath}" is uncertain.`
          : "";
        setFeedback(
          `Storage deletion failed. The vehicle record was not deleted.${removedPathDetails}${uncertainPathDetails}`,
          true
        );
      } else {
        setFeedback(error?.message || "Vehicle deletion failed. No vehicle record was deleted.", true);
      }
    } finally {
      deletingVehicleIds.delete(vehicleId);
      renderVehicles();
    }
  };

  [searchInput, statusFilter, brandFilter, sortSelect].forEach((control) => {
    control.addEventListener(control === searchInput ? "input" : "change", renderVehicles);
  });

  clearButton.addEventListener("click", () => {
    searchInput.value = "";
    statusFilter.value = "";
    brandFilter.value = "";
    sortSelect.value = "newest";
    feedbackMessage.textContent = "";
    feedbackMessage.hidden = true;
    renderVehicles();
  });

  tableBody.addEventListener("click", (event) => {
    const button = event.target instanceof Element
      ? event.target.closest("[data-vehicle-action]")
      : null;
    if (!button) {
      return;
    }

    const vehicle = vehicles.find((record) => record.id === button.dataset.vehicleId);
    if (!vehicle) {
      console.error(`Vehicle action referenced an unknown vehicle ID "${button.dataset.vehicleId}".`);
      feedbackMessage.textContent = "That vehicle record could not be found.";
      feedbackMessage.hidden = false;
      return;
    }

    const action = button.dataset.vehicleAction;
    if (action === "edit") {
      window.location.assign(`edit-vehicle.html?id=${encodeURIComponent(vehicle.id)}`);
      return;
    }

    if (action === "delete") {
      void handleDeleteVehicle(button, vehicle);
    }
  });

  const dataWarnings = [];
  if (invalidIndexes.length) {
    dataWarnings.push(`${invalidIndexes.length} invalid shared record(s) were omitted from this view.`);
  }
  if (duplicateRecords.length) {
    dataWarnings.push(`${duplicateRecords.length} duplicate vehicle record(s) with repeated IDs were omitted.`);
  }
  if (dataWarnings.length) {
    feedbackMessage.textContent = dataWarnings.join(" ");
    feedbackMessage.hidden = false;
  }

  renderVehicles();

  const sidebar = document.querySelector("[data-admin-sidebar]");
  const sidebarToggle = document.querySelector("[data-sidebar-toggle]");
  const sidebarBackdrop = document.querySelector("[data-sidebar-close]");
  const closeSidebar = () => {
    if (!sidebar || !sidebarToggle || !sidebarBackdrop) {
      return;
    }
    sidebar.classList.remove("is-open");
    sidebarToggle.setAttribute("aria-expanded", "false");
    sidebarToggle.setAttribute("aria-label", "Open dashboard navigation");
    sidebarBackdrop.hidden = true;
  };

  if (sidebar && sidebarToggle && sidebarBackdrop) {
    sidebarToggle.addEventListener("click", () => {
      const isOpen = sidebarToggle.getAttribute("aria-expanded") === "true";
      if (isOpen) {
        closeSidebar();
      } else {
        sidebar.classList.add("is-open");
        sidebarToggle.setAttribute("aria-expanded", "true");
        sidebarToggle.setAttribute("aria-label", "Close dashboard navigation");
        sidebarBackdrop.hidden = false;
      }
    });
    sidebarBackdrop.addEventListener("click", closeSidebar);
    sidebar.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", closeSidebar);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && sidebar.classList.contains("is-open")) {
        closeSidebar();
        sidebarToggle.focus();
      }
    });
    window.addEventListener("resize", () => {
      if (window.innerWidth > 768) {
        closeSidebar();
      }
    });
  } else {
    console.error("Vehicle management sidebar controls are incomplete.");
  }

})();
