(() => {
  const namespace = window.JSToprecon = window.JSToprecon || {};
  const pageName = document.body?.dataset.adminPage;
  const isLoginPage = pageName === "login";
  const isProtectedPage = new Set([
    "dashboard",
    "vehicles",
    "add-vehicle",
    "edit-vehicle",
    "settings",
    "bulk-import"
  ]).has(pageName);
  const loginStatus = document.querySelector("[data-login-status]");
  const protectedScripts = {
    dashboard: ["../js/admin.js"],
    vehicles: ["../js/admin-vehicle-delete.js", "../js/vehicles.js", "../js/vehicle-data.js"],
    "edit-vehicle": ["../js/vehicles.js", "../js/vehicle-data.js"],
    "add-vehicle": ["../js/admin-add-vehicle.js"],
    settings: ["../js/admin-settings.js"],
    "bulk-import": ["../js/admin-vehicle-delete.js", "../js/admin-bulk.js"]
  };

  let redirecting = false;
  let suppressSignOutRedirect = false;
  let logoutInProgress = false;
  let protectedAccessGranted = false;
  let authorizationRecheckScheduled = false;

  const setLoginStatus = (message) => {
    if (!loginStatus) {
      return;
    }
    loginStatus.textContent = message;
    loginStatus.hidden = !message;
  };

  const getClient = () => {
    const client = namespace.supabaseClient;
    if (
      !client
      || !client.auth
      || typeof client.auth.getSession !== "function"
      || typeof client.auth.getUser !== "function"
      || typeof client.auth.signInWithPassword !== "function"
      || typeof client.auth.signOut !== "function"
      || typeof client.auth.onAuthStateChange !== "function"
      || typeof client.from !== "function"
    ) {
      throw new Error("Supabase Authentication is unavailable.");
    }
    return client;
  };

  const getAuthenticatedUser = async () => {
    const client = getClient();
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError) {
      throw sessionError;
    }
    if (!sessionData?.session) {
      return null;
    }

    const { data: userData, error: userError } = await client.auth.getUser();
    if (userError) {
      throw userError;
    }
    return typeof userData?.user?.id === "string" ? userData.user : null;
  };

  const hasAdminRecord = async (userId) => {
    const { data, error } = await getClient()
      .from("admin_users")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) {
      throw error;
    }
    return data?.user_id === userId;
  };

  const signOutLocal = async () => {
    const previousSuppression = suppressSignOutRedirect;
    suppressSignOutRedirect = true;
    try {
      const { error } = await getClient().auth.signOut({ scope: "local" });
      if (error) {
        throw error;
      }
    } finally {
      suppressSignOutRedirect = previousSuppression;
    }
  };

  const signOutAfterAuthorizationFailure = async () => {
    try {
      await signOutLocal();
    } catch (error) {
      console.error("[JSToprecon] Could not clear the unauthorized Admin session.", error);
    }
  };

  const redirectToLogin = (reason = "") => {
    if (redirecting) {
      return;
    }
    redirecting = true;
    const loginUrl = new URL("login.html", window.location.href);
    if (reason === "unauthorized" || reason === "verification") {
      loginUrl.searchParams.set("reason", reason);
    }
    window.location.replace(loginUrl.href);
  };

  const showProtectedError = (message) => {
    const errorPage = document.createElement("main");
    errorPage.setAttribute("role", "alert");
    errorPage.className = "admin-auth-error";

    const heading = document.createElement("h1");
    heading.textContent = "Admin access unavailable";
    const description = document.createElement("p");
    description.textContent = message;
    const loginLink = document.createElement("a");
    loginLink.href = new URL("login.html", window.location.href).href;
    loginLink.textContent = "Return to Admin login";

    errorPage.append(heading, description, loginLink);
    document.body.replaceChildren(errorPage);
    document.body.hidden = false;
  };

  const loadScript = (source) => new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = new URL(source, window.location.href).href;
    script.async = false;
    script.addEventListener("load", resolve, { once: true });
    script.addEventListener("error", () => {
      reject(new Error(`Could not load protected Admin script "${source}".`));
    }, { once: true });
    document.head.append(script);
  });

  const setLogoutStatus = (message) => {
    let status = document.querySelector("[data-admin-auth-status]");
    if (!status) {
      status = document.createElement("p");
      status.dataset.adminAuthStatus = "";
      status.className = "admin-dashboard__notice";
      status.setAttribute("role", "alert");
      status.setAttribute("aria-live", "assertive");
      const content = document.querySelector(".admin-content") || document.querySelector("main") || document.body;
      content.prepend(status);
    }
    status.textContent = message;
  };

  const logout = async () => {
    logoutInProgress = true;
    try {
      const { error } = await getClient().auth.signOut({ scope: "local" });
      if (error) {
        throw error;
      }
    } catch (error) {
      logoutInProgress = false;
      throw error;
    }
  };

  const attachLogoutHandlers = () => {
    document.querySelectorAll("[data-admin-logout]").forEach((button) => {
      button.addEventListener("click", async (event) => {
        event.preventDefault();
        if (button.disabled) {
          return;
        }
        button.disabled = true;
        setLogoutStatus("Signing out…");
        try {
          await logout();
          window.location.replace("login.html");
        } catch (error) {
          console.error("[JSToprecon] Admin sign-out failed.", error);
          setLogoutStatus("Sign-out failed. Please try again.");
          button.disabled = false;
        }
      });
    });
  };

  const denyProtectedAccess = async (reason) => {
    await signOutAfterAuthorizationFailure();
    redirectToLogin(reason);
    return { authorized: false, redirecting: true };
  };

  const initializeLoginPage = async () => {
    const reason = new URL(window.location.href).searchParams.get("reason");
    if (reason === "unauthorized") {
      setLoginStatus("This account is not authorized to access the Admin area.");
    } else if (reason === "verification") {
      setLoginStatus("Admin access could not be verified. Please sign in again.");
    }

    let user;
    try {
      user = await getAuthenticatedUser();
    } catch (error) {
      console.error("[JSToprecon] Could not verify the current Admin session.", error);
      await signOutAfterAuthorizationFailure();
      setLoginStatus("Admin access could not be verified. Please try signing in again.");
      return { authorized: false, status: "verification-error" };
    }

    if (!user) {
      return { authorized: false, status: "anonymous" };
    }

    try {
      if (await hasAdminRecord(user.id)) {
        window.location.replace("dashboard.html");
        return { authorized: true, redirecting: true, user };
      }
    } catch (error) {
      console.error("[JSToprecon] Could not verify the Admin authorization record.", error);
      await signOutAfterAuthorizationFailure();
      setLoginStatus("Admin access could not be verified. Please try signing in again.");
      return { authorized: false, status: "verification-error" };
    }

    await signOutAfterAuthorizationFailure();
    setLoginStatus("This account is not authorized to access the Admin area.");
    return { authorized: false, status: "unauthorized" };
  };

  const initializeProtectedPage = async () => {
    if (!protectedScripts[pageName]) {
      showProtectedError("This Admin page is not configured for authenticated access.");
      return { authorized: false, status: "configuration-error" };
    }

    let user;
    try {
      user = await getAuthenticatedUser();
    } catch (error) {
      console.error("[JSToprecon] Could not verify the Admin session.", error);
      await denyProtectedAccess("verification");
      return { authorized: false, status: "verification-error" };
    }

    if (!user) {
      redirectToLogin();
      return { authorized: false, status: "anonymous", redirecting: true };
    }

    try {
      if (!await hasAdminRecord(user.id)) {
        await denyProtectedAccess("unauthorized");
        return { authorized: false, status: "unauthorized", redirecting: true };
      }
    } catch (error) {
      console.error("[JSToprecon] Could not verify the Admin authorization record.", error);
      await denyProtectedAccess("verification");
      return { authorized: false, status: "verification-error", redirecting: true };
    }

    protectedAccessGranted = true;
    return { authorized: true, status: "authorized", user };
  };

  const recheckProtectedAuthorization = () => {
    if (!protectedAccessGranted || authorizationRecheckScheduled || redirecting || logoutInProgress) {
      return;
    }
    authorizationRecheckScheduled = true;
    window.setTimeout(async () => {
      authorizationRecheckScheduled = false;
      try {
        const user = await getAuthenticatedUser();
        if (!user) {
          redirectToLogin();
          return;
        }
        if (!await hasAdminRecord(user.id)) {
          await denyProtectedAccess("unauthorized");
          return;
        }
      } catch (error) {
        console.error("[JSToprecon] Admin authorization recheck failed.", error);
        await denyProtectedAccess("verification");
      }
    }, 0);
  };

  const installAuthStateListener = () => {
    const client = getClient();
    client.auth.onAuthStateChange((event) => {
      if (
        event === "SIGNED_OUT"
        && isProtectedPage
        && !redirecting
        && !suppressSignOutRedirect
        && !logoutInProgress
      ) {
        redirectToLogin();
        return;
      }
      if (
        isProtectedPage
        && (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED")
      ) {
        recheckProtectedAuthorization();
      }
    });
  };

  const signIn = async (email, password) => {
    let client;
    try {
      client = getClient();
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) {
        const signInError = new Error("Sign-in failed. Check your email and password and try again.");
        signInError.code = "ADMIN_SIGN_IN_FAILED";
        throw signInError;
      }
      if (typeof data?.user?.id !== "string") {
        throw new Error("Supabase did not return an authenticated user.");
      }

      const user = await getAuthenticatedUser();
      if (!user || user.id !== data.user.id) {
        throw new Error("The authenticated Admin session could not be verified.");
      }
      if (!await hasAdminRecord(user.id)) {
        await signOutAfterAuthorizationFailure();
        const authorizationError = new Error("This account is not authorized to access the Admin area.");
        authorizationError.code = "ADMIN_NOT_AUTHORIZED";
        throw authorizationError;
      }
      return user;
    } catch (error) {
      if (error?.code === "ADMIN_SIGN_IN_FAILED" || error?.code === "ADMIN_NOT_AUTHORIZED") {
        throw error;
      }
      console.error("[JSToprecon] Admin sign-in or authorization verification failed.", error);
      if (client) {
        await signOutAfterAuthorizationFailure();
      }
      const verificationError = new Error("Admin access could not be verified. Please try again.");
      verificationError.code = "ADMIN_AUTH_CHECK_FAILED";
      throw verificationError;
    }
  };

  namespace.adminAuth = Object.freeze({
    signIn,
    verifyCurrentAdmin: initializeProtectedPage
  });

  let readiness;
  try {
    installAuthStateListener();
    readiness = isLoginPage
      ? initializeLoginPage()
      : isProtectedPage
        ? initializeProtectedPage()
        : Promise.resolve({ authorized: false, status: "unsupported-page" });
  } catch (error) {
    console.error("[JSToprecon] Admin Authentication could not be initialized.", error);
    if (isLoginPage) {
      setLoginStatus("The authentication service is unavailable. Please reload and try again.");
    } else if (isProtectedPage) {
      showProtectedError("The authentication service is unavailable. Please reload or return to Admin login.");
    }
    readiness = Promise.resolve({ authorized: false, status: "initialization-error" });
  }

  namespace.adminAuthReady = Promise.resolve(readiness).then((result) => result).catch((error) => {
    console.error("[JSToprecon] Admin Authentication initialization failed.", error);
    if (isLoginPage) {
      setLoginStatus("Admin access could not be verified. Please try again.");
    } else if (isProtectedPage) {
      showProtectedError("Admin access could not be verified. Please reload or return to Admin login.");
    }
    return { authorized: false, status: "initialization-error" };
  });

  if (isProtectedPage) {
    namespace.adminAuthReady.then(async (result) => {
      if (!result?.authorized) {
        return;
      }
      document.body.hidden = false;
      attachLogoutHandlers();
      try {
        for (const source of protectedScripts[pageName]) {
          await loadScript(source);
        }
      } catch (error) {
        console.error("[JSToprecon] Protected Admin page initialization failed.", error);
        protectedAccessGranted = false;
        showProtectedError("The Admin page could not be initialized. Please reload or return to Admin login.");
      }
    });
  }
})();
