const globeElement = document.querySelector("#globeViz");
const longitudeInput = document.querySelector("#globe-longitude");
const latitudeInput = document.querySelector("#globe-latitude");
const altitudeInput = document.querySelector("#globe-altitude");
const timeOffsetInput = document.querySelector("#globe-time-offset");
const fadeInput = document.querySelector("#globe-fade");
const brightnessInput = document.querySelector("#globe-brightness");
const saturationInput = document.querySelector("#globe-saturation");
const logPrefix = "[Globe]";
const settingsStorageKey = "business-time-zones-globe-settings";
const markerSizeBreakpoint = 768;
const settingsInputs = {
    longitude: longitudeInput,
    latitude: latitudeInput,
    altitude: altitudeInput,
    timeOffset: timeOffsetInput,
    fade: fadeInput,
    brightness: brightnessInput,
    saturation: saturationInput
};

function restoreSettings() {
    try {
        const savedSettings = localStorage.getItem(settingsStorageKey);
        if (savedSettings === null) return;

        const settings = JSON.parse(savedSettings);
        if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
            throw new TypeError("Saved globe settings must be an object.");
        }

        Object.entries(settingsInputs).forEach(([name, input]) => {
            if (!Object.hasOwn(settings, name)) return;

            const value = settings[name];
            if (typeof value !== "number" || !Number.isFinite(value)) {
                console.warn(`Ignoring invalid saved globe setting "${name}".`);
                return;
            }

            const min = Number(input.min);
            const max = Number(input.max);
            if (value < min || value > max) {
                console.warn(`Ignoring out-of-range saved globe setting "${name}".`);
                return;
            }

            input.value = String(value);
        });
        console.info(logPrefix, "Saved globe settings restored.");
    } catch (error) {
        console.error(logPrefix, "Could not restore globe settings.", error);
    }
}

function saveSettings() {
    const settings = Object.fromEntries(
        Object.entries(settingsInputs).map(([name, input]) => [name, Number(input.value)])
    );
    try {
        localStorage.setItem(settingsStorageKey, JSON.stringify(settings));
        console.info(logPrefix, "Globe settings saved.");
    } catch (error) {
        console.error(logPrefix, "Could not save globe settings.", error);
    }
}

let settingsSaveTimeout;

function scheduleSettingsSave() {
    clearTimeout(settingsSaveTimeout);
    settingsSaveTimeout = setTimeout(saveSettings, 250);
}

function syncRangeInput(input, outputSelector, value, format) {
    if (!Number.isFinite(value)) return;

    const min = Number(input.min);
    const max = Number(input.max);
    const step = Number(input.step);
    const snappedValue = Math.min(max, Math.max(min, min + Math.round((value - min) / step) * step));
    const normalizedValue = Number(snappedValue.toFixed(8));
    input.value = String(normalizedValue);
    document.querySelector(outputSelector).textContent = format(normalizedValue);
}

function syncViewControls({ lng, lat, altitude }) {
    syncRangeInput(longitudeInput, "#globe-longitude-value", lng, value => `${value}°`);
    syncRangeInput(latitudeInput, "#globe-latitude-value", lat, value => `${value}°`);
    syncRangeInput(altitudeInput, "#globe-altitude-value", altitude, value => value.toFixed(2));
}

restoreSettings();

const view = {
    lat: Number(latitudeInput.value),
    lng: Number(longitudeInput.value),
    altitude: Number(altitudeInput.value)
};

const dayNightShader = {
    vertexShader: `
        varying vec3 vNormal;
        varying vec2 vUv;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `,
    fragmentShader: `
        #define PI 3.141592653589793
        uniform sampler2D dayTexture;
        uniform sampler2D nightTexture;
        uniform vec2 sunPosition;
        uniform vec2 globeRotation;
        uniform float terminatorSoftness;
        uniform float brightness;
        uniform float saturation;
        varying vec3 vNormal;
        varying vec2 vUv;

        float toRad(in float a) {
          return a * PI / 180.0;
        }

        vec3 polarToCartesian(in vec2 c) {
          float theta = toRad(90.0 - c.x);
          float phi = toRad(90.0 - c.y);
          return vec3(
            sin(phi) * cos(theta),
            cos(phi),
            sin(phi) * sin(theta)
          );
        }

        void main() {
          float invLon = toRad(globeRotation.x);
          float invLat = -toRad(globeRotation.y);
          mat3 rotX = mat3(
            1, 0, 0,
            0, cos(invLat), -sin(invLat),
            0, sin(invLat), cos(invLat)
          );
          mat3 rotY = mat3(
            cos(invLon), 0, sin(invLon),
            0, 1, 0,
            -sin(invLon), 0, cos(invLon)
          );
          vec3 rotatedSunDirection = rotX * rotY * polarToCartesian(sunPosition);
          float intensity = dot(normalize(vNormal), normalize(rotatedSunDirection));
          vec4 dayColor = texture2D(dayTexture, vUv);
          vec4 nightColor = texture2D(nightTexture, vUv);
          float blendFactor = smoothstep(0.0, terminatorSoftness, intensity);
          vec4 surfaceColor = mix(nightColor, dayColor, blendFactor);
          float luminance = dot(surfaceColor.rgb, vec3(0.2126, 0.7152, 0.0722));
          vec3 adjustedColor = mix(vec3(luminance), surfaceColor.rgb, saturation) * brightness;
          gl_FragColor = vec4(adjustedColor, surfaceColor.a);
        }
    `
};

function sunPositionAt(date, solar) {
    const utcMidnight = new Date(date.getTime()).setUTCHours(0, 0, 0, 0);
    const century = solar.century(date);
    const longitude = (utcMidnight - date.getTime()) / 864e5 * 360 - 180;
    return [
        longitude - solar.equationOfTime(century) / 4,
        solar.declination(century)
    ];
}

function formatTimeOffset(hours) {
    const totalMinutes = Math.round(Math.abs(hours) * 60);
    const wholeHours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    const sign = hours > 0 ? "+" : hours < 0 ? "-" : "";
    return `${sign}${wholeHours}h${minutes ? ` ${minutes}m` : ""}`;
}

function markerScaleForWidth(width) {
    return width <= markerSizeBreakpoint ? 2 : 1;
}

async function initializeGlobe() {
    console.info(logPrefix, "Globe initialization started.");
    try {
        const [globeModule, three, solar] = await Promise.all([
            import("https://esm.sh/globe.gl@2.46.2?external=three"),
            import("three"),
            import("https://esm.sh/solar-calculator")
        ]);
        console.info(logPrefix, "Globe libraries loaded.");
        const Globe = globeModule.default;
        let markerScale = markerScaleForWidth(globeElement.getBoundingClientRect().width);
        const markerGeometry = new three.CircleGeometry(0.5, 16);
        markerGeometry.scale(markerScale, markerScale, markerScale);
        const markerMaterials = new Map([
            ["#ff0000", new three.MeshBasicMaterial({ color: "#ff0000" })]
        ]);
        const markerMaterialFor = color => {
            const markerColor = color || "#ff0000";
            if (!markerMaterials.has(markerColor)) {
                markerMaterials.set(markerColor, new three.MeshBasicMaterial({ color: markerColor }));
            }
            return markerMaterials.get(markerColor);
        };
        const world = new Globe(globeElement, {
            rendererConfig: {
                antialias: false,
                alpha: false,
                powerPreference: "low-power"
            }
        });
        console.info(logPrefix, "Globe renderer created.", {
            initialPoints: window.businessGlobePoints.length
        });
        world
            .backgroundColor("#080d14")
            .showGlobe(true)
            .showGraticules(false)
            .showAtmosphere(false)
            .objectsData(window.businessGlobePoints)
            .objectLat("lat")
            .objectLng("lng")
            .objectAltitude(0.001)
            .objectThreeObject(point => new three.Mesh(markerGeometry, markerMaterialFor(point.color)))
            .pointOfView(view, 0);

        window.addEventListener("business-globe-points", event => {
            world.objectsData(event.detail);
            console.info(logPrefix, "Globe points updated.", { count: event.detail.length });
        });

        let loggedInitialSize = false;
        const resizeObserver = new ResizeObserver(() => {
            const { width, height } = globeElement.getBoundingClientRect();
            world.width(width).height(height);
            const nextMarkerScale = markerScaleForWidth(width);
            if (nextMarkerScale !== markerScale) {
                markerGeometry.scale(
                    nextMarkerScale / markerScale,
                    nextMarkerScale / markerScale,
                    nextMarkerScale / markerScale
                );
                markerScale = nextMarkerScale;
            }
            if (!loggedInitialSize) {
                loggedInitialSize = true;
                console.info(logPrefix, "Globe viewport sized.", { width, height });
            }
        });
        resizeObserver.observe(globeElement);

        const [dayTexture, nightTexture] = await Promise.all([
            new three.TextureLoader().loadAsync(new URL("../images/world-day.jpg", import.meta.url).href),
            new three.TextureLoader().loadAsync(new URL("../images/world-night.jpg", import.meta.url).href)
        ]);
        console.info(logPrefix, "Day and night textures loaded.");
        const material = new three.ShaderMaterial({
            uniforms: {
                dayTexture: { value: dayTexture },
                nightTexture: { value: nightTexture },
                sunPosition: { value: new three.Vector2() },
                globeRotation: { value: new three.Vector2(view.lng, view.lat) },
                terminatorSoftness: { value: Number(fadeInput.value) },
                brightness: { value: Number(brightnessInput.value) },
                saturation: { value: Number(saturationInput.value) }
            },
            vertexShader: dayNightShader.vertexShader,
            fragmentShader: dayNightShader.fragmentShader
        });

        world
            .globeMaterial(material)
            .onZoom(viewState => {
                material.uniforms.globeRotation.value.set(viewState.lng, viewState.lat);
                syncViewControls(viewState);
                scheduleSettingsSave();
            });

        const updateSunPosition = () => {
            const simulatedTime = new Date(Date.now() + Number(timeOffsetInput.value) * 60 * 60 * 1000);
            material.uniforms.sunPosition.value.set(...sunPositionAt(simulatedTime, solar));
        };
        const updateView = () => {
            const nextView = {
                lat: Number(latitudeInput.value),
                lng: Number(longitudeInput.value),
                altitude: Number(altitudeInput.value)
            };
            world.pointOfView(nextView, 0);
            material.uniforms.globeRotation.value.set(nextView.lng, nextView.lat);
        };
        const bindRange = (input, outputId, format, onChange) => {
            const output = document.querySelector(outputId);
            const update = () => {
                const value = Number(input.value);
                output.textContent = format(value);
                onChange(value);
            };
            input.addEventListener("input", update);
            input.addEventListener("change", () => {
                saveSettings();
                console.info(logPrefix, "Globe setting changed.", {
                    setting: input.id,
                    value: Number(input.value)
                });
            });
            output.textContent = format(Number(input.value));
            input.disabled = false;
        };

        bindRange(longitudeInput, "#globe-longitude-value", value => `${value}°`, updateView);
        bindRange(latitudeInput, "#globe-latitude-value", value => `${value}°`, updateView);
        bindRange(altitudeInput, "#globe-altitude-value", value => value.toFixed(2), updateView);
        bindRange(timeOffsetInput, "#globe-time-offset-value", formatTimeOffset, updateSunPosition);
        bindRange(fadeInput, "#globe-fade-value", value => value.toFixed(2), value => {
            material.uniforms.terminatorSoftness.value = value;
        });
        bindRange(brightnessInput, "#globe-brightness-value", value => value.toFixed(2), value => {
            material.uniforms.brightness.value = value;
        });
        bindRange(saturationInput, "#globe-saturation-value", value => value.toFixed(2), value => {
            material.uniforms.saturation.value = value;
        });

        updateSunPosition();
        setInterval(updateSunPosition, 60_000);
        console.info(logPrefix, "Globe ready; settings controls enabled.");
    } catch (error) {
        console.error(logPrefix, "Could not initialize the day/night globe background.", error);
    }
}

initializeGlobe();
