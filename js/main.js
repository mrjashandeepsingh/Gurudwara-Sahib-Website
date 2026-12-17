document.addEventListener("DOMContentLoaded", () => {
  const languageButtons = Array.from(document.querySelectorAll("[data-set-language]"));
  const menuToggle = document.querySelector(".menu-toggle");
  const siteNav = document.querySelector(".site-nav");
  const galleryGrid = document.querySelector("#gallery-grid");
  const galleryBundles = document.querySelector("#gallery-bundles");
  const galleryGroupView = document.querySelector("#gallery-group-view");
  const galleryGroupTitle = document.querySelector("#gallery-group-title");
  const galleryBackButton = document.querySelector("#gallery-back");
  const emptyMessage = document.querySelector(".gallery-empty");
  const photoDialog = document.querySelector("#photo-dialog");
  const photoDialogImage = document.querySelector(".lightbox-image");
  const photoDialogTitle = document.querySelector("[data-lightbox-title]");
  const photoDialogCaption = document.querySelector("[data-lightbox-caption]");
  const photoDialogClose = document.querySelector(".lightbox-close");
  const previousPhotoButton = document.querySelector(".lightbox-prev");
  const nextPhotoButton = document.querySelector(".lightbox-next");
  let visiblePhotoCards = [];
  let activePhotoIndex = 0;
  let activeGalleryGroup = "";
  let previousGalleryGroupButton = null;
  let previouslyFocusedPhoto = null;
  let eventRefreshTimer;
  let currentLanguage = "en";

  function applyLanguage(language, persist = true) {
    currentLanguage = language === "pa" ? "pa" : "en";
    document.documentElement.lang = currentLanguage === "pa" ? "pa-IN" : "en-IN";

    document.querySelectorAll("[data-en][data-pa]").forEach((element) => {
      element.textContent = element.dataset[currentLanguage];
    });

    languageButtons.forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.setLanguage === currentLanguage));
    });

    if (menuToggle) {
      menuToggle.setAttribute("aria-label", currentLanguage === "pa" ? "ਮੀਨੂ ਖੋਲ੍ਹੋ" : "Open navigation");
    }

    if (persist) {
      try {
        localStorage.setItem("nirmal-kutiya-language", currentLanguage);
      } catch {
        // Language selection still works when browser storage is unavailable.
      }
    }

    document.dispatchEvent(new CustomEvent("site-language-change", {
      detail: { language: currentLanguage },
    }));
  }

  let savedLanguage = "en";
  try {
    savedLanguage = localStorage.getItem("nirmal-kutiya-language") || "en";
  } catch {
    savedLanguage = "en";
  }
  applyLanguage(savedLanguage, false);

  languageButtons.forEach((button) => {
    button.addEventListener("click", () => applyLanguage(button.dataset.setLanguage));
  });

  function closeMenu() {
    if (!menuToggle || !siteNav) return;
    siteNav.classList.remove("is-open");
    menuToggle.setAttribute("aria-expanded", "false");
    menuToggle.setAttribute("aria-label", currentLanguage === "pa" ? "ਮੀਨੂ ਖੋਲ੍ਹੋ" : "Open navigation");
  }

  if (menuToggle && siteNav) {
    menuToggle.addEventListener("click", () => {
      const isOpen = siteNav.classList.toggle("is-open");
      menuToggle.setAttribute("aria-expanded", String(isOpen));
      menuToggle.setAttribute(
        "aria-label",
        isOpen
          ? (currentLanguage === "pa" ? "ਮੀਨੂ ਬੰਦ ਕਰੋ" : "Close navigation")
          : (currentLanguage === "pa" ? "ਮੀਨੂ ਖੋਲ੍ਹੋ" : "Open navigation"),
      );
    });

    siteNav.querySelectorAll("a").forEach((link) => link.addEventListener("click", closeMenu));
    window.addEventListener("resize", () => {
      if (window.innerWidth > 1023) closeMenu();
    });
  }

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMenu();
  });

  const year = document.querySelector("[data-current-year]");
  if (year) year.textContent = String(new Date().getFullYear());

  function cardText(card, key) {
    return card.dataset[`${key}${currentLanguage === "pa" ? "Pa" : "En"}`] || card.dataset[`${key}En`] || "";
  }

  function allGalleryCards() {
    return galleryGrid ? Array.from(galleryGrid.querySelectorAll(".gallery-card")) : [];
  }

  function updateVisiblePhotos() {
    visiblePhotoCards = allGalleryCards().filter((card) => !card.hidden);
    if (previousPhotoButton) previousPhotoButton.disabled = visiblePhotoCards.length < 2;
    if (nextPhotoButton) nextPhotoButton.disabled = visiblePhotoCards.length < 2;
    if (emptyMessage) emptyMessage.hidden = !activeGalleryGroup || visiblePhotoCards.length > 0;
  }

  function updateGalleryGroupCounts() {
    if (!galleryBundles) return;
    galleryBundles.querySelectorAll("[data-gallery-group]").forEach((button) => {
      const count = allGalleryCards().filter((card) => card.dataset.category === button.dataset.galleryGroup).length;
      const label = button.querySelector("[data-gallery-count]");
      button.hidden = count === 0;
      if (label) {
        label.textContent = currentLanguage === "pa"
          ? `${count.toLocaleString("pa-IN")} ਤਸਵੀਰਾਂ`
          : `${count} ${count === 1 ? "photo" : "photos"}`;
      }
    });
  }

  function showGalleryGroup(category, button) {
    activeGalleryGroup = category;
    previousGalleryGroupButton = button;
    allGalleryCards().forEach((card) => {
      card.hidden = card.dataset.category !== category;
    });
    if (galleryBundles) galleryBundles.hidden = true;
    if (galleryGroupView) galleryGroupView.hidden = false;
    if (galleryGroupTitle) {
      galleryGroupTitle.textContent = currentLanguage === "pa"
        ? button.dataset.titlePa
        : button.dataset.titleEn;
      galleryGroupTitle.focus();
    }
    if (galleryGrid) galleryGrid.scrollLeft = 0;
    updateVisiblePhotos();
    galleryGroupView?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  function hideGalleryGroup() {
    activeGalleryGroup = "";
    if (galleryBundles) galleryBundles.hidden = false;
    if (galleryGroupView) galleryGroupView.hidden = true;
    allGalleryCards().forEach((card) => {
      card.hidden = true;
    });
    updateVisiblePhotos();
    previousGalleryGroupButton?.focus();
  }

  function showPhoto(index) {
    const card = visiblePhotoCards[index];
    if (!card || !photoDialogImage || !photoDialogTitle || !photoDialogCaption) return;
    const image = card.querySelector("img");
    if (!image) return;

    activePhotoIndex = index;
    photoDialogImage.src = image.currentSrc || image.src;
    photoDialogImage.alt = cardText(card, "alt") || image.alt;
    photoDialogImage.hidden = false;
    photoDialogTitle.textContent = cardText(card, "title");
    photoDialogCaption.textContent = cardText(card, "caption");
  }

  function openPhoto(card) {
    if (!photoDialog || typeof photoDialog.showModal !== "function") return;
    updateVisiblePhotos();
    activePhotoIndex = visiblePhotoCards.indexOf(card);
    if (activePhotoIndex < 0) return;
    previouslyFocusedPhoto = card;
    showPhoto(activePhotoIndex);
    photoDialog.showModal();
    if (photoDialogClose) photoDialogClose.focus();
  }

  function makeGalleryCard(photo) {
    const titlePa = photo.title_pa || photo.title_en || "";
    const altEn = photo.alt_en || photo.title_en || "";
    const altPa = photo.alt_pa || altEn;
    const categoryLabels = {
      darbar: { en: "Darbar Sahib", pa: "ਦਰਬਾਰ ਸਾਹਿਬ" },
      baba: { en: "Baba Ji", pa: "ਬਾਬਾ ਜੀ" },
      community: { en: "Sangat & seva", pa: "ਸੰਗਤ ਅਤੇ ਸੇਵਾ" },
      samagam: { en: "Samagam", pa: "ਸਮਾਗਮ" },
    };
    const categoryLabel = categoryLabels[photo.category] || categoryLabels.community;
    const card = document.createElement("button");
    card.type = "button";
    card.className = "gallery-card";
    card.dataset.category = photo.category || "community";
    card.dataset.titleEn = photo.title_en;
    card.dataset.titlePa = titlePa;
    card.dataset.captionEn = photo.title_en;
    card.dataset.captionPa = titlePa;
    card.dataset.altEn = altEn;
    card.dataset.altPa = altPa;
    card.setAttribute("aria-label", currentLanguage === "pa" ? `ਤਸਵੀਰ ਵੇਖੋ: ${titlePa}` : `View photo: ${photo.title_en}`);

    const image = document.createElement("img");
    image.src = photo.image_url;
    image.alt = currentLanguage === "pa" ? altPa : altEn;
    image.loading = "lazy";

    const caption = document.createElement("span");
    caption.className = "gallery-card-caption";
    const category = document.createElement("span");
    category.dataset.en = categoryLabel.en;
    category.dataset.pa = categoryLabel.pa;
    category.textContent = currentLanguage === "pa" ? category.dataset.pa : category.dataset.en;
    const title = document.createElement("strong");
    title.dataset.en = photo.title_en;
    title.dataset.pa = titlePa;
    title.textContent = currentLanguage === "pa" ? titlePa : photo.title_en;
    caption.append(category, title);
    card.append(image, caption);
    return card;
  }

  if (galleryGrid) {
    galleryGrid.addEventListener("click", (event) => {
      const card = event.target.closest(".gallery-card");
      if (card && galleryGrid.contains(card)) openPhoto(card);
    });

    galleryBundles?.querySelectorAll("[data-gallery-group]").forEach((button) => {
      button.addEventListener("click", () => showGalleryGroup(button.dataset.galleryGroup, button));
    });
    galleryBackButton?.addEventListener("click", hideGalleryGroup);
    galleryGroupView?.querySelectorAll("[data-gallery-scroll]").forEach((button) => {
      button.addEventListener("click", () => {
        const direction = Number(button.dataset.galleryScroll);
        galleryGrid.scrollBy({ left: direction * galleryGrid.clientWidth * 0.8, behavior: "smooth" });
      });
    });

    function updateGalleryLanguage() {
      allGalleryCards().forEach((card) => {
        const image = card.querySelector("img");
        if (image) image.alt = cardText(card, "alt") || image.alt;
        const label = currentLanguage === "pa" ? card.dataset.titlePa : card.dataset.titleEn;
        if (label) card.setAttribute("aria-label", currentLanguage === "pa" ? `ਤਸਵੀਰ ਵੇਖੋ: ${label}` : `View photo: ${label}`);
        const title = card.querySelector(".gallery-card-caption strong");
        if (title && label) title.textContent = label;
        const category = card.querySelector(".gallery-card-caption > span");
        if (category?.dataset[currentLanguage]) category.textContent = category.dataset[currentLanguage];
      });
      galleryGroupView?.querySelectorAll("[data-gallery-scroll]").forEach((button) => {
        const previous = button.dataset.galleryScroll === "-1";
        button.setAttribute(
          "aria-label",
          currentLanguage === "pa"
            ? (previous ? "ਪਿਛਲੀਆਂ ਤਸਵੀਰਾਂ" : "ਅਗਲੀਆਂ ਤਸਵੀਰਾਂ")
            : (previous ? "Previous photos" : "Next photos"),
        );
      });
      updateGalleryGroupCounts();
      if (activeGalleryGroup && galleryGroupTitle && previousGalleryGroupButton) {
        galleryGroupTitle.textContent = currentLanguage === "pa"
          ? previousGalleryGroupButton.dataset.titlePa
          : previousGalleryGroupButton.dataset.titleEn;
      }
      if (photoDialog && photoDialog.open) showPhoto(activePhotoIndex);
    }

    document.addEventListener("site-language-change", updateGalleryLanguage);
    updateGalleryLanguage();
    allGalleryCards().forEach((card) => {
      card.hidden = true;
    });
    updateVisiblePhotos();

    if (photoDialog && photoDialogClose) {
      photoDialogClose.addEventListener("click", () => photoDialog.close());
      photoDialog.addEventListener("click", (event) => {
        if (event.target === photoDialog) photoDialog.close();
      });
      photoDialog.addEventListener("close", () => {
        photoDialogImage?.removeAttribute("src");
        if (photoDialogImage) photoDialogImage.hidden = true;
        if (previouslyFocusedPhoto?.isConnected) previouslyFocusedPhoto.focus();
        previouslyFocusedPhoto = null;
      });
    }

    previousPhotoButton?.addEventListener("click", () => {
      if (visiblePhotoCards.length) {
        showPhoto((activePhotoIndex - 1 + visiblePhotoCards.length) % visiblePhotoCards.length);
      }
    });
    nextPhotoButton?.addEventListener("click", () => {
      if (visiblePhotoCards.length) showPhoto((activePhotoIndex + 1) % visiblePhotoCards.length);
    });

    document.addEventListener("keydown", (event) => {
      if (!photoDialog?.open) return;
      if (event.key === "Escape") {
        event.preventDefault();
        photoDialog.close();
      } else if (event.key === "ArrowLeft" && visiblePhotoCards.length) {
        event.preventDefault();
        showPhoto((activePhotoIndex - 1 + visiblePhotoCards.length) % visiblePhotoCards.length);
      } else if (event.key === "ArrowRight" && visiblePhotoCards.length) {
        event.preventDefault();
        showPhoto((activePhotoIndex + 1) % visiblePhotoCards.length);
      }
    });

    updateVisiblePhotos();
  }

  async function getJson(url) {
    const response = await fetch(url, { headers: { Accept: "application/json" } });
    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      throw new Error("The site API is unavailable. Run this project with `npm start` instead of a static file server.");
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new Error("The site API returned an invalid response. Restart the project with `npm start`.");
    }
    if (!response.ok) throw new Error(payload.error || `Request failed (${response.status}).`);
    return payload;
  }

  async function loadGalleryPhotos() {
    if (!galleryGrid || !["http:", "https:"].includes(location.protocol)) return;
    try {
      const { photos } = await getJson("/api/photos");
      photos.forEach((photo) => galleryGrid.append(makeGalleryCard(photo)));
      if (activeGalleryGroup) showGalleryGroup(activeGalleryGroup, previousGalleryGroupButton);
      else updateGalleryGroupCounts();
    } catch (error) {
      console.error("Could not load gallery photos:", error.message);
    }
  }

  function formatEventDates(event) {
    const startDate = new Date(event.start_at);
    const endDate = new Date(event.end_at);
    if (currentLanguage === "pa") {
      const dateParts = (date) => new Intl.DateTimeFormat("en-IN", {
        day: "numeric",
        month: "numeric",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      }).formatToParts(date).reduce((parts, part) => {
        if (part.type !== "literal") parts[part.type] = part.value;
        return parts;
      }, {});
      const punjabiDigits = (value) => String(value).replace(/\d/g, (digit) => "੦੧੨੩੪੫੬੭੮੯"[Number(digit)]);
      const punjabiMonths = [
        "ਜਨਵਰੀ", "ਫ਼ਰਵਰੀ", "ਮਾਰਚ", "ਅਪ੍ਰੈਲ", "ਮਈ", "ਜੂਨ",
        "ਜੁਲਾਈ", "ਅਗਸਤ", "ਸਤੰਬਰ", "ਅਕਤੂਬਰ", "ਨਵੰਬਰ", "ਦਸੰਬਰ",
      ];
      const formatDate = (date) => {
        const parts = dateParts(date);
        const month = punjabiMonths[Number(parts.month) - 1];
        return `${punjabiDigits(parts.day)} ${month} ${punjabiDigits(parts.year)}`;
      };
      const formatTime = (date) => punjabiDigits(new Intl.DateTimeFormat("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
        timeZone: "Asia/Kolkata",
      }).format(date));
      const startParts = dateParts(startDate);
      const endParts = dateParts(endDate);
      const sameDay = startParts.year === endParts.year
        && startParts.month === endParts.month
        && startParts.day === endParts.day;
      const start = `${formatDate(startDate)}, ${formatTime(startDate)}`;
      const end = sameDay
        ? formatTime(endDate)
        : `${formatDate(endDate)}, ${formatTime(endDate)}`;
      return `${start} ਤੋਂ ${end} ਤੱਕ`;
    }

    const formatter = new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kolkata",
    });
    return `${formatter.format(startDate)} – ${formatter.format(endDate)}`;
  }

  function eventTitle(event, language = currentLanguage) {
    return language === "pa" ? (event.title_pa || event.title_en) : event.title_en;
  }

  function eventDescription(event, language = currentLanguage) {
    return language === "pa"
      ? (event.description_pa || event.description_en || "")
      : (event.description_en || event.description_pa || "");
  }

  function openPosterViewer(image, event) {
    const dialog = document.createElement("dialog");
    dialog.className = "poster-lightbox";
    dialog.setAttribute("aria-label", currentLanguage === "pa" ? "ਸਮਾਗਮ ਦਾ ਪੋਸਟਰ" : "Samagam poster");

    const closeButton = document.createElement("button");
    closeButton.className = "lightbox-close";
    closeButton.type = "button";
    closeButton.textContent = "×";
    closeButton.setAttribute("aria-label", currentLanguage === "pa" ? "ਬੰਦ ਕਰੋ" : "Close poster");
    closeButton.addEventListener("click", () => dialog.close());

    const enlargedImage = document.createElement("img");
    enlargedImage.src = image.currentSrc || image.src;
    enlargedImage.alt = image.alt;

    const caption = document.createElement("p");
    caption.textContent = eventTitle(event);
    dialog.append(closeButton, enlargedImage, caption);
    document.body.append(dialog);
    dialog.addEventListener("click", (clickEvent) => {
      if (clickEvent.target === dialog) dialog.close();
    });
    dialog.addEventListener("cancel", () => dialog.close());
    dialog.addEventListener("close", () => {
      image.closest("[data-event-poster-button]")?.focus();
      dialog.remove();
    });
    dialog.showModal();
    closeButton.focus();
  }

  function makeEventPoster(event) {
    const button = document.createElement("button");
    button.className = "event-poster-open";
    button.type = "button";
    button.dataset.eventPosterButton = "";
    button.setAttribute(
      "aria-label",
      currentLanguage === "pa"
        ? `ਸਮਾਗਮ ਦਾ ਪੋਸਟਰ ਪੂਰੀ ਸਕ੍ਰੀਨ ਵਿੱਚ ਵੇਖੋ: ${eventTitle(event)}`
        : `View samagam poster full screen: ${eventTitle(event)}`,
    );

    const image = document.createElement("img");
    image.src = event.poster_url;
    image.alt = currentLanguage === "pa"
      ? `ਸਮਾਗਮ ਦਾ ਪੋਸਟਰ: ${eventTitle(event)}`
      : `Samagam poster: ${eventTitle(event)}`;
    image.dataset.eventPoster = "";
    image.dataset.altEn = `Samagam poster: ${eventTitle(event, "en")}`;
    image.dataset.altPa = `ਸਮਾਗਮ ਦਾ ਪੋਸਟਰ: ${eventTitle(event, "pa")}`;
    image.loading = "lazy";
    button.append(image);
    button._event = event;
    button.addEventListener("click", () => openPosterViewer(image, event));
    return button;
  }

  function eventIsLive(event) {
    const now = Date.now();
    return now >= Date.parse(event.start_at) && now < Date.parse(event.end_at);
  }

  function addEventContent(container, event, includeImage = true) {
    const status = document.createElement("p");
    status.className = "eyebrow";
    status.dataset.eventStatus = "";
    status.textContent = eventIsLive(event)
      ? (currentLanguage === "pa" ? "ਹੁਣ ਜਾਰੀ ਹੈ" : "Happening now")
      : (currentLanguage === "pa" ? "ਆਉਣ ਵਾਲਾ ਸਮਾਗਮ" : "Upcoming samagam");

    const title = document.createElement("h3");
    title.dataset.eventTitle = "";
    title.dataset.titleEn = event.title_en;
    title.dataset.titlePa = eventTitle(event, "pa");
    title.textContent = eventTitle(event);

    const date = document.createElement("p");
    date.className = "event-date";
    date.dataset.eventDate = "";
    date.textContent = formatEventDates(event);

    const description = document.createElement("p");
    description.dataset.eventDescription = "";
    description.textContent = eventDescription(event);

    container.append(status, title, date, description);
    if (includeImage && event.poster_url) {
      container.append(makeEventPoster(event));
    }
  }

  function updateDynamicLanguage() {
    document.querySelectorAll("[data-event-title]").forEach((element) => {
      element.textContent = currentLanguage === "pa"
        ? (element.dataset.titlePa || element.dataset.titleEn)
        : element.dataset.titleEn;
    });
    document.querySelectorAll("[data-event-date]").forEach((element) => {
      const event = element._event;
      if (event) element.textContent = formatEventDates(event);
    });
    document.querySelectorAll("[data-event-description]").forEach((element) => {
      const event = element._event;
      if (event) element.textContent = eventDescription(event);
    });
    document.querySelectorAll("[data-event-status]").forEach((element) => {
      const event = element._event;
      if (event) {
        element.textContent = eventIsLive(event)
          ? (currentLanguage === "pa" ? "ਹੁਣ ਜਾਰੀ ਹੈ" : "Happening now")
          : (currentLanguage === "pa" ? "ਆਉਣ ਵਾਲਾ ਸਮਾਗਮ" : "Upcoming samagam");
      }
    });
    document.querySelectorAll("[data-event-poster]").forEach((element) => {
      element.alt = currentLanguage === "pa" ? element.dataset.altPa : element.dataset.altEn;
    });
    document.querySelectorAll("[data-event-poster-button]").forEach((element) => {
      const event = element._event;
      if (event) {
        element.setAttribute(
          "aria-label",
          currentLanguage === "pa"
            ? `ਸਮਾਗਮ ਦਾ ਪੋਸਟਰ ਪੂਰੀ ਸਕ੍ਰੀਨ ਵਿੱਚ ਵੇਖੋ: ${eventTitle(event)}`
            : `View samagam poster full screen: ${eventTitle(event)}`,
        );
      }
    });
  }

  function attachEventDateData(container, event) {
    container.querySelectorAll("[data-event-date], [data-event-description], [data-event-status]").forEach((element) => {
      element._event = event;
    });
  }

  function showEventNotice(event) {
    let alreadyShown = false;
    try {
      alreadyShown = sessionStorage.getItem(`nirmal-event-${event.id}`) === "shown";
    } catch {
      alreadyShown = false;
    }
    if (alreadyShown) return;

    const dialog = document.createElement("dialog");
    dialog.className = "event-notice";
    dialog.dataset.samagamId = String(event.id);
    dialog.setAttribute("aria-label", currentLanguage === "pa" ? "ਸਮਾਗਮ ਦੀ ਸੂਚਨਾ" : "Samagam announcement");
    const content = document.createElement("div");
    content.className = "event-notice-content";
    if (event.poster_url) content.classList.add("has-poster");
    const closeButton = document.createElement("button");
    closeButton.className = "event-notice-close";
    closeButton.type = "button";
    closeButton.textContent = "×";
    closeButton.setAttribute("aria-label", currentLanguage === "pa" ? "ਸੂਚਨਾ ਬੰਦ ਕਰੋ" : "Close samagam notice");
    closeButton.addEventListener("click", () => dialog.close());
    content.append(closeButton);
    addEventContent(content, event);

    const actions = document.createElement("div");
    actions.className = "event-notice-actions";
    const viewLink = document.createElement("a");
    viewLink.className = "button button-primary";
    viewLink.href = "./events.html";
    viewLink.textContent = currentLanguage === "pa" ? "ਸਾਰੇ ਸਮਾਗਮ ਵੇਖੋ" : "View samagams";
    actions.append(viewLink);
    content.append(actions);
    attachEventDateData(content, event);
    dialog.append(content);
    document.body.append(dialog);
    dialog.addEventListener("click", (clickEvent) => {
      if (clickEvent.target === dialog) dialog.close();
    });
    dialog.addEventListener("close", () => dialog.remove());
    document.addEventListener("site-language-change", () => {
      if (!dialog.isConnected) return;
      const selectedTitle = dialog.querySelector("[data-event-title]");
      if (selectedTitle) selectedTitle.textContent = eventTitle(event);
      const selectedDate = dialog.querySelector("[data-event-date]");
      if (selectedDate) selectedDate.textContent = formatEventDates(event);
      const selectedDescription = dialog.querySelector("[data-event-description]");
      if (selectedDescription) selectedDescription.textContent = eventDescription(event);
      const selectedStatus = dialog.querySelector(".eyebrow");
      if (selectedStatus) selectedStatus.textContent = eventIsLive(event)
        ? (currentLanguage === "pa" ? "ਹੁਣ ਜਾਰੀ ਹੈ" : "Happening now")
        : (currentLanguage === "pa" ? "ਆਉਣ ਵਾਲਾ ਸਮਾਗਮ" : "Upcoming samagam");
      viewLink.textContent = currentLanguage === "pa" ? "ਸਾਰੇ ਸਮਾਗਮ ਵੇਖੋ" : "View samagams";
      closeButton.setAttribute("aria-label", currentLanguage === "pa" ? "ਸੂਚਨਾ ਬੰਦ ਕਰੋ" : "Close samagam notice");
    });

    try {
      sessionStorage.setItem(`nirmal-event-${event.id}`, "shown");
    } catch {
      // The notice remains usable if session storage is disabled.
    }
    if (typeof dialog.showModal === "function") dialog.showModal();
  }

  async function loadEvents() {
    if (!["http:", "https:"].includes(location.protocol)) return;

    try {
      const [{ events }, { event }] = await Promise.all([
        getJson("/api/events"),
        getJson("/api/events/active"),
      ]);
      const eventList = document.querySelector("#samagam-list");
      const emptyState = document.querySelector("#events-empty");
      const currentIds = new Set(events.map((item) => String(item.id)));

      document.querySelectorAll("dialog[data-samagam-id]").forEach((dialog) => {
        if (!currentIds.has(dialog.dataset.samagamId) && dialog.open) dialog.close();
      });

      if (eventList) {
        eventList.replaceChildren();
        events.forEach((item) => {
          const article = document.createElement("article");
          article.className = "event-listing";
          const details = document.createElement("div");
          addEventContent(details, item, false);
          attachEventDateData(details, item);
          article.append(details);
          if (item.poster_url) {
            article.append(makeEventPoster(item));
          }
          eventList.append(article);
        });
      }

      if (emptyState) emptyState.hidden = events.length > 0;
      updateDynamicLanguage();
      scheduleEventRefresh(events);
      if (event) showEventNotice(event);
    } catch (error) {
      console.error("Could not load current samagams:", error.message);
      const emptyState = document.querySelector("#events-empty");
      if (emptyState) {
        emptyState.hidden = false;
        emptyState.textContent = currentLanguage === "pa"
          ? "ਸਮਾਗਮਾਂ ਦੀ ਜਾਣਕਾਰੀ ਲੋਡ ਨਹੀਂ ਹੋ ਸਕੀ। ਕਿਰਪਾ ਕਰਕੇ ਬਾਅਦ ਵਿੱਚ ਦੁਬਾਰਾ ਕੋਸ਼ਿਸ਼ ਕਰੋ।"
          : "Event announcements could not be loaded. Please try again later.";
      }
    }
  }

  function scheduleEventRefresh(events) {
    window.clearTimeout(eventRefreshTimer);
    const now = Date.now();
    const nextBoundary = events
      .flatMap((event) => [Date.parse(event.start_at), Date.parse(event.end_at)])
      .filter((timestamp) => timestamp > now)
      .sort((left, right) => left - right)[0];
    if (!nextBoundary) return;

    const delay = Math.min(nextBoundary - now + 25, 2_147_000_000);
    eventRefreshTimer = window.setTimeout(loadEvents, Math.max(delay, 1));
  }

  document.addEventListener("site-language-change", updateDynamicLanguage);
  window.NirmalKutiya = {
    getLanguage: () => currentLanguage,
  };
  loadGalleryPhotos();
  loadEvents();
});
