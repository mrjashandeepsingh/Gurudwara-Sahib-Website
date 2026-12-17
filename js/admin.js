document.addEventListener("DOMContentLoaded", () => {
  const loginDialog = document.querySelector("#developer-login");
  const loginForm = document.querySelector("#login-form");
  const loginMessage = document.querySelector("#login-message");
  const adminPanel = document.querySelector("#admin-panel");
  const photoForm = document.querySelector("#photo-form");
  const eventForm = document.querySelector("#event-form");
  const photoMessage = document.querySelector("#photo-message");
  const eventMessage = document.querySelector("#event-message");
  const logoutButton = document.querySelector(".admin-logout");
  const photoList = document.querySelector("#admin-photos");
  const eventList = document.querySelector("#admin-events");

  if (!loginDialog || !loginForm || !adminPanel) return;

  function language() {
    return window.NirmalKutiya?.getLanguage() || "en";
  }

  function localized(english, punjabi) {
    return language() === "pa" ? punjabi : english;
  }

  function setMessage(element, message, state = "") {
    if (!element) return;
    element.textContent = message;
    element.dataset.state = state;
  }

  function getErrorMessage(error) {
    if (typeof error === "string" && error.trim()) return error;
    if (error && typeof error.message === "string" && error.message.trim()) return error.message;
    return localized(
      "An unexpected error occurred. Check the Vercel function logs for details.",
      "ਅਣਕਿਆਸੀ ਗਲਤੀ ਆਈ। ਵੇਰਵਿਆਂ ਲਈ Vercel ਫੰਕਸ਼ਨ ਲੌਗ ਵੇਖੋ।",
    );
  }

  function getApiErrorMessage(payload, status) {
    const detail = payload && typeof payload === "object" ? payload.error : null;
    const messages = [
      typeof detail === "string" ? detail : "",
      detail && typeof detail.message === "string" ? detail.message : "",
      detail && typeof detail.error_description === "string" ? detail.error_description : "",
      detail && typeof detail.error === "string" ? detail.error : "",
      payload && typeof payload.message === "string" ? payload.message : "",
    ];
    const message = messages.find((candidate) => candidate.trim());
    if (message) return message;
    return localized(
      `The request failed (${status}). Check the Vercel function logs for details.`,
      `ਬੇਨਤੀ ਅਸਫਲ ਹੋਈ (${status})। ਵੇਰਵਿਆਂ ਲਈ Vercel ਫੰਕਸ਼ਨ ਲੌਗ ਵੇਖੋ।`,
    );
  }

  async function apiRequest(url, options = {}) {
    const response = await fetch(url, {
      ...options,
      headers: {
        Accept: "application/json",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers,
      },
    });
    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      throw new Error(localized(
        "The developer API is unavailable. Run this project with `npm start` instead of a static file server.",
        "ਡਿਵੈਲਪਰ API ਉਪਲਬਧ ਨਹੀਂ ਹੈ। ਸਥਿਰ ਫਾਈਲ ਸਰਵਰ ਦੀ ਬਜਾਏ `npm start` ਨਾਲ ਪ੍ਰੋਜੈਕਟ ਚਲਾਓ।",
      ));
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new Error(localized(
        "The developer API returned an invalid response. Restart the project with `npm start`.",
        "ਡਿਵੈਲਪਰ API ਤੋਂ ਗਲਤ ਜਵਾਬ ਮਿਲਿਆ। ਪ੍ਰੋਜੈਕਟ ਨੂੰ `npm start` ਨਾਲ ਮੁੜ ਚਲਾਓ।",
      ));
    }
    if (!response.ok) throw new Error(getApiErrorMessage(payload, response.status));
    return payload;
  }

  function fileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      if (!file || file.size === 0) return resolve("");
      const reader = new FileReader();
      reader.addEventListener("load", () => resolve(String(reader.result)));
      reader.addEventListener("error", () => reject(new Error("Could not read the selected image.")));
      reader.readAsDataURL(file);
    });
  }

  function addAdminItem(list, item, type) {
    const row = document.createElement("li");
    row.className = "admin-item";
    const label = document.createElement("span");
    const punjabiTitle = item.title_pa || item.title_en;
    label.textContent = language() === "pa" ? punjabiTitle : item.title_en;
    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.textContent = localized("Remove", "ਹਟਾਓ");
    removeButton.setAttribute("aria-label", localized(`Remove ${item.title_en}`, `${punjabiTitle} ਹਟਾਓ`));
    removeButton.addEventListener("click", async () => {
      if (!window.confirm(localized(`Remove “${item.title_en}”?`, `“${punjabiTitle}” ਹਟਾਉਣਾ ਹੈ?`))) return;
      removeButton.disabled = true;
      try {
        await apiRequest(`/api/admin/${type}/${item.id}`, { method: "DELETE" });
        await loadAdminLists();
      } catch (error) {
        removeButton.disabled = false;
        setMessage(
          type === "photos" ? photoMessage : eventMessage,
          getErrorMessage(error),
          "error",
        );
      }
    });
    row.append(label, removeButton);
    list.append(row);
  }

  async function loadAdminLists() {
    if (!photoList || !eventList) return;
    try {
      const [{ photos }, { events }] = await Promise.all([
        apiRequest("/api/photos"),
        apiRequest("/api/events"),
      ]);
      photoList.replaceChildren();
      eventList.replaceChildren();
      photos.forEach((photo) => addAdminItem(photoList, photo, "photos"));
      events.forEach((event) => addAdminItem(eventList, event, "events"));
      if (!photos.length) {
        const empty = document.createElement("li");
        empty.textContent = localized("No uploaded photos yet.", "ਹਾਲੇ ਕੋਈ ਤਸਵੀਰ ਅੱਪਲੋਡ ਨਹੀਂ ਕੀਤੀ।");
        photoList.append(empty);
      }
      if (!events.length) {
        const empty = document.createElement("li");
        empty.textContent = localized("No current samagams.", "ਇਸ ਵੇਲੇ ਕੋਈ ਸਮਾਗਮ ਨਹੀਂ ਹੈ।");
        eventList.append(empty);
      }
    } catch (error) {
      setMessage(photoMessage, getErrorMessage(error), "error");
    }
  }

  async function unlockAdmin() {
    try {
      const result = await apiRequest("/api/auth/session");
      if (!result.authenticated) return false;
      adminPanel.hidden = false;
      if (loginDialog.open) loginDialog.close();
      await loadAdminLists();
      return true;
    } catch (error) {
      setMessage(loginMessage, getErrorMessage(error), "error");
      return false;
    }
  }

  async function startAdmin() {
    if (!["http:", "https:"].includes(location.protocol)) {
      setMessage(
        loginMessage,
        localized("Run the site with npm start to use developer tools.", "ਡਿਵੈਲਪਰ ਸਾਧਨ ਵਰਤਣ ਲਈ npm start ਰਾਹੀਂ ਸਾਈਟ ਚਲਾਓ।"),
        "error",
      );
      if (typeof loginDialog.showModal === "function") loginDialog.showModal();
      return;
    }

    const authenticated = await unlockAdmin();
    if (!authenticated && typeof loginDialog.showModal === "function") loginDialog.showModal();
  }

  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitButton = loginForm.querySelector('[type="submit"]');
    const code = new FormData(loginForm).get("code");
    if (submitButton) submitButton.disabled = true;
    setMessage(loginMessage, localized("Checking code…", "ਕੋਡ ਦੀ ਜਾਂਚ ਹੋ ਰਹੀ ਹੈ…"));
    try {
      await apiRequest("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ code }),
      });
      loginForm.reset();
      setMessage(loginMessage, "");
      adminPanel.hidden = false;
      loginDialog.close();
      await loadAdminLists();
    } catch (error) {
      setMessage(loginMessage, getErrorMessage(error), "error");
      loginForm.elements.code.focus();
    } finally {
      if (submitButton) submitButton.disabled = false;
    }
  });

  photoForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitButton = photoForm.querySelector('[type="submit"]');
    if (submitButton) submitButton.disabled = true;
    setMessage(photoMessage, localized("Uploading photo…", "ਤਸਵੀਰ ਅੱਪਲੋਡ ਹੋ ਰਹੀ ਹੈ…"));
    try {
      const fields = new FormData(photoForm);
      const image = await fileAsDataUrl(fields.get("image"));
      await apiRequest("/api/admin/photos", {
        method: "POST",
        body: JSON.stringify({
          title_en: fields.get("title_en"),
          title_pa: fields.get("title_pa"),
          alt_en: fields.get("alt_en"),
          alt_pa: fields.get("alt_pa"),
          category: fields.get("category"),
          image,
        }),
      });
      photoForm.reset();
      setMessage(photoMessage, localized("Photo added to the gallery.", "ਤਸਵੀਰ ਗੈਲਰੀ ਵਿੱਚ ਜੋੜ ਦਿੱਤੀ ਗਈ ਹੈ।"), "success");
      await loadAdminLists();
    } catch (error) {
      setMessage(photoMessage, getErrorMessage(error), "error");
    } finally {
      if (submitButton) submitButton.disabled = false;
    }
  });

  eventForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitButton = eventForm.querySelector('[type="submit"]');
    if (submitButton) submitButton.disabled = true;
    setMessage(eventMessage, localized("Publishing samagam…", "ਸਮਾਗਮ ਪ੍ਰਕਾਸ਼ਿਤ ਹੋ ਰਿਹਾ ਹੈ…"));
    try {
      const fields = new FormData(eventForm);
      const start = new Date(String(fields.get("start_at")));
      const end = new Date(String(fields.get("end_at")));
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
        throw new Error(localized("Enter valid start and end dates.", "ਸ਼ੁਰੂ ਅਤੇ ਸਮਾਪਤੀ ਦੀਆਂ ਸਹੀ ਮਿਤੀਆਂ ਭਰੋ।"));
      }
      const poster = await fileAsDataUrl(fields.get("poster"));
      await apiRequest("/api/admin/events", {
        method: "POST",
        body: JSON.stringify({
          title_en: fields.get("title_en"),
          title_pa: fields.get("title_pa"),
          description_en: fields.get("description_en"),
          description_pa: fields.get("description_pa"),
          start_at: start.toISOString(),
          end_at: end.toISOString(),
          poster,
        }),
      });
      eventForm.reset();
      setMessage(eventMessage, localized("Samagam published.", "ਸਮਾਗਮ ਪ੍ਰਕਾਸ਼ਿਤ ਕਰ ਦਿੱਤਾ ਗਿਆ ਹੈ।"), "success");
      await loadAdminLists();
    } catch (error) {
      setMessage(eventMessage, getErrorMessage(error), "error");
    } finally {
      if (submitButton) submitButton.disabled = false;
    }
  });

  logoutButton?.addEventListener("click", async () => {
    try {
      await apiRequest("/api/auth/logout", { method: "POST", body: "{}" });
      adminPanel.hidden = true;
      loginForm.reset();
      loginDialog.showModal();
      loginForm.elements.code.focus();
    } catch (error) {
      setMessage(loginMessage, getErrorMessage(error), "error");
    }
  });

  document.addEventListener("site-language-change", () => {
    if (!adminPanel.hidden) loadAdminLists();
  });

  startAdmin();
});
