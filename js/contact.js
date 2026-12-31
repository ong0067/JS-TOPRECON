(() => {
  const form = document.querySelector("[data-contact-form]");
  if (!form) return;

  const i18n = window.JSToprecon?.i18n;
  const submitButton = form.querySelector("[data-contact-submit]");
  const status = form.querySelector("[data-form-status]");
  const fields = [...form.querySelectorAll("[data-contact-field]")];
  if (!i18n || typeof i18n.t !== "function" || !submitButton || !status) {
    console.error("The contact form requires the shared language system and form status elements.");
    return;
  }
  form.noValidate = true;
  let statusKey = "";
  let sending = false;

  const setStatus = (key, state = "") => {
    statusKey = key;
    status.textContent = key ? i18n.t(key) : "";
    status.hidden = !key;
    status.dataset.state = state;
  };

  const updateButton = () => {
    submitButton.disabled = sending;
    submitButton.textContent = i18n.t(sending ? "contactPage.formSending" : "contactPage.submitEnquiry");
    form.setAttribute("aria-busy", String(sending));
  };

  const validateField = (field) => {
    let errorKey = "";
    if (field.required && !field.value.trim()) {
      errorKey = "contactPage.validation.required";
    } else if (field.type === "email" && field.validity.typeMismatch) {
      errorKey = "contactPage.validation.email";
    } else if (field.maxLength >= 0 && field.value.length > field.maxLength) {
      errorKey = "contactPage.validation.length";
    }

    const error = document.getElementById(field.dataset.errorTarget);
    if (!error) {
      console.error(`Missing validation message element for "${field.name}".`);
      return false;
    }
    if (errorKey) {
      field.dataset.validationError = errorKey;
      field.setAttribute("aria-invalid", "true");
      error.textContent = i18n.t(errorKey);
      return false;
    }
    delete field.dataset.validationError;
    field.removeAttribute("aria-invalid");
    error.textContent = "";
    return true;
  };

  fields.forEach((field) => {
    field.addEventListener("blur", () => validateField(field));
    const handleEdit = () => {
      if (field.dataset.validationError) validateField(field);
      if (!sending) setStatus("");
    };
    field.addEventListener("input", handleEdit);
    field.addEventListener("change", handleEdit);
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (sending) return;
    setStatus("");
    const invalidFields = fields.filter((field) => !validateField(field));
    if (invalidFields.length) {
      invalidFields[0].focus();
      return;
    }

    // Netlify parses the form at build time and accepts URL-encoded POST data.
    const data = new URLSearchParams(new FormData(form));
    data.set("form-name", "customer-enquiry");
    const previouslyDisabled = fields.map((field) => field.disabled);
    sending = true;
    fields.forEach((field) => { field.disabled = true; });
    updateButton();
    setStatus("contactPage.formSending", "pending");
    try {
      const response = await fetch("/", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: data.toString()
      });
      if (!response.ok) throw new Error(`Form submission failed (${response.status}).`);
      form.reset();
      fields.forEach((field) => {
        delete field.dataset.validationError;
        field.removeAttribute("aria-invalid");
        const error = document.getElementById(field.dataset.errorTarget);
        if (error) error.textContent = "";
      });
      setStatus("contactPage.formSuccess", "success");
    } catch {
      // Retain the entered data so visitors can retry or switch to WhatsApp.
      setStatus("contactPage.formError", "error");
    } finally {
      sending = false;
      fields.forEach((field, index) => { field.disabled = previouslyDisabled[index]; });
      updateButton();
    }
  });

  document.addEventListener("languagechange", () => {
    fields.forEach((field) => {
      const error = document.getElementById(field.dataset.errorTarget);
      if (error && field.dataset.validationError) error.textContent = i18n.t(field.dataset.validationError);
    });
    if (statusKey) status.textContent = i18n.t(statusKey);
    updateButton();
  });
  updateButton();
})();
