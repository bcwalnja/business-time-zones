const storageKey = "time-zone-businesses";
const sheetStorageKey = "business-time-zones-sheet-url";
const locationRequestedStorageKey = "business-time-zones-location-requested";
const zones = ["Pacific", "Mountain", "Central", "Eastern"];
const timeZones = {
    Pacific: "America/Los_Angeles",
    Mountain: "America/Denver",
    Central: "America/Chicago",
    Eastern: "America/New_York"
};
const clockFormatters = Object.fromEntries(
    zones.map(zone => [zone, new Intl.DateTimeFormat("en-US", {
        timeZone: timeZones[zone],
        hour: "numeric",
        minute: "2-digit",
        hourCycle: "h12"
    })])
);
const minColumnFontSize = 6;
const maxColumnFontSize = 24;
let fitFrame = 0;

function readBusinesses() {
    try {
        const stored = JSON.parse(localStorage.getItem(storageKey) || "[]");
        return Array.isArray(stored) ? stored.filter(business =>
            business && typeof business.name === "string" && typeof business.zone === "string" && zones.includes(business.zone)
        ) : [];
    } catch {
        localStorage.removeItem(storageKey);
        return [];
    }
}

let businesses = readBusinesses();
let sheetBusinesses = [];
let sheetGlobePoints = [];
let userLocationPoint = null;
window.businessGlobePoints = [];
const form = document.querySelector("#add-business");
const formToggle = document.querySelector("#toggle-form");
const locationButton = document.querySelector("#show-location");
const sheetForm = document.querySelector("#sheet-form");
const sheetToggle = document.querySelector("#toggle-sheet");
const globeSettings = document.querySelector("#globe-settings");
const globeSettingsToggle = document.querySelector("#toggle-globe-settings");
const sheetUrlInput = document.querySelector("#sheet-url");
const sheetStatus = document.querySelector("#sheet-status");
const jumpToSheet = document.querySelector("#jump-to-sheet");
const nameInput = document.querySelector("#business-name");
const zoneInput = document.querySelector("#business-zone");
const map = document.querySelector("#map");
const cssColorContext = document.createElement("canvas").getContext("2d");

function publishGlobePoints(points) {
    window.businessGlobePoints = points;
    window.dispatchEvent(new CustomEvent("business-globe-points", { detail: points }));
}

function updateGlobePoints() {
    publishGlobePoints([
        ...sheetGlobePoints,
        ...(userLocationPoint ? [userLocationPoint] : [])
    ]);
}

async function showIpLocation() {
    try {
        const response = await fetch("https://ipapi.co/json/");
        if (!response.ok) throw new Error(`IP location service returned ${response.status}.`);
        const result = await response.json();
        const lat = Number(result.latitude);
        const lng = Number(result.longitude);
        if (
            result.error || !Number.isFinite(lat) || !Number.isFinite(lng) ||
            lat < -90 || lat > 90 || lng < -180 || lng > 180
        ) {
            throw new Error("IP location service returned invalid coordinates.");
        }

        userLocationPoint = { lat, lng, color: "#ffffff" };
        updateGlobePoints();
    } catch (error) {
        console.error("Could not determine location from IP:", error);
    } finally {
        locationButton.disabled = false;
    }
}

function requestLocation() {
    locationButton.disabled = true;

    if (!navigator.geolocation) {
        showIpLocation();
        return;
    }

    navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
            userLocationPoint = { lat: coords.latitude, lng: coords.longitude, color: "#ffffff" };
            updateGlobePoints();
            locationButton.disabled = false;
        },
        () => showIpLocation(),
        { enableHighAccuracy: false, maximumAge: 300000 }
    );
}

function updateJumpToSheet(url) {
    try {
        const parsedUrl = new URL(url.trim());
        if (!["http:", "https:"].includes(parsedUrl.protocol)) throw new Error("Invalid web URL.");

        jumpToSheet.href = parsedUrl.href;
        jumpToSheet.hidden = false;
    } catch {
        jumpToSheet.removeAttribute("href");
        jumpToSheet.hidden = true;
    }
}

function readNamedCssColor(value) {
    if (value == null || String(value).trim() === "") return undefined;

    const colorName = typeof value === "string" ? value.trim().toLowerCase() : "";
    if (
        !cssColorContext ||
        !/^[a-z]+$/.test(colorName) ||
        colorName === "currentcolor"
    ) {
        console.warn(`Ignoring invalid named CSS color in Google Sheet column E: "${value}".`);
        return undefined;
    }

    cssColorContext.fillStyle = "#010203";
    cssColorContext.fillStyle = colorName;
    const color = cssColorContext.fillStyle;
    if (color === "#010203" || color.startsWith("rgba")) {
        console.warn(`Ignoring invalid named CSS color in Google Sheet column E: "${value}".`);
        return undefined;
    }
    return color;
}

function closeFlyouts() {
    form.hidden = true;
    sheetForm.hidden = true;
    globeSettings.hidden = true;
    formToggle.textContent = "+";
    formToggle.setAttribute("aria-expanded", "false");
    formToggle.setAttribute("aria-label", "Show add business form");
    sheetToggle.textContent = "▤";
    sheetToggle.setAttribute("aria-expanded", "false");
    sheetToggle.setAttribute("aria-label", "Connect a Google Sheet");
    globeSettingsToggle.textContent = "⚙";
    globeSettingsToggle.setAttribute("aria-expanded", "false");
    globeSettingsToggle.setAttribute("aria-label", "Show globe settings");
}

function render() {
    document.querySelectorAll(".column").forEach(column => {
        column.querySelector("ul").replaceChildren();
    });

    [...businesses.map((business, index) => ({ ...business, index })), ...sheetBusinesses].forEach(business => {
        const list = document.querySelector(`ul[data-zone="${business.zone}"]`);
        if (!list) return;
        const item = document.createElement("li");
        if (business.index === undefined) {
            const name = document.createElement("span");
            name.className = "sheet-business";
            name.textContent = business.name.replace(/\s+\([^)]*$/, "").trim();
            item.append(name);
        } else {
            const removeButton = document.createElement("button");
            removeButton.type = "button";
            removeButton.className = "remove-business";
            removeButton.setAttribute("aria-label", `Remove ${business.name}`);
            removeButton.title = `Remove ${business.name}`;
            removeButton.dataset.index = business.index;
            const name = document.createElement("span");
            name.textContent = business.name;
            const icon = document.createElement("span");
            icon.className = "remove-icon";
            icon.setAttribute("aria-hidden", "true");
            icon.textContent = "×";
            removeButton.append(name, icon);
            item.append(removeButton);
        }
        list.append(item);
    });
    scheduleColumnFit();
}

function scheduleColumnFit() {
    if (fitFrame) return;
    fitFrame = requestAnimationFrame(() => {
        fitFrame = 0;
        fitColumnsToViewport();
    });
}

function fitColumnsToViewport() {
    const columns = [...document.querySelectorAll(".column")];
    const setFontSize = size => columns.forEach(column => {
        column.style.fontSize = `${size}px`;
    });
    const fits = () => columns.every(column =>
        column.scrollHeight <= column.clientHeight && column.scrollWidth <= column.clientWidth
    );

    setFontSize(maxColumnFontSize);
    if (fits()) return;

    let low = minColumnFontSize;
    let high = maxColumnFontSize;
    setFontSize(low);
    if (!fits()) return;

    while (high - low > 0.1) {
        const size = (low + high) / 2;
        setFontSize(size);
        if (fits()) {
            low = size;
        } else {
            high = size;
        }
    }

    setFontSize(low);
}

function updateClocks() {
    document.querySelectorAll(".zone-clock").forEach(clock => {
        const formatter = clockFormatters[clock.dataset.zone];
        const parts = formatter.formatToParts(new Date());
        clock.firstElementChild.textContent = `${parts.find(part => part.type === "hour").value}:${parts.find(part => part.type === "minute").value}`;
    });
    scheduleColumnFit();
}

function scheduleClockUpdate() {
    setTimeout(() => {
        updateClocks();
        scheduleClockUpdate();
    }, 60_000 - Date.now() % 60_000);
}

formToggle.addEventListener("click", () => {
    const open = form.hidden;
    closeFlyouts();
    if (open) {
        form.hidden = false;
        formToggle.textContent = "×";
        formToggle.setAttribute("aria-expanded", "true");
        formToggle.setAttribute("aria-label", "Hide add business form");
    }
    if (open) nameInput.focus();
});

locationButton.addEventListener("click", () => {
    localStorage.setItem(locationRequestedStorageKey, "true");
    requestLocation();
});

sheetToggle.addEventListener("click", () => {
    const open = sheetForm.hidden;
    closeFlyouts();
    if (open) {
        sheetForm.hidden = false;
        sheetToggle.textContent = "×";
        sheetToggle.setAttribute("aria-expanded", "true");
        sheetToggle.setAttribute("aria-label", "Hide Google Sheet form");
        sheetUrlInput.focus();
    }
});

globeSettingsToggle.addEventListener("click", () => {
    const open = globeSettings.hidden;
    closeFlyouts();
    if (open) {
        globeSettings.hidden = false;
        globeSettingsToggle.textContent = "×";
        globeSettingsToggle.setAttribute("aria-expanded", "true");
        globeSettingsToggle.setAttribute("aria-label", "Hide globe settings");
    }
});

document.addEventListener("click", event => {
    if (event.target.closest(".tools, #add-business, #sheet-form, #globe-settings")) return;
    closeFlyouts();
});

form.addEventListener("submit", event => {
    event.preventDefault();
    const name = nameInput.value.trim();
    if (!name) return;
    businesses.push({ name, zone: zoneInput.value });
    localStorage.setItem(storageKey, JSON.stringify(businesses));
    nameInput.value = "";
    render();
});

map.addEventListener("click", event => {
    const button = event.target.closest("button[data-index]");
    if (!button) return;
    businesses.splice(Number(button.dataset.index), 1);
    localStorage.setItem(storageKey, JSON.stringify(businesses));
    render();
});

async function loadSheet(url) {
    sheetBusinesses = [];
    sheetGlobePoints = [];
    updateGlobePoints();
    render();
    sheetToggle.classList.remove("connected", "error");
    sheetForm.removeAttribute("aria-busy");
    if (!url) {
        sheetStatus.textContent = "";
        return;
    }

    sheetStatus.textContent = "Loading…";
    sheetForm.setAttribute("aria-busy", "true");
    try {
        const sheetId = url.match(/\/d\/([\w-]+)/)?.[1];
        if (!sheetId) throw new Error("The link is not a Google Sheets URL.");
        const response = await fetch(`https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?headers=1`);
        if (!response.ok) throw new Error(`Google Sheets returned ${response.status}.`);
        const text = await response.text();
        const result = JSON.parse(text.slice(text.indexOf("(") + 1, text.lastIndexOf(")")));
        if (!Array.isArray(result.table?.rows)) throw new Error("The sheet response has no rows.");
        const columns = Array.isArray(result.table.cols) ? result.table.cols : [];
        const latitudeColumn = columns.findIndex(column =>
            ["latitude", "lat"].includes(String(column.label || "").trim().toLowerCase())
        );
        const longitudeColumn = columns.findIndex(column =>
            ["longitude", "long", "lng"].includes(String(column.label || "").trim().toLowerCase())
        );
        const points = latitudeColumn < 0 || longitudeColumn < 0 ? [] : result.table.rows.flatMap(row => {
            const latitudeValue = row.c?.[latitudeColumn]?.v;
            const longitudeValue = row.c?.[longitudeColumn]?.v;
            if (
                (typeof latitudeValue !== "number" && (typeof latitudeValue !== "string" || !latitudeValue.trim())) ||
                (typeof longitudeValue !== "number" && (typeof longitudeValue !== "string" || !longitudeValue.trim()))
            ) return [];

            const lat = Number(latitudeValue);
            const lng = Number(longitudeValue);
            if (
                !Number.isFinite(lat) || !Number.isFinite(lng) ||
                lat < -90 || lat > 90 || lng < -180 || lng > 180
            ) return [];

            return [{ lat, lng, color: readNamedCssColor(row.c?.[4]?.v) }];
        });
        sheetGlobePoints = points;
        updateGlobePoints();
        sheetBusinesses = result.table.rows.map(row => {
            const name = String(row.c?.[0]?.v ?? "").trim().replace(/\s+\([^)]*$/, "");
            const zone = String(row.c?.[1]?.v ?? "").trim();
            const normalizedZone = zones.find(value => value.toLowerCase() === zone.toLowerCase());
            return { name, zone: normalizedZone };
        }).filter(business => business.name && business.zone);
        sheetToggle.classList.add("connected");
        sheetStatus.textContent = `Loaded ${sheetBusinesses.length} businesses.`;
        localStorage.setItem(sheetStorageKey, url);
        sheetForm.removeAttribute("aria-busy");
        render();
    } catch (error) {
        console.error("Could not load Google Sheet:", error);
        sheetToggle.classList.add("error");
        sheetStatus.textContent = "Couldn't load the sheet. Check its link, sharing, and columns A (name) / B (zone). Optional Latitude and Longitude columns add globe points; a named CSS color in column E colors each dot.";
        sheetForm.removeAttribute("aria-busy");
    }
}

sheetForm.addEventListener("submit", event => {
    event.preventDefault();
    const url = sheetUrlInput.value.trim();
    updateJumpToSheet(url);
    loadSheet(url);
});

document.querySelector("#disconnect-sheet").addEventListener("click", () => {
    localStorage.setItem(sheetStorageKey, "");
    sheetUrlInput.value = "";
    updateJumpToSheet("");
    sheetBusinesses = [];
    sheetGlobePoints = [];
    updateGlobePoints();
    sheetToggle.classList.remove("connected", "error");
    sheetForm.removeAttribute("aria-busy");
    sheetStatus.textContent = "Google Sheet disconnected.";
    render();
});

sheetUrlInput.addEventListener("input", () => {
    updateJumpToSheet(sheetUrlInput.value.trim());
});

sheetUrlInput.value = localStorage.getItem(sheetStorageKey) ?? "";
updateJumpToSheet(sheetUrlInput.value);
new ResizeObserver(scheduleColumnFit).observe(map);
render();
updateClocks();
scheduleClockUpdate();
loadSheet(sheetUrlInput.value);
if (localStorage.getItem(locationRequestedStorageKey) === "true") requestLocation();