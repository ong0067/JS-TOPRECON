(() => {
  const namespace = window.JSToprecon = window.JSToprecon || {};
  const vehicleImageBucket = "vehicle-images";

  const isMissingStorageObjectError = (error) => {
    const status = Number(error?.status);
    const statusCode = Number(error?.statusCode);
    return (
      (
        error?.code === "NoSuchKey"
        && (status === 404 || (status === 400 && statusCode === 404))
      )
      || (status === 404 && error?.code == null)
    );
  };

  namespace.isStorageObjectConfirmedAbsent = (result) => (
    result?.data === false && isMissingStorageObjectError(result.error)
  );

  const resolveVehicleImageUrl = (storagePath) => {
    if (typeof storagePath !== "string") {
      if (storagePath !== null && storagePath !== undefined) {
        console.warn("[JSToprecon] Vehicle image path must be a string.");
      }
      return null;
    }

    if (!storagePath.trim()) {
      return null;
    }

    const invalidPath = storagePath !== storagePath.trim()
      || /^(?:[a-z][a-z\d+.-]*:|\/)/i.test(storagePath)
      || /[\u0000-\u001f\u007f\\]/.test(storagePath)
      || storagePath.split("/").some((segment) => (
        !segment || segment === "." || segment === ".."
      ));
    if (invalidPath) {
      console.warn("[JSToprecon] Vehicle image path is not a valid Storage object path.");
      return null;
    }

    const configuredBucket = namespace.supabaseConfig?.vehicleImageBucket;
    if (typeof configuredBucket !== "string" || !configuredBucket.trim()) {
      console.error("[JSToprecon] Vehicle image Storage bucket is not configured.");
      return null;
    }
    if (configuredBucket.trim() !== vehicleImageBucket) {
      console.error(`[JSToprecon] Vehicle image Storage bucket must be "${vehicleImageBucket}".`);
      return null;
    }

    const client = namespace.supabaseClient;
    if (!client) {
      console.error("[JSToprecon] Cannot resolve a vehicle image URL because the Supabase Storage client is unavailable.");
      return null;
    }

    try {
      const storage = client.storage;
      if (!storage || typeof storage.from !== "function") {
        console.error("[JSToprecon] Cannot resolve a vehicle image URL because the Supabase Storage client is unavailable.");
        return null;
      }

      const result = storage.from(vehicleImageBucket).getPublicUrl(storagePath);
      const publicUrl = result?.data?.publicUrl;
      if (typeof publicUrl !== "string" || !publicUrl.trim()) {
        console.error("[JSToprecon] Supabase did not return a public URL for the vehicle image.");
        return null;
      }

      let parsedUrl;
      try {
        parsedUrl = new URL(publicUrl);
      } catch {
        console.error("[JSToprecon] Supabase returned an invalid vehicle image URL.");
        return null;
      }
      if (parsedUrl.protocol !== "https:") {
        console.error("[JSToprecon] Supabase returned a non-HTTPS vehicle image URL.");
        return null;
      }

      return publicUrl;
    } catch (error) {
      console.error("[JSToprecon] Vehicle image URL resolution failed.", error);
      return null;
    }
  };

  const resolveVehicleImageUrls = (storagePaths) => {
    if (!Array.isArray(storagePaths)) {
      console.error("[JSToprecon] Vehicle image paths must be provided as an array.");
      return null;
    }
    return storagePaths.map(resolveVehicleImageUrl);
  };

  const resolveVehicleImages = (vehicle) => {
    if (!vehicle || typeof vehicle !== "object" || Array.isArray(vehicle)) {
      console.error("[JSToprecon] Vehicle image resolution requires a vehicle object.");
      return null;
    }
    if (vehicle.images != null && !Array.isArray(vehicle.images)) {
      console.error("[JSToprecon] Vehicle images must be an array of Storage paths.");
      return null;
    }

    return Object.freeze({
      mainImage: resolveVehicleImageUrl(vehicle.mainImage),
      images: Object.freeze(resolveVehicleImageUrls(vehicle.images || []))
    });
  };

  namespace.resolveVehicleImageUrl = resolveVehicleImageUrl;
  namespace.resolveVehicleImageUrls = resolveVehicleImageUrls;
  namespace.resolveVehicleImages = resolveVehicleImages;

  const config = namespace.supabaseConfig;
  const isConfiguredValue = (value) => (
    typeof value === "string"
      && value.trim() !== ""
      && !/^YOUR_/i.test(value.trim())
  );

  if (!config || !isConfiguredValue(config.projectUrl) || !isConfiguredValue(config.publishableKey)) {
    console.error(
      "[JSToprecon] Supabase client was not initialized. Set projectUrl and publishableKey in js/supabase-config.js."
    );
    return;
  }

  let projectUrl;
  try {
    projectUrl = new URL(config.projectUrl.trim());
  } catch {
    console.error("[JSToprecon] Supabase projectUrl must be a valid HTTPS URL in js/supabase-config.js.");
    return;
  }

  if (projectUrl.protocol !== "https:") {
    console.error("[JSToprecon] Supabase projectUrl must use HTTPS. No client was initialized.");
    return;
  }

  const publishableKey = config.publishableKey.trim();
  const isSecretKey = (key) => {
    if (/^sb_secret_/i.test(key)) {
      return true;
    }

    const payload = key.split(".")[1];
    if (!payload) {
      return false;
    }

    try {
      const base64Payload = payload.replace(/-/g, "+").replace(/_/g, "/");
      const paddedPayload = base64Payload.padEnd(Math.ceil(base64Payload.length / 4) * 4, "=");
      return JSON.parse(window.atob(paddedPayload)).role === "service_role";
    } catch {
      return false;
    }
  };

  if (isSecretKey(publishableKey)) {
    console.error(
      "[JSToprecon] A Supabase secret or service-role key cannot be used in frontend code. Use the Publishable Key."
    );
    return;
  }

  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    console.error(
      "[JSToprecon] Supabase JavaScript Client v2 did not load. Check the CDN connection and script order."
    );
    return;
  }

  try {
    namespace.supabaseClient = window.supabase.createClient(projectUrl.origin, publishableKey);
  } catch (error) {
    console.error(
      "[JSToprecon] Supabase client initialization failed. Verify the configuration in js/supabase-config.js.",
      error
    );
  }
})();
