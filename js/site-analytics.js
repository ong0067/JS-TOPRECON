(() => {
  const namespace = window.JSToprecon = window.JSToprecon || {};
  if (namespace.siteAnalytics) {
    return;
  }

  const publicPages = new Map([
    ["index.html", "home"],
    ["inventory.html", "inventory"],
    ["about.html", "about"],
    ["contact.html", "contact"]
  ]);
  // Static hosts may serve the same public pages without a .html extension.
  const pathname = new URL(window.location.href).pathname.toLowerCase();
  const routeName = pathname === "/js-toprecon/"
    ? "index.html"
    : pathname.replace(/\/+$/, "").split("/").pop() || "index.html";
  const htmlPath = routeName.endsWith(".html") ? routeName : `${routeName}.html`;
  const pagePath = publicPages.has(htmlPath) || htmlPath === "car-details.html" ? htmlPath : routeName;
  const pageType = publicPages.get(pagePath);
  const isVehicleDetailsPage = pagePath === "car-details.html";
  let pageViewRecorded = false;
  let pageIsActive = true;
  let pageTimer = null;
  let vehicleTimer = null;

  const invokeAnalyticsFunction = async (body) => {
    const client = namespace.supabaseClient;
    if (!client?.functions || typeof client.functions.invoke !== "function") {
      throw new Error("The Supabase analytics client is unavailable.");
    }

    const { error } = await client.functions.invoke("record-analytics", { body });
    if (error) {
      throw new Error(error.message || "The analytics Edge Function request failed.");
    }
  };

  const reportFailure = (eventType, error) => {
    console.error(`[JSToprecon] ${eventType} was not recorded.`, error);
    return false;
  };

  const recordPageView = async () => {
    if (!pageType || pageViewRecorded) {
      return false;
    }
    pageViewRecorded = true;

    try {
      await invokeAnalyticsFunction({
        eventType: "page_view",
        pageType,
        pagePath
      });
      return true;
    } catch (error) {
      return reportFailure("Website page view", error);
    }
  };

  const recordVehicleView = async (vehicleId) => {
    try {
      await invokeAnalyticsFunction({
        eventType: "vehicle_view",
        pagePath,
        vehicleId
      });
      return true;
    } catch (error) {
      return reportFailure("Vehicle view", error);
    }
  };

  const createVisibleTimer = (duration, callback) => {
    let elapsed = 0;
    let startedAt = null;
    let timeoutId = null;
    let completed = false;

    const schedule = () => {
      if (completed || timeoutId !== null || !pageIsActive || document.visibilityState !== "visible") {
        return;
      }
      if (startedAt === null) {
        startedAt = window.performance.now();
      }

      const activeElapsed = window.performance.now() - startedAt;
      const remaining = Math.max(0, duration - elapsed - activeElapsed);
      timeoutId = window.setTimeout(() => {
        timeoutId = null;
        if (!pageIsActive || document.visibilityState !== "visible") {
          pause();
          return;
        }

        const currentActiveElapsed = startedAt === null
          ? 0
          : Math.max(0, window.performance.now() - startedAt);
        if (elapsed + currentActiveElapsed < duration) {
          schedule();
          return;
        }

        elapsed = duration;
        startedAt = null;
        completed = true;
        callback();
      }, remaining);
    };

    const pause = () => {
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
        timeoutId = null;
      }
      if (startedAt !== null) {
        elapsed += Math.max(0, window.performance.now() - startedAt);
        startedAt = null;
      }
    };

    return {
      pause,
      resume: schedule,
      reset() {
        pause();
        elapsed = 0;
        completed = false;
      }
    };
  };

  if (pageType) {
    pageTimer = createVisibleTimer(60_000, () => {
      void recordPageView();
    });
    pageTimer.resume();
  }

  const startVehicleViewTimer = (vehicleId) => {
    if (!isVehicleDetailsPage || typeof vehicleId !== "string" || !vehicleId.trim()) {
      return reportFailure("Vehicle view", new Error("A valid vehicle detail entry is required."));
    }
    // A detail page entry represents one vehicle; later calls cannot re-arm it.
    if (!pageIsActive || vehicleTimer) {
      return false;
    }

    vehicleTimer = createVisibleTimer(10_000, () => {
      void recordVehicleView(vehicleId);
    });
    vehicleTimer.resume();
    return true;
  };

  const handleVisibilityChange = () => {
    const timerAction = document.visibilityState === "visible" ? "resume" : "pause";
    pageTimer?.[timerAction]();
    vehicleTimer?.[timerAction]();
  };

  document.addEventListener("visibilitychange", handleVisibilityChange);
  window.addEventListener("pagehide", () => {
    pageIsActive = false;
    pageTimer?.reset();
    vehicleTimer?.reset();
  });
  window.addEventListener("pageshow", (event) => {
    if (!event.persisted) {
      return;
    }
    pageIsActive = true;
    pageViewRecorded = false;
    pageTimer?.reset();
    pageTimer?.resume();
    vehicleTimer?.reset();
    vehicleTimer?.resume();
  });

  namespace.siteAnalytics = Object.freeze({ startVehicleViewTimer });
})();
