(() => {
  const form = document.querySelector("[data-add-vehicle-form]");
  const submitStatus = document.querySelector("[data-add-submit-status]");
  const submitButton = form?.querySelector('button[type="submit"]');
  const preview = document.querySelector("[data-vehicle-preview]");
  const previewDetails = document.querySelector("[data-preview-details]");
  const previewFeatures = document.querySelector("[data-preview-features]");
  const previewNoFeatures = document.querySelector("[data-preview-no-features]");
  const previewImageGallery = document.querySelector("[data-preview-image-gallery]");
  const previewNoImages = document.querySelector("[data-preview-no-images]");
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
    console.error("Add vehicle page sidebar controls are incomplete.");
  }

  if (!form || !submitStatus || !submitButton || !preview || !previewDetails || !previewFeatures || !previewNoFeatures || !previewImageGallery || !previewNoImages) {
    console.error("Add vehicle initialization requires its form, status, and preview elements.");
    return;
  }

  const fieldNames = ["id", "brand", "model", "year", "priceMyr", "mileageKm", "transmission", "status"];
  const fields = fieldNames.map((name) => form.querySelector(`[data-add-field="${name}"]`));
  const missingFields = fields
    .map((field, index) => ({ field, name: fieldNames[index] }))
    .filter(({ field }) => !field)
    .map(({ name }) => name);
  if (missingFields.length) {
    console.error(`Add vehicle initialization is missing required fields: ${missingFields.join(", ")}.`);
    submitStatus.textContent = "The vehicle form could not be initialized because required fields are missing.";
    submitStatus.hidden = false;
    return;
  }

  const fieldsByName = new Map(fields.map((field) => [field.name, field]));
  const minimumVehicleYear = 1886;
  const maximumVehicleYear = new Date().getFullYear();
  const maximumVehiclePriceMyr = 100000000;
  const maximumVehicleMileageKm = 5000000;
  fieldsByName.get("year").min = String(minimumVehicleYear);
  fieldsByName.get("year").max = String(maximumVehicleYear);
  fieldsByName.get("priceMyr").max = String(maximumVehiclePriceMyr);
  fieldsByName.get("mileageKm").max = String(maximumVehicleMileageKm);

  const customFeatureInput = form.querySelector("[data-custom-feature]");
  const featureAddButton = form.querySelector("[data-feature-add]");
  const featureMessage = form.querySelector("[data-feature-message]");
  const featureCount = form.querySelector("[data-feature-count]");
  const selectedFeatureList = form.querySelector("[data-selected-features]");
  const selectedFeatureEmpty = form.querySelector("[data-feature-empty]");
  const featureInputs = [...form.querySelectorAll("[data-feature-option]")];
  const imageInput = form.querySelector("[data-image-input]");
  const imageBrowseButton = form.querySelector("[data-image-browse]");
  const imageDropzone = form.querySelector("[data-image-dropzone]");
  const imageCount = form.querySelector("[data-image-count]");
  const imageMessage = form.querySelector("[data-image-message]");
  const imageGrid = form.querySelector("[data-image-grid]");
  const requiredFeatureElements = [
    customFeatureInput,
    featureAddButton,
    featureMessage,
    featureCount,
    selectedFeatureList,
    selectedFeatureEmpty
  ];
  if (requiredFeatureElements.some((element) => !element)) {
    console.error("Add vehicle feature selection is missing required controls.");
    submitStatus.textContent = "Feature selection could not be initialized because required controls are missing.";
    submitStatus.hidden = false;
    return;
  }

  const requiredImageElements = [
    imageInput,
    imageBrowseButton,
    imageDropzone,
    imageCount,
    imageMessage,
    imageGrid
  ];
  if (requiredImageElements.some((element) => !element)) {
    console.error("Add vehicle image selection is missing required controls.");
    submitStatus.textContent = "Image selection could not be initialized because required controls are missing.";
    submitStatus.hidden = false;
    return;
  }

  const selectedFeatures = new Map();
  const selectedImages = [];
  let isSaving = false;
  let mainImageId = null;
  let nextImageId = 0;
  const maximumImageCount = 10;
  const maximumImageSize = 10 * 1024 * 1024;
  const acceptedImageTypes = new Map([
    ["jpg", ["image/jpeg"]],
    ["jpeg", ["image/jpeg"]],
    ["png", ["image/png"]],
    ["webp", ["image/webp"]]
  ]);
  const normalizeFeature = (feature) => feature.trim().replace(/\s+/g, " ").toLocaleLowerCase();
  const normalizeVehicleId = (id) => id.trim().toLowerCase();
  const featureInputsByKey = new Map(
    featureInputs.map((input) => [normalizeFeature(input.value), input])
  );

  const hidePreview = () => {
    preview.hidden = true;
    previewImageGallery.replaceChildren();
    previewNoImages.hidden = true;
    submitStatus.textContent = "";
    submitStatus.hidden = true;
  };

  const setFeatureMessage = (message, invalid = false) => {
    featureMessage.textContent = message;
    featureMessage.hidden = !message;
    if (invalid) {
      customFeatureInput.setAttribute("aria-invalid", "true");
    } else {
      customFeatureInput.removeAttribute("aria-invalid");
    }
  };

  const renderSelectedFeatures = () => {
    const selectedEntries = [...selectedFeatures.entries()];
    featureCount.textContent = String(selectedEntries.length);
    selectedFeatureEmpty.hidden = selectedEntries.length > 0;

    const items = selectedEntries.map(([key, feature]) => {
      const item = document.createElement("li");
      item.className = "admin-selected-feature";
      const label = document.createElement("span");
      label.textContent = feature.label;
      item.append(label);

      if (feature.custom) {
        const removeButton = document.createElement("button");
        removeButton.type = "button";
        removeButton.className = "admin-selected-feature__remove";
        removeButton.dataset.removeFeature = key;
        removeButton.setAttribute("aria-label", `Remove custom feature ${feature.label}`);
        removeButton.textContent = "Remove";
        item.append(removeButton);
      }

      return item;
    });
    selectedFeatureList.replaceChildren(...items);
  };

  const getOrderedImages = () => {
    const mainImage = selectedImages.find((image) => image.id === mainImageId);
    return mainImage
      ? [mainImage, ...selectedImages.filter((image) => image.id !== mainImageId)]
      : [...selectedImages];
  };

  const renderSelectedImages = () => {
    imageCount.textContent = `${selectedImages.length} of ${maximumImageCount} images selected`;
    const cards = getOrderedImages().map((image) => {
      const card = document.createElement("article");
      card.className = "admin-image-card";
      card.classList.toggle("is-main-image", image.id === mainImageId);

      const thumbnail = document.createElement("img");
      thumbnail.className = "admin-image-card__thumbnail";
      thumbnail.src = image.url;
      thumbnail.alt = `Preview of ${image.file.name}`;

      const details = document.createElement("div");
      details.className = "admin-image-card__details";
      const fileName = document.createElement("p");
      fileName.className = "admin-image-card__name";
      fileName.textContent = image.file.name;
      const fileSize = document.createElement("p");
      fileSize.className = "admin-image-card__size";
      fileSize.textContent = `${(image.file.size / (1024 * 1024)).toFixed(2)} MB`;
      details.append(fileName, fileSize);

      const actions = document.createElement("div");
      actions.className = "admin-image-card__actions";
      const mainImageLabel = document.createElement("label");
      mainImageLabel.className = "admin-image-main-choice";
      const mainImageRadio = document.createElement("input");
      mainImageRadio.type = "radio";
      mainImageRadio.name = "mainVehicleImage";
      mainImageRadio.value = image.id;
      mainImageRadio.checked = image.id === mainImageId;
      mainImageRadio.dataset.imageMain = "";
      const mainImageText = document.createElement("span");
      mainImageText.textContent = image.id === mainImageId ? "Main Image" : "Set as Main Image";
      mainImageLabel.append(mainImageRadio, mainImageText);

      const removeButton = document.createElement("button");
      removeButton.className = "admin-image-card__remove";
      removeButton.type = "button";
      removeButton.dataset.removeImage = image.id;
      removeButton.setAttribute("aria-label", `Remove ${image.file.name}`);
      removeButton.textContent = "Remove";
      actions.append(mainImageLabel, removeButton);
      card.append(thumbnail, details, actions);
      return card;
    });
    imageGrid.replaceChildren(...cards);
  };

  const renderPreviewImages = (images) => {
    const galleryItems = images.map((image, index) => {
      const figure = document.createElement("figure");
      figure.className = "admin-image-preview";
      const thumbnail = document.createElement("img");
      thumbnail.src = image.url;
      thumbnail.alt = `Vehicle image: ${image.file.name}`;
      const caption = document.createElement("figcaption");
      caption.textContent = index === 0
        ? `${image.file.name} — Main Image`
        : image.file.name;
      figure.append(thumbnail, caption);
      return figure;
    });
    previewImageGallery.replaceChildren(...galleryItems);
    previewNoImages.hidden = images.length > 0;
  };

  const setImageMessage = (message, invalid = false) => {
    imageMessage.textContent = message;
    imageMessage.hidden = !message;
    if (invalid) {
      imageInput.setAttribute("aria-invalid", "true");
    } else {
      imageInput.removeAttribute("aria-invalid");
    }
  };

  const imageValidationError = (file) => {
    const extension = file.name.split(".").pop()?.toLocaleLowerCase();
    const supportedTypes = extension ? acceptedImageTypes.get(extension) : null;
    if (!supportedTypes) {
      return "Use a JPG, JPEG, PNG or WEBP image.";
    }
    if (!file.type || !supportedTypes.includes(file.type.toLocaleLowerCase())) {
      return "The browser could not verify a matching image type. Choose a recognized JPG, JPEG, PNG or WEBP file.";
    }
    if (file.size === 0) {
      return "The file is empty.";
    }
    if (file.size > maximumImageSize) {
      return "The image must be 10 MB or smaller.";
    }
    return "";
  };

  const addImageFiles = (files) => {
    if (isSaving) {
      return;
    }

    const rejectedFiles = [];
    let imageLimitReached = false;
    [...files].forEach((file) => {
      const error = imageValidationError(file);
      if (error) {
        rejectedFiles.push(`${file.name}: ${error}`);
        return;
      }
      if (selectedImages.length >= maximumImageCount) {
        imageLimitReached = true;
        return;
      }

      const image = {
        id: `vehicle-image-${nextImageId}`,
        file,
        url: URL.createObjectURL(file)
      };
      nextImageId += 1;
      selectedImages.push(image);
      if (!mainImageId) {
        mainImageId = image.id;
      }
    });

    if (imageLimitReached) {
      rejectedFiles.push(`You can select up to ${maximumImageCount} images.`);
    }
    if (rejectedFiles.length) {
      setImageMessage(`Some files were not added. ${rejectedFiles.join(" ")}`, true);
    } else {
      setImageMessage("");
    }
    renderSelectedImages();
    hidePreview();
  };

  const revokeImage = (image) => {
    URL.revokeObjectURL(image.url);
  };

  const clearSelectedImages = () => {
    const imagesToRevoke = [...selectedImages];
    selectedImages.length = 0;
    mainImageId = null;
    imageInput.value = "";
    renderSelectedImages();
    imagesToRevoke.forEach(revokeImage);
  };

  const errorMessageFor = (field) => {
    const value = field.value.trim();
    if (!value) {
      if (field.name === "id") {
        return "Enter a Vehicle ID.";
      }
      if (field.name === "brand") {
        return "Enter a brand name.";
      }
      if (field.name === "model") {
        return "Enter a model name.";
      }
      return "This field is required.";
    }

    if (field.name === "year") {
      const year = Number(value);
      if (!Number.isSafeInteger(year) || year < minimumVehicleYear || year > maximumVehicleYear) {
        return `Enter a whole year from ${minimumVehicleYear} to ${maximumVehicleYear}.`;
      }
    }

    if (field.name === "priceMyr") {
      const price = Number(value);
      if (!Number.isFinite(price) || price < 0) {
        return "Enter a valid non-negative price.";
      }
      if (price > maximumVehiclePriceMyr) {
        return "Price cannot exceed MYR 100,000,000.";
      }
    }

    if (field.name === "mileageKm") {
      const mileage = Number(value);
      if (!Number.isFinite(mileage) || mileage < 0) {
        return "Enter a valid non-negative mileage.";
      }
      if (mileage > maximumVehicleMileageKm) {
        return "Mileage cannot exceed 5,000,000 KM.";
      }
    }

    if (field.name === "transmission" && !["Automatic", "Manual"].includes(value)) {
      return "Select a valid transmission.";
    }

    if (field.name === "status" && !["available", "reserved", "sold"].includes(value)) {
      return "Select a valid vehicle status.";
    }

    return "";
  };

  const validateField = (field) => {
    const errorElement = form.querySelector(`[data-field-error="${field.name}"]`);
    if (!errorElement) {
      console.error(`Missing validation message for "${field.name}".`);
      return false;
    }

    const message = errorMessageFor(field);
    if (message) {
      field.setAttribute("aria-invalid", "true");
      errorElement.textContent = message;
      return false;
    }

    field.removeAttribute("aria-invalid");
    errorElement.textContent = "";
    return true;
  };

  const clearFieldError = (field) => {
    if (field.hasAttribute("aria-invalid")) {
      validateField(field);
    }
    hidePreview();
  };

  fields.forEach((field) => {
    field.addEventListener("blur", () => validateField(field));
    field.addEventListener(field.tagName === "SELECT" ? "change" : "input", () => clearFieldError(field));
  });

  featureInputs.forEach((input) => {
    input.addEventListener("change", () => {
      const key = normalizeFeature(input.value);
      const option = input.closest(".admin-feature-option");
      if (input.checked) {
        selectedFeatures.set(key, { label: input.value, custom: false });
      } else {
        selectedFeatures.delete(key);
      }
      if (option) {
        option.classList.toggle("is-selected", input.checked);
      }
      hidePreview();
      renderSelectedFeatures();
    });
  });

  const addCustomFeature = () => {
    const label = customFeatureInput.value.trim().replace(/\s+/g, " ");
    if (!label) {
      setFeatureMessage("Enter a feature name before adding it.", true);
      return;
    }

    const key = normalizeFeature(label);
    if (selectedFeatures.has(key)) {
      setFeatureMessage("This feature is already selected.", true);
      return;
    }

    const predefinedInput = featureInputsByKey.get(key);
    if (predefinedInput) {
      predefinedInput.checked = true;
      predefinedInput.closest(".admin-feature-option")?.classList.add("is-selected");
      selectedFeatures.set(key, { label: predefinedInput.value, custom: false });
      customFeatureInput.value = "";
      setFeatureMessage("This is a predefined feature and was selected in its category.");
      hidePreview();
      renderSelectedFeatures();
      return;
    }

    selectedFeatures.set(key, { label, custom: true });
    customFeatureInput.value = "";
    setFeatureMessage("");
    hidePreview();
    renderSelectedFeatures();
  };

  featureAddButton.addEventListener("click", addCustomFeature);
  customFeatureInput.addEventListener("input", () => {
    if (customFeatureInput.hasAttribute("aria-invalid")) {
      setFeatureMessage("");
    }
  });
  customFeatureInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      addCustomFeature();
    }
  });

  selectedFeatureList.addEventListener("click", (event) => {
    const removeButton = event.target.closest("[data-remove-feature]");
    if (!removeButton) {
      return;
    }

    const key = removeButton.dataset.removeFeature;
    const feature = selectedFeatures.get(key);
    if (!feature || !feature.custom) {
      return;
    }

    selectedFeatures.delete(key);
    hidePreview();
    renderSelectedFeatures();
  });

  imageBrowseButton.addEventListener("click", () => imageInput.click());
  imageDropzone.addEventListener("click", () => imageInput.click());
  imageDropzone.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      imageInput.click();
    }
  });
  imageInput.addEventListener("change", () => {
    addImageFiles(imageInput.files);
    imageInput.value = "";
  });
  imageDropzone.addEventListener("dragover", (event) => {
    event.preventDefault();
    imageDropzone.classList.add("is-dragover");
  });
  imageDropzone.addEventListener("dragleave", (event) => {
    if (!imageDropzone.contains(event.relatedTarget)) {
      imageDropzone.classList.remove("is-dragover");
    }
  });
  imageDropzone.addEventListener("drop", (event) => {
    event.preventDefault();
    imageDropzone.classList.remove("is-dragover");
    addImageFiles(event.dataTransfer.files);
  });
  imageGrid.addEventListener("change", (event) => {
    if (event.target.matches("[data-image-main]")) {
      mainImageId = event.target.value;
      hidePreview();
      renderSelectedImages();
    }
  });
  imageGrid.addEventListener("click", (event) => {
    const removeButton = event.target.closest("[data-remove-image]");
    if (!removeButton) {
      return;
    }

    const imageIndex = selectedImages.findIndex((image) => image.id === removeButton.dataset.removeImage);
    if (imageIndex < 0) {
      return;
    }

    const [removedImage] = selectedImages.splice(imageIndex, 1);
    if (mainImageId === removedImage.id) {
      mainImageId = selectedImages[0]?.id || null;
    }
    hidePreview();
    renderSelectedImages();
    revokeImage(removedImage);
  });
  window.addEventListener("pagehide", (event) => {
    if (!event.persisted) {
      selectedImages.forEach(revokeImage);
    }
  });

  const currencyFormatter = new Intl.NumberFormat("en-MY", {
    style: "currency",
    currency: "MYR",
    maximumFractionDigits: 2
  });
  const numberFormatter = new Intl.NumberFormat("en-MY", {
    maximumFractionDigits: 2
  });

  const setSubmitStatus = (message) => {
    submitStatus.textContent = message;
    submitStatus.hidden = !message;
  };

  const setFieldError = (field, message) => {
    const errorElement = form.querySelector(`[data-field-error="${field.name}"]`);
    if (!errorElement) {
      console.error(`Missing validation message for "${field.name}".`);
      return;
    }
    field.setAttribute("aria-invalid", "true");
    errorElement.textContent = message;
  };

  const setFormSaving = (saving) => {
    isSaving = saving;
    form.setAttribute("aria-busy", String(saving));
    if (saving) {
      form.querySelectorAll("button, input, select, textarea").forEach((control) => {
        control.dataset.wasDisabled = String(control.disabled);
        control.disabled = true;
      });
      submitButton.textContent = "Saving...";
      return;
    }

    form.querySelectorAll("button, input, select, textarea").forEach((control) => {
      if (control.dataset.wasDisabled !== undefined) {
        control.disabled = control.dataset.wasDisabled === "true";
        delete control.dataset.wasDisabled;
      }
    });
    submitButton.textContent = "Save Vehicle";
  };

  const getSupabaseClient = () => {
    const client = window.JSToprecon?.supabaseClient;
    if (
      !client
      || typeof client.from !== "function"
      || typeof client.storage?.from !== "function"
    ) {
      throw new Error("The Supabase database or Storage client is unavailable.");
    }
    return client;
  };

  const getVehicleImageBucket = () => {
    const bucket = window.JSToprecon?.supabaseConfig?.vehicleImageBucket;
    if (bucket !== "vehicle-images") {
      throw new Error("The configured vehicle image bucket is unavailable.");
    }
    return bucket;
  };

  const vehicleIdExists = async (client, vehicleId) => {
    const pageSize = 1000;
    let offset = 0;
    const normalizedId = normalizeVehicleId(vehicleId);

    while (true) {
      const { data, error } = await client
        .from("vehicles")
        .select("id")
        .order("id", { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (error) {
        throw error;
      }
      if (!Array.isArray(data)) {
        throw new Error("Supabase returned an invalid Vehicle ID list.");
      }
      if (data.some((record) => (
        typeof record?.id === "string"
        && normalizeVehicleId(record.id) === normalizedId
      ))) {
        return true;
      }
      if (data.length < pageSize) {
        return false;
      }
      offset += pageSize;
    }
  };

  const encodeVehicleFolder = (vehicleId) => (
    [...new TextEncoder().encode(vehicleId)]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("")
  );

  const createImageStoragePath = (vehicleId, file) => {
    const extension = file.name.split(".").pop()?.toLocaleLowerCase();
    if (!extension || !acceptedImageTypes.has(extension)) {
      throw new Error("A selected image has an unsupported file extension.");
    }
    if (typeof window.crypto?.randomUUID !== "function") {
      throw new Error("Secure image upload is unavailable in this browser.");
    }
    return `vehicles/${encodeVehicleFolder(vehicleId)}/${window.crypto.randomUUID()}.${extension}`;
  };

  const getUniqueFeatureLabels = () => {
    const seen = new Set();
    return [...selectedFeatures.values()].reduce((labels, feature) => {
      const label = feature.label.trim().replace(/\s+/g, " ");
      const key = normalizeFeature(label);
      if (label && !seen.has(key)) {
        seen.add(key);
        labels.push(label);
      }
      return labels;
    }, []);
  };

  const uploadVehicleImages = async (
    client,
    vehicleId,
    orderedImages,
    uploadedPaths,
    uncertainStoragePaths
  ) => {
    const bucketName = getVehicleImageBucket();
    const bucket = client.storage.from(bucketName);
    const imageRows = [];

    for (const [index, image] of orderedImages.entries()) {
      if (typeof File === "undefined" || !(image.file instanceof File)) {
        throw new Error("A selected image is not an uploadable file.");
      }
      const validationError = imageValidationError(image.file);
      if (validationError) {
        throw new Error(`${image.file.name}: ${validationError}`);
      }

      const requestedPath = createImageStoragePath(vehicleId, image.file);
      let result;
      try {
        result = await bucket.upload(requestedPath, image.file, {
          cacheControl: "3600",
          contentType: image.file.type,
          upsert: false
        });
      } catch (error) {
        uncertainStoragePaths.push(requestedPath);
        throw error;
      }
      const { data, error } = result;
      if (error) {
        const statusCode = Number(error.statusCode ?? error.status);
        if (!Number.isFinite(statusCode) || statusCode === 0 || statusCode >= 500) {
          uncertainStoragePaths.push(requestedPath);
        }
        throw error;
      }
      if (typeof data?.path !== "string" || data.path !== requestedPath) {
        uncertainStoragePaths.push(requestedPath);
        if (typeof data?.path === "string") {
          uncertainStoragePaths.push(data.path);
        }
        throw new Error("Supabase returned an unexpected image Storage path.");
      }

      uploadedPaths.push(data.path);
      imageRows.push({
        vehicle_id: vehicleId,
        storage_path: data.path,
        display_order: index,
        is_main: index === 0
      });
    }

    return imageRows;
  };

  const removeUploadedImages = async (client, uploadedPaths) => {
    const paths = [...new Set(uploadedPaths)];
    if (!paths.length) {
      return { removedPaths: [], remainingPaths: [] };
    }

    let bucket;
    try {
      bucket = client.storage.from(getVehicleImageBucket());
    } catch (error) {
      console.error("[JSToprecon] Could not clean up uploaded vehicle images.", error);
      return { removedPaths: [], remainingPaths: paths };
    }

    const removedPaths = [];
    const remainingPaths = [];
    for (const storagePath of paths) {
      try {
        const { error } = await bucket.remove([storagePath]);
        if (error) {
          throw error;
        }

        const existence = await bucket.exists(storagePath);
        const verifyStorageObjectAbsent = window.JSToprecon?.isStorageObjectConfirmedAbsent;
        if (
          typeof verifyStorageObjectAbsent !== "function"
          || !verifyStorageObjectAbsent(existence)
        ) {
          throw new Error(
            existence?.data === true
              ? "Storage still reports that the object exists."
              : existence?.error?.message || "Storage returned an ambiguous existence result."
          );
        }
        removedPaths.push(storagePath);
      } catch (error) {
        remainingPaths.push(storagePath);
        console.error(
          `[JSToprecon] Could not confirm cleanup of uploaded image "${storagePath}".`,
          error
        );
      }
    }

    return { removedPaths, remainingPaths };
  };

  const rollbackInsertedVehicle = async (client, vehicleId, imageRows) => {
    const failures = [];
    let imageMetadataRemoved = true;

    if (imageRows.length) {
      try {
        const { error } = await client
          .from("vehicle_images")
          .delete()
          .eq("vehicle_id", vehicleId)
          .select("storage_path");
        if (error) {
          imageMetadataRemoved = false;
          failures.push("The vehicle image metadata could not be removed.");
          console.error("[JSToprecon] Could not roll back vehicle image metadata.", error);
        } else {
          const { data, error: verificationError } = await client
            .from("vehicle_images")
            .select("storage_path")
            .eq("vehicle_id", vehicleId);
          if (verificationError || !Array.isArray(data) || data.length) {
            imageMetadataRemoved = false;
            failures.push("The vehicle image metadata could not be verified as removed.");
            console.error(
              "[JSToprecon] Could not verify vehicle image metadata cleanup.",
              verificationError || new Error("Vehicle image metadata remains after cleanup.")
            );
          }
        }
      } catch (error) {
        imageMetadataRemoved = false;
        failures.push("The vehicle image metadata could not be removed.");
        console.error("[JSToprecon] Could not roll back vehicle image metadata.", error);
      }
    }

    if (imageMetadataRemoved) {
      try {
        const { data, error } = await client
          .from("vehicles")
          .delete()
          .eq("id", vehicleId)
          .select("id");
        if (error) {
          failures.push(`The inserted vehicle record (${vehicleId}) could not be removed.`);
          console.error("[JSToprecon] Could not roll back the inserted vehicle.", error);
        } else if (!Array.isArray(data) || !data.some((record) => record.id === vehicleId)) {
          const { data: remainingVehicle, error: verificationError } = await client
            .from("vehicles")
            .select("id")
            .eq("id", vehicleId)
            .maybeSingle();
          if (verificationError || remainingVehicle?.id === vehicleId) {
            failures.push(`The inserted vehicle record (${vehicleId}) could not be verified as removed.`);
            console.error(
              "[JSToprecon] Could not verify vehicle record cleanup.",
              verificationError || new Error("The vehicle record remains after cleanup.")
            );
          }
        }
      } catch (error) {
        failures.push(`The inserted vehicle record (${vehicleId}) could not be removed.`);
        console.error("[JSToprecon] Could not roll back the inserted vehicle.", error);
      }
    }

    return { imageMetadataRemoved, failures };
  };

  const renderVehiclePreview = (vehiclePreview, orderedImages) => {
    previewDetails.replaceChildren();
    appendPreviewDetail("Vehicle ID (Stock ID)", vehiclePreview.id);
    appendPreviewDetail("Brand", vehiclePreview.brand);
    appendPreviewDetail("Model", vehiclePreview.model);
    appendPreviewDetail("Year", String(vehiclePreview.year));
    appendPreviewDetail("Price", currencyFormatter.format(vehiclePreview.priceMyr));
    appendPreviewDetail("Mileage", `${numberFormatter.format(vehiclePreview.mileageKm)} km`);
    appendPreviewDetail("Transmission", vehiclePreview.transmission);
    appendPreviewDetail("Status", vehiclePreview.status.charAt(0).toUpperCase() + vehiclePreview.status.slice(1));

    const featureItems = vehiclePreview.features.map((feature) => {
      const item = document.createElement("li");
      item.textContent = feature;
      return item;
    });
    previewFeatures.replaceChildren(...featureItems);
    previewNoFeatures.hidden = vehiclePreview.features.length > 0;
    renderPreviewImages(orderedImages);
    preview.hidden = false;
  };

  const appendPreviewDetail = (label, value) => {
    const term = document.createElement("dt");
    term.textContent = label;
    const description = document.createElement("dd");
    description.textContent = value;
    previewDetails.append(term, description);
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (isSaving) {
      return;
    }
    hidePreview();

    const invalidFields = fields.filter((field) => !validateField(field));
    if (invalidFields.length) {
      invalidFields[0].focus();
      return;
    }

    const vehicleId = fieldsByName.get("id").value.trim();
    const orderedImages = getOrderedImages();
    const vehiclePreview = {
      id: vehicleId,
      brand: fieldsByName.get("brand").value.trim(),
      model: fieldsByName.get("model").value.trim(),
      year: Number(fieldsByName.get("year").value),
      priceMyr: Number(fieldsByName.get("priceMyr").value),
      mileageKm: Number(fieldsByName.get("mileageKm").value),
      transmission: fieldsByName.get("transmission").value,
      status: fieldsByName.get("status").value,
      features: getUniqueFeatureLabels(),
      images: orderedImages.map((image) => image.url),
      mainImage: orderedImages[0]?.url || null
    };

    const vehicleRecord = {
      id: vehiclePreview.id,
      brand: vehiclePreview.brand,
      model: vehiclePreview.model,
      year: vehiclePreview.year,
      price_myr: vehiclePreview.priceMyr,
      mileage_km: vehiclePreview.mileageKm,
      transmission: vehiclePreview.transmission,
      status: vehiclePreview.status,
      features: vehiclePreview.features
    };

    setFormSaving(true);
    setSubmitStatus("Verifying Admin access and checking the Vehicle ID...");
    let client;
    let failureStage = "authorization";
    let vehicleInserted = false;
    let imageRows = [];
    const uploadedPaths = [];
    const uncertainStoragePaths = [];

    try {
      const authorization = await window.JSToprecon?.adminAuthReady;
      if (!authorization?.authorized) {
        throw new Error("Admin authorization is no longer available.");
      }
      client = getSupabaseClient();

      failureStage = "duplicate-check";
      if (await vehicleIdExists(client, vehicleId)) {
        setFormSaving(false);
        setFieldError(fieldsByName.get("id"), "This Vehicle ID already exists. Enter a different ID.");
        setSubmitStatus("A vehicle with this ID already exists. No changes were saved.");
        fieldsByName.get("id").focus();
        return;
      }

      renderVehiclePreview(vehiclePreview, orderedImages);
      setSubmitStatus("Uploading selected vehicle images...");
      failureStage = "image-upload";
      imageRows = await uploadVehicleImages(
        client,
        vehicleId,
        orderedImages,
        uploadedPaths,
        uncertainStoragePaths
      );

      setSubmitStatus("Saving vehicle details...");
      failureStage = "vehicle-insert";
      const { error: vehicleError } = await client.from("vehicles").insert(vehicleRecord);
      if (vehicleError) {
        throw vehicleError;
      }
      vehicleInserted = true;

      if (imageRows.length) {
        setSubmitStatus("Saving vehicle image details...");
        failureStage = "image-metadata";
        const { error: imageError } = await client.from("vehicle_images").insert(imageRows);
        if (imageError) {
          throw imageError;
        }
      }
    } catch (error) {
      console.error("[JSToprecon] Could not save the new vehicle.", error);
      const cleanupFailures = [];
      let imageMetadataRemoved = true;
      let confirmedStoragePaths = [];

      if (vehicleInserted && client) {
        const rollback = await rollbackInsertedVehicle(client, vehicleId, imageRows);
        cleanupFailures.push(...rollback.failures);
        imageMetadataRemoved = rollback.imageMetadataRemoved;
      }

      let remainingStoragePaths = [];
      const storagePathsForCleanup = [...new Set([...uploadedPaths, ...uncertainStoragePaths])];
      if (imageMetadataRemoved && client) {
        const cleanup = await removeUploadedImages(client, storagePathsForCleanup);
        confirmedStoragePaths = cleanup.removedPaths;
        remainingStoragePaths = cleanup.remainingPaths;
      } else {
        remainingStoragePaths = storagePathsForCleanup;
      }
      remainingStoragePaths = [...new Set(remainingStoragePaths)];

      setFormSaving(false);
      if (failureStage === "vehicle-insert" && error?.code === "23505") {
        setFieldError(fieldsByName.get("id"), "This Vehicle ID already exists. Enter a different ID.");
        if (!cleanupFailures.length && !remainingStoragePaths.length) {
          setSubmitStatus("A vehicle with this ID already exists. No changes were saved.");
          fieldsByName.get("id").focus();
          return;
        }
      }

      if (cleanupFailures.length || remainingStoragePaths.length) {
        const details = [
          ...cleanupFailures,
          confirmedStoragePaths.length
            ? `Storage objects confirmed removed: ${confirmedStoragePaths.join(", ")}.`
            : "",
          remainingStoragePaths.length
            ? imageMetadataRemoved
              ? `Storage objects may need manual cleanup: ${remainingStoragePaths.join(", ")}.`
              : `Uploaded objects were left in Storage because image metadata could not be removed safely: ${remainingStoragePaths.join(", ")}.`
            : ""
        ].filter(Boolean);
        setSubmitStatus(
          `The save did not complete and cleanup was partial. Manual cleanup may be needed. Vehicle ID: ${vehicleId}. ${details.join(" ")}`
        );
        return;
      }

      if (failureStage === "duplicate-check") {
        setSubmitStatus("The Vehicle ID could not be checked. Nothing was saved; please try again.");
      } else if (failureStage === "image-upload") {
        setSubmitStatus("One or more images could not be uploaded. No vehicle was saved; please try again.");
      } else if (failureStage === "image-metadata") {
        setSubmitStatus("Image details could not be saved. The new vehicle and uploaded images were rolled back.");
      } else if (failureStage === "vehicle-insert" && error?.code === "23505") {
        setSubmitStatus("A vehicle with this ID already exists. No changes were saved.");
      } else if (failureStage === "vehicle-insert") {
        setSubmitStatus("Vehicle details could not be saved. Uploaded images were cleaned up; please try again.");
      } else {
        setSubmitStatus("Admin access or the Supabase service could not be verified. Nothing was saved.");
      }
      return;
    }

    setSubmitStatus("Vehicle saved successfully. Redirecting to Vehicle Management...");
    window.setTimeout(() => {
      window.location.assign(new URL("vehicles.html", window.location.href).href);
    }, 900);
  });

  form.addEventListener("reset", (event) => {
    if (isSaving) {
      event.preventDefault();
      return;
    }
    window.setTimeout(() => {
      hidePreview();
      selectedFeatures.clear();
      clearSelectedImages();
      setImageMessage("");
      featureInputs.forEach((input) => {
        input.checked = false;
        input.closest(".admin-feature-option")?.classList.remove("is-selected");
      });
      customFeatureInput.value = "";
      customFeatureInput.removeAttribute("aria-invalid");
      setFeatureMessage("");
      fields.forEach((field) => {
        field.removeAttribute("aria-invalid");
        const errorElement = form.querySelector(`[data-field-error="${field.name}"]`);
        if (errorElement) {
          errorElement.textContent = "";
        }
      });
      renderSelectedFeatures();
      previewDetails.replaceChildren();
      previewFeatures.replaceChildren();
      previewNoFeatures.hidden = true;
    }, 0);
  });

  renderSelectedFeatures();
})();
