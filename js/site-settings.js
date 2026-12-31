(() => {
  const namespace = window.JSToprecon = window.JSToprecon || {};
  const storageKey = "jstoprecon.local-site-settings-preview.v1";
  const legacyMapsUrl = "https://maps.app.goo.gl/K7MUtXirZtwBCoYB6";
  // Google Maps resolves the supplied street number to Seksyen 13.
  // Keep the original business address editable in Settings.
  const defaultMapDestination = "38, Jalan Kemajuan, Seksyen 13, 46200 Petaling Jaya, Selangor, Malaysia";
  const defaultSettings = {
    branding: {
      websiteName: "JS TOPRECON",
      browserTitle: "",
      description: "",
      primaryColor: "#C8A45D",
      secondaryColor: "#E1C58B",
      logo: "",
      favicon: ""
    },
    images: {
      homepageHero: "",
      about: ""
    },
    contact: {
      whatsappNumber: "60183863920",
      address: "38,jalan kemajuan,PJS12, Petaling Jaya, Malaysia, 46200",
      googleMapsUrl: "https://www.google.com/maps/search/?api=1&query=38%2C%20Jalan%20Kemajuan%2C%20Seksyen%2013%2C%2046200%20Petaling%20Jaya%2C%20Selangor%2C%20Malaysia",
      googleMapsEmbedUrl: "https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3983.9256563790846!2d101.64048161135058!3d3.1143711968481202!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x31cc496196dc9107%3A0x7e5763d2612c7a0!2s38%2C%20Jalan%20Kemajuan%2C%20Seksyen%2013%2C%2046200%20Petaling%20Jaya%2C%20Selangor!5e0!3m2!1sen!2smy!4v1798687101747!5m2!1sen!2smy",
      email: "",
      businessHours: "",
      defaultWhatsAppMessage: "Hi, I am interested in JS TOPRECON vehicles. Could you provide more information?",
      whatsappEnabled: true
    }
  };

  const clone = (value) => JSON.parse(JSON.stringify(value));
  const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
  const isGoogleMapsUrl = (value) => {
    if (typeof value !== "string" || !value.trim()) {
      return false;
    }
    try {
      const url = new URL(value);
      return url.protocol === "https:"
        && (
          url.hostname === "maps.app.goo.gl"
          || url.hostname === "goo.gl"
          || url.hostname === "google.com"
          || url.hostname.endsWith(".google.com")
        );
    } catch {
      return false;
    }
  };
  const isGoogleMapsEmbedUrl = (value) => {
    if (typeof value !== "string" || value.length > 4096) {
      return false;
    }
    try {
      const url = new URL(value);
      return url.origin === "https://www.google.com"
        && !url.username && !url.password
        && url.pathname === "/maps/embed"
        && Boolean(url.searchParams.get("pb"));
    } catch {
      return false;
    }
  };
  const mapSearchUrl = (address) =>
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
  const isAllowedAssetSource = (value, allowSvg) => (
    typeof value === "string"
    && value.length <= 4200000
    && (
      value === ""
      || (() => {
        try {
          const url = new URL(value);
          return url.protocol === "https:" && !url.username && !url.password;
        } catch {
          return false;
        }
      })()
      || new RegExp(`^data:image\\/(?:png|jpeg|webp${allowSvg ? "|svg\\+xml" : ""});base64,[A-Za-z0-9+/]+={0,2}$`, "i").test(value)
    )
  );
  const isValidPhone = (value) => {
    if (typeof value !== "string" || !value) {
      return true;
    }
    const digits = value.replace(/\D/g, "");
    return digits.length >= 8 && digits.length <= 15 && digits[0] !== "0";
  };
  const isValidEmail = (value) => (
    !value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
  );

  const normalizeStoredSettings = (value) => {
    const stored = isObject(value) ? value : {};
    const branding = isObject(stored.branding) ? stored.branding : {};
    const images = isObject(stored.images) ? stored.images : {};
    const contact = isObject(stored.contact) ? stored.contact : {};
    const normalized = clone(defaultSettings);

    const copyString = (source, key, target, targetKey, maximumLength) => {
      if (typeof source[key] === "string" && source[key].length <= maximumLength) {
        target[targetKey] = source[key];
      }
    };
    copyString(branding, "websiteName", normalized.branding, "websiteName", 80);
    copyString(branding, "browserTitle", normalized.branding, "browserTitle", 120);
    copyString(branding, "description", normalized.branding, "description", 320);
    copyString(branding, "primaryColor", normalized.branding, "primaryColor", 7);
    copyString(branding, "secondaryColor", normalized.branding, "secondaryColor", 7);
    copyString(branding, "logo", normalized.branding, "logo", 4200000);
    copyString(branding, "favicon", normalized.branding, "favicon", 4200000);
    copyString(images, "homepageHero", normalized.images, "homepageHero", 4200000);
    copyString(images, "about", normalized.images, "about", 4200000);
    copyString(contact, "whatsappNumber", normalized.contact, "whatsappNumber", 40);
    copyString(contact, "address", normalized.contact, "address", 300);
    copyString(contact, "googleMapsUrl", normalized.contact, "googleMapsUrl", 2048);
    copyString(contact, "googleMapsEmbedUrl", normalized.contact, "googleMapsEmbedUrl", 4096);
    copyString(contact, "email", normalized.contact, "email", 254);
    copyString(contact, "businessHours", normalized.contact, "businessHours", 500);
    copyString(contact, "defaultWhatsAppMessage", normalized.contact, "defaultWhatsAppMessage", 500);
    if (typeof contact.whatsappEnabled === "boolean") {
      normalized.contact.whatsappEnabled = contact.whatsappEnabled;
    }

    if (!normalized.branding.websiteName.trim()) {
      normalized.branding.websiteName = defaultSettings.branding.websiteName;
    }
    if (!/^#[\da-f]{6}$/i.test(normalized.branding.primaryColor)) {
      normalized.branding.primaryColor = defaultSettings.branding.primaryColor;
    }
    if (!/^#[\da-f]{6}$/i.test(normalized.branding.secondaryColor)) {
      normalized.branding.secondaryColor = defaultSettings.branding.secondaryColor;
    }
    if (!isAllowedAssetSource(normalized.branding.logo, true)) {
      normalized.branding.logo = "";
    }
    if (!isAllowedAssetSource(normalized.branding.favicon, false)) {
      normalized.branding.favicon = "";
    }
    if (!isAllowedAssetSource(normalized.images.homepageHero, false)) {
      normalized.images.homepageHero = "";
    }
    if (!isAllowedAssetSource(normalized.images.about, false)) {
      normalized.images.about = "";
    }
    if (!isValidPhone(normalized.contact.whatsappNumber)) {
      normalized.contact.whatsappNumber = defaultSettings.contact.whatsappNumber;
    }
    const defaultAddress = normalized.contact.address.trim() === defaultSettings.contact.address.trim();
    if (normalized.contact.googleMapsUrl === legacyMapsUrl) {
      normalized.contact.googleMapsUrl = defaultAddress ? defaultSettings.contact.googleMapsUrl : "";
    }
    if (
      (normalized.contact.googleMapsUrl && !isGoogleMapsUrl(normalized.contact.googleMapsUrl))
      || (!defaultAddress && normalized.contact.googleMapsUrl === defaultSettings.contact.googleMapsUrl)
    ) {
      normalized.contact.googleMapsUrl = "";
    }
    if (
      !isGoogleMapsEmbedUrl(normalized.contact.googleMapsEmbedUrl)
      || !normalized.contact.address.trim()
      || (normalized.contact.googleMapsEmbedUrl === defaultSettings.contact.googleMapsEmbedUrl
        && (!defaultAddress || (normalized.contact.googleMapsUrl
          && normalized.contact.googleMapsUrl !== defaultSettings.contact.googleMapsUrl)))
    ) {
      normalized.contact.googleMapsEmbedUrl = "";
    }
    if (!isValidEmail(normalized.contact.email)) {
      normalized.contact.email = "";
    }
    return normalized;
  };

  const validateSettings = (settings) => {
    const errors = [];
    if (
      typeof settings.branding.websiteName !== "string"
      || !settings.branding.websiteName.trim()
      || settings.branding.websiteName.length > 80
    ) {
      errors.push("Enter a website name.");
    }
    if (
      typeof settings.branding.browserTitle !== "string"
      || settings.branding.browserTitle.length > 120
      || typeof settings.branding.description !== "string"
      || settings.branding.description.length > 320
    ) {
      errors.push("Browser title or website description is too long.");
    }
    if (!/^#[\da-f]{6}$/i.test(settings.branding.primaryColor)) {
      errors.push("Choose a valid primary brand color.");
    }
    if (!/^#[\da-f]{6}$/i.test(settings.branding.secondaryColor)) {
      errors.push("Choose a valid secondary brand color.");
    }
    if (!isValidPhone(settings.contact.whatsappNumber)) {
      errors.push("Enter an international WhatsApp number with 8 to 15 digits, or leave it blank.");
    }
    if (!isValidEmail(settings.contact.email)) {
      errors.push("Enter a valid business email address, or leave it blank.");
    }
    if (
      typeof settings.contact.address !== "string"
      || settings.contact.address.length > 300
      || typeof settings.contact.businessHours !== "string"
      || settings.contact.businessHours.length > 500
      || typeof settings.contact.defaultWhatsAppMessage !== "string"
      || settings.contact.defaultWhatsAppMessage.length > 500
    ) {
      errors.push("Contact details exceed the allowed length.");
    }
    if (settings.contact.googleMapsUrl && !isGoogleMapsUrl(settings.contact.googleMapsUrl)) {
      errors.push("Enter a secure Google Maps URL.");
    }
    if (settings.contact.googleMapsEmbedUrl && !isGoogleMapsEmbedUrl(settings.contact.googleMapsEmbedUrl)) {
      errors.push("Enter a Google Maps embed URL beginning with https://www.google.com/maps/embed?pb=.");
    }
    if (
      !isAllowedAssetSource(settings.branding.logo, true)
      || !isAllowedAssetSource(settings.branding.favicon, false)
      || !isAllowedAssetSource(settings.images.homepageHero, false)
      || !isAllowedAssetSource(settings.images.about, false)
    ) {
      errors.push("An image setting contains an unsupported or oversized source.");
    }
    return errors;
  };

  const readStoredSettings = () => {
    try {
      const stored = window.localStorage.getItem(storageKey);
      return stored ? normalizeStoredSettings(JSON.parse(stored)) : clone(defaultSettings);
    } catch (error) {
      console.warn("[JSToprecon] Local preview settings could not be read; defaults are active.", error);
      return clone(defaultSettings);
    }
  };

  let settings = readStoredSettings();
  let basePageTitle = document.title;
  let baseDescription = "";
  const descriptionElement = document.querySelector('meta[name="description"]');
  if (descriptionElement) {
    baseDescription = descriptionElement.content;
  }

  const createLogo = (brandElement, source) => {
    let logo = brandElement.querySelector("[data-configured-site-logo]");
    if (!source) {
      logo?.remove();
      brandElement.classList.remove("site-brand--has-logo", "admin-brand--has-logo");
      return;
    }
    if (!logo) {
      logo = document.createElement("img");
      logo.dataset.configuredSiteLogo = "";
      logo.className = brandElement.classList.contains("admin-brand")
        ? "admin-brand__logo"
        : "site-brand__logo";
      logo.alt = "";
      logo.setAttribute("aria-hidden", "true");
      brandElement.prepend(logo);
    }
    logo.src = source;
    brandElement.classList.add(
      brandElement.classList.contains("admin-brand") ? "admin-brand--has-logo" : "site-brand--has-logo"
    );
  };

  const applySettings = () => {
    const current = settings;
    const { branding, images, contact } = current;
    document.documentElement.style.setProperty("--color-gold", branding.primaryColor);
    document.documentElement.style.setProperty("--color-gold-light", branding.secondaryColor);

    document.querySelectorAll(".site-brand, .admin-brand").forEach((brandElement) => {
      createLogo(brandElement, branding.logo);
      const name = brandElement.querySelector(".site-brand__name, .admin-brand__name");
      if (name) {
        name.textContent = branding.websiteName;
      }
      const ariaLabel = brandElement.getAttribute("aria-label");
      if (ariaLabel) {
        brandElement.setAttribute(
          "aria-label",
          ariaLabel.replace(/JS TOPRECON/g, branding.websiteName)
        );
      }
    });
    document.querySelectorAll("[data-site-brand-name]").forEach((element) => {
      element.textContent = branding.websiteName;
    });
    document.querySelectorAll("[data-i18n]").forEach((element) => {
      if (element.children.length > 0) {
        return;
      }
      const translated = namespace.i18n?.t(element.dataset.i18n);
      if (typeof translated === "string" && translated.includes("JS TOPRECON")) {
        element.textContent = translated.replace(/JS TOPRECON/g, branding.websiteName);
      }
    });

    if (branding.browserTitle.trim()) {
      document.title = branding.browserTitle.trim();
    } else {
      document.title = basePageTitle.replace(/JS TOPRECON/g, branding.websiteName);
    }
    if (descriptionElement) {
      descriptionElement.content = branding.description.trim() || baseDescription;
    }

    const favicon = branding.favicon;
    let faviconElement = document.querySelector('link[rel="icon"][data-configured-favicon]');
    if (favicon) {
      if (!faviconElement) {
        faviconElement = document.createElement("link");
        faviconElement.rel = "icon";
        faviconElement.dataset.configuredFavicon = "";
        document.head.append(faviconElement);
      }
      faviconElement.href = favicon;
    } else {
      faviconElement?.remove();
    }

    const applyConfiguredImage = (selector, source) => {
      document.querySelectorAll(selector).forEach((element) => {
        element.style.backgroundImage = source ? `url("${source}")` : "";
        element.classList.toggle("has-site-image", Boolean(source));
        const placeholder = element.querySelector("span");
        if (placeholder) {
          placeholder.hidden = Boolean(source);
        }
        const labelEntry = element.dataset.i18nAttr
          ?.split(";")
          .find((entry) => entry.trim().startsWith("aria-label="));
        const fallbackKey = labelEntry?.split("=")[1]?.trim();
        const imageAlt = source
          ? namespace.i18n?.t(element.dataset.siteImageAlt, { brand: branding.websiteName })
          : namespace.i18n?.t(fallbackKey);
        if (imageAlt) {
          element.setAttribute("aria-label", imageAlt);
        }
      });
    };
    applyConfiguredImage(".home-hero__placeholder", images.homepageHero);
    applyConfiguredImage(".about-hero__placeholder", images.about);

    document.querySelectorAll("[data-site-address]").forEach((element) => {
      element.textContent = contact.address;
      element.hidden = !contact.address;
    });
    document.querySelectorAll("[data-site-business-hours]").forEach((element) => {
      element.textContent = contact.businessHours;
      element.hidden = !contact.businessHours;
    });
    document.querySelectorAll("[data-site-hours-placeholder]").forEach((element) => {
      element.hidden = Boolean(contact.businessHours);
    });

    const address = contact.address.trim();
    const destination = address === defaultSettings.contact.address.trim()
      ? defaultMapDestination
      : address;
    const mapsUrl = address ? contact.googleMapsUrl || mapSearchUrl(destination) : "";
    const embedUrl = address && isGoogleMapsEmbedUrl(contact.googleMapsEmbedUrl)
      ? contact.googleMapsEmbedUrl
      : "";
    document.querySelectorAll("[data-site-maps-link]").forEach((element) => {
      element.href = mapsUrl;
      element.hidden = !mapsUrl;
    });
    document.querySelectorAll("[data-site-directions-link]").forEach((element) => {
      element.href = address
        ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`
        : "";
      element.hidden = !address;
    });
    document.querySelectorAll("[data-site-map-placeholder]").forEach((element) => {
      element.hidden = Boolean(mapsUrl);
    });
    document.querySelectorAll("[data-site-map-embed]").forEach((element) => {
      element.hidden = !embedUrl;
      if (embedUrl && element.getAttribute("src") !== embedUrl) {
        element.setAttribute("src", embedUrl);
      } else if (!embedUrl) {
        element.removeAttribute("src");
      }
    });
    document.querySelectorAll("[data-site-map-preview-unavailable]").forEach((element) => {
      element.hidden = Boolean(embedUrl);
    });
  };

  const dispatchChange = () => {
    document.dispatchEvent(new CustomEvent("site-settings-change", {
      detail: { settings: clone(settings) }
    }));
  };

  const siteSettings = {
    getSettings: () => clone(settings),
    getDefaults: () => clone(defaultSettings),
    getStorageMode: () => "local-preview",
    saveLocalPreview(nextSettings) {
      if (!isObject(nextSettings)) {
        throw new Error("Settings must be provided as an object.");
      }
      const candidate = {
        branding: { ...settings.branding, ...(nextSettings.branding || {}) },
        images: { ...settings.images, ...(nextSettings.images || {}) },
        contact: { ...settings.contact, ...(nextSettings.contact || {}) }
      };
      const errors = validateSettings(candidate);
      if (errors.length) {
        throw new Error(errors.join(" "));
      }
      const normalized = normalizeStoredSettings(candidate);
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(normalized));
      } catch (error) {
        throw new Error(
          `Local preview settings could not be saved in this browser: ${error?.message || "storage unavailable."}`
        );
      }
      settings = normalized;
      applySettings();
      dispatchChange();
      return clone(settings);
    },
    resetLocalPreview() {
      try {
        window.localStorage.removeItem(storageKey);
      } catch (error) {
        throw new Error(
          `Local preview settings could not be reset in this browser: ${error?.message || "storage unavailable."}`
        );
      }
      settings = clone(defaultSettings);
      applySettings();
      dispatchChange();
      return clone(settings);
    },
    isGoogleMapsUrl
  };

  namespace.siteSettings = Object.freeze(siteSettings);
  applySettings();
  document.addEventListener("languagechange", () => {
    basePageTitle = document.title;
    if (descriptionElement) {
      baseDescription = descriptionElement.content;
    }
    applySettings();
  });
  window.addEventListener("storage", (event) => {
    if (event.key === storageKey) {
      settings = readStoredSettings();
      applySettings();
      dispatchChange();
    }
  });
})();
