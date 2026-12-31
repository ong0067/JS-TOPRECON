(() => {
  "use strict";
  const encodeVehicleFolder = (vehicleId) => (
    [...new TextEncoder().encode(vehicleId)]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("")
  );

  const isVehicleStoragePath = (vehicleId, storagePath) => {
    if (typeof storagePath !== "string" || storagePath !== storagePath.trim()) {
      return false;
    }

    const segments = storagePath.split("/");
    const filenamePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:jpg|jpeg|png|webp)$/i;
    return segments.length === 3
      && segments[0] === "vehicles"
      && segments[1] === encodeVehicleFolder(vehicleId)
      && filenamePattern.test(segments[2]);
  };

  const getVehicleRecord = async (database, vehicleId) => {
    const { data, error } = await database
      .from("vehicles")
      .select("id")
      .eq("id", vehicleId)
      .maybeSingle();
    if (error) {
      throw new Error(`Could not verify vehicle "${vehicleId}": ${error.message || "Supabase query failed."}`);
    }
    return data?.id === vehicleId ? data : null;
  };

  const getVehicleImageMetadata = async (database, vehicleId) => {
    const pageSize = 1000;
    const records = [];
    let offset = 0;

    while (true) {
      const { data, error } = await database
        .from("vehicle_images")
        .select("vehicle_id,storage_path")
        .eq("vehicle_id", vehicleId)
        .order("storage_path", { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (error) {
        throw new Error(`Could not load image records for vehicle "${vehicleId}": ${error.message || "Supabase query failed."}`);
      }
      if (!Array.isArray(data)) {
        throw new Error(`Supabase returned invalid image records for vehicle "${vehicleId}".`);
      }

      records.push(...data);
      if (data.length < pageSize) {
        return records;
      }
      offset += pageSize;
    }
  };

  const getValidatedStoragePaths = (vehicleId, records) => {
    const seenPaths = new Set();
    return records.map((record) => {
      if (
        !record
        || record.vehicle_id !== vehicleId
        || !isVehicleStoragePath(vehicleId, record.storage_path)
      ) {
        throw new Error("An image record has an invalid path or does not belong to this vehicle. Nothing was deleted.");
      }
      if (seenPaths.has(record.storage_path)) {
        throw new Error(`Duplicate image metadata path "${record.storage_path}" was found. Nothing was deleted.`);
      }
      seenPaths.add(record.storage_path);
      return record.storage_path;
    });
  };

  const createDeletionError = (message, stage, removedStoragePaths = [], extra = {}) => (
    Object.assign(new Error(message), {
      stage,
      removedStoragePaths: [...removedStoragePaths],
      ...extra
    })
  );

  const summarizeStorageError = (error) => error
    ? {
      name: typeof error.name === "string" ? error.name : null,
      message: typeof error.message === "string" ? error.message : null,
      status: typeof error.status === "number" || typeof error.status === "string"
        ? error.status
        : null,
      statusCode: typeof error.statusCode === "number" || typeof error.statusCode === "string"
        ? error.statusCode
        : null,
      code: typeof error.code === "string" ? error.code : null
    }
    : null;

  const logStorageRemoveDiagnostic = (storagePath, data, error) => {
    const dataIsArray = Array.isArray(data);
    const returnedObjects = dataIsArray
      ? data.map((object) => ({
        name: typeof object?.name === "string" ? object.name : null,
        path: typeof object?.path === "string" ? object.path : null
      }))
      : [];
    const errorDetails = error
      ? {
        name: typeof error.name === "string" ? error.name : null,
        message: typeof error.message === "string" ? error.message : null,
        status: typeof error.status === "number" || typeof error.status === "string"
          ? error.status
          : null,
        statusCode: typeof error.statusCode === "number" || typeof error.statusCode === "string"
          ? error.statusCode
          : null
      }
      : null;

    console.info("[JSToprecon] Storage remove diagnostic.", {
      requestedPath: storagePath,
      dataIsArray,
      dataLength: dataIsArray ? data.length : null,
      returnedObjects,
      errorExists: Boolean(error),
      error: errorDetails
    });
  };

  const deleteVehicleFromSupabase = async (vehicle) => {
    const vehicleId = vehicle.id;
    const namespace = window.JSToprecon;
    const client = namespace.supabaseClient;
    if (!client || typeof client.schema !== "function" || typeof client.storage?.from !== "function") {
      throw createDeletionError("The Supabase database or Storage client is unavailable.", "preflight");
    }
    const bucketName = namespace.supabaseConfig?.vehicleImageBucket;
    if (bucketName !== "vehicle-images") {
      throw createDeletionError("The vehicle image Storage bucket is not configured correctly.", "preflight");
    }
    const database = client.schema("public");

    try {
      const existingVehicle = await getVehicleRecord(database, vehicleId);
      if (!existingVehicle) {
        return { status: "not-found", removedStoragePaths: [] };
      }

      const imageRecords = await getVehicleImageMetadata(database, vehicleId);
      const storagePaths = getValidatedStoragePaths(vehicleId, imageRecords);
      if (!Array.isArray(vehicle.images)) {
        throw new Error("The loaded vehicle image list is invalid. Nothing was deleted.");
      }
      const loadedPaths = vehicle.images;
      if (
        loadedPaths.some((path) => !isVehicleStoragePath(vehicleId, path))
        || new Set(loadedPaths).size !== loadedPaths.length
        || loadedPaths.length !== storagePaths.length
        || storagePaths.some((path) => !loadedPaths.includes(path))
      ) {
        throw new Error("The image metadata changed or could not be fully verified. Nothing was deleted.");
      }

      const readiness = await namespace.adminAuthReady;
      if (!readiness?.authorized) {
        throw createDeletionError("Admin access is not available. Sign in again before deleting a vehicle.", "authorization");
      }
      const verifyCurrentAdmin = namespace.adminAuth?.verifyCurrentAdmin;
      if (typeof verifyCurrentAdmin !== "function") {
        throw createDeletionError("Current Admin authorization could not be rechecked.", "authorization");
      }
      const authorization = await verifyCurrentAdmin();
      if (!authorization?.authorized) {
        throw createDeletionError("Current Admin authorization could not be verified. No vehicle was deleted.", "authorization");
      }

      const storageBucket = client.storage.from(bucketName);
      const removedStoragePaths = [];

      for (const storagePath of storagePaths) {
        try {
          let result;
          try {
            result = await storageBucket.remove([storagePath]);
          } catch (error) {
            logStorageRemoveDiagnostic(storagePath, null, error);
            throw error;
          }
          const { data, error } = result || {};
          logStorageRemoveDiagnostic(storagePath, data, error);
          if (error) {
            throw new Error(error.message || "Storage returned an error.");
          }

          let existence;
          try {
            console.info("[JSToprecon] Storage exists verification starting.", {
              requestedPath: storagePath
            });
            existence = await storageBucket.exists(storagePath);
            console.info("[JSToprecon] Storage exists verification returned.", {
              requestedPath: storagePath,
              data: existence?.data ?? null,
              errorExists: Boolean(existence?.error),
              error: summarizeStorageError(existence?.error)
            });
          } catch (verificationError) {
            console.error("[JSToprecon] Storage exists verification threw.", {
              requestedPath: storagePath,
              error: summarizeStorageError(verificationError)
            });
            throw new Error(
              `Could not verify whether the Storage object is absent: ${verificationError?.message || "Storage existence check failed."}`
            );
          }
          if (!namespace.isStorageObjectConfirmedAbsent(existence)) {
            const reason = existence?.data === true
              ? "Storage still reports that the object exists."
              : existence?.error?.message || "Storage returned an ambiguous existence result.";
            throw new Error(`Storage deletion was not verified. ${reason}`);
          }
          removedStoragePaths.push(storagePath);
        } catch (error) {
          throw createDeletionError(
            `Could not confirm Storage deletion for "${storagePath}": ${error?.message || "Unknown Storage error."}`,
            "storage",
            removedStoragePaths,
            { uncertainStoragePath: storagePath }
          );
        }
      }

      let currentImageRecords;
      try {
        currentImageRecords = await getVehicleImageMetadata(database, vehicleId);
        const currentPaths = getValidatedStoragePaths(vehicleId, currentImageRecords);
        const knownPaths = new Set(storagePaths);
        const addedPaths = currentPaths.filter((path) => !knownPaths.has(path));
        if (addedPaths.length) {
          throw new Error(`The image list changed during deletion. New paths were not removed: ${addedPaths.join(", ")}.`);
        }
      } catch (error) {
        throw createDeletionError(
          error?.message || "Could not verify the image list before deleting the vehicle.",
          "post-storage",
          removedStoragePaths
        );
      }

      try {
        const { data, error } = await database
          .from("vehicles")
          .delete()
          .eq("id", vehicleId)
          .select("id");
        if (error) {
          throw new Error(error.message || "Supabase rejected the vehicle deletion.");
        }
        if (!Array.isArray(data) || data.length !== 1 || data[0]?.id !== vehicleId) {
          throw new Error("Supabase did not confirm deletion of exactly the selected vehicle.");
        }

        const [remainingVehicle, remainingImageRecords] = await Promise.all([
          getVehicleRecord(database, vehicleId),
          getVehicleImageMetadata(database, vehicleId)
        ]);
        if (remainingVehicle || remainingImageRecords.length) {
          throw new Error("The vehicle or associated image metadata still exists after deletion.");
        }
      } catch (error) {
        throw createDeletionError(
          error?.message || "Vehicle deletion could not be verified.",
          "database",
          removedStoragePaths,
          { associatedStoragePaths: storagePaths }
        );
      }

      return { status: "deleted", removedStoragePaths };
    } catch (error) {
      if (error?.stage) {
        throw error;
      }
      throw createDeletionError(error?.message || "Vehicle deletion failed before any changes were made.", "preflight");
    }
  };

  window.JSToprecon = window.JSToprecon || {};
  window.JSToprecon.vehicleDeletion = Object.freeze({
    deleteVehicleFromSupabase, getVehicleRecord, getVehicleImageMetadata,
    isVehicleStoragePath
  });
})();
