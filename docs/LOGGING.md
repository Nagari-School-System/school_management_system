# School portal logs

## Frontend: Vercel and browser

The React portal is a static Vite build. Vercel's **Deployments → Build Logs**
show install, type-check, and build output; there is no server runtime on Vercel
for this project. A browser API failure writes a compact JSON `api_error` entry
to the browser developer console. It includes the request ID, method, API path
without its query string, and HTTP status. It does not include response bodies,
tokens, passwords, or form values.

## Backend: Render

Render's **school-portal-api-prod → Logs** shows JSON `http_request` entries
written to stdout. Each entry has a UTC timestamp, service, event, request ID,
method, Django route template, status, and duration in milliseconds. Route
templates omit student IDs; unmatched paths use `<unmatched>`. Query strings,
request bodies, authentication headers, and client addresses are not included
in these application entries. Render may also show Gunicorn's separate access
and deployment logs.

To investigate a browser error, copy its `request_id` from the console and
search the Render service logs for that ID. The API returns the same ID in its
`X-Request-ID` response header. When a browser request never reaches Render,
there will be no matching backend entry.

Logs stay with Vercel, the browser, and Render. This project does not write
log files to Render's temporary filesystem or send client errors to a public
logging endpoint.
