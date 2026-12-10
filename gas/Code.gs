// ─────────────────────────────────────────────────────────────────────────────
// Air Quality Dashboard — Google Apps Script backend
//
// SETUP (run once per Amazon account in the GAS console):
//   setupAccount("My Home", "<paste cookie string from auth_helper.py>")
//
// DEPLOY:
//   Deploy → New deployment → Web app → Execute as: Me → Access: Anyone
// ─────────────────────────────────────────────────────────────────────────────

const AMAZON_API = "https://alexa.amazon.com";
const PROP_ACCOUNTS = "AQ_ACCOUNTS"; // PropertiesService key holding account index

// ── Web app entry point ───────────────────────────────────────────────────────

function doGet() {
  return HtmlService.createHtmlOutputFromFile("Index")
    .setTitle("Air Quality Dashboard")
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// ── Client-facing API (called via google.script.run) ─────────────────────────

/** Returns all readings for all configured accounts as a single array. */
function getAllReadings() {
  const accounts = _loadAccounts();
  if (accounts.length === 0) {
    return { error: "No accounts configured. Run setupAccount() first." };
  }

  const results = [];
  for (const acct of accounts) {
    try {
      const devices = _fetchDevicesForAccount(acct);
      results.push(...devices);
    } catch (e) {
      results.push({
        accountLabel: acct.label,
        error: e.message,
        deviceName: "Error fetching data",
      });
    }
  }
  return results;
}

/** Lists account labels currently configured (no secrets returned). */
function getAccountLabels() {
  return _loadAccounts().map((a) => a.label);
}

/** Probes multiple Alexa endpoints to find which one returns device data. */
function getDebugInfo() {
  const accounts = _loadAccounts();
  if (accounts.length === 0) return { error: "No accounts configured." };
  const acct = accounts[0];

  const csrfMatch = acct.cookieStr.match(/(?:^|;\s*)csrf=([^;]+)/);
  const csrf = csrfMatch ? csrfMatch[1].trim() : "";
  const headers = {
    Cookie: acct.cookieStr,
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36",
    Accept: "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
    Referer: "https://alexa.amazon.com/",
    Origin: "https://alexa.amazon.com",
  };
  if (csrf) headers["csrf"] = csrf;

  const endpoints = [
    "https://alexa.amazon.com/api/netdevices?cached=false",
    "https://alexa.amazon.com/api/devices-v2/device?cached=false",
    "https://alexa.amazon.com/api/smarthome/v1/endpoints",
    "https://alexa.amazon.com/api/smarthome/v1/deviceStates",
    "https://alexa.amazon.com/api/home-automation/v2/endpoint",
    "https://alexa.amazon.com/api/customers/me/presences",
    "https://alexa.amazon.com/api/phoenix2",
    "https://layla.amazon.com/api/phoenix?includeRelationships=true",
  ];

  const results = {};
  for (const url of endpoints) {
    try {
      const resp = UrlFetchApp.fetch(url, { method: "GET", headers, muteHttpExceptions: true, followRedirects: true });
      const body = resp.getContentText();
      results[url.replace("https://", "")] = {
        status: resp.getResponseCode(),
        bodyLength: body.length,
        preview: body.substring(0, 150),
      };
    } catch (e) {
      results[url.replace("https://", "")] = { error: e.message };
    }
  }
  return results;
}

// ── Admin helpers (run manually in the GAS console) ──────────────────────────

/**
 * Store credentials for one Amazon account.
 * @param {string} label      Human-readable name, e.g. "My Home"
 * @param {string} cookieStr  Full cookie string from auth_helper.py
 */
function setupAccount(label, cookieStr) {
  if (!label || !cookieStr) throw new Error("Both label and cookieStr are required.");
  const accounts = _loadAccounts().filter((a) => a.label !== label); // replace if exists
  accounts.push({ label, cookieStr });
  _saveAccounts(accounts);
  Logger.log(`Account "${label}" saved. Total accounts: ${accounts.length}`);
}

/** Remove an account by label. */
function removeAccount(label) {
  const accounts = _loadAccounts().filter((a) => a.label !== label);
  _saveAccounts(accounts);
  Logger.log(`Account "${label}" removed.`);
}

/**
 * Debugging helper — returns the raw Phoenix API JSON for one account.
 * Call from the GAS console: debugRaw("My Home")
 */
function debugRaw(label) {
  const acct = _loadAccounts().find((a) => a.label === label);
  if (!acct) throw new Error(`No account found with label "${label}"`);
  const resp = _phoenixFetch(acct.cookieStr);
  Logger.log(JSON.stringify(resp, null, 2));
  return resp;
}

/**
 * Run this from the GAS editor (select diagnoseFetch from the dropdown, click Run).
 * Logs the raw HTTP response so we can see what Amazon is actually returning.
 */
function diagnoseFetch() {
  const accounts = _loadAccounts();
  if (accounts.length === 0) { Logger.log("No accounts configured."); return; }

  const acct = accounts[0];
  const url  = `${AMAZON_API}/api/phoenix?includeRelationships=true`;

  const csrfMatch = acct.cookieStr.match(/(?:^|;\s*)csrf=([^;]+)/);
  const csrf = csrfMatch ? csrfMatch[1].trim() : "";

  const headers = {
    Cookie: acct.cookieStr,
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36",
    Accept: "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
    Referer: "https://alexa.amazon.com/",
    Origin: "https://alexa.amazon.com",
  };
  if (csrf) headers["csrf"] = csrf;

  const resp = UrlFetchApp.fetch(url, { method: "GET", headers, muteHttpExceptions: true, followRedirects: true });

  Logger.log("HTTP status: " + resp.getResponseCode());
  Logger.log("Content-Type: " + resp.getHeaders()["Content-Type"]);
  Logger.log("Body (first 2000 chars):\n" + resp.getContentText().substring(0, 2000));
}

// ── Amazon API layer ──────────────────────────────────────────────────────────

function _fetchDevicesForAccount(acct) {
  const phoenix = _phoenixFetch(acct.cookieStr);
  const entities = _extractEntities(phoenix);
  const airQualityEntities = entities.filter(_isAirQualityDevice);

  return airQualityEntities.map((entity) => _parseEntity(entity, acct.label));
}

function _phoenixFetch(cookieStr) {
  const url = `${AMAZON_API}/api/phoenix?includeRelationships=true`;

  // Alexa's API requires the csrf cookie value as its own request header
  const csrfMatch = cookieStr.match(/(?:^|;\s*)csrf=([^;]+)/);
  const csrf = csrfMatch ? csrfMatch[1].trim() : "";

  const headers = {
    Cookie: cookieStr,
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36",
    Accept: "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
    Referer: "https://alexa.amazon.com/",
    Origin: "https://alexa.amazon.com",
  };
  if (csrf) headers["csrf"] = csrf;

  const resp = UrlFetchApp.fetch(url, {
    method: "GET",
    headers,
    muteHttpExceptions: true,
    followRedirects: true,
  });

  const code = resp.getResponseCode();
  const body = resp.getContentText();

  if (code === 401 || code === 403) {
    Logger.log(`Auth error ${code}: ${body.substring(0, 500)}`);
    throw new Error(`Auth expired (HTTP ${code}). Re-run auth_helper.py and update the account cookie.`);
  }
  if (code < 200 || code >= 300) {
    Logger.log(`API error ${code}: ${body.substring(0, 500)}`);
    throw new Error(`Amazon API returned HTTP ${code}.`);
  }

  try {
    return JSON.parse(body);
  } catch (e) {
    const preview = body.substring(0, 300).replace(/\n/g, " ");
    throw new Error(`Response was not JSON (HTTP ${code}). Preview: ${preview}`);
  }
}

/** Flatten the Phoenix graph into a single entity array. */
function _extractEntities(phoenix) {
  const entities = [];

  // Top-level networkDetails
  const nd = phoenix.networkDetails;
  if (nd && nd.entities) {
    entities.push(..._objectValues(nd.entities));
  }

  // locationDetails → per-location entities
  const ld = phoenix.locationDetails;
  if (ld) {
    for (const loc of _objectValues(ld)) {
      if (loc.entities) entities.push(..._objectValues(loc.entities));
    }
  }

  // Some responses wrap everything under a root "networkDetail" key
  if (phoenix.networkDetail && phoenix.networkDetail.entities) {
    entities.push(..._objectValues(phoenix.networkDetail.entities));
  }

  return entities;
}

const AIR_QUALITY_KEYWORDS = [
  "air quality", "aqm", "aqms", "airquality", "particulate",
];

const AIR_QUALITY_CAPABILITIES = [
  "AirQuality", "airQuality", "Alexa.AirQuality",
  "particlesInAir", "VOC", "voc",
];

function _isAirQualityDevice(entity) {
  const name = (entity.friendlyName || "").toLowerCase();
  if (AIR_QUALITY_KEYWORDS.some((kw) => name.includes(kw))) return true;

  const caps = entity.capabilities || [];
  for (const cap of caps) {
    const iface = (cap.interfaceName || cap.name || "");
    if (AIR_QUALITY_CAPABILITIES.some((kw) => iface.includes(kw))) return true;
  }

  // Also match by applianceTypes
  const types = entity.applianceTypes || [];
  if (types.some((t) => (t || "").toLowerCase().includes("air"))) return true;

  return false;
}

function _parseEntity(entity, accountLabel) {
  const reported = _getReported(entity);

  return {
    accountLabel,
    deviceName: entity.friendlyName || entity.entityId || "Unknown Device",
    entityId: entity.entityId,
    timestamp: new Date().toISOString(),
    readings: {
      pm25:        _extract(reported, ["pm25", "particlesInAir", "pm2_5", "PM25"]),
      pm10:        _extract(reported, ["pm10", "pm1_0", "PM10"]),
      voc:         _extract(reported, ["voc", "VOC", "tvoc", "TVOC"]),
      co:          _extract(reported, ["co", "CO", "carbonMonoxide"]),
      co2:         _extract(reported, ["co2", "CO2", "eco2", "carbonDioxide"]),
      temperature: _extract(reported, ["temperature", "temp"]),
      humidity:    _extract(reported, ["humidity", "relativeHumidity"]),
      aqi:         _extract(reported, ["aqi", "AQI", "airQualityIndex", "airQuality"]),
    },
    _rawProperties: reported, // kept for debugging
  };
}

/** Pull the "reported" property bag regardless of nesting style. */
function _getReported(entity) {
  const p = entity.properties || {};
  if (p.reported) return p.reported;

  // Some Phoenix shapes put properties at top level
  if (Object.keys(p).length > 0) return p;

  // Capability-keyed shape: { "Alexa.TemperatureSensor": { "temperature": { value: ... } } }
  const flat = {};
  for (const capKey of Object.keys(p)) {
    const capProps = p[capKey];
    if (typeof capProps === "object") Object.assign(flat, capProps);
  }
  return flat;
}

/**
 * Try multiple candidate keys and return the numeric value + unit.
 * Handles both { value, unit } objects and raw numbers.
 */
function _extract(reported, keys) {
  for (const k of keys) {
    if (reported[k] === undefined) continue;
    const v = reported[k];
    if (typeof v === "number") return { value: v, unit: null };
    if (typeof v === "object" && v !== null && v.value !== undefined) {
      return { value: v.value, unit: v.unit || null };
    }
  }
  return null;
}

// ── PropertiesService helpers ─────────────────────────────────────────────────

function _loadAccounts() {
  const raw = PropertiesService.getScriptProperties().getProperty(PROP_ACCOUNTS);
  if (!raw) return [];
  try {
    return JSON.parse(raw);
  } catch (_) {
    return [];
  }
}

function _saveAccounts(accounts) {
  PropertiesService.getScriptProperties().setProperty(
    PROP_ACCOUNTS,
    JSON.stringify(accounts)
  );
}

function _objectValues(obj) {
  return obj ? Object.values(obj) : [];
}
