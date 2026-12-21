# AirQualityDashboard
Air quality sensor dashboard

## Overview

A small web dashboard for air quality monitors that are linked to an Amazon
Alexa account (for example, an Alexa-connected air quality monitor). It runs
as a Google Apps Script web app. The backend reads the account's smart home
devices from Alexa's web API, keeps the ones that look like air quality
sensors, and the page shows their latest readings as cards, refreshing every
30 seconds.

Readings shown on each card, when the device reports them: PM2.5, PM10, VOC,
CO, CO2, temperature, humidity and AQI. PM2.5 and AQI are color-coded by level.
More than one Amazon account can be added; each is stored under a label.

The Alexa web API used here is unofficial and undocumented, so it can change
without notice.

## What's in the repo

| Path | What it is |
| --- | --- |
| `gas/Code.gs` | Apps Script backend. Serves the page (`doGet`), fetches and filters devices for each account, and holds the admin and debugging helpers listed below. |
| `gas/Index.html` | The dashboard page: device cards, a first-run screen, an Accounts panel to add or remove accounts, and a "Debug API Response" button. |
| `gas/appsscript.json` | Apps Script manifest (V8 runtime, web app settings, OAuth scopes for external requests). |
| `python/auth_helper.py` | Helper that walks you through copying your Amazon cookie string from the browser's DevTools, then saves it to `alexa_cookies.txt` and `alexa_cookies.json` and prints the `setupAccount(...)` call to paste into Apps Script. |
| `python/requirements.txt` | Empty apart from a comment: the helper uses only the Python standard library. |

## Setup

### 1. Get your Amazon cookie string

Needs Python 3, no extra packages.

```
cd python
python3 auth_helper.py      # on Windows: py auth_helper.py
```

It asks which Amazon store the device is registered to (US, UK, Canada,
Australia or Germany) and a label for the account, opens the Alexa site in
your browser, and prints step-by-step DevTools instructions for copying the
`cookie:` request header.

Note that the backend always calls `https://alexa.amazon.com`, whichever store
you pick in the helper.

### 2. Create the Apps Script project

1. Create a new project at script.google.com.
2. Copy `gas/Code.gs` into the project's `Code.gs`.
3. Add an HTML file named `Index` and copy `gas/Index.html` into it.
4. In Project Settings, turn on "Show appsscript.json manifest file in editor", then copy `gas/appsscript.json` into it.

### 3. Add an account

Either run this once in the Apps Script editor:

```
setupAccount("My Home", "<paste the cookie string here>")
```

or deploy first (step 4) and use the Accounts panel on the page.

### 4. Deploy

Deploy, New deployment, type Web app. Open the web app URL to see the dashboard.

## Debugging helpers

Run these from the Apps Script editor:

- `debugRaw("My Home")` logs the raw device JSON for one account.
- `diagnoseFetch()` logs the HTTP status, content type and start of the response body.
- `getDebugInfo()` (also behind the page's "Debug API Response" button) tries several Alexa endpoints and reports the status and a short preview of each.
- `removeAccount("My Home")` deletes a stored account.

If a card shows "Auth expired", the cookie has expired: run `auth_helper.py` again and save the account again under the same label.

## Security notes

- The cookie string gives access to your Amazon account. Treat it like a password. It is stored in the script's Script Properties, and the helper writes it to `alexa_cookies.txt` and `alexa_cookies.json`; those files are listed in `.gitignore` so they are not committed.
- The manifest deploys the web app to run as the deploying user with access set to anyone, including anonymous users. Anyone who has the URL can view the readings, and can also call the page's server functions, including adding or removing accounts and the debug probe. To keep it private, change `"access"` in `appsscript.json` (or in the deployment settings) to only yourself before deploying.

## Status

Early and experimental. The device filter matches on names, capabilities and
appliance types, and the debugging helpers are there because the exact Alexa
endpoint and response shape that carry sensor readings may vary.

## Feedback

Still early. If you have Alexa-linked air sensors and got further than I did, or you spot something wrong, please open an [issue](https://github.com/Sensei82013/AirQualityDashboard/issues) or say hi on [LinkedIn](https://www.linkedin.com/in/tobi-spitz-58b64a1b7/).
