(() => {
  const namespace = window.JSToprecon = window.JSToprecon || {};
  const vehicleConsumers = [...document.querySelectorAll("script[data-vehicle-consumer]")];
  const normalizeVehicleId = (id) => id.trim().toLowerCase();
  const allowedStatuses = new Set(["available", "reserved", "sold"]);
  const allowedTransmissions = new Set(["Automatic", "Manual"]);
  const compareVehicleImages = (first, second) => {
    if (first.isMain !== second.isMain) {
      return first.isMain ? -1 : 1;
    }

    const orderDifference = first.displayOrder - second.displayOrder;
    if (orderDifference) {
      return orderDifference;
    }
    if (first.storagePath === second.storagePath) {
      return 0;
    }
    return first.storagePath < second.storagePath ? -1 : 1;
  };
  namespace.compareVehicleImages = compareVehicleImages;

  delete namespace.vehicles;
  delete namespace.getVehicleById;
  namespace.vehicleDataStatus = "loading";
  namespace.vehicleDataError = null;
  document.documentElement.dataset.vehicleDataState = "loading";

  const setPageMessage = (message) => {
    const statusElement = [
      document.querySelector("[data-results-summary]"),
      document.querySelector("[data-detail-status]"),
      document.querySelector("[data-vehicle-table-status]"),
      document.querySelector("[data-vehicle-results]")
    ].find(Boolean);

    if (statusElement) {
      statusElement.textContent = message;
      statusElement.hidden = false;
      statusElement.setAttribute("role", "status");
      const inventoryTotal = document.querySelector("[data-total-count]");
      if (inventoryTotal) {
        inventoryTotal.textContent = "—";
      }
      return;
    }

    const formWrapper = document.querySelector("[data-edit-form-wrapper]");
    if (formWrapper) {
      let editStatus = document.querySelector("[data-vehicle-data-status]");
      if (!editStatus) {
        editStatus = document.createElement("p");
        editStatus.className = "admin-dashboard__notice";
        editStatus.dataset.vehicleDataStatus = "";
        editStatus.setAttribute("role", "status");
        formWrapper.before(editStatus);
      }
      editStatus.textContent = message;
      editStatus.hidden = false;
    }
  };

  const showDataError = (error) => {
    namespace.vehicleDataStatus = "error";
    namespace.vehicleDataError = error;
    document.documentElement.dataset.vehicleDataState = "error";
    setPageMessage("Vehicle data could not be loaded. Check public read access for public.vehicles and public.vehicle_images, then reload the page.");
    console.error("[JSToprecon] Vehicle data loading failed.", error);
  };

  const clearEditLoadingMessage = () => {
    const editStatus = document.querySelector("[data-vehicle-data-status]");
    if (editStatus) {
      editStatus.hidden = true;
    }
  };

  const numberFrom = (value, field, rowIndex, tableName) => {
    const number = typeof value === "number"
      ? value
      : typeof value === "string" && value.trim()
        ? Number(value)
        : Number.NaN;
    if (!Number.isFinite(number)) {
      throw new Error(`Invalid ${field} value in public.${tableName} row ${rowIndex + 1}.`);
    }
    return number;
  };

  const mapVehicleRows = (vehicleRows, imageRows) => {
    if (!Array.isArray(vehicleRows) || !Array.isArray(imageRows)) {
      throw new Error("The vehicle queries did not return record arrays.");
    }

    const seenIds = new Set();
    const vehiclesById = new Map();
    const baseVehicles = vehicleRows.map((row, index) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        throw new Error(`Invalid vehicle record in public.vehicles row ${index + 1}.`);
      }

      const id = row.id;
      if (typeof id !== "string" || !id.trim()) {
        throw new Error(`Invalid vehicle ID in public.vehicles row ${index + 1}.`);
      }

      const normalizedId = normalizeVehicleId(id);
      if (seenIds.has(normalizedId)) {
        throw new Error(`Duplicate vehicle ID in public.vehicles after case-insensitive normalization (row ${index + 1}).`);
      }
      seenIds.add(normalizedId);

      if (typeof row.brand !== "string" || !row.brand.trim()) {
        throw new Error(`Invalid brand in public.vehicles row ${index + 1}.`);
      }
      if (typeof row.model !== "string" || !row.model.trim()) {
        throw new Error(`Invalid model in public.vehicles row ${index + 1}.`);
      }

      const year = numberFrom(row.year, "year", index, "vehicles");
      if (!Number.isInteger(year) || year < 1900 || year > 2100) {
        throw new Error(`Invalid year in public.vehicles row ${index + 1}.`);
      }

      const priceMyr = numberFrom(row.price_myr, "price_myr", index, "vehicles");
      if (priceMyr < 0) {
        throw new Error(`Invalid price_myr in public.vehicles row ${index + 1}.`);
      }

      const mileageKm = numberFrom(row.mileage_km, "mileage_km", index, "vehicles");
      if (mileageKm < 0) {
        throw new Error(`Invalid mileage_km in public.vehicles row ${index + 1}.`);
      }

      if (!allowedTransmissions.has(row.transmission)) {
        throw new Error(`Invalid transmission in public.vehicles row ${index + 1}.`);
      }
      if (!allowedStatuses.has(row.status)) {
        throw new Error(`Invalid status in public.vehicles row ${index + 1}.`);
      }

      const features = row.features == null ? [] : row.features;
      if (!Array.isArray(features) || features.some((feature) => typeof feature !== "string")) {
        throw new Error(`Invalid features in public.vehicles row ${index + 1}.`);
      }

      const vehicle = {
        id,
        brand: row.brand,
        model: row.model,
        year,
        priceMyr,
        mileageKm,
        transmission: row.transmission,
        status: row.status,
        features: Object.freeze([...features])
      };
      vehiclesById.set(normalizedId, vehicle);
      return { normalizedId, vehicle };
    });

    const imagesByVehicleId = new Map(
      baseVehicles.map(({ normalizedId }) => [normalizedId, []])
    );

    imageRows.forEach((row, index) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        throw new Error(`Invalid image record in public.vehicle_images row ${index + 1}.`);
      }

      if (typeof row.vehicle_id !== "string" || !row.vehicle_id.trim()) {
        throw new Error(`Invalid vehicle_id in public.vehicle_images row ${index + 1}.`);
      }

      const normalizedId = normalizeVehicleId(row.vehicle_id);
      if (!vehiclesById.has(normalizedId)) {
        throw new Error(`Image record in public.vehicle_images row ${index + 1} references an unknown vehicle.`);
      }

      if (typeof row.storage_path !== "string" || !row.storage_path.trim()
        || /^(blob:|data:)/i.test(row.storage_path.trim())) {
        throw new Error(`Invalid storage_path in public.vehicle_images row ${index + 1}.`);
      }
      if (typeof row.is_main !== "boolean") {
        throw new Error(`Invalid is_main value in public.vehicle_images row ${index + 1}.`);
      }

      const displayOrder = numberFrom(row.display_order, "display_order", index, "vehicle_images");
      if (!Number.isInteger(displayOrder) || displayOrder < 0) {
        throw new Error(`Invalid display_order in public.vehicle_images row ${index + 1}.`);
      }

      imagesByVehicleId.get(normalizedId).push({
        storagePath: row.storage_path,
        isMain: row.is_main,
        displayOrder
      });
    });

    const mappedVehicles = baseVehicles.map(({ normalizedId, vehicle }) => {
      const vehicleImages = imagesByVehicleId.get(normalizedId);
      vehicleImages.sort(compareVehicleImages);

      const mainImages = vehicleImages.filter((image) => image.isMain);
      if (vehicleImages.length > 0 && mainImages.length !== 1) {
        throw new Error("A vehicle with images must have exactly one Main Image in public.vehicle_images.");
      }

      return Object.freeze({
        ...vehicle,
        images: Object.freeze(vehicleImages.map((image) => image.storagePath)),
        mainImage: mainImages[0]?.storagePath || null
      });
    });

    return Object.freeze(mappedVehicles);
  };

  const loadVehicleData = async () => {
    const client = namespace.supabaseClient;
    if (!client || typeof client.schema !== "function") {
      throw new Error("The Supabase client is unavailable.");
    }

    const publicSchema = client.schema("public");
    const [vehicleResult, imageResult] = await Promise.all([
      publicSchema.from("vehicles").select("*"),
      publicSchema.from("vehicle_images").select("vehicle_id,storage_path,is_main,display_order")
    ]);

    if (vehicleResult.error) {
      throw new Error(`Could not read public.vehicles: ${vehicleResult.error.message || "Unknown query error."}`);
    }
    if (imageResult.error) {
      throw new Error(`Could not read public.vehicle_images: ${imageResult.error.message || "Unknown query error."}`);
    }

    const vehicles = mapVehicleRows(vehicleResult.data, imageResult.data);
    namespace.vehicles = vehicles;
    const vehicleIndex = new Map(
      vehicles.map((vehicle) => [normalizeVehicleId(vehicle.id), vehicle])
    );
    namespace.getVehicleById = (id) => (
      typeof id === "string" ? vehicleIndex.get(normalizeVehicleId(id)) : undefined
    );
    namespace.vehicleDataStatus = vehicles.length ? "ready" : "empty";
    document.documentElement.dataset.vehicleDataState = namespace.vehicleDataStatus;
    return vehicles;
  };

  const loadVehicleConsumers = async () => {
    for (const marker of vehicleConsumers) {
      const source = marker.dataset.vehicleConsumer;
      if (!source) {
        throw new Error("A vehicle consumer script reference is missing its source path.");
      }

      const script = document.createElement("script");
      script.src = source;
      script.async = false;

      await new Promise((resolve, reject) => {
        script.addEventListener("load", resolve, { once: true });
        script.addEventListener("error", () => {
          reject(new Error(`Could not load vehicle consumer script "${source}".`));
        }, { once: true });
        marker.replaceWith(script);
      });
    }
  };

  const showConsumerError = (error) => {
    document.documentElement.dataset.vehicleConsumerState = "error";
    setPageMessage("Vehicle data loaded, but this page could not be initialized.");
    console.error("[JSToprecon] Vehicle consumer script loading failed.", error);
  };

  setPageMessage("Loading vehicle data...");
  namespace.vehiclesReady = loadVehicleData();
  namespace.vehiclesReady.then(
    () => {
      clearEditLoadingMessage();
      return loadVehicleConsumers().catch(showConsumerError);
    },
    async (error) => {
      showDataError(error);
      clearEditLoadingMessage();
      await loadVehicleConsumers().catch(showConsumerError);
    }
  );
})();
