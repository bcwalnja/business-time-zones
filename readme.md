### [Business Times Zones](https://bcwalnja.github.io/business-time-zones)

This is intended to be a widget to show businesses by US time zone on a map.

## Project layout

- `index.html` contains the page structure.
- `assets/css/` contains stylesheets.
- `assets/js/` contains application and globe scripts.
- `assets/images/` contains the map and globe textures.
- `.vscode/` contains local development server and launch configuration.

`map.svg` is the fallback background. A non-interactive globe.gl background is centered on the contiguous U.S.; its day/night shading uses `world-day.jpg` and `world-night.jpg`. The globe settings include a saved sunlight time offset slider for previewing up to 12 hours before or after the current time. The globe requires WebGL and network access to load its libraries.

Adding businesses in the browser saves them in local browser cache. 

You can also connect a Google Sheet that has link sharing set to "Anyone Can View" to display its businesses alongside locally saved ones. Columns A (name) and B (zone) are required. To show dots on the globe, add columns with `Latitude` and `Longitude` headers (or `lat` and `lng`); rows with valid decimal coordinates are plotted. A named CSS color in column E colors that row's dot; blank or invalid colors use red.

When the Google Sheet link field contains a valid web URL, a small arrow button appears in the top-right tools for opening that URL in a new tab.

The location button asks the browser for permission to use the device's approximate location and shows it as a white dot on the globe. If device location is unavailable or permission is denied, the site estimates location using [ipapi.co](https://ipapi.co/), which receives the visitor's IP address. Clicking the button saves the request so location is looked up again after a page refresh; coordinates are not saved locally. Browser geolocation requires HTTPS (or localhost).
