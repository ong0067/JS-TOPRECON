(async () => {
  const namespace = window.JSToprecon;
  if (!namespace?.adminAuthReady) {
    console.error("[JSToprecon] Admin Authentication must be initialized before the Admin page.");
    return;
  }
  const authState = await namespace.adminAuthReady;
  if (document.body.dataset.adminPage === "login" && authState?.redirecting) {
    return;
  }
  if (document.body.dataset.adminPage !== "login" && !authState?.authorized) {
    return;
  }

  const loginForm = document.querySelector("[data-admin-login-form]");

  if (loginForm) {
    const loginFields = [...loginForm.querySelectorAll("[data-login-field]")];
    const loginStatus = loginForm.querySelector("[data-login-status]");
    const loginSubmit = loginForm.querySelector("[data-login-submit]");
    const passwordInput = loginForm.querySelector("#admin-password");
    const passwordToggle = loginForm.querySelector("[data-password-toggle]");

    if (loginStatus && loginSubmit) {
      const clearLoginStatus = () => {
        loginStatus.textContent = "";
        loginStatus.hidden = true;
      };

      const validateLoginField = (field) => {
        let message = "";
        const isEmpty = field.type === "password"
          ? field.value.length === 0
          : !field.value.trim();
        if (field.required && isEmpty) {
          message = field.type === "email"
            ? "Enter your email address."
            : "Enter your password.";
        } else if (field.type === "email" && field.validity.typeMismatch) {
          message = "Enter a valid email address.";
        }

        const error = document.getElementById(field.dataset.errorTarget);
        if (!error) {
          console.error(`Missing validation message element for "${field.name}".`);
          return false;
        }

        if (message) {
          field.dataset.validationError = message;
          field.setAttribute("aria-invalid", "true");
          error.textContent = message;
          return false;
        }

        delete field.dataset.validationError;
        field.removeAttribute("aria-invalid");
        error.textContent = "";
        return true;
      };

      loginFields.forEach((field) => {
        field.addEventListener("blur", () => validateLoginField(field));
        field.addEventListener("input", () => {
          if (field.dataset.validationError) {
            validateLoginField(field);
          }
          clearLoginStatus();
        });
      });

      loginForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        clearLoginStatus();

        const invalidFields = loginFields.filter((field) => !validateLoginField(field));
        if (invalidFields.length) {
          invalidFields[0].focus();
          return;
        }

        const email = loginFields.find((field) => field.type === "email")?.value.trim();
        const password = passwordInput?.value;
        if (!email || typeof password !== "string") {
          loginStatus.textContent = "Enter your email address and password.";
          loginStatus.hidden = false;
          return;
        }

        loginSubmit.disabled = true;
        loginSubmit.setAttribute("aria-busy", "true");
        loginSubmit.textContent = "Signing in…";
        loginStatus.textContent = "Signing in…";
        loginStatus.hidden = false;
        try {
          await namespace.adminAuth.signIn(email, password);
          loginStatus.textContent = "Admin access verified. Redirecting…";
          window.location.replace("dashboard.html");
        } catch (error) {
          loginStatus.textContent = error?.message || "Sign-in failed. Please try again.";
          loginStatus.hidden = false;
        } finally {
          if (passwordInput) {
            passwordInput.value = "";
          }
          loginSubmit.disabled = false;
          loginSubmit.removeAttribute("aria-busy");
          loginSubmit.textContent = "Login";
        }
      });

      if (passwordInput && passwordToggle) {
        passwordToggle.addEventListener("click", () => {
          const showPassword = passwordInput.type === "password";
          passwordInput.type = showPassword ? "text" : "password";
          passwordToggle.textContent = showPassword ? "Hide" : "Show";
          passwordToggle.setAttribute("aria-label", showPassword ? "Hide password" : "Show password");
          passwordToggle.setAttribute("aria-pressed", String(showPassword));
          passwordInput.focus();
        });
      }

      loginSubmit.disabled = false;
    } else {
      console.error("Admin login initialization requires a status message and submit button.");
    }
  }

  const rankingRows = document.querySelector("[data-ranking-rows]");
  if (rankingRows) {
    const summaryStatus = document.querySelector("[data-summary-status]");
    const rankingStatus = document.querySelector("[data-ranking-status]");
    const trafficStatus = document.querySelector("[data-traffic-status]");
    const chartContainer = document.querySelector("[data-traffic-chart]");
    const rankingPeriod = document.querySelector("[data-ranking-period]");
    const refreshButton = document.querySelector("[data-analytics-refresh]");
    const dailyData = document.querySelector("[data-traffic-data]");
    const dailyRows = document.querySelector("[data-traffic-rows]");
    const MAX_TRAFFIC_DAYS = 366;
    const dateFrom = document.querySelector("[data-traffic-from]");
    const dateTo = document.querySelector("[data-traffic-to]");
    const trafficApply = document.querySelector("[data-traffic-apply]");
    const statElements = new Map(
      [...document.querySelectorAll("[data-stat-value]")].map((element) => [element.dataset.statValue, element])
    );
    const trafficStatElements = new Map(
      [...document.querySelectorAll("[data-traffic-stat]")].map((element) => [element.dataset.trafficStat, element])
    );
    const numberFormat = new Intl.NumberFormat("en-MY", { maximumFractionDigits: 1 });
    const integerFormat = new Intl.NumberFormat("en-MY", { maximumFractionDigits: 0 });
    let summaryRequestNumber = 0;
    let trafficRequestNumber = 0;
    let rankingRequestNumber = 0;

    const setStat = (name, value) => {
      const element = statElements.get(name);
      if (!element) {
        throw new Error(`Missing dashboard statistic element for "${name}".`);
      }
      element.textContent = String(value);
    };

    const setTrafficStat = (name, value) => {
      const element = trafficStatElements.get(name);
      if (!element) {
        throw new Error(`Missing traffic statistic element for "${name}".`);
      }
      element.textContent = String(value);
    };

    const readCount = (value, label) => {
      const count = typeof value === "number" || (typeof value === "string" && /^\d+$/.test(value))
        ? Number(value) : Number.NaN;
      if (!Number.isSafeInteger(count) || count < 0) {
        throw new Error(`The analytics response contains an invalid ${label}.`);
      }
      return count;
    };

    const readNumber = (value) => (typeof value === "number"
      || (typeof value === "string" && value.trim() !== "")) ? Number(value) : Number.NaN;

    const formatGrowth = (value) => {
      if (value === null) {
        return "New";
      }
      const percentage = readNumber(value);
      if (!Number.isFinite(percentage)) {
        throw new Error("The analytics response contains an invalid growth percentage.");
      }
      return `${percentage > 0 ? "+" : ""}${numberFormat.format(percentage)}%`;
    };

    const requestAdminRpc = async (functionName, parameters = {}) => {
      const client = namespace.supabaseClient;
      if (!client || typeof client.rpc !== "function") {
        throw new Error("The Supabase analytics client is unavailable.");
      }
      const { data, error } = await client.rpc(functionName, parameters);
      if (error) {
        throw new Error(error.message || `${functionName} failed.`);
      }
      return data;
    };

    const setSectionError = (statusElement, sectionName, error, contentElement) => {
      console.error(`[JSToprecon] Admin ${sectionName} could not be loaded.`, error);
      if (statusElement) {
        statusElement.textContent = `${sectionName} could not be loaded. Verify Admin access and the analytics migration, then reload.`;
        statusElement.classList.add("is-error");
      }
      if (contentElement) {
        contentElement.replaceChildren(document.createTextNode(`${sectionName} is unavailable.`));
      }
    };

    const loadSummary = async () => {
      const requestNumber = ++summaryRequestNumber;
      if (summaryStatus) {
        summaryStatus.classList.remove("is-error");
        summaryStatus.textContent = "Loading dashboard summary...";
      }
      for (const name of ["total-views", "today-views", "total-vehicles", "traffic-growth"]) {
        setStat(name, "—");
      }
      try {
        const summary = await requestAdminRpc("get_admin_dashboard_summary");
        if (requestNumber !== summaryRequestNumber) return;
        if (!summary || typeof summary !== "object" || Array.isArray(summary)) {
          throw new Error("The dashboard summary response is invalid.");
        }

        const totalViews = readCount(summary.total_website_views, "total website views");
        const todayViews = readCount(summary.today_views, "today's views");
        const totalVehicles = readCount(summary.total_vehicles, "total vehicles");
        const growth = formatGrowth(summary.traffic_growth_percent);
        setStat("total-views", integerFormat.format(totalViews));
        setStat("today-views", integerFormat.format(todayViews));
        setStat("total-vehicles", integerFormat.format(totalVehicles));
        setStat("traffic-growth", growth);
        if (summaryStatus) {
          summaryStatus.textContent = "";
          summaryStatus.classList.remove("is-error");
        }
      } catch (error) {
        if (requestNumber !== summaryRequestNumber) return;
        setSectionError(summaryStatus, "Dashboard summary", error);
      }
    };

    const createSvgElement = (name, attributes = {}) => {
      const element = document.createElementNS("http://www.w3.org/2000/svg", name);
      Object.entries(attributes).forEach(([attribute, value]) => {
        element.setAttribute(attribute, String(value));
      });
      return element;
    };

    const formatChartDate = (dateValue) => {
      const date = new Date(`${dateValue}T00:00:00Z`);
      if (Number.isNaN(date.getTime())) {
        throw new Error("The traffic chart contains an invalid date.");
      }
      return new Intl.DateTimeFormat("en-MY", {
        day: "numeric",
        month: "short",
        timeZone: "UTC"
      }).format(date);
    };

    const renderTrafficChart = (dailyViews) => {
      const width = 900;
      const height = 330;
      const padding = { top: 20, right: 24, bottom: 52, left: 64 };
      const chartWidth = width - padding.left - padding.right;
      const chartHeight = height - padding.top - padding.bottom;
      const peak = dailyViews.reduce((largest, entry) => Math.max(largest, entry.views), 0);
      const step = Math.max(1, Math.ceil(peak / 4));
      const maximum = step * 4;
      const svg = createSvgElement("svg", {
        viewBox: `0 0 ${width} ${height}`,
        role: "img",
        class: "admin-traffic-chart__svg",
        "aria-labelledby": "traffic-chart-title traffic-chart-description"
      });
      const title = createSvgElement("title", { id: "traffic-chart-title" });
      title.textContent = "Daily website page views";
      const description = createSvgElement("desc", { id: "traffic-chart-description" });
      description.textContent = `Daily page views from ${formatChartDate(dailyViews[0].date)} to ${formatChartDate(dailyViews[dailyViews.length - 1].date)}.`;
      svg.append(title, description);

      for (let tick = 0; tick <= 4; tick += 1) {
        const ratio = tick / 4;
        const y = padding.top + chartHeight * ratio;
        const value = Math.round(maximum * (1 - ratio));
        svg.append(
          createSvgElement("line", {
            x1: padding.left,
            y1: y,
            x2: width - padding.right,
            y2: y,
            class: "admin-traffic-chart__grid"
          })
        );
        const label = createSvgElement("text", {
          x: padding.left - 10,
          y: y + 4,
          "text-anchor": "end",
          class: "admin-traffic-chart__axis-label"
        });
        label.textContent = integerFormat.format(value);
        svg.append(label);
      }

      const points = dailyViews.map((entry, index) => {
        const x = padding.left + (dailyViews.length === 1
          ? chartWidth / 2
          : (index / (dailyViews.length - 1)) * chartWidth);
        const y = padding.top + (1 - (entry.views / maximum)) * chartHeight;
        return { x, y };
      });
      const path = createSvgElement("path", {
        d: points.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`).join(" "),
        class: "admin-traffic-chart__line"
      });
      svg.append(path);
      // A single-day range needs a visible point instead of an empty line path.
      if (points.length === 1) {
        svg.append(createSvgElement("circle", { cx: points[0].x, cy: points[0].y, r: 5, class: "admin-traffic-chart__point" }));
      }

      const labelIndexes = [...new Set([0, Math.round((dailyViews.length - 1) / 3), Math.round((dailyViews.length - 1) * 2 / 3), dailyViews.length - 1])];
      labelIndexes.forEach((index) => {
        const label = createSvgElement("text", {
          x: points[index].x,
          y: height - 18,
          "text-anchor": index === 0 ? "start" : index === dailyViews.length - 1 ? "end" : "middle",
          class: "admin-traffic-chart__axis-label"
        });
        label.textContent = formatChartDate(dailyViews[index].date);
        svg.append(label);
      });

      chartContainer.replaceChildren(svg);
    };

    const renderDailyData = (dailyViews) => {
      if (!dailyData || !dailyRows) return;
      dailyRows.replaceChildren(...dailyViews.map((entry) => {
        const row = document.createElement("tr");
        const date = document.createElement("td");
        const count = document.createElement("td");
        date.textContent = entry.date;
        count.textContent = integerFormat.format(entry.views);
        row.append(date, count);
        return row;
      }));
      dailyData.hidden = false;
    };

    const loadTraffic = async (fromDate, toDate) => {
      if (!chartContainer || !trafficStatus) {
        console.error("[JSToprecon] Traffic chart controls are incomplete.");
        return;
      }

      const requestNumber = ++trafficRequestNumber;
      trafficStatus.classList.remove("is-error");
      trafficStatus.textContent = "Loading selected traffic period...";
      chartContainer.textContent = "Loading traffic analytics...";
      if (dailyData) dailyData.hidden = true;
      dailyRows?.replaceChildren();
      ["total", "today", "yesterday", "average", "growth"].forEach((name) => setTrafficStat(name, "—"));

      try {
        const analytics = await requestAdminRpc("get_admin_traffic_analytics", {
          p_from: fromDate,
          p_to: toDate
        });
        if (requestNumber !== trafficRequestNumber) {
          return;
        }
        if (
          !analytics
          || typeof analytics !== "object"
          || !Array.isArray(analytics.daily_views)
          || analytics.daily_views.length === 0
        ) {
          throw new Error("The traffic analytics response is invalid.");
        }

        const totalViews = readCount(analytics.total_views, "selected period views");
        const todayViews = readCount(analytics.today_views, "today's views");
        const yesterdayViews = readCount(analytics.yesterday_views, "yesterday's views");
        const averageViews = readNumber(analytics.average_daily_views);
        if (!Number.isFinite(averageViews) || averageViews < 0) {
          throw new Error("The traffic analytics response contains an invalid daily average.");
        }
        const growth = analytics.growth_percent === null
          ? null
          : readNumber(analytics.growth_percent);
        if (growth !== null && !Number.isFinite(growth)) {
          throw new Error("The traffic analytics response contains an invalid growth percentage.");
        }
        const dailyViews = analytics.daily_views.map((entry) => {
          if (!entry || typeof entry.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date)) {
            throw new Error("The traffic chart contains an invalid date.");
          }
          return {
            date: entry.date,
            views: readCount(entry.views, "daily views")
          };
        });
        const periodDays = (
          Date.parse(`${toDate}T00:00:00Z`) - Date.parse(`${fromDate}T00:00:00Z`)
        ) / 86400000 + 1;
        if (
          !Number.isInteger(periodDays)
          || periodDays < 1
          || periodDays > MAX_TRAFFIC_DAYS
          || dailyViews.length !== periodDays
          || dailyViews.some((entry, index) => entry.date !== shiftDate(fromDate, index))
        ) {
          throw new Error("The traffic chart does not match the selected date range.");
        }
        const chartTotal = dailyViews.reduce((total, entry) => total + entry.views, 0);
        if (!Number.isSafeInteger(chartTotal) || chartTotal !== totalViews) {
          throw new Error("The traffic chart total does not match the selected period total.");
        }

        setTrafficStat("total", integerFormat.format(totalViews));
        setTrafficStat("today", integerFormat.format(todayViews));
        setTrafficStat("yesterday", integerFormat.format(yesterdayViews));
        setTrafficStat("average", numberFormat.format(averageViews));
        setTrafficStat("growth", formatGrowth(growth));

        renderTrafficChart(dailyViews);
        renderDailyData(dailyViews);
        trafficStatus.textContent = `${totalViews === 0 ? "No recorded page views. " : ""}Showing ${formatChartDate(fromDate)} – ${formatChartDate(toDate)}. Growth compares this range with the immediately preceding ${dailyViews.length}-day period.`;
      } catch (error) {
        if (requestNumber !== trafficRequestNumber) {
          return;
        }
        if (dailyData) dailyData.hidden = true;
        dailyRows?.replaceChildren();
        ["total", "today", "yesterday", "average", "growth"].forEach((name) => setTrafficStat(name, "—"));
        setSectionError(trafficStatus, "Traffic analytics", error, chartContainer);
      }
    };

    const createRankingImage = (imagePath, vehicleName) => {
      const fallback = () => {
        const placeholder = document.createElement("span");
        placeholder.className = "admin-ranking-vehicle__placeholder";
        placeholder.textContent = "No image";
        placeholder.setAttribute("aria-label", `No image available for ${vehicleName}`);
        return placeholder;
      };
      const resolver = namespace.resolveVehicleImageUrl;
      const imageUrl = typeof imagePath === "string" && typeof resolver === "function"
        ? resolver(imagePath)
        : null;
      if (!imageUrl) {
        return fallback();
      }

      const image = document.createElement("img");
      image.className = "admin-ranking-vehicle__image";
      image.src = imageUrl;
      image.alt = "";
      image.loading = "lazy";
      image.decoding = "async";
      image.addEventListener("error", () => image.replaceWith(fallback()), { once: true });
      return image;
    };

    const createRankingRow = (entry, index) => {
      if (
        !entry
        || typeof entry.vehicle_id !== "string"
        || !entry.vehicle_id.trim()
        || typeof entry.brand !== "string"
        || typeof entry.model !== "string"
      ) {
        throw new Error(`Vehicle ranking row ${index + 1} is invalid.`);
      }
      const views = readCount(entry.total_views, "vehicle views");
      const percentage = readNumber(entry.percentage_of_total);
      if (!Number.isFinite(percentage) || percentage < 0 || percentage > 100) {
        throw new Error(`Vehicle ranking row ${index + 1} has an invalid view share.`);
      }

      const row = document.createElement("tr");
      const rankCell = document.createElement("td");
      rankCell.className = "admin-ranking-table__rank";
      rankCell.textContent = String(index + 1);

      const vehicleCell = document.createElement("td");
      vehicleCell.className = "admin-ranking-table__vehicle";
      const vehicleName = `${entry.brand} ${entry.model}`;
      const vehicleDetails = document.createElement("div");
      vehicleDetails.className = "admin-ranking-vehicle";
      vehicleDetails.append(createRankingImage(entry.image_path, vehicleName));
      const vehicleText = document.createElement("span");
      vehicleText.className = "admin-ranking-vehicle__text";
      const vehicleTitle = document.createElement("strong");
      vehicleTitle.textContent = vehicleName;
      vehicleText.append(vehicleTitle);
      const year = Number(entry.vehicle_year);
      if (Number.isInteger(year) && year >= 1900 && year <= 2100) {
        const yearLabel = document.createElement("span");
        yearLabel.textContent = String(year);
        vehicleText.append(yearLabel);
      }
      vehicleDetails.append(vehicleText);
      vehicleCell.append(vehicleDetails);

      const viewsCell = document.createElement("td");
      viewsCell.textContent = integerFormat.format(views);
      const percentageCell = document.createElement("td");
      percentageCell.textContent = `${numberFormat.format(percentage)}%`;
      const actionCell = document.createElement("td");
      const detailsLink = document.createElement("a");
      detailsLink.className = "admin-table__action";
      detailsLink.href = `../car-details.html?vehicle=${encodeURIComponent(entry.vehicle_id)}`;
      detailsLink.textContent = "View Details";
      actionCell.append(detailsLink);

      row.append(rankCell, vehicleCell, viewsCell, percentageCell, actionCell);
      return row;
    };

    const loadRankings = async (period) => {
      if (!rankingStatus) {
        console.error("[JSToprecon] Vehicle ranking status element is missing.");
        return;
      }
      const requestNumber = ++rankingRequestNumber;
      rankingStatus.classList.remove("is-error");
      rankingStatus.textContent = "Loading vehicle rankings...";
      rankingRows.replaceChildren();

      try {
        const rankings = await requestAdminRpc("get_admin_vehicle_rankings", {
          p_period: period
        });
        if (requestNumber !== rankingRequestNumber) {
          return;
        }
        if (!Array.isArray(rankings)) {
          throw new Error("The vehicle ranking response is invalid.");
        }
        const rows = rankings.map(createRankingRow);
        rankingRows.replaceChildren(...rows);
        rankingStatus.textContent = rows.length
          ? `Showing ${rows.length} vehicle(s) with recorded views.`
          : "No vehicles have recorded detail-page views in this period.";
      } catch (error) {
        if (requestNumber !== rankingRequestNumber) {
          return;
        }
        setSectionError(rankingStatus, "Vehicle rankings", error);
      }
    };

    const getMalaysiaDate = (date = new Date()) => {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kuala_Lumpur",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      }).formatToParts(date);
      const part = (type) => parts.find((item) => item.type === type)?.value;
      return `${part("year")}-${part("month")}-${part("day")}`;
    };

    const shiftDate = (dateValue, dayOffset) => {
      const timestamp = Date.parse(`${dateValue}T00:00:00Z`) + (dayOffset * 86400000);
      return new Date(timestamp).toISOString().slice(0, 10);
    };

    const rangeButtons = [...document.querySelectorAll("[data-traffic-days]")];
    const setActiveRange = (days) => {
      rangeButtons.forEach((button) => {
        button.setAttribute("aria-pressed", String(button.dataset.trafficDays === String(days)));
      });
    };

    const today = getMalaysiaDate();
    let selectedRange = { from: shiftDate(today, -29), to: today, days: 30 };
    if (dateFrom && dateTo) {
      dateFrom.max = today;
      dateTo.max = today;
      dateFrom.value = shiftDate(today, -29);
      dateTo.value = today;
    }

    rangeButtons.forEach((button) => {
      button.addEventListener("click", () => {
        const days = Number(button.dataset.trafficDays);
        if (!Number.isInteger(days) || days < 1) {
          console.error("[JSToprecon] An invalid preset traffic range was selected.");
          return;
        }
        const endDate = getMalaysiaDate();
        const startDate = shiftDate(endDate, 1 - days);
        selectedRange = { from: startDate, to: endDate, days };
        setActiveRange(days);
        if (dateFrom && dateTo) {
          dateFrom.value = startDate;
          dateTo.value = endDate;
        }
        void loadTraffic(startDate, endDate);
      });
    });

    trafficApply?.addEventListener("click", () => {
      const startDate = dateFrom?.value;
      const endDate = dateTo?.value;
      if (!startDate || !endDate || startDate > endDate || endDate > getMalaysiaDate()) {
        if (trafficStatus) {
          trafficStatus.classList.add("is-error");
          trafficStatus.textContent = "Choose a valid date range ending today or earlier.";
        }
        return;
      }
      const periodDays = (Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86400000 + 1;
      if (!Number.isInteger(periodDays) || periodDays > MAX_TRAFFIC_DAYS) {
        if (trafficStatus) {
          trafficStatus.classList.add("is-error");
          trafficStatus.textContent = "Choose a date range of at most 366 days.";
        }
        return;
      }
      selectedRange = { from: startDate, to: endDate, days: null };
      setActiveRange(null);
      void loadTraffic(startDate, endDate);
    });

    rankingPeriod?.addEventListener("change", () => {
      void loadRankings(rankingPeriod.value);
    });

    const refreshAnalytics = async () => {
      if (refreshButton?.disabled) return;
      if (refreshButton) {
        refreshButton.disabled = true;
        refreshButton.setAttribute("aria-busy", "true");
        refreshButton.textContent = "Refreshing…";
      }
      try {
        const currentDate = getMalaysiaDate();
        if (dateFrom && dateTo) {
          dateFrom.max = currentDate;
          dateTo.max = currentDate;
        }
        if (selectedRange.days !== null) {
          selectedRange.to = currentDate;
          selectedRange.from = shiftDate(currentDate, 1 - selectedRange.days);
        }
        if (dateFrom && dateTo) {
          dateFrom.value = selectedRange.from;
          dateTo.value = selectedRange.to;
        }
        await Promise.all([
          loadSummary(),
          loadTraffic(selectedRange.from, selectedRange.to),
          loadRankings(rankingPeriod?.value || "30_days")
        ]);
      } finally {
        if (refreshButton) {
          refreshButton.disabled = false;
          refreshButton.removeAttribute("aria-busy");
          refreshButton.textContent = "Refresh Analytics";
        }
      }
    };

    refreshButton?.addEventListener("click", () => void refreshAnalytics());
    void refreshAnalytics();

    const sidebar = document.querySelector("[data-admin-sidebar]");
    const sidebarToggle = document.querySelector("[data-sidebar-toggle]");
    const sidebarBackdrop = document.querySelector("[data-sidebar-close]");

    const closeSidebar = () => {
      if (sidebar && sidebarToggle && sidebarBackdrop) {
        sidebar.classList.remove("is-open");
        sidebarToggle.setAttribute("aria-expanded", "false");
        sidebarToggle.setAttribute("aria-label", "Open dashboard navigation");
        sidebarBackdrop.hidden = true;
      }
    };

    const openSidebar = () => {
      if (sidebar && sidebarToggle && sidebarBackdrop) {
        sidebar.classList.add("is-open");
        sidebarToggle.setAttribute("aria-expanded", "true");
        sidebarToggle.setAttribute("aria-label", "Close dashboard navigation");
        sidebarBackdrop.hidden = false;
      }
    };

    if (sidebar && sidebarToggle && sidebarBackdrop) {
      sidebarToggle.addEventListener("click", () => {
        if (sidebarToggle.getAttribute("aria-expanded") === "true") {
          closeSidebar();
        } else {
          openSidebar();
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
      console.error("Admin dashboard sidebar controls are incomplete.");
    }

  }
})();
