(() => {
  const form = document.querySelector("[data-contact-form]");
  if (!form) {
    return;
  }

  const i18n = window.JSToprecon && window.JSToprecon.i18n;
  const submitButton = form.querySelector("[data-contact-submit]");
  const status = form.querySelector("[data-form-status]");
  const fields = [...form.querySelectorAll("[data-contact-field]")];

  if (!i18n || typeof i18n.t !== "function" || !submitButton || !status) {
    console.error("The contact form requires the shared language system and form status elements.");
    return;
  }

  let statusKey = "";

  const clearStatus = () => {
    statusKey = "";
    status.textContent = "";
    status.hidden = true;
  };

  const validateField = (field) => {
    let errorKey = "";
    if (field.required && !field.value.trim()) {
      errorKey = "contactPage.validation.required";
    } else if (field.type === "email" && field.validity.typeMismatch) {
      errorKey = "contactPage.validation.email";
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
    field.addEventListener("input", () => {
      if (field.dataset.validationError) {
        validateField(field);
      }
      clearStatus();
    });
    field.addEventListener("change", () => {
      if (field.dataset.validationError) {
        validateField(field);
      }
      clearStatus();
    });
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    clearStatus();

    const invalidFields = fields.filter((field) => !validateField(field));
    if (invalidFields.length) {
      invalidFields[0].focus();
      return;
    }

    statusKey = "contactPage.formNotSent";
    status.textContent = i18n.t(statusKey);
    status.hidden = false;
  });

  document.addEventListener("languagechange", () => {
    fields.forEach((field) => {
      const error = document.getElementById(field.dataset.errorTarget);
      if (error && field.dataset.validationError) {
        error.textContent = i18n.t(field.dataset.validationError);
      }
    });
    if (statusKey) {
      status.textContent = i18n.t(statusKey);
    }
  });

  submitButton.disabled = false;
})();
