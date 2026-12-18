const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { test } = require("node:test");

process.env.ADMIN_CODE = process.env.ADMIN_CODE || "1313";
process.env.SUPABASE_URL = "";
process.env.SUPABASE_SERVICE_ROLE_KEY = "";
process.env.TURSO_DATABASE_URL = "file:./data/nirmal-kutiya-test.db";
process.env.TURSO_AUTH_TOKEN = "";

const { createSiteServer } = require("../server");
const uploadDirectory = path.join(__dirname, "..", "assets", "uploads");
const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/mc8AAAAASUVORK5CYII=";

test("samagam page renders uploaded events without a hard-coded poster", async () => {
  const page = await fs.readFile(path.join(__dirname, "..", "events.html"), "utf8");
  const script = await fs.readFile(path.join(__dirname, "..", "js", "main.js"), "utf8");
  const styles = await fs.readFile(path.join(__dirname, "..", "src", "input.css"), "utf8");
  assert.match(page, /id="samagam-list"/);
  assert.doesNotMatch(page, /assets\/event1\.jpeg/);
  assert.match(script, /content\.classList\.add\("has-poster"\)/);
  assert.match(styles, /@media \(min-width: 768px\)[\s\S]*?grid-template-areas:[\s\S]*?"status poster"[\s\S]*?"actions poster"/);
});

test("homepage links visitors directly to samagams, donations, and directions", async () => {
  const page = await fs.readFile(path.join(__dirname, "..", "index.html"), "utf8");
  for (const [href, heading] of [
    ["./events.html", "Gather with the sangat."],
    ["./donations.html", "Support the seva."],
    ["./contact.html#directions", "Plan a peaceful visit."],
  ]) {
    const link = page.match(new RegExp(`<a class="journey-card" href="${href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}">([\\s\\S]*?)<\\/a>`));
    assert.ok(link, `homepage should link to ${href}`);
    assert.ok(link[1].includes(heading), `homepage link to ${href} should explain its destination`);
    assert.match(link[1], /data-pa="[^"]+"/, `homepage link to ${href} should include Punjabi text`);
  }
});

test("gallery starts with photo bundles and opens a horizontal photo strip", async () => {
  const page = await fs.readFile(path.join(__dirname, "..", "gallery.html"), "utf8");
  const admin = await fs.readFile(path.join(__dirname, "..", "admin.html"), "utf8");
  const script = await fs.readFile(path.join(__dirname, "..", "js", "main.js"), "utf8");
  assert.match(page, /data-gallery-group="darbar"/);
  assert.match(page, /data-gallery-group="baba"/);
  assert.match(page, /data-gallery-group="community"/);
  assert.match(page, /data-gallery-group="samagam"/);
  assert.match(page, /gallery-grid gallery-slider/);
  assert.match(page, /class="lightbox" id="photo-dialog"/);
  assert.match(admin, /<option value="samagam" data-en="Samagam"/);
  assert.match(script, /photoDialog\.showModal\(\)/);
  assert.match(script, /galleryGrid\.scrollBy/);
});

test("about page includes Baba Ji portraits and contact links", async () => {
  const page = await fs.readFile(path.join(__dirname, "..", "about.html"), "utf8");
  assert.match(page, /assets\/pic4\.jpeg/);
  assert.doesNotMatch(page, /assets\/babaji\d+\.jpeg/);
  assert.match(page, /tel:\+91988976800/);
  assert.match(page, /tel:\+919417381671/);
});

test("language toggle stays outside the navigation menu across pages", async () => {
  const pages = ["index.html", "about.html", "gallery.html", "events.html", "donations.html", "contact.html", "admin.html"];
  for (const file of pages) {
    const html = await fs.readFile(path.join(__dirname, "..", file), "utf8");
    const nav = html.match(/<nav class="site-nav"[^>]*>([\s\S]*?)<\/nav>/);
    const controls = html.match(/<div class="header-controls">([\s\S]*?)<\/div>/);
    assert.ok(nav, `${file} should have the main navigation`);
    assert.ok(controls, `${file} should have header controls`);
    assert.match(controls[1], /class="language-switch"/, `${file} should show the language toggle outside the menu`);
    assert.doesNotMatch(nav[1], /class="language-switch"/, `${file} should not hide the language toggle in navigation`);
    assert.doesNotMatch(html, /class="nav-cta"/, `${file} should not show the directions call-to-action`);
  }
});

test("social platform links are visible on every page", async () => {
  const pages = ["index.html", "about.html", "gallery.html", "events.html", "donations.html", "contact.html", "admin.html"];
  for (const file of pages) {
    const html = await fs.readFile(path.join(__dirname, "..", file), "utf8");
    assert.match(html, /https:\/\/www\.instagram\.com\/nirmalkutia\.sandehasham\//, `${file} should link Instagram`);
    assert.match(html, /https:\/\/www\.youtube\.com\/@nirmalkutiyasandehashamferozep/, `${file} should link YouTube`);
  }
});

test("developer forms provide manual optional Punjabi text and require English titles", async () => {
  const page = await fs.readFile(path.join(__dirname, "..", "admin.html"), "utf8");
  const script = await fs.readFile(path.join(__dirname, "..", "js", "admin.js"), "utf8");
  assert.equal((page.match(/name="title_en" required/g) || []).length, 2);
  for (const field of ["title_pa", "description_en", "description_pa", "alt_en", "alt_pa"]) {
    const input = page.match(new RegExp(`<(?:input|textarea) name="${field}"[^>]*>`));
    assert.ok(input, `${field} form control should exist`);
    assert.doesNotMatch(input[0], /\brequired\b/);
  }
  assert.match(page, /Enter Punjabi text yourself/);
  assert.doesNotMatch(page, /automatically translated/i);
  assert.doesNotMatch(script, /translateToPunjabi|api\/admin\/translate/);
  assert.match(script, /title_pa: fields\.get\("title_pa"\)/);
  assert.match(script, /description_pa: fields\.get\("description_pa"\)/);
});

async function uploadNames() {
  try {
    return await fs.readdir(uploadDirectory);
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

test("admin content, authentication, and event expiration work over HTTP", async () => {
  const server = createSiteServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  let cookie = "";
  let photoId;
  let eventId;
  let expiredEventId;
  let storedImageUrl = "";
  let expiredPosterUrl = "";
  async function request(url, options = {}) {
    return fetch(new URL(url, baseUrl), {
      ...options,
      headers: {
        Origin: baseUrl,
        ...(cookie ? { Cookie: cookie } : {}),
        ...options.headers,
      },
    });
  }

  async function createEvent(title, start, end, poster = "") {
    const response = await request("/api/admin/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title_en: title,
        start_at: start,
        end_at: end,
        poster,
      }),
    });
    const body = await response.json();
    assert.equal(response.status, 201, body.error);
    return body.event;
  }

  try {
    const rewrittenHealth = await request("/api/index?__nk_route=health");
    const rewrittenHealthBody = await rewrittenHealth.json();
    assert.equal(rewrittenHealth.status, 200);
    assert.equal(rewrittenHealthBody.database, "sqlite");

    const login = await request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: process.env.ADMIN_CODE }),
    });
    assert.equal(login.status, 200);
    cookie = login.headers.get("set-cookie").split(";")[0];

    const retiredTranslationRoute = await request("/api/admin/translate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texts: ["Samagam"] }),
    });
    assert.equal(retiredTranslationRoute.status, 404);

    const initialUploads = await uploadNames();
    const invalidPhoto = await request("/api/admin/photos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ category: "community", image: png }),
    });
    assert.equal(invalidPhoto.status, 400);
    assert.deepEqual(await uploadNames(), initialUploads);

    const invalidEvent = await request("/api/admin/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title_en: "",
        title_pa: "ਖਾਲੀ",
        start_at: new Date(Date.now() + 60_000).toISOString(),
        end_at: new Date(Date.now() + 120_000).toISOString(),
        poster: png,
      }),
    });
    assert.equal(invalidEvent.status, 400);
    assert.deepEqual(await uploadNames(), initialUploads);

    const photoResponse = await request("/api/admin/photos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title_en: "Test photo",
        category: "samagam",
        image: png,
      }),
    });
    const photoBody = await photoResponse.json();
    assert.equal(photoResponse.status, 201, photoBody.error);
    assert.equal(photoBody.photo.category, "samagam");
    assert.equal(photoBody.photo.title_pa, "");
    assert.equal(photoBody.photo.alt_en, "");
    assert.equal(photoBody.photo.alt_pa, "");
    photoId = photoBody.photo.id;
    storedImageUrl = photoBody.photo.image_url;

    const start = new Date(Date.now() + 60_000).toISOString();
    const end = new Date(Date.now() + 120_000).toISOString();
    const createdEvent = await createEvent("Test samagam", start, end);
    eventId = createdEvent.id;
    assert.equal(createdEvent.title_pa, "");
    assert.equal(createdEvent.description_pa, "");

    const eventResponse = await request("/api/events");
    const eventBody = await eventResponse.json();
    assert.equal(eventResponse.status, 200);
    assert.ok(eventBody.events.some((event) => event.id === eventId));

    const activeResponse = await request("/api/events/active");
    const activeBody = await activeResponse.json();
    assert.equal(activeBody.event.id, eventId);

    const expiredEvent = await createEvent(
      "Expired test samagam",
      new Date(Date.now() - 120_000).toISOString(),
      new Date(Date.now() - 60_000).toISOString(),
      png,
    );
    expiredEventId = expiredEvent.id;
    expiredPosterUrl = expiredEvent.poster_url;
    const afterExpiry = await request("/api/events");
    const afterExpiryBody = await afterExpiry.json();
    assert.ok(!afterExpiryBody.events.some((event) => event.id === expiredEventId));
    assert.ok(expiredPosterUrl.startsWith("/assets/uploads/"));
    await assert.rejects(
      fs.access(path.join(uploadDirectory, path.basename(expiredPosterUrl))),
      { code: "ENOENT" },
    );

    const deletePhoto = await request(`/api/admin/photos/${photoId}`, { method: "DELETE" });
    assert.equal(deletePhoto.status, 200);
    photoId = undefined;
    storedImageUrl = "";
    const deleteEvent = await request(`/api/admin/events/${eventId}`, { method: "DELETE" });
    assert.equal(deleteEvent.status, 200);
    eventId = undefined;
    expiredEventId = undefined;
  } finally {
    if (cookie) {
      for (const [collection, id] of [["photos", photoId], ["events", eventId], ["events", expiredEventId]]) {
        if (id) await request(`/api/admin/${collection}/${id}`, { method: "DELETE" });
      }
      await request("/api/auth/logout", { method: "POST" });
    }
    if (storedImageUrl.startsWith("/assets/uploads/")) {
      await fs.rm(path.join(uploadDirectory, path.basename(storedImageUrl)), { force: true });
    }
    if (expiredPosterUrl.startsWith("/assets/uploads/")) {
      await fs.rm(path.join(uploadDirectory, path.basename(expiredPosterUrl)), { force: true });
    }
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});
