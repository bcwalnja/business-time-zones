### [Business Times Zones](https://bcwalnja.github.io/business-time-zones)

This is intended to be a widget to show businesses by US time zone on a map.

`map.svg` is the fallback background. A non-interactive globe.gl background is centered on the contiguous U.S.; its day/night shading uses `world-day.jpg` and `world-night.jpg`. The globe settings include a saved sunlight time offset slider for previewing up to 12 hours before or after the current time. The globe requires WebGL and network access to load its libraries.

Adding businesses in the browser saves them in local browser cache. 

You can also connect a Google Sheet that has link sharing set to "Anyone Can View" to display its businesses alongside locally saved ones. Columns A (name) and B (zone) are required. To show red dots on the globe, add columns with `Latitude` and `Longitude` headers (or `lat` and `lng`); rows with valid decimal coordinates are plotted.
