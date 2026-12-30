(() => {
  const formWrapper = document.querySelector("[data-edit-form-wrapper]");
  const form = document.querySelector("[data-edit-vehicle-form]");
  const loadError = document.querySelector("[data-edit-load-error]");
  const loadErrorMessage = document.querySelector("[data-edit-load-error-message]");
  const submitStatus = document.querySelector("[data-edit-submit-status]");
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
    console.error("Edit vehicle page sidebar controls are incomplete.");
  }

  const showLoadError = (message, logError = true) => {
    if (loadErrorMessage) {
      loadErrorMessage.textContent = message;
    }
    if (loadError) {
      loadError.hidden = false;
    }
    if (formWrapper) {
      formWrapper.hidden = true;
    }
    if (logError) {
      console.error(message);
    }
  };

  if (!formWrapper || !form || !loadError || !loadErrorMessage || !submitStatus || !preview
    || !previewDetails || !previewFeatures || !previewNoFeatures || !previewImageGallery || !previewNoImages) {
    showLoadError("The edit page could not be initialized because required page elements are missing.");
    return;
  }

  const requestedId = new URLSearchParams(window.location.search).get("id")?.trim();
  if (!requestedId) {
    showLoadError("A Vehicle ID was not provided. Return to Vehicle Management and choose a vehicle to edit.", false);
    return;
  }

  const vehicles = window.JSToprecon?.vehicles;
  if (!Array.isArray(vehicles)) {
    showLoadError("The shared vehicle inventory could not be loaded. Return to Vehicle Management and try again.");
    return;
  }

  const normalizeVehicleId = (id) => String(id).trim().toLowerCase();
  const selectedVehicle = vehicles.find((vehicle) => (
    vehicle
    && typeof vehicle.id === "string"
    && normalizeVehicleId(vehicle.id) === normalizeVehicleId(requestedId)
  ));
  if (!selectedVehicle) {
    showLoadError(`Vehicle "${requestedId}" was not found. Return to Vehicle Management and choose an available record.`, false);
    return;
  }
  const originalVehicleId = selectedVehicle.id;

  const fieldNames = ["id", "brand", "model", "year", "priceMyr", "mileageKm", "transmission", "status"];
  const fields = fieldNames.map((name) => form.querySelector(`[data-edit-field="${name}"]`));
  const missingFields = fields
    .map((field, index) => ({ field, name: fieldNames[index] }))
    .filter(({ field }) => !field)
    .map(({ name }) => name);
  if (missingFields.length) {
    showLoadError(`The edit form is missing required fields: ${missingFields.join(", ")}.`);
    return;
  }

  const fieldsByName = new Map(fields.map((field) => [field.name, field]));
  fieldsByName.get("id").readOnly = true;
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
  const imageEmpty = form.querySelector("[data-image-empty]");
  const imageGrid = form.querySelector("[data-image-grid]");
  const requiredControls = [
    customFeatureInput,
    featureAddButton,
    featureMessage,
    featureCount,
    selectedFeatureList,
    selectedFeatureEmpty,
    imageInput,
    imageBrowseButton,
    imageDropzone,
    imageCount,
    imageMessage,
    imageEmpty,
    imageGrid
  ];
  if (requiredControls.some((element) => !element)) {
    showLoadError("The edit form could not be initialized because feature or image controls are missing.");
    return;
  }

  const selectedFeatures = new Map();
  const selectedImages = [];
  let mainImageId = null;
  let nextImageId = 0;
  let invalidExistingImageCount = 0;
  let databaseMainStoragePath = selectedVehicle.mainImage;
  const maximumImageCount = 10;
  const maximumImageSize = 10 * 1024 * 1024;
  const acceptedImageTypes = new Map([
    ["jpg", ["image/jpeg"]],
    ["jpeg", ["image/jpeg"]],
    ["png", ["image/png"]],
    ["webp", ["image/webp"]]
  ]);
  const normalizeFeature = (feature) => feature.trim().replace(/\s+/g, " ").toLowerCase();
  const featureInputsByKey = new Map(
    featureInputs.map((input) => [normalizeFeature(input.value), input])
  );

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
    return [...selectedImages];
  };

  const selectMainImage = (imageId) => {
    const selectedIndex = selectedImages.findIndex((image) => image.id === imageId);
    if (selectedIndex < 0) {
      return false;
    }

    const [newMain] = selectedImages.splice(selectedIndex, 1);
    selectedImages.unshift(newMain);

    if (mainImageId !== imageId) {
      const previousMain = selectedImages.findIndex((image) => image.id === mainImageId);
      if (previousMain > 1) {
        const [oldMain] = selectedImages.splice(previousMain, 1);
        selectedImages.splice(1, 0, oldMain);
      }
    }

    mainImageId = imageId;
    selectedImages.forEach((image) => {
      image.isMain = image.id === mainImageId;
    });
    return true;
  };

  const moveImageToIndex = (imageId, insertionIndex) => {
    const sourceIndex = selectedImages.findIndex((image) => image.id === imageId);
    if (sourceIndex < 0) {
      return false;
    }

    const boundedIndex = Math.max(0, Math.min(insertionIndex, selectedImages.length));
    let destinationIndex = boundedIndex;
    if (sourceIndex < destinationIndex) {
      destinationIndex -= 1;
    }
    if (sourceIndex === destinationIndex) {
      return false;
    }

    const [movedImage] = selectedImages.splice(sourceIndex, 1);
    selectedImages.splice(destinationIndex, 0, movedImage);
    if (destinationIndex === 0) {
      mainImageId = movedImage.id;
    }
    selectedImages.forEach((image) => {
      image.isMain = image.id === mainImageId;
    });
    return true;
  };

  const getDropInsertionIndex = (targetCard, clientX, clientY) => {
    const targetIndex = selectedImages.findIndex((image) => (
      image.id === targetCard.dataset.imageCard
    ));
    if (targetIndex < 0) {
      return -1;
    }
    const bounds = targetCard.getBoundingClientRect();
    const isBefore = clientY < bounds.top + bounds.height / 2
      || (
        Math.abs(clientY - (bounds.top + bounds.height / 2)) < bounds.height * 0.15
        && clientX < bounds.left + bounds.width / 2
      );
    return targetIndex + (isBefore ? 0 : 1);
  };

  const reorderImageAtDrop = (targetCard, clientX, clientY) => {
    const insertionIndex = getDropInsertionIndex(targetCard, clientX, clientY);
    if (insertionIndex < 0) {
      return;
    }
    if (draggedImageId === mainImageId && insertionIndex !== 0) {
      setImageMessage("The Main Image must stay first in the gallery.", true);
      return;
    }
    const movedToFirst = insertionIndex === 0 && draggedImageId !== mainImageId;
    const reordered = moveImageToIndex(draggedImageId, insertionIndex);
    if (!reordered) {
      return;
    }
    hidePreview();
    renderSelectedImages();
    setImageMessage(movedToFirst
      ? "The image moved to first and is now the Main Image. Save the vehicle to persist it."
      : "Image order updated. Save the vehicle to persist it.");
  };

  let imageDeletionInProgress = false;
  const deletingImageIds = new Set();
  let draggedImageId = null;
  let pointerDrag = null;

  const renderSelectedImages = () => {
    const existingCount = selectedImages.filter((image) => !image.file).length;
    const newCount = selectedImages.filter((image) => image.file).length;
    imageCount.textContent = `${existingCount} existing, ${newCount} new`;
    imageEmpty.hidden = selectedImages.length > 0;
    const imageLimitReached = selectedImages.length >= maximumImageCount;
    imageInput.disabled = imageLimitReached;
    imageBrowseButton.disabled = imageLimitReached;
    imageDropzone.classList.toggle("is-disabled", imageLimitReached);
    imageDropzone.setAttribute("aria-disabled", String(imageLimitReached));
    imageDropzone.tabIndex = imageLimitReached ? -1 : 0;

    const cards = selectedImages.map((image, index) => {
      const card = document.createElement("article");
      card.className = "admin-image-card";
      card.draggable = false;
      card.dataset.imageCard = image.id;
      const isSelectedMain = index === 0 && mainImageId === image.id;
      card.classList.toggle("is-main-image", isSelectedMain);

      if (isSelectedMain) {
        const mainBadge = document.createElement("span");
        mainBadge.className = "admin-image-card__main-badge";
        mainBadge.textContent = "Main";
        card.append(mainBadge);
      }

      if (image.url) {
        const thumbnail = document.createElement("img");
        thumbnail.className = "admin-image-card__thumbnail";
        thumbnail.draggable = false;
        thumbnail.src = image.url;
        thumbnail.alt = image.file
          ? `New vehicle image preview: ${image.fileName}`
          : `Existing vehicle image: ${image.fileName}`;
        card.append(thumbnail);
      } else {
        const unavailable = document.createElement("p");
        unavailable.className = "admin-image-card__details";
        unavailable.textContent = "Image preview unavailable";
        card.append(unavailable);
      }

      const details = document.createElement("div");
      details.className = "admin-image-card__details";
      const fileName = document.createElement("p");
      fileName.className = "admin-image-card__name";
      fileName.textContent = image.fileName;
      const fileSize = document.createElement("p");
      fileSize.className = "admin-image-card__size";
      fileSize.textContent = image.file
        ? isSelectedMain ? "New image · selected as Main Image" : "New image · will be uploaded"
        : isSelectedMain ? "Main image · selected" : "Existing image";
      details.append(fileName, fileSize);
      card.append(details);

      const actions = document.createElement("div");
      actions.className = "admin-image-card__actions";

      const mainButton = document.createElement("button");
      mainButton.type = "button";
      mainButton.className = "admin-image-main-choice";
      mainButton.dataset.setMainImage = image.id;
      mainButton.textContent = isSelectedMain ? "Main" : "Set as Main";
      mainButton.disabled = isSelectedMain || imageDeletionInProgress;
      actions.append(mainButton);

      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.className = "admin-image-card__remove";
      if (image.file) {
        removeButton.dataset.removeNewImage = image.id;
        removeButton.textContent = "Remove";
        removeButton.disabled = imageDeletionInProgress;
        removeButton.setAttribute("aria-label", `Remove new image ${image.fileName}`);
      } else {
        removeButton.dataset.deleteExistingImage = image.id;
        removeButton.textContent = deletingImageIds.has(image.id) ? "Deleting..." : "Remove";
        removeButton.disabled = imageDeletionInProgress || deletingImageIds.has(image.id);
        removeButton.setAttribute(
          "aria-label",
          isSelectedMain
            ? `Remove ${image.fileName}; main image protection applies`
            : `Remove ${image.fileName}`
        );
      }
      actions.append(removeButton);
      card.append(actions);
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
      thumbnail.alt = `Vehicle image: ${image.fileName}`;
      const caption = document.createElement("figcaption");
      caption.textContent = index === 0
        ? `${image.fileName} — Main Image`
        : image.fileName;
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
    const extension = file.name.split(".").pop()?.toLowerCase();
    const supportedTypes = extension ? acceptedImageTypes.get(extension) : null;
    if (!supportedTypes) {
      return "Use a JPG, JPEG, PNG or WEBP image.";
    }
    if (file.type && !supportedTypes.includes(file.type.toLowerCase())) {
      return "The file type does not match its extension. Choose a valid JPG, JPEG, PNG or WEBP image.";
    }
    if (file.size === 0) {
      return "The file is empty.";
    }
    if (file.size > maximumImageSize) {
      return "The image must be 10 MB or smaller.";
    }
    return "";
  };

  const isDuplicateImageFile = (file) => selectedImages.some((image) => (
    image.file
    && image.file.name.toLowerCase() === file.name.toLowerCase()
    && image.file.size === file.size
    && image.file.lastModified === file.lastModified
  ));

  const revokeImage = (image) => {
    if (image.isTemporary) {
      URL.revokeObjectURL(image.url);
    }
  };

  const addImageFiles = (files) => {
    const rejectedFiles = [];
    let imageLimitReached = false;
    [...files].forEach((file) => {
      const error = imageValidationError(file);
      if (error) {
        rejectedFiles.push(`${file.name}: ${error}`);
        return;
      }
      if (isDuplicateImageFile(file)) {
        rejectedFiles.push(`${file.name}: This image is already selected.`);
        return;
      }
      if (selectedImages.length >= maximumImageCount) {
        imageLimitReached = true;
        return;
      }

      const image = {
        id: `vehicle-image-${nextImageId}`,
        file,
        fileName: file.name,
        isTemporary: true,
        isMain: false,
        url: URL.createObjectURL(file)
      };
      nextImageId += 1;
      selectedImages.push(image);
      if (!mainImageId) {
        mainImageId = image.id;
        image.isMain = true;
      }
    });

    if (imageLimitReached) {
      rejectedFiles.push(`You can select up to ${maximumImageCount} images.`);
    }
    setImageMessage(
      rejectedFiles.length
        ? `Some files were not added. ${rejectedFiles.join(" ")}`
        : "",
      rejectedFiles.length > 0
    );
    renderSelectedImages();
    hidePreview();
  };

  const clearNewImages = () => {
    const imagesToRevoke = selectedImages.filter((image) => image.isTemporary);
    imagesToRevoke.forEach(revokeImage);
  };

  const getInitialImages = () => {
    const storagePaths = Array.isArray(selectedVehicle.images) ? selectedVehicle.images : [];
    const resolveImageUrl = window.JSToprecon?.resolveVehicleImageUrl;
    return {
      images: storagePaths.map((storagePath, index) => {
        const url = typeof resolveImageUrl === "function"
          ? resolveImageUrl(storagePath)
          : null;
        const path = typeof storagePath === "string" ? storagePath : "";
        return {
          id: `vehicle-image-${index}`,
          storagePath: path,
          fileName: path.split("/").filter(Boolean).pop() || `Existing image ${index + 1}`,
          isMain: path === databaseMainStoragePath,
          url
        };
      }),
      invalidCount: storagePaths.filter((storagePath) => (
        typeof storagePath !== "string" || !storagePath.trim()
      )).length
    };
  };

  const loadInitialImages = () => {
    const { images, invalidCount } = getInitialImages();
    invalidExistingImageCount = invalidCount;
    selectedImages.push(...images);
    const initialMain = selectedImages.find((image) => image.isMain);
    mainImageId = initialMain?.id || selectedImages[0]?.id || null;
    if (initialMain) {
      const mainIndex = selectedImages.findIndex((image) => image.id === mainImageId);
      if (mainIndex > 0) {
        selectedImages.unshift(selectedImages.splice(mainIndex, 1)[0]);
      }
    }
    selectedImages.forEach((image) => {
      image.isMain = image.id === mainImageId;
    });
    renderSelectedImages();
    const warnings = [];
    if (invalidCount) {
      warnings.push("One or more existing image records contain invalid paths.");
    } else if (selectedImages.some((image) => !image.url)) {
      warnings.push("One or more existing images could not be previewed. They will remain unchanged.");
    }
    setImageMessage(warnings.join(" "), invalidCount > 0);
  };

  const hidePreview = () => {
    preview.hidden = true;
    previewDetails.replaceChildren();
    previewFeatures.replaceChildren();
    previewImageGallery.replaceChildren();
    previewNoFeatures.hidden = true;
    previewNoImages.hidden = true;
    submitStatus.textContent = "";
    submitStatus.hidden = true;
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

    if (field.name === "id") {
      if (value !== originalVehicleId) {
        return "The Vehicle ID cannot be changed.";
      }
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

  const currencyFormatter = new Intl.NumberFormat("en-MY", {
    style: "currency",
    currency: "MYR",
    maximumFractionDigits: 2
  });
  const numberFormatter = new Intl.NumberFormat("en-MY", {
    maximumFractionDigits: 2
  });

  const appendPreviewDetail = (label, value) => {
    const term = document.createElement("dt");
    term.textContent = label;
    const description = document.createElement("dd");
    description.textContent = value;
    previewDetails.append(term, description);
  };

  const renderPreview = (vehicle, orderedImages) => {
    previewDetails.replaceChildren();
    appendPreviewDetail("Vehicle ID (Stock ID)", vehicle.id);
    appendPreviewDetail("Brand", vehicle.brand);
    appendPreviewDetail("Model", vehicle.model);
    appendPreviewDetail("Year", String(vehicle.year));
    appendPreviewDetail("Price", currencyFormatter.format(vehicle.priceMyr));
    appendPreviewDetail("Mileage", `${numberFormatter.format(vehicle.mileageKm)} km`);
    appendPreviewDetail("Transmission", vehicle.transmission);
    appendPreviewDetail("Status", vehicle.status.charAt(0).toUpperCase() + vehicle.status.slice(1));

    const featureItems = vehicle.features.map((feature) => {
      const item = document.createElement("li");
      item.textContent = feature;
      return item;
    });
    previewFeatures.replaceChildren(...featureItems);
    previewNoFeatures.hidden = vehicle.features.length > 0;
    renderPreviewImages(orderedImages);
    preview.hidden = false;
    submitStatus.textContent = "Temporary demonstration preview only. No vehicle details or images have been saved. Permanent database saving and image storage will be implemented during Part 9 (Supabase Integration).";
    submitStatus.hidden = false;
  };

  const loadVehicleFields = () => {
    fieldsByName.get("id").value = String(selectedVehicle.id);
    fieldsByName.get("brand").value = typeof selectedVehicle.brand === "string" ? selectedVehicle.brand : "";
    fieldsByName.get("model").value = typeof selectedVehicle.model === "string" ? selectedVehicle.model : "";
    fieldsByName.get("year").value = String(selectedVehicle.year ?? "");
    fieldsByName.get("priceMyr").value = String(selectedVehicle.priceMyr ?? "");
    fieldsByName.get("mileageKm").value = String(selectedVehicle.mileageKm ?? "");
    fieldsByName.get("transmission").value = typeof selectedVehicle.transmission === "string" ? selectedVehicle.transmission : "";
    fieldsByName.get("status").value = typeof selectedVehicle.status === "string" ? selectedVehicle.status : "";
  };

  const loadVehicleFeatures = () => {
    selectedFeatures.clear();
    featureInputs.forEach((input) => {
      input.checked = false;
      input.closest(".admin-feature-option")?.classList.remove("is-selected");
    });

    const seenFeatures = new Set();
    const features = Array.isArray(selectedVehicle.features) ? selectedVehicle.features : [];
    features.forEach((value) => {
      if (typeof value !== "string" || !value.trim()) {
        return;
      }
      const label = value.trim().replace(/\s+/g, " ");
      const key = normalizeFeature(label);
      if (seenFeatures.has(key)) {
        return;
      }
      seenFeatures.add(key);

      const predefinedInput = featureInputsByKey.get(key);
      if (predefinedInput) {
        predefinedInput.checked = true;
        predefinedInput.closest(".admin-feature-option")?.classList.add("is-selected");
        selectedFeatures.set(key, { label: predefinedInput.value, custom: false });
      } else {
        selectedFeatures.set(key, { label, custom: true });
      }
    });
    renderSelectedFeatures();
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
      option?.classList.toggle("is-selected", input.checked);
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
    const target = event.target instanceof Element ? event.target.closest("[data-remove-feature]") : null;
    if (!target) {
      return;
    }
    const key = target.dataset.removeFeature;
    const feature = selectedFeatures.get(key);
    if (!feature || !feature.custom) {
      return;
    }
    selectedFeatures.delete(key);
    hidePreview();
    renderSelectedFeatures();
  });

  imageBrowseButton.addEventListener("click", () => {
    if (!imageBrowseButton.disabled) {
      imageInput.click();
    }
  });
  imageDropzone.addEventListener("click", () => {
    if (!imageBrowseButton.disabled) {
      imageInput.click();
    }
  });
  imageDropzone.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") {
      return;
    }
    event.preventDefault();
    if (!imageBrowseButton.disabled) {
      imageInput.click();
    }
  });
  imageInput.addEventListener("change", () => {
    addImageFiles(imageInput.files);
    imageInput.value = "";
  });
  imageDropzone.addEventListener("dragover", (event) => {
    event.preventDefault();
    if (imageBrowseButton.disabled) {
      return;
    }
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
    if (imageBrowseButton.disabled) {
      return;
    }
    addImageFiles(event.dataTransfer.files);
  });
  imageGrid.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || event.isPrimary === false) {
      return;
    }
    if (event.target instanceof Element && event.target.closest("button")) {
      return;
    }
    const card = event.target instanceof Element
      ? event.target.closest("[data-image-card]")
      : null;
    if (!card || imageDeletionInProgress) {
      return;
    }
    pointerDrag = {
      card,
      imageId: card.dataset.imageCard,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      active: false
    };
  });
  imageGrid.addEventListener("pointermove", (event) => {
    if (!pointerDrag || event.pointerId !== pointerDrag.pointerId) {
      return;
    }

    if (!pointerDrag.active) {
      const distance = Math.hypot(
        event.clientX - pointerDrag.startX,
        event.clientY - pointerDrag.startY
      );
      if (distance < 6) {
        return;
      }
      pointerDrag.active = true;
      draggedImageId = pointerDrag.imageId;
      pointerDrag.card.classList.add("is-dragging");
      pointerDrag.card.setPointerCapture?.(event.pointerId);
    }

    event.preventDefault();
    const target = document.elementFromPoint(event.clientX, event.clientY);
    const targetCard = target instanceof Element
      ? target.closest("[data-image-card]")
      : null;
    imageGrid.querySelectorAll("[data-image-card].is-dragover").forEach((item) => {
      item.classList.remove("is-dragover", "is-drop-before", "is-drop-after");
    });
    if (targetCard && targetCard.dataset.imageCard !== draggedImageId) {
      targetCard.classList.add("is-dragover");
      const bounds = targetCard.getBoundingClientRect();
      const before = event.clientY < bounds.top + bounds.height / 2
        || (
          Math.abs(event.clientY - (bounds.top + bounds.height / 2)) < bounds.height * 0.15
          && event.clientX < bounds.left + bounds.width / 2
        );
      targetCard.classList.add(before ? "is-drop-before" : "is-drop-after");
    }
  });
  imageGrid.addEventListener("pointerup", (event) => {
    if (!pointerDrag || event.pointerId !== pointerDrag.pointerId) {
      return;
    }
    if (pointerDrag.active) {
      const target = document.elementFromPoint(event.clientX, event.clientY);
      const targetCard = target instanceof Element
        ? target.closest("[data-image-card]")
        : null;
      if (targetCard) {
        reorderImageAtDrop(targetCard, event.clientX, event.clientY);
      }
    }
    pointerDrag = null;
    draggedImageId = null;
    imageGrid.querySelectorAll("[data-image-card]").forEach((card) => {
      card.classList.remove("is-dragging", "is-dragover", "is-drop-before", "is-drop-after");
    });
  });
  imageGrid.addEventListener("pointercancel", (event) => {
    if (!pointerDrag || event.pointerId !== pointerDrag.pointerId) {
      return;
    }
    pointerDrag = null;
    draggedImageId = null;
    imageGrid.querySelectorAll("[data-image-card]").forEach((card) => {
      card.classList.remove("is-dragging", "is-dragover", "is-drop-before", "is-drop-after");
    });
  });
  imageGrid.addEventListener("click", async (event) => {
    const mainButton = event.target instanceof Element
      ? event.target.closest("[data-set-main-image]")
      : null;
    if (mainButton) {
      event.preventDefault();
      selectMainImage(mainButton.dataset.setMainImage);
      hidePreview();
      renderSelectedImages();
      setImageMessage("Main Image moved to first. Save the vehicle to persist it.");
      return;
    }

    const removeNewButton = event.target instanceof Element
      ? event.target.closest("[data-remove-new-image]")
      : null;
    if (removeNewButton) {
      event.preventDefault();
      const imageIndex = selectedImages.findIndex((image) => (
        image.file && image.id === removeNewButton.dataset.removeNewImage
      ));
      if (imageIndex < 0) {
        return;
      }
      const [removedImage] = selectedImages.splice(imageIndex, 1);
      revokeImage(removedImage);
      if (mainImageId === removedImage.id) {
        mainImageId = selectedImages[0]?.id || null;
        selectedImages.forEach((image) => {
          image.isMain = image.id === mainImageId;
        });
      }
      hidePreview();
      renderSelectedImages();
      setImageMessage("New image removed from the selection. It was not uploaded.");
      return;
    }

    const button = event.target instanceof Element
      ? event.target.closest("[data-delete-existing-image]")
      : null;
    if (!button) {
      return;
    }

    event.preventDefault();
    if (imageDeletionInProgress || button.disabled) {
      return;
    }

    const image = selectedImages.find((candidate) => (
      !candidate.file && candidate.id === button.dataset.deleteExistingImage
    ));
    if (!image) {
      setImageMessage("The existing image could not be found. Nothing was deleted.", true);
      return;
    }
    if (mainImageId === image.id || image.storagePath === databaseMainStoragePath) {
      setImageMessage("The main image cannot be deleted. Save a different Main Image first.", true);
      return;
    }
    if (!window.confirm(`Remove this existing image?\n\n${image.fileName}`)) {
      setImageMessage("Image deletion cancelled. No images or records were changed.");
      return;
    }

    imageDeletionInProgress = true;
    deletingImageIds.add(image.id);
    renderSelectedImages();
    try {
      const authorization = await window.JSToprecon?.adminAuthReady;
      if (!authorization?.authorized) {
        throw new Error("Admin authorization is no longer available.");
      }
      const client = window.JSToprecon?.supabaseClient;
      if (!client || typeof client.from !== "function" || typeof client.storage?.from !== "function") {
        throw new Error("The Supabase database or Storage client is unavailable.");
      }

      await deleteExistingVehicleImage(client, image);
      const imageIndex = selectedImages.findIndex((candidate) => candidate.id === image.id);
      if (imageIndex >= 0) {
        selectedImages.splice(imageIndex, 1);
      }
      renderSelectedImages();

      setImageMessage("Existing image deleted successfully.");
      hidePreview();
    } catch (error) {
      console.error("[JSToprecon] Could not delete the existing vehicle image.", error);
      if (error?.storageRemoved) {
        image.storageRemovalPending = true;
      }
      const message = error?.storageRemoved
        ? `The Storage object was confirmed removed, but metadata deletion was not confirmed for "${error.storagePath}". Retry Remove or reload before saving.`
        : error?.message
          ? `The existing image could not be deleted: ${error.message} Image metadata was not deleted.`
          : "The existing image could not be deleted. Image metadata was not deleted.";
      setImageMessage(message, true);
    } finally {
      deletingImageIds.delete(image.id);
      imageDeletionInProgress = false;
      renderSelectedImages();
    }
  });

  const encodeVehicleFolder = (vehicleId) => (
    [...new TextEncoder().encode(vehicleId)]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("")
  );

  const createImageStoragePath = (file) => {
    const extension = file.name.split(".").pop()?.toLocaleLowerCase();
    if (!extension || !acceptedImageTypes.has(extension)) {
      throw new Error("A selected image has an unsupported file extension.");
    }
    if (typeof window.crypto?.randomUUID !== "function") {
      throw new Error("Secure image upload is unavailable in this browser.");
    }
    return `vehicles/${encodeVehicleFolder(originalVehicleId)}/${window.crypto.randomUUID()}.${extension}`;
  };

  const removeUploadedObjects = async (client, uploadedPaths) => {
    const paths = [...new Set(uploadedPaths)];
    const confirmedAbsentPaths = [];
    const failedPaths = [];
    const bucketName = window.JSToprecon?.supabaseConfig?.vehicleImageBucket;
    const verifyStorageObjectAbsent = window.JSToprecon?.isStorageObjectConfirmedAbsent;

    if (
      bucketName !== "vehicle-images"
      || typeof client.storage?.from !== "function"
      || typeof verifyStorageObjectAbsent !== "function"
    ) {
      return { confirmedAbsentPaths, failedPaths: paths };
    }

    const bucket = client.storage.from(bucketName);
    for (const storagePath of paths) {
      try {
        if (!isVehicleStoragePath(storagePath)) {
          throw new Error("The uploaded image path does not belong to this vehicle.");
        }

        const { error } = await bucket.remove([storagePath]);
        if (error) {
          throw error;
        }

        const existence = await bucket.exists(storagePath);
        if (!verifyStorageObjectAbsent(existence)) {
          throw new Error(
            existence?.data === true
              ? "Storage still reports that the object exists."
              : existence?.error?.message || "Storage returned an ambiguous existence result."
          );
        }
        confirmedAbsentPaths.push(storagePath);
      } catch (error) {
        failedPaths.push(storagePath);
        console.error(
          `[JSToprecon] Could not confirm cleanup of uploaded image "${storagePath}".`,
          error
        );
      }
    }

    return { confirmedAbsentPaths, failedPaths };
  };

  const getCurrentVehicleRecord = async (client) => {
    const { data, error } = await client
      .from("vehicles")
      .select("id,brand,model,year,price_myr,mileage_km,transmission,status,features")
      .eq("id", originalVehicleId)
      .maybeSingle();
    if (error) {
      throw error;
    }
    if (!data || data.id !== originalVehicleId) {
      throw new Error(`Vehicle "${originalVehicleId}" could not be reloaded from Supabase.`);
    }
    return data;
  };

  const vehicleRecordsMatch = (record, expected) => {
    if (!record || !expected || record.id !== (expected.id || originalVehicleId)) {
      return false;
    }
    const featuresMatch = Array.isArray(record.features) && Array.isArray(expected.features)
      ? JSON.stringify(record.features) === JSON.stringify(expected.features)
      : record.features === expected.features;
    return record.brand === expected.brand
      && record.model === expected.model
      && Number(record.year) === Number(expected.year)
      && Number(record.price_myr) === Number(expected.price_myr)
      && Number(record.mileage_km) === Number(expected.mileage_km)
      && record.transmission === expected.transmission
      && record.status === expected.status
      && featuresMatch;
  };

  const getLoadedVehicleRecord = () => ({
    id: selectedVehicle.id,
    brand: selectedVehicle.brand,
    model: selectedVehicle.model,
    year: selectedVehicle.year,
    price_myr: selectedVehicle.priceMyr,
    mileage_km: selectedVehicle.mileageKm,
    transmission: selectedVehicle.transmission,
    status: selectedVehicle.status,
    features: selectedVehicle.features
  });

  const normalizeVehicleRecord = (record) => (
    record && typeof record === "object"
      ? { ...record, features: record.features == null ? [] : record.features }
      : record
  );

  const getExistingImageMetadata = async (client) => {
    const { data, error } = await client
      .from("vehicle_images")
      .select("*")
      .eq("vehicle_id", originalVehicleId);
    if (error) {
      throw error;
    }
    if (!Array.isArray(data)) {
      throw new Error("Supabase returned invalid existing image metadata.");
    }
    return data;
  };

  const sortGalleryMetadata = (records) => {
    const compareImages = window.JSToprecon?.compareVehicleImages;
    if (typeof compareImages !== "function") {
      throw new Error("The shared vehicle image sorting helper is unavailable.");
    }
    return records.slice().sort((first, second) => compareImages(
      {
        isMain: first.is_main === true,
        displayOrder: first.display_order,
        storagePath: first.storage_path
      },
      {
        isMain: second.is_main === true,
        displayOrder: second.display_order,
        storagePath: second.storage_path
      }
    ));
  };

  const inspectGalleryMetadata = (records, vehicleId) => {
    const errors = [];
    if (!Array.isArray(records)) {
      return { valid: false, errors: ["Image metadata is not an array."], orderedRecords: [] };
    }

    const paths = new Set();
    records.forEach((record, index) => {
      if (!record || typeof record !== "object" || Array.isArray(record)) {
        errors.push(`Metadata row ${index + 1} is invalid.`);
        return;
      }
      if (record.vehicle_id !== vehicleId) {
        errors.push(`Metadata row ${index + 1} belongs to another vehicle.`);
      }
      if (typeof record.storage_path !== "string" || !record.storage_path.trim()) {
        errors.push(`Metadata row ${index + 1} has no valid Storage path.`);
      } else if (paths.has(record.storage_path)) {
        errors.push(`Storage path "${record.storage_path}" appears more than once.`);
      } else {
        paths.add(record.storage_path);
      }
      if (!Number.isInteger(record.display_order) || record.display_order < 0) {
        errors.push(`Metadata row ${index + 1} has an invalid display order.`);
      }
      if (typeof record.is_main !== "boolean") {
        errors.push(`Metadata row ${index + 1} has an invalid Main Picture flag.`);
      }
    });

    const orderedRecords = sortGalleryMetadata(records
      .filter((record) => record && typeof record === "object" && !Array.isArray(record))
    );

    const mainRecords = records.filter((record) => record?.is_main === true);
    if (records.length === 0 && mainRecords.length !== 0) {
      errors.push("An empty gallery must have no Main Picture.");
    } else if (records.length > 0 && mainRecords.length !== 1) {
      errors.push("A non-empty gallery must have exactly one Main Picture.");
    } else if (records.length > 0 && orderedRecords[0] !== mainRecords[0]) {
      errors.push("The Main Picture must be first in the gallery order.");
    }

    return { valid: errors.length === 0, errors, orderedRecords };
  };

  const galleryMetadataMatchesSnapshot = (records, snapshots) => {
    if (!Array.isArray(records) || !Array.isArray(snapshots) || records.length !== snapshots.length) {
      return false;
    }
    const canonicalRecord = (record) => JSON.stringify(
      Object.keys(record).sort().reduce((normalized, key) => {
        normalized[key] = record[key];
        return normalized;
      }, {})
    );
    const recordsByPath = new Map(records.map((record) => [record.storage_path, record]));
    return snapshots.every((snapshot) => (
      recordsByPath.has(snapshot.storage_path)
      && canonicalRecord(recordsByPath.get(snapshot.storage_path)) === canonicalRecord(snapshot)
    ));
  };

  const getImageMetadataForPair = async (client, pair) => {
    const { data, error } = await client
      .from("vehicle_images")
      .select("vehicle_id,storage_path,display_order,is_main")
      .eq("vehicle_id", pair.vehicle_id)
      .eq("storage_path", pair.storage_path);
    if (error) {
      throw error;
    }
    if (!Array.isArray(data) || data.some((record) => (
      record?.vehicle_id !== pair.vehicle_id
      || record?.storage_path !== pair.storage_path
    ))) {
      throw new Error("Supabase returned unexpected image metadata for a tracked upload.");
    }
    return data;
  };

  const isVehicleStoragePath = (storagePath) => {
    if (typeof storagePath !== "string" || !storagePath.trim()) {
      return false;
    }
    if (
      storagePath !== storagePath.trim()
      || /^(?:[a-z][a-z\d+.-]*:|\/)/i.test(storagePath)
      || /[\u0000-\u001f\u007f\\]/.test(storagePath)
    ) {
      return false;
    }
    const segments = storagePath.split("/");
    if (segments.some((segment) => !segment || segment === "." || segment === "..")) {
      return false;
    }
    return segments[0] === "vehicles" && segments[1] === encodeVehicleFolder(originalVehicleId);
  };

  const getExactMetadataIdentifier = (record) => {
    for (const candidate of ["id", "image_id", "vehicle_image_id"]) {
      if (
        Object.prototype.hasOwnProperty.call(record, candidate)
        && (typeof record[candidate] === "string" || typeof record[candidate] === "number")
      ) {
        return { column: candidate, value: record[candidate] };
      }
    }
    return null;
  };

  const deleteExistingVehicleImage = async (client, image) => {
    if (typeof image?.storagePath !== "string" || !image.storagePath.trim()) {
      throw new Error("The existing image has no valid Storage path.");
    }
    if (!isVehicleStoragePath(image.storagePath)) {
      throw new Error("The existing image path does not belong to this vehicle's Storage folder.");
    }

    const { data, error } = await client
      .from("vehicle_images")
      .select("*")
      .eq("vehicle_id", originalVehicleId)
      .eq("storage_path", image.storagePath);
    if (error) {
      throw error;
    }
    if (!Array.isArray(data) || data.length !== 1) {
      throw new Error(
        data?.length > 1
          ? "This Storage path has multiple image metadata records. It was not deleted."
          : "The existing image metadata record could not be found for this vehicle."
      );
    }

    const record = data[0];
    if (record.vehicle_id !== originalVehicleId || record.storage_path !== image.storagePath) {
      throw new Error("The image metadata record does not belong to the current vehicle.");
    }
    if (record.is_main === true || mainImageId === image.id) {
      throw new Error("The main image cannot be deleted in this step.");
    }

    const bucketName = window.JSToprecon?.supabaseConfig?.vehicleImageBucket;
    if (bucketName !== "vehicle-images") {
      throw new Error("The configured vehicle image bucket is unavailable.");
    }
    const storageBucket = client.storage.from(bucketName);
    const { error: storageError } = await storageBucket.remove([image.storagePath]);
    if (storageError) {
      throw storageError;
    }

    const existence = await storageBucket.exists(image.storagePath);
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

    try {
      let deleteQuery = client
        .from("vehicle_images")
        .delete();
      const identifier = getExactMetadataIdentifier(record);
      if (identifier) {
        deleteQuery = deleteQuery
          .eq(identifier.column, identifier.value)
          .eq("vehicle_id", originalVehicleId)
          .eq("storage_path", image.storagePath);
      } else {
        deleteQuery = deleteQuery
          .eq("vehicle_id", originalVehicleId)
          .eq("storage_path", image.storagePath);
      }

      const { data: deletedRows, error: deleteError } = await deleteQuery.select("*");
      if (deleteError) {
        throw deleteError;
      }
      if (!Array.isArray(deletedRows) || deletedRows.length !== 1) {
        throw new Error("The image metadata record was not deleted exactly once.");
      }
    } catch (error) {
      throw Object.assign(
        new Error(error?.message || "Image metadata cleanup failed after Storage removal."),
        { storageRemoved: true, storagePath: image.storagePath }
      );
    }

    return { metadataDeleted: true, storageDeleted: true, storagePath: image.storagePath };
  };

  const uploadNewImageFiles = async (
    client,
    newImages,
    uploadedPaths,
    uncertainPaths
  ) => {
    const bucketName = window.JSToprecon?.supabaseConfig?.vehicleImageBucket;
    if (bucketName !== "vehicle-images") {
      throw new Error("The configured vehicle image bucket is unavailable.");
    }
    const bucket = client.storage.from(bucketName);
    const imageRows = [];

    for (const [index, image] of newImages.entries()) {
      if (typeof File === "undefined" || !(image.file instanceof File)) {
        throw new Error("A selected image is not an uploadable file.");
      }
      const validationError = imageValidationError(image.file);
      if (validationError) {
        throw new Error(`${image.file.name}: ${validationError}`);
      }

      const requestedPath = createImageStoragePath(image.file);
      let result;
      try {
        result = await bucket.upload(requestedPath, image.file, {
          cacheControl: "3600",
          contentType: image.file.type,
          upsert: false
        });
      } catch (error) {
        uncertainPaths.push(requestedPath);
        throw error;
      }

      const { data, error } = result;
      if (error) {
        const statusCode = Number(error.statusCode ?? error.status);
        if (!Number.isFinite(statusCode) || statusCode === 0 || statusCode >= 500) {
          uncertainPaths.push(requestedPath);
        }
        throw error;
      }
      if (typeof data?.path !== "string" || data.path !== requestedPath) {
        uncertainPaths.push(requestedPath);
        if (typeof data?.path === "string") {
          uncertainPaths.push(data.path);
        }
        throw new Error("Supabase returned an unexpected image Storage path.");
      }

      uploadedPaths.push(data.path);
      imageRows.push({
        storagePath: data.path,
        index,
        imageId: image.id
      });
    }

    return { uploadedPaths, uncertainPaths, imageRows };
  };

  const applyExactMetadataUpdate = async (client, record, fields) => {
    const identifier = getExactMetadataIdentifier(record);
    let query = client
      .from("vehicle_images")
      .update(fields);
    if (identifier) {
      query = query
        .eq(identifier.column, identifier.value)
        .eq("vehicle_id", originalVehicleId)
        .eq("storage_path", record.storage_path);
    } else {
      query = query
        .eq("vehicle_id", originalVehicleId)
        .eq("storage_path", record.storage_path);
    }
    const { data, error } = await query.select("*");
    if (error) {
      throw error;
    }
    if (!Array.isArray(data) || data.length !== 1) {
      throw new Error("An existing image metadata record was not updated exactly once.");
    }
  };

  const deleteInsertedMetadata = async (client, metadataPairs) => {
    const failures = [];
    for (const pair of metadataPairs) {
      try {
        const existingRows = await getImageMetadataForPair(client, pair);
        if (!existingRows.length) {
          continue;
        }

        let deletionError = null;
        try {
          const { error } = await client
            .from("vehicle_images")
            .delete()
            .eq("vehicle_id", pair.vehicle_id)
            .eq("storage_path", pair.storage_path)
            .select("vehicle_id,storage_path");
          deletionError = error;
        } catch (error) {
          deletionError = error;
        }

        const remainingRows = await getImageMetadataForPair(client, pair);
        if (remainingRows.length) {
          failures.push(pair);
          if (deletionError) {
            console.error(
              `[JSToprecon] Image metadata deletion returned an error for "${pair.storage_path}".`,
              deletionError
            );
          }
        }
      } catch (error) {
        failures.push(pair);
        console.error(
          `[JSToprecon] Could not confirm cleanup of image metadata "${pair.storage_path}".`,
          error
        );
      }
    }
    return failures;
  };

  const stageRetainedMetadata = async (client, metadataPairs) => {
    if (!metadataPairs.length) {
      return [];
    }

    let currentMetadata;
    try {
      currentMetadata = await getExistingImageMetadata(client);
    } catch (error) {
      console.error("[JSToprecon] Could not inspect retained image metadata before restoration.", error);
      return metadataPairs.map((pair) => pair.storage_path);
    }

    const pairs = [...new Map(
      metadataPairs.map((pair) => [`${pair.vehicle_id}\u0000${pair.storage_path}`, pair])
    ).values()];
    const maximumOrder = currentMetadata.reduce((maximum, record) => (
      Math.max(maximum, Number.isInteger(record.display_order) ? record.display_order : -1)
    ), -1);
    const temporaryOrderBase = maximumOrder + currentMetadata.length + selectedImages.length + pairs.length + 1;
    const failures = [];

    for (const [index, pair] of pairs.entries()) {
      const expectedCount = currentMetadata.filter((record) => (
        record.vehicle_id === pair.vehicle_id && record.storage_path === pair.storage_path
      )).length;
      if (!expectedCount) {
        continue;
      }

      try {
        const { data, error } = await client
          .from("vehicle_images")
          .update({
            display_order: temporaryOrderBase + index,
            is_main: false
          })
          .eq("vehicle_id", pair.vehicle_id)
          .eq("storage_path", pair.storage_path)
          .select("vehicle_id,storage_path,display_order,is_main");
        if (error) {
          throw error;
        }
        if (
          !Array.isArray(data)
          || data.length !== expectedCount
          || data.some((record) => (
            record.display_order !== temporaryOrderBase + index
            || record.is_main !== false
          ))
        ) {
          throw new Error("Retained image metadata could not be staged exactly.");
        }
      } catch (error) {
        failures.push(pair.storage_path);
        console.error(
          `[JSToprecon] Could not stage retained image metadata "${pair.storage_path}".`,
          error
        );
      }
    }

    return [...new Set(failures)];
  };

  const restoreExistingMetadata = async (client, snapshots) => {
    const snapshotInspection = inspectGalleryMetadata(snapshots, originalVehicleId);
    if (!snapshotInspection.valid) {
      return {
        failedPaths: snapshots
          .map((snapshot) => snapshot?.storage_path)
          .filter((storagePath) => typeof storagePath === "string" && storagePath),
        failureMessage: `The original gallery snapshot was already invalid: ${snapshotInspection.errors.join(" ")}`
      };
    }

    const failures = [];
    const maximumOrder = snapshots.reduce((maximum, record) => (
      Math.max(maximum, Number.isInteger(record.display_order) ? record.display_order : -1)
    ), -1);
    const temporaryOrderBase = maximumOrder + snapshots.length + 1;

    for (const [index, snapshot] of snapshots.entries()) {
      try {
        await applyExactMetadataUpdate(client, snapshot, {
          display_order: temporaryOrderBase + index,
          is_main: false
        });
      } catch (error) {
        failures.push(snapshot.storage_path);
        console.error("[JSToprecon] Could not prepare image metadata for restoration.", error);
      }
    }

    if (failures.length) {
      return {
        failedPaths: [...new Set(failures)],
        failureMessage: "One or more previous image metadata records could not be restored."
      };
    }

    for (const snapshot of snapshots) {
      try {
        await applyExactMetadataUpdate(client, snapshot, {
          display_order: snapshot.display_order,
          is_main: false
        });
      } catch (error) {
        failures.push(snapshot.storage_path);
        console.error("[JSToprecon] Could not restore existing image metadata.", error);
      }
    }

    const mainSnapshot = snapshots.find((snapshot) => snapshot.is_main);
    if (mainSnapshot && !failures.length) {
      try {
        await applyExactMetadataUpdate(client, mainSnapshot, { is_main: true });
      } catch (error) {
        failures.push(mainSnapshot.storage_path);
        console.error("[JSToprecon] Could not restore the previous Main Image.", error);
      }
    }

    if (failures.length) {
      return {
        failedPaths: [...new Set(failures)],
        failureMessage: "One or more previous image metadata records could not be restored."
      }
    }

    let verification;
    try {
      verification = await getExistingImageMetadata(client);
    } catch (error) {
      console.error("[JSToprecon] Could not verify restored image metadata.", error);
      return {
        failedPaths: [...new Set(snapshots.map((snapshot) => snapshot.storage_path))],
        failureMessage: `The restored gallery could not be read for verification: ${error?.message || "unknown read error."}`
      };
    }

    const verificationInspection = inspectGalleryMetadata(verification, originalVehicleId);
    if (!verificationInspection.valid) {
      return {
        failedPaths: [...new Set([
          ...snapshots.map((snapshot) => snapshot.storage_path),
          ...verification
            .map((record) => record?.storage_path)
            .filter((storagePath) => typeof storagePath === "string" && storagePath)
        ])],
        failureMessage: `The restored gallery failed integrity checks: ${verificationInspection.errors.join(" ")}`
      };
    }
    if (!galleryMetadataMatchesSnapshot(verification, snapshots)) {
      return {
        failedPaths: [...new Set([
          ...snapshots.map((snapshot) => snapshot.storage_path),
          ...verification.map((record) => record.storage_path)
        ])],
        failureMessage: "The restored metadata does not exactly match the complete previous gallery snapshot."
      };
    }

    return { failedPaths: [], failureMessage: null };
  };

  const recoverImageLayout = async (
    client,
    snapshots,
    insertedMetadataPairs,
    uploadedPaths,
    uncertainPaths
  ) => {
    const storagePaths = [...new Set([
      ...uploadedPaths,
      ...uncertainPaths,
      ...insertedMetadataPairs.map((pair) => pair.storage_path)
    ])];
    const storageCleanup = await removeUploadedObjects(client, storagePaths);
    const confirmedAbsent = new Set(storageCleanup.confirmedAbsentPaths);
    const metadataPairs = [...new Map(
      insertedMetadataPairs.map((pair) => [`${pair.vehicle_id}\u0000${pair.storage_path}`, pair])
    ).values()];
    const metadataPairsSafeToDelete = metadataPairs.filter((pair) => (
      confirmedAbsent.has(pair.storage_path)
    ));
    const metadataFailures = await deleteInsertedMetadata(client, metadataPairsSafeToDelete);
    const metadataFailureKeys = new Set(metadataFailures.map((pair) => (
      `${pair.vehicle_id}\u0000${pair.storage_path}`
    )));
    const retainedMetadataPairs = metadataPairs.filter((pair) => (
      !confirmedAbsent.has(pair.storage_path)
      || metadataFailureKeys.has(`${pair.vehicle_id}\u0000${pair.storage_path}`)
    ));
    const stagingFailures = await stageRetainedMetadata(client, retainedMetadataPairs);
    const restoreResult = await restoreExistingMetadata(client, snapshots);
    const unresolvedPaths = [...new Set([
      ...storageCleanup.failedPaths,
      ...metadataFailures.map((pair) => pair.storage_path),
      ...stagingFailures,
      ...restoreResult.failedPaths
    ])];

    return {
      confirmedAbsentPaths: storageCleanup.confirmedAbsentPaths,
      unresolvedPaths,
      failureMessages: restoreResult.failureMessage ? [restoreResult.failureMessage] : []
    };
  };

  const persistImageLayout = async (
    client,
    existingMetadata,
    newImages,
    uploadedPaths,
    uncertainPaths,
    insertedMetadataPairs
  ) => {
    const snapshots = existingMetadata.map((record) => ({
      ...record,
      display_order: record.display_order,
      is_main: record.is_main === true
    }));
    let uploadResult = null;

    if (newImages.length) {
      uploadResult = await uploadNewImageFiles(
        client,
        newImages,
        uploadedPaths,
        uncertainPaths
      );
    }
    const getPersistedStoragePath = (image) => {
      if (!image.file) {
        return image.storagePath;
      }
      return uploadResult?.imageRows.find((row) => row.imageId === image.id)?.storagePath || null;
    };

    const selectedMain = selectedImages[0] || null;
    const selectedMainPath = selectedMain ? getPersistedStoragePath(selectedMain) : null;
    const existingPathsByOrder = [...existingMetadata]
      .sort((first, second) => (
        first.display_order - second.display_order
        || (first.storage_path < second.storage_path ? -1 : first.storage_path > second.storage_path ? 1 : 0)
      ))
      .filter((record) => record.storage_path !== selectedMainPath)
      .map((record) => record.storage_path);
    const selectedExistingPaths = selectedImages
      .filter((image) => !image.file && image.storagePath !== selectedMainPath)
      .map((image) => image.storagePath);
    const existingOrderChanged = existingPathsByOrder.length !== selectedExistingPaths.length
      || existingPathsByOrder.some((storagePath, index) => storagePath !== selectedExistingPaths[index]);
    const imagesAfterMain = selectedImages.filter((image) => image !== selectedMain);
    const newImageWasMovedBeforeExisting = imagesAfterMain.some((image, index) => (
      image.file && imagesAfterMain.slice(index + 1).some((laterImage) => !laterImage.file)
    ));
    const rewriteDisplayOrder = existingOrderChanged || newImageWasMovedBeforeExisting;
    const maximumExistingOrder = existingMetadata.reduce((maximum, record) => (
      Math.max(maximum, Number.isInteger(record.display_order) ? record.display_order : -1)
    ), -1);
    const temporaryOrderBase = maximumExistingOrder + existingMetadata.length + selectedImages.length + 1;
    const targetDisplayOrders = new Map();

    if (rewriteDisplayOrder) {
      selectedImages.forEach((image, index) => {
        targetDisplayOrders.set(getPersistedStoragePath(image), index * 10);
      });
      for (const [index, record] of existingMetadata.entries()) {
        await applyExactMetadataUpdate(client, record, {
          display_order: temporaryOrderBase + index,
          is_main: false
        });
      }
    } else {
      existingMetadata.forEach((record) => {
        targetDisplayOrders.set(record.storage_path, record.display_order);
      });
      let nextDisplayOrder = maximumExistingOrder + 1;
      selectedImages.forEach((image) => {
        const storagePath = getPersistedStoragePath(image);
        if (!targetDisplayOrders.has(storagePath)) {
          targetDisplayOrders.set(storagePath, nextDisplayOrder);
          nextDisplayOrder += 1;
        }
      });
      for (const record of existingMetadata) {
        await applyExactMetadataUpdate(client, record, { is_main: false });
      }
    }

    const insertedRows = [];
    if (uploadResult?.imageRows.length) {
      uploadResult.imageRows.forEach((row) => {
        const finalIndex = selectedImages.findIndex((image) => (
          image.file && image.id === row.imageId
        ));
        if (finalIndex < 0) {
          throw new Error("A newly uploaded image could not be placed in the selected image order.");
        }
        insertedRows.push({
          vehicle_id: originalVehicleId,
          storage_path: row.storagePath,
          display_order: rewriteDisplayOrder
            ? temporaryOrderBase + existingMetadata.length + finalIndex
            : targetDisplayOrders.get(row.storagePath),
          is_main: false
        });
      });

      insertedMetadataPairs.push(...insertedRows.map((row) => ({
        vehicle_id: row.vehicle_id,
        storage_path: row.storage_path
      })));
      const { data, error } = await client
        .from("vehicle_images")
        .insert(insertedRows)
        .select("*");
      if (error) {
        throw error;
      }
      if (!Array.isArray(data) || data.length !== insertedRows.length) {
        throw new Error("Some new image metadata records could not be inserted.");
      }
    }

    if (rewriteDisplayOrder) {
      for (const image of selectedImages) {
        const storagePath = getPersistedStoragePath(image);
        if (!storagePath) {
          throw new Error("A selected image has no confirmed Storage path.");
        }
        const record = existingMetadata.find((existing) => (
          !image.file && existing.storage_path === storagePath
        )) || { vehicle_id: originalVehicleId, storage_path: storagePath };
        await applyExactMetadataUpdate(client, record, {
          display_order: targetDisplayOrders.get(storagePath),
          is_main: false
        });
      }
    }

    if (selectedMain) {
      const storagePath = getPersistedStoragePath(selectedMain);
      if (!storagePath) {
        throw new Error("The selected Main Image has no confirmed Storage path.");
      }
      const mainRecord = existingMetadata.find((record) => (
        !selectedMain.file && record.storage_path === storagePath
      )) || { vehicle_id: originalVehicleId, storage_path: storagePath };
      await applyExactMetadataUpdate(client, mainRecord, { is_main: true });
    }

    const verification = await getExistingImageMetadata(client);
    if (verification.length !== selectedImages.length) {
      throw new Error("The final image records could not be verified.");
    }
    const verificationInspection = inspectGalleryMetadata(verification, originalVehicleId);
    if (!verificationInspection.valid) {
      throw new Error(`The final image state failed gallery integrity checks: ${verificationInspection.errors.join(" ")}`);
    }
    const orderedRecords = verificationInspection.orderedRecords;
    for (const [index, image] of selectedImages.entries()) {
      if (
        orderedRecords[index]?.storage_path !== getPersistedStoragePath(image)
        || orderedRecords[index]?.is_main !== (image.id === selectedMain?.id)
      ) {
        throw new Error("The saved gallery order or Main Image could not be verified.");
      }
    }
    const savedMainRecord = verification.find((record) => record.is_main === true);

    return {
      snapshots,
      insertedMetadataPairs: [...insertedMetadataPairs],
      mainStoragePath: savedMainRecord?.storage_path || null
    };
  };

  const createReconciliationError = (message) => (
    Object.assign(new Error(message), { reconciliationRequired: true })
  );

  const describeStorageVerificationFailure = (error) => {
    const status = Number(error?.statusCode ?? error?.status);
    if (status === 401 || status === 403) {
      return "a Storage permission or authentication failure";
    }
    if (
      status >= 500
      || error?.name === "TypeError"
      || /network|fetch|connection|timeout|offline/i.test(error?.message || "")
    ) {
      return "a Storage network or service failure";
    }
    return "an ambiguous or unexpected Storage response";
  };

  const verifyExistingStorageObjects = async (client, metadata) => {
    if (!metadata.length) {
      return;
    }

    const bucketName = window.JSToprecon?.supabaseConfig?.vehicleImageBucket;
    const verifyStorageObjectAbsent = window.JSToprecon?.isStorageObjectConfirmedAbsent;
    if (
      bucketName !== "vehicle-images"
      || typeof client.storage?.from !== "function"
      || typeof verifyStorageObjectAbsent !== "function"
    ) {
      throw createReconciliationError("Storage is unavailable for read-only image verification.");
    }

    let bucket;
    try {
      bucket = client.storage.from(bucketName);
    } catch (error) {
      throw createReconciliationError(
        `Storage verification could not start because of ${describeStorageVerificationFailure(error)}.`
      );
    }
    for (const record of metadata) {
      if (!isVehicleStoragePath(record.storage_path)) {
        throw createReconciliationError(
          `Image metadata contains a path outside this vehicle's Storage folder: "${record.storage_path}".`
        );
      }

      let existence;
      try {
        existence = await bucket.exists(record.storage_path);
      } catch (error) {
        throw createReconciliationError(
          `Storage object "${record.storage_path}" could not be verified because of ${describeStorageVerificationFailure(error)}.`
        );
      }

      if (verifyStorageObjectAbsent(existence)) {
        throw createReconciliationError(
          `Storage object "${record.storage_path}" is confirmed absent while image metadata still references it.`
        );
      }
      if (existence?.error || existence?.data !== true) {
        throw createReconciliationError(
          `Storage object "${record.storage_path}" could not be confirmed present because of ${describeStorageVerificationFailure(existence?.error)}.`
        );
      }
    }
  };

  const verifyReloadedEditState = async (client) => {
    const currentVehicle = await getCurrentVehicleRecord(client);
    const loadedVehicle = getLoadedVehicleRecord();
    if (!vehicleRecordsMatch(normalizeVehicleRecord(currentVehicle), loadedVehicle)) {
      throw new Error("The current vehicle record differs from the page data loaded for editing.");
    }

    const metadata = await getExistingImageMetadata(client);
    const inspection = inspectGalleryMetadata(metadata, originalVehicleId);
    if (!inspection.valid) {
      throw new Error(inspection.errors.join(" "));
    }

    const loadedPaths = selectedVehicle.images;
    if (
      !Array.isArray(loadedPaths)
      || loadedPaths.length !== inspection.orderedRecords.length
      || inspection.orderedRecords.some((record, index) => record.storage_path !== loadedPaths[index])
    ) {
      throw new Error("The current image metadata differs from the gallery loaded for editing.");
    }
    const currentMainPath = inspection.orderedRecords.find((record) => record.is_main)?.storage_path || null;
    if (currentMainPath !== (selectedVehicle.mainImage || null)) {
      throw new Error("The current Main Picture differs from the gallery loaded for editing.");
    }

    await verifyExistingStorageObjects(client, inspection.orderedRecords);
  };

  const saveVehicleChanges = async (client, vehicleRecord) => {
    let existingImageSnapshots = [];
    const uploadedPaths = [];
    const uncertainPaths = [];
    const insertedMetadataPairs = [];
    let layoutStarted = false;

    try {
      const loadedVehicleRecord = getLoadedVehicleRecord();
      let originalVehicleRecord;
      try {
        originalVehicleRecord = normalizeVehicleRecord(await getCurrentVehicleRecord(client));
      } catch (error) {
        throw createReconciliationError(
          `The latest vehicle record could not be read before saving (${error?.message || "verification failed"}). Reload and inspect this vehicle before retrying.`
        );
      }
      if (!vehicleRecordsMatch(originalVehicleRecord, loadedVehicleRecord)) {
        throw createReconciliationError(
          "This vehicle changed after the Edit page loaded. Another administrator may have updated it. Reload and review the latest record before saving."
        );
      }

      let existingMetadata;
      try {
        existingMetadata = await getExistingImageMetadata(client);
      } catch (error) {
        throw createReconciliationError(
          `The latest image metadata could not be read before saving (${error?.message || "verification failed"}). Reload and inspect this vehicle before retrying.`
        );
      }
      const metadataInspection = inspectGalleryMetadata(existingMetadata, originalVehicleId);
      if (!metadataInspection.valid) {
        throw createReconciliationError(
          `The latest image gallery is inconsistent: ${metadataInspection.errors.join(" ")} Saving is blocked. Reload and inspect the vehicle.`
        );
      }
      const selectedExistingPaths = selectedImages
        .filter((image) => !image.file)
        .map((image) => image.storagePath);
      const selectedExistingPathSet = new Set(selectedExistingPaths);
      if (
        selectedExistingPathSet.size !== selectedExistingPaths.length
        || selectedExistingPaths.length !== existingMetadata.length
        || existingMetadata.some((record) => !selectedExistingPathSet.has(record.storage_path))
      ) {
        throw createReconciliationError(
          "The image metadata changed after the Edit page loaded. Reload and review the latest gallery before saving."
        );
      }
      await verifyExistingStorageObjects(client, existingMetadata);

      existingImageSnapshots = existingMetadata.map((record) => ({ ...record }));
      const newImages = selectedImages.filter((image) => image.file instanceof File);

      submitStatus.textContent = "Saving vehicle image layout...";
      layoutStarted = true;
      const layoutResult = await persistImageLayout(
        client,
        existingMetadata,
        newImages,
        uploadedPaths,
        uncertainPaths,
        insertedMetadataPairs
      );

      let vehicleRecordBeforeCommit;
      try {
        vehicleRecordBeforeCommit = normalizeVehicleRecord(await getCurrentVehicleRecord(client));
      } catch (error) {
        throw Object.assign(
          new Error(
            `The latest vehicle record could not be rechecked before commit (${error?.message || "verification failed"}). This save will not update the vehicle.`
          ),
          { requiresReloadAfterRecovery: true }
        );
      }
      if (!vehicleRecordsMatch(vehicleRecordBeforeCommit, loadedVehicleRecord)) {
        throw Object.assign(
          new Error(
            "This vehicle changed after the Edit page loaded. Another administrator may have updated it. This save will not overwrite that record."
          ),
          { requiresReloadAfterRecovery: true }
        );
      }

      const { data, error } = await client
        .from("vehicles")
        .update(vehicleRecord)
        .eq("id", originalVehicleId)
        .select("id,brand,model,year,price_myr,mileage_km,transmission,status,features")
        .maybeSingle();
      if (!error && vehicleRecordsMatch(normalizeVehicleRecord(data), vehicleRecord)) {
        return {
          mainStoragePath: layoutResult.mainStoragePath,
          imageLayoutChanged: newImages.length > 0 || existingMetadata.length > 0
        };
      }

      let actualVehicleRecord;
      try {
        actualVehicleRecord = await getCurrentVehicleRecord(client);
      } catch (verificationError) {
        throw createReconciliationError(
          `The final vehicle update could not be verified (${verificationError?.message || "verification failed"}). Reload and inspect this vehicle before retrying.`
        );
      }
      const normalizedActualVehicleRecord = normalizeVehicleRecord(actualVehicleRecord);
      if (vehicleRecordsMatch(normalizedActualVehicleRecord, vehicleRecord)) {
        return {
          mainStoragePath: layoutResult.mainStoragePath,
          imageLayoutChanged: newImages.length > 0 || existingMetadata.length > 0
        };
      }
      if (!vehicleRecordsMatch(normalizedActualVehicleRecord, originalVehicleRecord)) {
        throw createReconciliationError(
          "The vehicle record matches neither its pre-save values nor the requested values. Reload and inspect the record before retrying."
        );
      }
      throw new Error(
        error?.message
          || "Vehicle details were not saved. The previous vehicle values remain in Supabase."
      );
    } catch (error) {
      if (error?.reconciliationRequired || !layoutStarted) {
        throw error;
      }

      let recovery;
      try {
        recovery = await recoverImageLayout(
          client,
          existingImageSnapshots,
          insertedMetadataPairs,
          uploadedPaths,
          uncertainPaths
        );
      } catch (recoveryError) {
        throw createReconciliationError(
          `${error?.message || "The save failed."} Recovery could not be completed (${recoveryError?.message || "unknown recovery error"}). Reload and inspect this vehicle before retrying.`
        );
      }

      if (recovery.unresolvedPaths.length || recovery.failureMessages.length) {
        const confirmedStorageSummary = recovery.confirmedAbsentPaths.length
          ? `Storage absence was confirmed for: ${recovery.confirmedAbsentPaths.join(", ")}. `
          : "";
        const recoveryDetails = recovery.failureMessages.length
          ? `${recovery.failureMessages.join(" ")} `
          : "";
        throw createReconciliationError(
          `${error?.message || "The save failed."} ${confirmedStorageSummary}${recoveryDetails}Recovery remains incomplete${recovery.unresolvedPaths.length ? ` for: ${recovery.unresolvedPaths.join(", ")}` : ""}. Reload and manually inspect or recover this vehicle before retrying.`
        );
      }

      if (error?.requiresReloadAfterRecovery) {
        throw createReconciliationError(
          `${error.message} Image layout recovery was verified; reload and review the current vehicle before retrying.`
        );
      }

      throw Object.assign(
        new Error(error?.message || "The save failed. Image layout was restored."),
        { recoveryCompleted: true }
      );
    }
  };

  let isSaving = false;
  let requiresReconciliation = false;
  let galleryConsistencyStatus = "pending";
  const handleVehicleSave = async (event) => {
    event.preventDefault();
    hidePreview();

    if (isSaving) {
      return;
    }
    if (requiresReconciliation || galleryConsistencyStatus !== "verified") {
      submitStatus.textContent = requiresReconciliation
        ? "The current vehicle and gallery state is not verified. Saving is blocked; manually inspect or recover it before retrying."
        : "The current vehicle and gallery are still being verified. Saving is blocked until verification completes.";
      submitStatus.setAttribute("role", "alert");
      submitStatus.hidden = false;
      return;
    }
    if (selectedImages.some((image) => image.storageRemovalPending)) {
      setImageMessage(
        "Storage removal succeeded, but image metadata cleanup is still pending. Retry Remove or reload before saving.",
        true
      );
      return;
    }

    const invalidFields = fields.filter((field) => !validateField(field));
    if (invalidFields.length) {
      invalidFields[0].focus();
      return;
    }

    if (customFeatureInput.value.trim()) {
      setFeatureMessage("Add or clear the entered feature before saving.", true);
      customFeatureInput.focus();
      return;
    }

    const vehicleRecord = {
      brand: fieldsByName.get("brand").value.trim(),
      model: fieldsByName.get("model").value.trim(),
      year: Number(fieldsByName.get("year").value),
      price_myr: Number(fieldsByName.get("priceMyr").value),
      mileage_km: Number(fieldsByName.get("mileageKm").value),
      transmission: fieldsByName.get("transmission").value,
      status: fieldsByName.get("status").value,
      features: [...selectedFeatures.values()].map((feature) => feature.label)
    };

    isSaving = true;
    const controls = [...form.querySelectorAll("input, select, button")];
    const priorDisabledStates = controls.map((control) => control.disabled);
    controls.forEach((control) => {
      control.disabled = true;
      });
    submitStatus.setAttribute("role", "status");
    submitStatus.textContent = "Saving vehicle information...";
    submitStatus.hidden = false;

    try {
      const authorization = await window.JSToprecon?.adminAuthReady;
      if (!authorization?.authorized) {
        throw new Error("Admin authorization is no longer available. Please sign in again.");
      }

      const client = window.JSToprecon?.supabaseClient;
      if (!client || typeof client.from !== "function") {
        throw new Error("The Supabase database client is unavailable.");
      }

      const saveResult = await saveVehicleChanges(client, vehicleRecord);
      if (saveResult.mainStoragePath) {
        databaseMainStoragePath = saveResult.mainStoragePath;
      } else if (!selectedImages.length) {
        databaseMainStoragePath = null;
      }

      clearNewImages();
      submitStatus.textContent = saveResult.imageLayoutChanged
        ? "Vehicle information and image layout saved successfully. Redirecting to Vehicle Management..."
        : "Vehicle information saved successfully. Existing images and image metadata were not changed. Redirecting to Vehicle Management...";
      window.setTimeout(() => {
        window.location.assign(new URL("vehicles.html", window.location.href).href);
      }, 900);
    } catch (error) {
      console.error("[JSToprecon] Could not complete the Edit Vehicle save.", error);
      if (error?.reconciliationRequired) {
        requiresReconciliation = true;
        galleryConsistencyStatus = "failed";
        submitStatus.textContent = error.message;
      } else if (error?.recoveryCompleted) {
        submitStatus.textContent = `The save failed, but the prior image layout was restored and vehicle fields were not updated. ${error.message}`;
      } else {
        submitStatus.textContent = error?.message
          ? `Vehicle information or images could not be saved: ${error.message}`
          : "Vehicle information or images could not be saved. Please try again.";
      }
      submitStatus.setAttribute("role", "alert");
    } finally {
      controls.forEach((control, index) => {
        control.disabled = priorDisabledStates[index];
      });
      if (requiresReconciliation || galleryConsistencyStatus !== "verified") {
        const submitButton = controls.find((control) => control.type === "submit");
        if (submitButton) {
          submitButton.disabled = true;
        }
      }
      isSaving = false;
    }
  };
  form.addEventListener("submit", handleVehicleSave);

  form.addEventListener("reset", () => {
    window.setTimeout(() => {
      imageGrid.replaceChildren();
      clearNewImages();
      selectedImages.length = 0;
      mainImageId = null;
      nextImageId = 0;
      imageInput.value = "";
      setImageMessage("");
      customFeatureInput.value = "";
      setFeatureMessage("");
      fields.forEach((field) => {
        field.removeAttribute("aria-invalid");
        const errorElement = form.querySelector(`[data-field-error="${field.name}"]`);
        if (errorElement) {
          errorElement.textContent = "";
        }
      });
      loadVehicleFields();
      loadVehicleFeatures();
      loadInitialImages();
      hidePreview();
    }, 0);
  });

  window.addEventListener("pagehide", (event) => {
    if (!event.persisted) {
      clearNewImages();
    }
  });

  loadVehicleFields();
  loadVehicleFeatures();
  loadInitialImages();
  formWrapper.hidden = false;
  const submitButton = form.querySelector('button[type="submit"]');
  const priorSubmitDisabled = submitButton?.disabled || false;
  if (submitButton) {
    submitButton.disabled = true;
  }
  submitStatus.setAttribute("role", "status");
  submitStatus.textContent = "Verifying the current vehicle and image gallery before enabling Save...";
  submitStatus.hidden = false;

  const verifyInitialEditState = async () => {
    try {
      const client = window.JSToprecon?.supabaseClient;
      if (!client || typeof client.from !== "function") {
        throw new Error("The Supabase client is unavailable for read-only gallery verification.");
      }
      await verifyReloadedEditState(client);
      galleryConsistencyStatus = "verified";
      requiresReconciliation = false;
      if (submitButton) {
        submitButton.disabled = priorSubmitDisabled;
      }
      submitStatus.textContent = "";
      submitStatus.hidden = true;
    } catch (error) {
      galleryConsistencyStatus = "failed";
      requiresReconciliation = true;
      if (submitButton) {
        submitButton.disabled = true;
      }
      submitStatus.setAttribute("role", "alert");
      submitStatus.textContent = `The current vehicle and image gallery could not be verified: ${error?.message || "unknown verification error."} No data was changed by this check. Saving is blocked; manually inspect or recover this vehicle. Reloading alone does not repair an inconsistent state.`;
      console.error("[JSToprecon] Edit Vehicle reload reconciliation failed.", error);
    }
  };
  void verifyInitialEditState();
})();
