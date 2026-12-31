(() => {
  const namespace = window.JSToprecon = window.JSToprecon || {};
  const i18n = namespace.i18n;
  const transmissionKeys = {
    Automatic: "inventory.automatic",
    Manual: "inventory.manual"
  };
  // Always send the stable public URL, even from a local or preview build.
  const publicSiteUrl = "https://js-toprecon.netlify.app/";
  let detailVehicle = null;

  const normalizePhoneNumber = (value) => {
    if (typeof value !== "string") {
      return "";
    }
    const digits = value.replace(/\D/g, "");
    return digits.length >= 8 && digits.length <= 15 && digits[0] !== "0" ? digits : "";
  };

  const getSettings = () => namespace.siteSettings?.getSettings();
  const translate = (key, values) => i18n?.t(key, values) || key;
  const createUrl = (phone, message) => {
    const normalizedPhone = normalizePhoneNumber(phone);
    if (!normalizedPhone || typeof message !== "string" || !message.trim()) {
      return "";
    }
    return `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message.trim())}`;
  };

  const createVehicleMessage = (vehicle) => {
    if (!vehicle || typeof vehicle !== "object" || typeof vehicle.id !== "string" || !vehicle.id.trim()) {
      return "";
    }
    const vehicleName = [vehicle.brand, vehicle.model]
      .filter((part) => part !== null && part !== undefined && String(part).trim())
      .join(" ");
    if (!vehicleName) {
      return "";
    }
    const locale = { en: "en-MY", zh: "zh-CN", ms: "ms-MY" }[i18n?.getLanguage()] || "en-MY";
    const currency = new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "MYR",
      maximumFractionDigits: 0
    });
    const number = new Intl.NumberFormat(locale);
    const lines = [translate("whatsapp.vehicleIntro", { vehicle: vehicleName })];
    if (Number.isFinite(vehicle.year)) {
      lines.push(`${translate("whatsapp.vehicleYear")}: ${vehicle.year}`);
    }
    if (Number.isFinite(vehicle.priceMyr)) {
      lines.push(`${translate("whatsapp.vehiclePrice")}: ${currency.format(vehicle.priceMyr)}`);
    }
    if (Number.isFinite(vehicle.mileageKm)) {
      lines.push(`${translate("whatsapp.vehicleMileage")}: ${number.format(vehicle.mileageKm)} ${translate("common.km")}`);
    }
    if (typeof vehicle.transmission === "string" && vehicle.transmission) {
      const transmissionKey = transmissionKeys[vehicle.transmission];
      lines.push(`${translate("common.transmission")}: ${transmissionKey ? translate(transmissionKey) : vehicle.transmission}`);
    }
    if (["available", "reserved", "sold"].includes(vehicle.status)) {
      lines.push(`${translate("inventory.vehicleStatus")}: ${translate(`vehicleStatus.${vehicle.status}`)}`);
    }
    const vehiclePageUrl = new URL("car-details.html", publicSiteUrl);
    vehiclePageUrl.searchParams.set("vehicle", vehicle.id);
    lines.push("", `${translate("whatsapp.vehiclePageUrl")}:`, vehiclePageUrl.href);
    return lines.join("\n");
  };

  const createVehicleUrl = (vehicle, settings = getSettings()) => {
    const contact = settings?.contact;
    if (!contact?.whatsappEnabled) {
      return "";
    }
    return createUrl(contact.whatsappNumber, createVehicleMessage(vehicle));
  };

  const createGeneralUrl = (settings = getSettings()) => {
    const contact = settings?.contact;
    if (!contact?.whatsappEnabled) {
      return "";
    }
    const configuredMessage = typeof contact.defaultWhatsAppMessage === "string"
      ? contact.defaultWhatsAppMessage
      : "";
    const message = (configuredMessage || translate("whatsapp.generalMessage"))
      .replace(/JS TOPRECON/g, settings.branding?.websiteName || "JS TOPRECON");
    return createUrl(contact.whatsappNumber, message);
  };

  const setLinkState = (link, url) => {
    link.hidden = !url;
    if (url) {
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    } else {
      link.removeAttribute("href");
    }
  };

  const refresh = (root = document) => {
    const settings = getSettings();
    const enabled = Boolean(settings?.contact?.whatsappEnabled);
    const phone = normalizePhoneNumber(settings?.contact?.whatsappNumber || "");
    const generalUrl = enabled && phone ? createGeneralUrl(settings) : "";

    root.querySelectorAll("[data-whatsapp]").forEach((link) => {
      setLinkState(link, generalUrl);
    });

    root.querySelectorAll("[data-whatsapp-vehicle-link]").forEach((link) => {
      const vehicle = namespace.getVehicleById?.(link.dataset.whatsappVehicleId);
      setLinkState(link, createVehicleUrl(vehicle, settings));
    });

    root.querySelectorAll("[data-whatsapp-vehicle-details]").forEach((link) => {
      setLinkState(link, createVehicleUrl(detailVehicle, settings));
    });

    root.querySelectorAll("[data-whatsapp-status]").forEach((status) => {
      status.textContent = translate("whatsapp.unavailable");
      status.hidden = Boolean(generalUrl);
    });
  };

  const whatsapp = {
    normalizePhoneNumber,
    createUrl,
    createVehicleMessage,
    createVehicleUrl,
    createGeneralUrl,
    setVehicleDetails(vehicle) {
      detailVehicle = vehicle && typeof vehicle === "object" ? vehicle : null;
      refresh();
    },
    refresh
  };

  namespace.whatsapp = Object.freeze(whatsapp);
  refresh();
  document.addEventListener("site-settings-change", () => refresh());
  document.addEventListener("languagechange", () => refresh());
})();
