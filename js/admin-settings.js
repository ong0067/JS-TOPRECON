(async () => {
  const namespace = window.JSToprecon;
  const authorization = await namespace?.adminAuthReady;
  if (!authorization?.authorized) {
    return;
  }

  const form = document.querySelector("[data-settings-form]");
  const status = document.querySelector("[data-settings-status]");
  const saveButton = document.querySelector("[data-settings-save]");
  const resetButton = document.querySelector("[data-settings-reset]");
  const settingsApi = namespace.siteSettings;

  if (!form || !status || !saveButton || !resetButton || !settingsApi) {
    console.error("[JSToprecon] Admin Settings could not initialize because required elements are missing.");
    return;
  }

  const imageSlots = {
    logo: {
      input: form.querySelector('[data-settings-image="logo"]'),
      preview: form.querySelector('[data-settings-preview="logo"]'),
      empty: form.querySelector('[data-settings-image-empty="logo"]'),
      path: ["branding", "logo"],
      extensions: new Set(["jpg", "jpeg", "png", "webp", "svg"]),
      mimeTypes: new Set(["image/jpeg", "image/png", "image/webp", "image/svg+xml"]),
      maximumBytes: 512 * 1024
    },
    favicon: {
      input: form.querySelector('[data-settings-image="favicon"]'),
      preview: form.querySelector('[data-settings-preview="favicon"]'),
      empty: form.querySelector('[data-settings-image-empty="favicon"]'),
      path: ["branding", "favicon"],
      extensions: new Set(["jpg", "jpeg", "png", "webp"]),
      mimeTypes: new Set(["image/jpeg", "image/png", "image/webp"]),
      maximumBytes: 128 * 1024
    },
    homepageHero: {
      input: form.querySelector('[data-settings-image="homepageHero"]'),
      preview: form.querySelector('[data-settings-preview="homepageHero"]'),
      empty: form.querySelector('[data-settings-image-empty="homepageHero"]'),
      path: ["images", "homepageHero"],
      extensions: new Set(["jpg", "jpeg", "png", "webp"]),
      mimeTypes: new Set(["image/jpeg", "image/png", "image/webp"]),
      maximumBytes: 768 * 1024
    },
    about: {
      input: form.querySelector('[data-settings-image="about"]'),
      preview: form.querySelector('[data-settings-preview="about"]'),
      empty: form.querySelector('[data-settings-image-empty="about"]'),
      path: ["images", "about"],
      extensions: new Set(["jpg", "jpeg", "png", "webp"]),
      mimeTypes: new Set(["image/jpeg", "image/png", "image/webp"]),
      maximumBytes: 768 * 1024
    }
  };
  const fields = [...form.querySelectorAll("[data-settings-field]")];
  const pendingAssets = {};
  const assetReads = new Map();
  const assetTokens = new Map();
  const objectUrls = new Map();
  let saving = false;

  const readPath = (object, path) => path.reduce((value, key) => value?.[key], object);
  const setPath = (object, path, value) => {
    let target = object;
    for (const key of path.slice(0, -1)) {
      target[key] = target[key] || {};
      target = target[key];
    }
    target[path[path.length - 1]] = value;
  };

  const setStatus = (message, isError = false) => {
    status.textContent = message;
    status.hidden = !message;
    status.classList.toggle("is-error", isError);
  };

  const revokePreviewUrl = (slotName) => {
    const url = objectUrls.get(slotName);
    if (url) {
      URL.revokeObjectURL(url);
      objectUrls.delete(slotName);
    }
  };

  const renderAsset = (slotName, source) => {
    const slot = imageSlots[slotName];
    if (!slot.preview || !slot.empty) {
      return;
    }
    slot.preview.hidden = !source;
    slot.empty.hidden = Boolean(source);
    if (source) {
      slot.preview.src = source;
    } else {
      slot.preview.removeAttribute("src");
    }
  };

  const renderSettings = (settings) => {
    fields.forEach((field) => {
      const value = readPath(settings, field.dataset.settingsField.split("."));
      if (field.type === "checkbox") {
        field.checked = value === true;
      } else {
        field.value = typeof value === "string" ? value : "";
      }
    });
    Object.entries(imageSlots).forEach(([slotName, slot]) => {
      renderAsset(slotName, readPath(settings, slot.path));
      if (slot.input) {
        slot.input.value = "";
      }
    });
  };

  const getFileExtension = (file) => file.name.split(".").pop()?.toLowerCase() || "";
  const validateImageFile = (file, slotName) => {
    const slot = imageSlots[slotName];
    const extension = getFileExtension(file);
    if (!slot.extensions.has(extension)) {
      return slotName === "logo"
        ? "Choose a JPEG, PNG, WEBP, or SVG logo."
        : "Choose a JPEG, PNG, or WEBP image.";
    }
    if (file.type && !slot.mimeTypes.has(file.type.toLowerCase())) {
      return "The selected file type does not match an allowed image format.";
    }
    if (!file.size || file.size > slot.maximumBytes) {
      return `The selected file must be smaller than ${Math.round(slot.maximumBytes / 1024)} KB.`;
    }
    return "";
  };

  const readFileAsDataUrl = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      if (typeof reader.result !== "string" || !reader.result.startsWith("data:image/")) {
        reject(new Error("The selected image could not be read."));
        return;
      }
      resolve(reader.result);
    }, { once: true });
    reader.addEventListener("error", () => reject(new Error("The selected image could not be read.")), { once: true });
    reader.readAsDataURL(file);
  });

  Object.entries(imageSlots).forEach(([slotName, slot]) => {
    if (!slot.input || !slot.preview || !slot.empty) {
      console.error(`[JSToprecon] Settings image controls for "${slotName}" are incomplete.`);
      return;
    }

    slot.input.addEventListener("change", () => {
      const file = slot.input.files?.[0];
      if (!file) {
        return;
      }
      const error = validateImageFile(file, slotName);
      if (error) {
        slot.input.value = "";
        setStatus(error, true);
        return;
      }

      const token = (assetTokens.get(slotName) || 0) + 1;
      assetTokens.set(slotName, token);
      revokePreviewUrl(slotName);
      let previewUrl;
      try {
        previewUrl = URL.createObjectURL(file);
      } catch (previewError) {
        setStatus(`The image preview could not be created: ${previewError?.message || "unknown error."}`, true);
        return;
      }
      objectUrls.set(slotName, previewUrl);
      renderAsset(slotName, previewUrl);
      setStatus("Preview updated. Save Settings to apply it to this browser's local preview.");

      const readPromise = readFileAsDataUrl(file).then((dataUrl) => {
        if (assetTokens.get(slotName) === token) {
          pendingAssets[slotName] = dataUrl;
        }
        return dataUrl;
      });
      assetReads.set(slotName, readPromise);
      readPromise.catch((readError) => {
        if (assetTokens.get(slotName) === token) {
          delete pendingAssets[slotName];
          setStatus(readError?.message || "The selected image could not be read.", true);
        }
      });
    });
  });

  form.querySelectorAll("[data-settings-image-remove]").forEach((button) => {
    button.addEventListener("click", () => {
      const slotName = button.dataset.settingsImageRemove;
      const slot = imageSlots[slotName];
      if (!slot) {
        return;
      }
      assetTokens.set(slotName, (assetTokens.get(slotName) || 0) + 1);
      assetReads.delete(slotName);
      delete pendingAssets[slotName];
      revokePreviewUrl(slotName);
      if (slot.input) {
        slot.input.value = "";
      }
      pendingAssets[slotName] = "";
      renderAsset(slotName, "");
      setStatus("Image removal is staged. Save Settings to apply it to this browser's local preview.");
    });
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (saving || !form.reportValidity()) {
      return;
    }
    saving = true;
    const controls = [...form.querySelectorAll("input, textarea, button")];
    controls.forEach((control) => {
      control.disabled = true;
    });
    setStatus("Saving local preview settings...");
    try {
      await Promise.all(assetReads.values());
      const updatedSettings = settingsApi.getSettings();
      fields.forEach((field) => {
        const path = field.dataset.settingsField.split(".");
        setPath(updatedSettings, path, field.type === "checkbox" ? field.checked : field.value.trim());
      });
      Object.entries(imageSlots).forEach(([slotName, slot]) => {
        if (Object.prototype.hasOwnProperty.call(pendingAssets, slotName)) {
          setPath(updatedSettings, slot.path, pendingAssets[slotName]);
        }
      });
      settingsApi.saveLocalPreview(updatedSettings);
      Object.keys(imageSlots).forEach((slotName) => {
        revokePreviewUrl(slotName);
        delete pendingAssets[slotName];
      });
      assetReads.clear();
      renderSettings(settingsApi.getSettings());
      setStatus("Saved to this browser's local preview. These settings are not uploaded or shared.");
    } catch (error) {
      setStatus(error?.message || "Local preview settings could not be saved.", true);
    } finally {
      saving = false;
      controls.forEach((control) => {
        control.disabled = false;
      });
    }
  });

  resetButton.addEventListener("click", () => {
    if (!window.confirm("Restore the local preview defaults in this browser?")) {
      return;
    }
    try {
      settingsApi.resetLocalPreview();
      Object.keys(imageSlots).forEach((slotName) => {
        assetTokens.set(slotName, (assetTokens.get(slotName) || 0) + 1);
        assetReads.delete(slotName);
        delete pendingAssets[slotName];
        revokePreviewUrl(slotName);
      });
      renderSettings(settingsApi.getSettings());
      setStatus("Local preview defaults restored. No shared or Supabase settings were changed.");
    } catch (error) {
      setStatus(error?.message || "Local preview defaults could not be restored.", true);
    }
  });

  window.addEventListener("pagehide", () => {
    objectUrls.forEach((url) => URL.revokeObjectURL(url));
    objectUrls.clear();
  }, { once: true });

  renderSettings(settingsApi.getSettings());
})();
