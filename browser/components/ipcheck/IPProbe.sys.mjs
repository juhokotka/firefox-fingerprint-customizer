/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { parseIP } from "moz-src:///browser/components/ipcheck/IPMmdbReader.sys.mjs";
import {
  setTimeout,
  clearTimeout,
} from "resource://gre/modules/Timer.sys.mjs";

export const DEFAULT_ENDPOINTS = [
  "https://www.cloudflare.com/cdn-cgi/trace",
  "https://api.ipify.org/",
];
export const DEFAULT_IPV4_ENDPOINTS = [
  "https://api.ipify.org/",
  "https://v4.ident.me/",
];
export const DEFAULT_IPV6_ENDPOINTS = [
  "https://api6.ipify.org/",
  "https://ipv6.icanhazip.com/",
];
export const DEFAULT_ENRICHMENT_URL = "https://ipwho.is/";

const PROBE_TIMEOUT_MS = 10000;
const ENRICH_TIMEOUT_MS = 6000;

export function parseEndpointPref(prefValue, fallback) {
  if (!prefValue || typeof prefValue !== "string") {
    return [...fallback];
  }
  let list = prefValue
    .split(/[\s,]+/)
    .map(s => s.trim())
    .filter(s => /^https:\/\//i.test(s));
  return list.length ? list : [...fallback];
}

function parseEcho(text) {
  let trimmed = text.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.includes("=")) {
    let fields = {};
    for (let line of trimmed.split(/\r?\n/)) {
      let idx = line.indexOf("=");
      if (idx > 0) {
        fields[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
      }
    }
    if (fields.ip && parseIP(fields.ip)) {
      return {
        ip: fields.ip,
        loc: fields.loc || null,
        colo: fields.colo || null,
      };
    }
  }
  if (parseIP(trimmed)) {
    return { ip: trimmed, loc: null, colo: null };
  }
  if (trimmed.startsWith("{")) {
    try {
      let json = JSON.parse(trimmed);
      if (json && typeof json.ip === "string" && parseIP(json.ip)) {
        return {
          ip: json.ip,
          loc: json.country_code || json.country || null,
          colo: null,
        };
      }
    } catch (error) {}
  }
  return null;
}

async function fetchText(url, timeoutMs) {
  let controller = new AbortController();
  let timer = setTimeout(() => controller.abort(), timeoutMs);
  let started = Date.now();
  try {
    let response = await fetch(url, {
      method: "GET",
      cache: "no-store",
      credentials: "omit",
      redirect: "follow",
      referrerPolicy: "no-referrer",
      headers: { Accept: "text/plain, application/json;q=0.9, */*;q=0.1" },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    let text = await response.text();
    return { text, rttMs: Date.now() - started };
  } finally {
    clearTimeout(timer);
  }
}

function shortError(error) {
  if (!error) {
    return "unknown error";
  }
  if (error.name === "AbortError") {
    return "timeout";
  }
  return String(error.message || error).slice(0, 120);
}

async function probeEndpoint(url, timeoutMs) {
  try {
    let { text, rttMs } = await fetchText(url, timeoutMs);
    let parsed = parseEcho(text);
    if (!parsed) {
      return { url, ok: false, error: "unrecognized response", rttMs };
    }
    return {
      url,
      ok: true,
      ip: parsed.ip,
      loc: parsed.loc || null,
      colo: parsed.colo || null,
      rttMs,
    };
  } catch (error) {
    return { url, ok: false, error: shortError(error) };
  }
}

export class IPProbe {
  async probeRound(endpointUrls, timeoutMs = PROBE_TIMEOUT_MS) {
    let urls = (endpointUrls && endpointUrls.length
      ? endpointUrls
      : DEFAULT_ENDPOINTS
    ).slice(0, 6);
    let startedAt = Date.now();
    let settled = await Promise.allSettled(
      urls.map(url => probeEndpoint(url, timeoutMs))
    );
    let results = settled.map((item, i) =>
      item.status === "fulfilled"
        ? item.value
        : { url: urls[i], ok: false, error: shortError(item.reason) }
    );
    let successes = results.filter(r => r.ok);
    let counts = new Map();
    for (let r of successes) {
      let key = r.ip.toLowerCase();
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    let primary = null;
    let bestCount = 0;
    for (let r of successes) {
      let count = counts.get(r.ip.toLowerCase());
      if (count > bestCount) {
        bestCount = count;
        primary = r;
      }
    }
    let ips = [...new Set(successes.map(r => r.ip))];
    let cf = successes.find(r => r.loc || r.colo) || null;
    return {
      startedAt,
      finishedAt: Date.now(),
      results,
      ok: successes.length > 0,
      ip: primary ? primary.ip : null,
      loc: cf?.loc || null,
      colo: cf?.colo || null,
      rttMs: primary?.rttMs ?? null,
      ips,
      consistent: successes.length > 0 && ips.length === 1,
    };
  }

  async echoOnce(endpointUrls, timeoutMs = PROBE_TIMEOUT_MS) {
    let urls = (endpointUrls || []).slice(0, 4);
    for (let url of urls) {
      let result = await probeEndpoint(url, timeoutMs);
      if (result.ok) {
        return result;
      }
    }
    return null;
  }

  async enrich(enrichmentUrl, ip, timeoutMs = ENRICH_TIMEOUT_MS) {
    let base = enrichmentUrl || DEFAULT_ENRICHMENT_URL;
    if (!base || !ip) {
      return null;
    }
    let url =
      base.replace(/\/?$/, "/") +
      encodeURIComponent(ip) +
      "?fields=success,city,region,latitude,longitude,country_code,connection";
    try {
      let { text } = await fetchText(url, timeoutMs);
      let json = JSON.parse(text);
      if (!json || json.success === false) {
        return null;
      }
      let lat = Number(json.latitude);
      let lon = Number(json.longitude);
      return {
        city: typeof json.city === "string" ? json.city : null,
        region: typeof json.region === "string" ? json.region : null,
        country: json.country_code || null,
        latitude: Number.isFinite(lat) ? lat : null,
        longitude: Number.isFinite(lon) ? lon : null,
        isp: json.connection?.isp || null,
        source: "ipwho.is",
      };
    } catch (error) {
      return null;
    }
  }
}
