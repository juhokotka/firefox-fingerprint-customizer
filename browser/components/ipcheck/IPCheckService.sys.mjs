/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { IPGeoDatabase } from "moz-src:///browser/components/ipcheck/IPGeoDatabase.sys.mjs";
import { classifyIP } from "moz-src:///browser/components/ipcheck/IPClassifier.sys.mjs";
import {
  IPProbe,
  parseEndpointPref,
  DEFAULT_ENDPOINTS,
  DEFAULT_IPV4_ENDPOINTS,
  DEFAULT_IPV6_ENDPOINTS,
} from "moz-src:///browser/components/ipcheck/IPProbe.sys.mjs";
import { IPStabilityMonitor } from "moz-src:///browser/components/ipcheck/IPStabilityMonitor.sys.mjs";
import { parseIP } from "moz-src:///browser/components/ipcheck/IPMmdbReader.sys.mjs";
import {
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
} from "resource://gre/modules/Timer.sys.mjs";

const { FingerprintProfileStore } = ChromeUtils.importESModule(
  "resource://gre/modules/FingerprintProfileStore.sys.mjs"
);
const { ContextualIdentityService } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/contextualidentity/ContextualIdentityService.sys.mjs"
);

const PREF_ENABLED = "privacy.browser.ipCheck.enabled";
const PREF_INTERVAL = "privacy.browser.ipCheck.activeIntervalSec";
const PREF_IDLE = "privacy.browser.ipCheck.idleTimeoutSec";
const PREF_ENDPOINTS = "privacy.browser.ipCheck.endpointUrls";
const PREF_IPV4_ENDPOINTS = "privacy.browser.ipCheck.ipv4EndpointUrls";
const PREF_IPV6_ENDPOINTS = "privacy.browser.ipCheck.ipv6EndpointUrls";
const PREF_ENRICH_ENABLED = "privacy.browser.ipCheck.enrichmentEnabled";
const PREF_ENRICH_URL = "privacy.browser.ipCheck.enrichmentUrl";

const PROBE_PREFS = [
  "network.proxy.type",
  "network.proxy.http",
  "network.proxy.http_port",
  "network.proxy.ssl",
  "network.proxy.ssl_port",
  "network.proxy.socks",
  "network.proxy.socks_port",
  "network.proxy.autoconfig_url",
  "network.proxy.share_proxy_settings",
  "network.proxy.socks_version",
  PREF_ENDPOINTS,
  PREF_IPV4_ENDPOINTS,
  PREF_IPV6_ENDPOINTS,
  PREF_ENRICH_ENABLED,
  PREF_ENRICH_URL,
];

const AUDIT_PREFS = [
  "network.proxy.socks_remote_dns",
  "network.proxy.failover_direct",
  "network.dns.disablePrefetch",
  "network.trr.mode",
  "media.peerconnection.ice.default_address_only",
  "privacy.fingerprint.profileMode",
];

const LEAK_RECHECK_MS = 10 * 60 * 1000;
const LEAK_ECHO_TIMEOUT_MS = 4000;
const LEAK_MIN_AGE_MS = 20 * 1000;
const TICK_MS = 1000;
const SAVE_INTERVAL_MS = 15000;
const ENRICH_RETRY_MS = 60 * 60 * 1000;

let regionNames = null;

function countryName(code) {
  if (!code) {
    return null;
  }
  try {
    if (!regionNames) {
      regionNames = new Intl.DisplayNames(["en"], { type: "region" });
    }
    return regionNames.of(code) || code;
  } catch (error) {
    return code;
  }
}

function clampInt(value, min, max, fallback) {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.round(value)));
}

function worstLevel(a, b) {
  let rank = { neutral: 0, ok: 1, warn: 2, bad: 3 };
  return (rank[a] || 0) >= (rank[b] || 0) ? a : b;
}

class IPCheckServiceImpl {
  constructor() {
    this._db = new IPGeoDatabase();
    this._probe = new IPProbe();
    this._monitor = new IPStabilityMonitor();

    this._initPromise = null;
    this._initialized = false;
    this._ticker = null;
    this._lastTickAt = 0;
    this._lastSaveAt = 0;

    this._active = false;
    this._lastContentActivity = 0;
    this._lastProbeStart = 0;
    this._lastRoundAt = 0;
    this._inFlight = null;
    this._activeContainerId = 0;

    this._egress = null;
    this._lastError = null;
    this._leaks = {
      ipv6: { status: "unknown", at: null, v4: null, v6: null },
    };
    this._leakCheckInFlight = null;

    this._dbPromise = null;
    this._dbError = null;
    this._enrichRunning = new Set();
    this._enrichFailedAt = new Map();
    this._proxyPrefTimer = null;
    this._stabilityTimer = null;

    this._boundObserve = (subject, topic, data) =>
      this.#observe(subject, topic, data);
    this._boundPrefObserver = (subject, topic, data) =>
      this.#onPrefChanged(data);
  }

  init() {
    if (!this._initPromise) {
      this._initPromise = this.#init().catch(error => {
        Cu.reportError(`IPCheckService init failed: ${error}`);
        this._initialized = true;
      });
    }
    return this._initPromise;
  }

  async #init() {
    Services.prefs.addObserver(PREF_ENABLED, this._boundPrefObserver);
    Services.prefs.addObserver(PREF_INTERVAL, this._boundPrefObserver);
    Services.prefs.addObserver(PREF_IDLE, this._boundPrefObserver);
    for (let pref of PROBE_PREFS) {
      Services.prefs.addObserver(pref, this._boundPrefObserver);
    }
    for (let pref of AUDIT_PREFS) {
      Services.prefs.addObserver(pref, this._boundPrefObserver);
    }
    Services.obs.addObserver(this._boundObserve, "network:offline-status-changed");
    Services.obs.addObserver(this._boundObserve, "wake_notification");
    Services.obs.addObserver(this._boundObserve, "profile-before-change");

    try {
      await this._monitor.init();
    } catch (error) {
      Cu.reportError(`IPCheckService history init failed: ${error}`);
    }
    this._initialized = true;
    this.#scheduleStabilityRefresh();
    this.#notify();
  }

  #clearStabilityTimer() {
    if (this._stabilityTimer) {
      clearTimeout(this._stabilityTimer);
      this._stabilityTimer = null;
    }
  }

  #scheduleStabilityRefresh(now = Date.now()) {
    this.#clearStabilityTimer();
    if (!this.#enabled()) {
      return;
    }
    let expiry = this._monitor.getNextLevelChangeAt(now);
    if (expiry == null) {
      return;
    }
    let delay = Math.max(50, expiry - now + 50);
    this._stabilityTimer = setTimeout(() => {
      this._stabilityTimer = null;
      this.#scheduleStabilityRefresh();
      this.#notify();
    }, delay);
  }

  #enabled() {
    return Services.prefs.getBoolPref(PREF_ENABLED, true);
  }

  #intervalMs() {
    return (
      clampInt(
        Services.prefs.getIntPref(PREF_INTERVAL, 10),
        2,
        3600,
        10
      ) * 1000
    );
  }

  #idleMs() {
    return (
      clampInt(Services.prefs.getIntPref(PREF_IDLE, 30), 5, 86400, 30) * 1000
    );
  }

  #enrichEnabled() {
    return Services.prefs.getBoolPref(PREF_ENRICH_ENABLED, true);
  }

  #status() {
    if (!this.#enabled()) {
      return "disabled";
    }
    if (!this._initialized) {
      return "loading";
    }
    if (this._active) {
      return this._egress?.ok ? "ready" : "observing";
    }
    return "dormant";
  }

  #ensureDB() {
    if (!this._dbPromise) {
      this._dbError = null;
      this._dbPromise = this._db.load().catch(error => {
        this._dbError = String(error?.message || error);
        this._dbPromise = null;
        throw error;
      });
    }
    return this._dbPromise;
  }

  #notify() {
    try {
      Services.obs.notifyObservers(null, "ipcheck-state-changed");
    } catch (error) {}
  }

  #proxyState() {
    let type = Services.prefs.getIntPref("network.proxy.type", 5);
    let httpHost = Services.prefs.getStringPref("network.proxy.http", "");
    let httpPort = Services.prefs.getIntPref("network.proxy.http_port", 0);
    let share = Services.prefs.getBoolPref(
      "network.proxy.share_proxy_settings",
      false
    );
    let sslHost = share
      ? httpHost
      : Services.prefs.getStringPref("network.proxy.ssl", "");
    let sslPort = share
      ? httpPort
      : Services.prefs.getIntPref("network.proxy.ssl_port", 0);
    let socksHost = Services.prefs.getStringPref("network.proxy.socks", "");
    let socksPort = Services.prefs.getIntPref("network.proxy.socks_port", 0);
    let pacUrl = Services.prefs.getStringPref(
      "network.proxy.autoconfig_url",
      ""
    );
    let httpProxy = type === 1 && !!httpHost && httpPort > 0;
    let sslProxy = type === 1 && !!sslHost && sslPort > 0;
    let socksProxy = type === 1 && !!socksHost && socksPort > 0;
    return {
      type,
      httpProxy,
      sslProxy,
      socksProxy,
      explicitProxy:
        httpProxy || sslProxy || socksProxy || (type === 2 && !!pacUrl) || type === 4,
    };
  }

  async noteContentRequest(userContextId) {
    try {
      await this.init();
    } catch (error) {
      return;
    }
    if (!this.#enabled()) {
      return;
    }
    let now = Date.now();
    let wasActive = this._active;
    this._lastContentActivity = now;
    let intervalMs = this.#intervalMs();
    if (!wasActive) {
      this._active = true;
      this._lastTickAt = now;
      this.#ensureTicker();
      if (
        !this._inFlight &&
        (!this._lastProbeStart || now - this._lastProbeStart >= 2500)
      ) {
        this.#triggerProbe("wake");
      }
      this.#notify();
    } else if (!this._inFlight && now - this._lastProbeStart >= intervalMs) {
      this.#triggerProbe("activity");
    }
  }

  async notePanelOpened(userContextId) {
    await this.init();
    if (Number.isInteger(userContextId)) {
      this.setActiveContainer(userContextId);
    }
    if (!this.#enabled()) {
      return this.getSnapshot();
    }
    this.#ensureDB().catch(() => {});
    let now = Date.now();
    if (
      !this._inFlight &&
      (!this._lastProbeStart || now - this._lastProbeStart > 2500)
    ) {
      this.#triggerProbe("panel");
    }
    return this.getSnapshot();
  }

  setActiveContainer(userContextId) {
    let id = Number.isInteger(userContextId) ? userContextId : 0;
    if (id === this._activeContainerId) {
      return;
    }
    this._activeContainerId = id;
    this.#notify();
  }

  #ensureTicker() {
    if (this._ticker) {
      return;
    }
    this._lastTickAt = Date.now();
    this._ticker = setInterval(() => this.#tick(), TICK_MS);
  }

  #stopTicker() {
    if (this._ticker) {
      clearInterval(this._ticker);
      this._ticker = null;
    }
    this._lastTickAt = 0;
  }

  #tick() {
    if (!this.#enabled()) {
      this._active = false;
      this.#stopTicker();
      return;
    }
    let now = Date.now();
    let dt = this._lastTickAt ? now - this._lastTickAt : 0;
    this._lastTickAt = now;
    if (!this._active) {
      this.#stopTicker();
      return;
    }
    if (dt > 0) {
      this._monitor.addActiveTime(Math.min(dt, 2000));
    }
    if (now - this._lastContentActivity >= this.#idleMs()) {
      this._active = false;
      this.#stopTicker();
      this._monitor.save();
      this.#notify();
      return;
    }
    if (
      !this._inFlight &&
      now - this._lastProbeStart >= this.#intervalMs()
    ) {
      this.#triggerProbe("periodic");
    }
    if (now - this._lastSaveAt > SAVE_INTERVAL_MS) {
      this._lastSaveAt = now;
      this._monitor.save();
    }
  }

  #triggerProbe(reason) {
    if (!this.#enabled()) {
      return Promise.resolve();
    }
    this._lastProbeStart = Date.now();
    if (this._inFlight) {
      return this._inFlight;
    }
    this._inFlight = this.#runRound(reason)
      .catch(error => {
        Cu.reportError(`IPCheckService probe failed: ${error}`);
        this._lastError = String(error?.message || error);
        this.#notify();
      })
      .finally(() => {
        this._inFlight = null;
      });
    return this._inFlight;
  }

  async #runRound(reason) {
    if (!this.#enabled()) {
      return;
    }
    let endpoints = parseEndpointPref(
      Services.prefs.getStringPref(PREF_ENDPOINTS, ""),
      DEFAULT_ENDPOINTS
    );
    let dbPromise = this.#ensureDB().catch(() => null);
    let probePromise = this._probe.probeRound(endpoints);
    let [round] = await Promise.all([probePromise, dbPromise]);
    if (!this.#enabled()) {
      return;
    }
    let now = Date.now();
    let ip = round.ok ? round.ip : null;
    let geo = ip ? this._db.lookup(ip) : null;
    let infoBefore = ip ? this._monitor.getIPInfo(ip) : null;
    let hadCoords = !!(infoBefore && infoBefore.lat != null);

    let failedEndpoints = round.results.map(r => ({
      url: r.url,
      ok: !!r.ok,
      ip: r.ip || null,
      loc: r.loc || null,
      colo: r.colo || null,
      rttMs: r.rttMs ?? null,
      error: r.error || null,
    }));

    if (!ip) {
      this._lastError = this.#summarizeFailure(round);
      this._lastRoundAt = now;
      if (this._egress && this._egress.ok) {
        this._egress.lastAttemptAt = now;
        this._egress.endpoints = failedEndpoints;
        this.#notify();
        return;
      }
      this._egress = {
        at: now,
        reason,
        ok: false,
        ip: null,
        version: null,
        ips: [],
        consistent: false,
        cfLoc: null,
        colo: null,
        rttMs: null,
        geo: null,
        purity: classifyIP(null),
        enrichment: null,
        endpoints: failedEndpoints,
        error: this._lastError,
      };
      this.#notify();
      return;
    }

    this._monitor.record({
      at: now,
      ip,
      ips: round.ips,
      colo: round.colo,
      geo,
    });
    this.#scheduleStabilityRefresh(now);
    this._lastError = null;

    let info = this._monitor.getIPInfo(ip);
    let enrichment =
      info && info.lat != null
        ? {
            city: info.city || null,
            latitude: info.lat,
            longitude: info.lon,
            isp: info.isp || null,
            source: "ipwho.is",
          }
        : null;

    this._egress = {
      at: now,
      reason,
      ok: !!round.ok,
      ip,
      version: ip ? parseIP(ip)?.version ?? null : null,
      ips: round.ips || [],
      consistent: !!round.consistent,
      cfLoc: round.loc ? String(round.loc).toUpperCase() : null,
      colo: round.colo || null,
      rttMs: round.rttMs ?? null,
      geo,
      purity: classifyIP(geo),
      enrichment,
      endpoints: failedEndpoints,
      error: null,
    };
    this._lastRoundAt = now;
    this.#notify();

    {
      let retryAfter = this._enrichFailedAt.get(ip) || 0;
      let shouldEnrich =
        this.#enrichEnabled() &&
        !hadCoords &&
        !this._enrichRunning.has(ip) &&
        now - retryAfter > ENRICH_RETRY_MS;
      if (shouldEnrich) {
        this.#enrichAsync(ip);
      }
      let leakAge = this._leaks.ipv6.at ? now - this._leaks.ipv6.at : Infinity;
      let force =
        reason === "manual" ||
        reason === "proxy-change" ||
        reason === "panel" ||
        reason === "wake";
      let minAge =
        reason === "manual" || reason === "proxy-change"
          ? 0
          : force
            ? LEAK_MIN_AGE_MS
            : LEAK_RECHECK_MS;
      if (!this._leakCheckInFlight && leakAge >= minAge) {
        this.#runLeakCheck(round);
      }
    }
  }

  #summarizeFailure(round) {
    let parts = [];
    for (let r of round.results || []) {
      if (!r.ok && r.error) {
        try {
          parts.push(`${new URL(r.url).hostname}: ${r.error}`);
        } catch (error) {
          parts.push(r.error);
        }
      }
    }
    return parts.length ? parts.join("; ").slice(0, 240) : "All endpoints failed";
  }

  async #enrichAsync(ip) {
    this._enrichRunning.add(ip);
    try {
      let base = Services.prefs.getStringPref(PREF_ENRICH_URL, "");
      let data = await this._probe.enrich(base, ip);
      if (!data) {
        this._enrichFailedAt.set(ip, Date.now());
        return;
      }
      if (this._monitor.addEnrichment(ip, data)) {
        if (this._egress?.ip === ip) {
          this._egress.enrichment = {
            city: data.city || null,
            latitude: data.latitude,
            longitude: data.longitude,
            isp: data.isp || null,
            source: "ipwho.is",
          };
          this.#notify();
        }
        this._monitor.save();
      }
    } catch (error) {
      this._enrichFailedAt.set(ip, Date.now());
    } finally {
      this._enrichRunning.delete(ip);
    }
  }

  #runLeakCheck(round) {
    if (this._leakCheckInFlight) {
      return this._leakCheckInFlight;
    }
    this._leakCheckInFlight = (async () => {
      try {
        await this.#ensureDB().catch(() => null);
        let v4Urls = parseEndpointPref(
          Services.prefs.getStringPref(PREF_IPV4_ENDPOINTS, ""),
          DEFAULT_IPV4_ENDPOINTS
        );
        let v6Urls = parseEndpointPref(
          Services.prefs.getStringPref(PREF_IPV6_ENDPOINTS, ""),
          DEFAULT_IPV6_ENDPOINTS
        );
        let [v4, v6] = await Promise.all([
          this._probe.echoOnce(v4Urls, LEAK_ECHO_TIMEOUT_MS),
          this._probe.echoOnce(v6Urls, LEAK_ECHO_TIMEOUT_MS),
        ]);
        if (!this.#enabled()) {
          return;
        }
        let v4geo = v4 && this._db.loaded ? this._db.lookup(v4.ip) : null;
        let v6geo = v6 && this._db.loaded ? this._db.lookup(v6.ip) : null;
        let baseGeo = v4geo || this._egress?.geo || null;
        let status;
        if (!v6) {
          status = "no-v6";
        } else if (
          baseGeo &&
          v6geo &&
          ((baseGeo.country &&
            v6geo.country &&
            baseGeo.country !== v6geo.country) ||
            (baseGeo.asn && v6geo.asn && baseGeo.asn !== v6geo.asn))
        ) {
          status = "inconsistent";
        } else {
          status = "consistent";
        }
        this._leaks.ipv6 = {
          status,
          at: Date.now(),
          v4: v4 ? { ip: v4.ip, geo: v4geo } : null,
          v6: v6 ? { ip: v6.ip, geo: v6geo } : null,
          baseGeo,
          proxyConfigured: this.#proxyState().explicitProxy,
        };
        this.#notify();
      } catch (error) {
        Cu.reportError(`IPCheckService leak check failed: ${error}`);
      } finally {
        this._leakCheckInFlight = null;
      }
    })();
    return this._leakCheckInFlight;
  }

  #wake(reason, minAgeMs = 2500) {
    if (!this.#enabled()) {
      return;
    }
    let now = Date.now();
    if (this._inFlight) {
      return;
    }
    if (this._lastProbeStart && now - this._lastProbeStart < minAgeMs) {
      return;
    }
    this.#triggerProbe(reason);
  }

  #onPrefChanged(prefName) {
    if (prefName === PREF_ENABLED) {
      if (!this.#enabled()) {
        this._active = false;
        this.#stopTicker();
        this.#clearStabilityTimer();
        this._monitor.save();
      } else {
        this.#scheduleStabilityRefresh();
      }
      this.#notify();
      return;
    }
    if (prefName === PREF_INTERVAL || prefName === PREF_IDLE) {
      this.#notify();
      return;
    }
    if (PROBE_PREFS.includes(prefName)) {
      if (!this._initialized || !this.#enabled()) {
        return;
      }
      if (prefName === PREF_ENRICH_URL || prefName === PREF_ENRICH_ENABLED) {
        return;
      }
      if (this._proxyPrefTimer) {
        clearTimeout(this._proxyPrefTimer);
      }
      this._proxyPrefTimer = setTimeout(() => {
        this._proxyPrefTimer = null;
        if (!this.#enabled()) {
          return;
        }
        this._lastProbeStart = 0;
        this.#wake("proxy-change", 0);
      }, 800);
      return;
    }
    if (AUDIT_PREFS.includes(prefName)) {
      if (this._initialized) {
        this.#notify();
      }
    }
  }

  #observe(subject, topic, data) {
    if (topic === "profile-before-change") {
      this._active = false;
      this.#stopTicker();
      this.#clearStabilityTimer();
      this._monitor.save();
      return;
    }
    if (!this._initialized || !this.#enabled()) {
      return;
    }
    if (topic === "network:offline-status-changed") {
      if (data === "online" && (this._active || this._egress)) {
        this._lastProbeStart = 0;
        this.#wake("network-change", 0);
      }
      return;
    }
    if (topic === "wake_notification") {
      if (this._active || this._egress) {
        this._lastProbeStart = 0;
        this.#wake("network-change", 0);
      }
    }
  }

  #audit(ucId, profile) {
    let proxy = this.#proxyState();
    let items = [];

    let failover = Services.prefs.getBoolPref(
      "network.proxy.failover_direct",
      true
    );
    if (failover) {
      items.push({
        id: "failover",
        status: proxy.explicitProxy ? "warn" : "info",
        fixable: true,
        value: true,
      });
    } else {
      items.push({ id: "failover", status: "ok", fixable: false, value: false });
    }

    let remoteDns = Services.prefs.getBoolPref(
      "network.proxy.socks_remote_dns",
      false
    );
    if (remoteDns) {
      items.push({ id: "socksDns", status: "ok", fixable: false, value: true });
    } else if (proxy.socksProxy) {
      items.push({ id: "socksDns", status: "warn", fixable: true, value: false });
    } else {
      items.push({ id: "socksDns", status: "info", fixable: false, value: false });
    }

    let prefetchOff = Services.prefs.getBoolPref(
      "network.dns.disablePrefetch",
      false
    );
    if (prefetchOff) {
      items.push({ id: "prefetch", status: "ok", fixable: false, value: true });
    } else {
      items.push({
        id: "prefetch",
        status: proxy.explicitProxy ? "warn" : "info",
        fixable: true,
        value: false,
      });
    }

    let trrMode = Services.prefs.getIntPref("network.trr.mode", 0);
    if (trrMode === 0) {
      items.push({ id: "trr", status: "info", fixable: false, value: 0 });
    } else {
      items.push({ id: "trr", status: "ok", fixable: false, value: trrMode });
    }

    let iceOnly = Services.prefs.getBoolPref(
      "media.peerconnection.ice.default_address_only",
      false
    );
    if (profile) {
      if (profile.webrtcHideIP) {
        items.push({ id: "webrtc", status: "ok", fixable: false, value: true });
      } else {
        items.push({ id: "webrtc", status: "warn", fixable: true, value: false });
      }
    } else {
      items.push({
        id: "webrtc",
        status: iceOnly ? "ok" : "info",
        fixable: false,
        value: iceOnly,
      });
    }

    return {
      items,
      warnings: items.filter(i => i.status === "warn").length,
      criticals: items.filter(i => i.status === "bad").length,
    };
  }

  async recheck() {
    await this.init();
    if (!this.#enabled()) {
      return this.getSnapshot();
    }
    if (this._inFlight) {
      try {
        await this._inFlight;
      } catch (error) {}
    }
    // Recheck is also the "refresh" action: restart stability timing from the
    // current IP instead of keeping older switches in the recent window.
    this.#clearStabilityTimer();
    await this._monitor.reset();
    await this.#triggerProbe("manual");
    if (this._leakCheckInFlight) {
      try {
        await this._leakCheckInFlight;
      } catch (error) {}
    }
    this._monitor.save();
    return this.getSnapshot();
  }

  async applyLeakFixes(userContextId) {
    await this.init();
    let snapshot = this.getSnapshot();
    let changed = false;
    for (let item of snapshot.leaks.prefs) {
      if (!item.fixable || (item.status !== "warn" && item.status !== "bad")) {
        continue;
      }
      if (item.id === "failover") {
        if (Services.prefs.getBoolPref("network.proxy.failover_direct", true)) {
          Services.prefs.setBoolPref("network.proxy.failover_direct", false);
          changed = true;
        }
      } else if (item.id === "socksDns") {
        if (
          !Services.prefs.getBoolPref("network.proxy.socks_remote_dns", false)
        ) {
          Services.prefs.setBoolPref("network.proxy.socks_remote_dns", true);
          changed = true;
        }
      } else if (item.id === "prefetch") {
        if (
          !Services.prefs.getBoolPref("network.dns.disablePrefetch", false)
        ) {
          Services.prefs.setBoolPref("network.dns.disablePrefetch", true);
          changed = true;
        }
      } else if (item.id === "webrtc" && userContextId > 0) {
        try {
          let profile = FingerprintProfileStore.getProfile(userContextId);
          if (profile && !profile.webrtcHideIP) {
            profile.webrtcHideIP = true;
            await FingerprintProfileStore.saveProfile(userContextId, profile);
            changed = true;
          }
        } catch (error) {
          Cu.reportError(`IPCheckService WebRTC fix failed: ${error}`);
        }
      }
    }
    if (changed) {
      this.#notify();
      this._monitor.save();
    }
    return this.getSnapshot();
  }

  #evaluate(egress, location, purity, stability, ipv6, proxy, audit) {
    let mismatch = location.state === "mismatch";
    let ipv6Inconsistent = ipv6.status === "inconsistent";
    let ipv6Bad =
      ipv6Inconsistent && ipv6.level === "bad";
    let ipv6Warn =
      ipv6Inconsistent && ipv6.level === "warn";
    let flapping = stability.level === "flapping";
    let changed = stability.level === "changed";
    let prefWarn = audit.warnings > 0 || audit.criticals > 0;
    let grade = purity?.grade || "unknown";
    let level;
    let chip;
    if (mismatch) {
      level = "bad";
      chip = { state: "bad", key: "ipcheck-chip-mismatch" };
    } else if (ipv6Bad) {
      level = "bad";
      chip = { state: "bad", key: "ipcheck-chip-ipv6-leak" };
    } else if (flapping) {
      level = "bad";
      chip = { state: "bad", key: "ipcheck-chip-flapping" };
    } else if (grade === "tor") {
      level = "bad";
      chip = { state: "bad", key: "ipcheck-chip-tor" };
    } else if (grade === "vpn") {
      level = "warn";
      chip = { state: "warn", key: "ipcheck-chip-vpn" };
    } else if (grade === "datacenter") {
      level = "warn";
      chip = { state: "warn", key: "ipcheck-chip-datacenter" };
    } else if (changed) {
      level = "warn";
      chip = { state: "warn", key: "ipcheck-chip-changed" };
    } else if (prefWarn) {
      level = "warn";
      chip = { state: "warn", key: "ipcheck-chip-harden" };
    } else if (ipv6Warn) {
      level = "warn";
      chip = { state: "warn", key: "ipcheck-chip-ipv6-check" };
    } else if (
      location.state === "match" &&
      grade === "residential" &&
      stability.level === "stable"
    ) {
      level = "ok";
      chip = { state: "ok", key: "ipcheck-chip-protected" };
    } else {
      level = "neutral";
      chip = { state: "neutral", key: "ipcheck-chip-observing" };
    }
    return { overall: { level }, chip };
  }

  getSnapshot() {
    let now = Date.now();
    let enabled = this.#enabled();
    let status = this.#status();
    let ucId = this._activeContainerId;

    let profile = null;
    if (ucId > 0) {
      try {
        profile = FingerprintProfileStore.getProfile(ucId);
      } catch (error) {}
    }
    let identity = null;
    if (ucId > 0) {
      try {
        identity = ContextualIdentityService.getPublicIdentityFromId(ucId);
      } catch (error) {}
    }

    let egress = this._egress;
    let containerCountry = profile?.location?.country
      ? String(profile.location.country).toUpperCase()
      : null;
    let egressCountry = (egress?.geo?.country || egress?.cfLoc || "")
      .toUpperCase() || null;
    let cfLoc = egress?.cfLoc ? String(egress.cfLoc).toUpperCase() : null;

    let location = {
      state: "none",
      level: "neutral",
      userContextId: ucId,
      containerName: identity?.name || null,
      containerCountry,
      containerCountryName: countryName(containerCountry),
      egressCountry,
      egressCountryName:
        egress?.geo?.countryName || countryName(egressCountry),
      cfLoc,
    };
    if (ucId > 0 && profile) {
      if (containerCountry && egressCountry) {
        if (containerCountry === egressCountry) {
          location.state = "match";
          location.level = "ok";
        } else {
          location.state = "mismatch";
          location.level = "bad";
        }
      } else {
        location.state = "unknown";
      }
    }

    let purity = egress?.purity ? { ...egress.purity } : null;
    let stability = this._monitor.getSummary(now);
    let proxy = this.#proxyState();
    let ipv6 = {
      ...(this._leaks.ipv6 || { status: "unknown", at: null, v4: null, v6: null }),
    };
    ipv6.level = "neutral";
    if (ipv6.status === "no-v6" || ipv6.status === "consistent") {
      ipv6.level = "ok";
    } else if (ipv6.status === "inconsistent") {
      ipv6.level = proxy.explicitProxy ? "bad" : "warn";
    }

    let audit = this.#audit(ucId, profile);
    let prefLevel = audit.criticals ? "bad" : audit.warnings ? "warn" : "ok";
    let leaks = {
      ipv6,
      prefs: audit.items,
      warnings: audit.warnings,
      criticals: audit.criticals,
      level: worstLevel(ipv6.level, prefLevel),
    };

    let haveEgress = !!(egress && egress.ok);
    let overall = { level: "neutral" };
    let chip;
    if (status === "disabled") {
      chip = { state: "disabled", key: null };
    } else if (status === "loading") {
      chip = { state: "neutral", key: "ipcheck-chip-checking" };
    } else if (!haveEgress) {
      chip = {
        state: status === "dormant" ? "paused" : "neutral",
        key:
          status === "dormant"
            ? "ipcheck-chip-paused"
            : "ipcheck-chip-checking",
      };
    } else {
      let evaluated = this.#evaluate(
        egress,
        location,
        purity,
        stability,
        ipv6,
        proxy,
        audit
      );
      overall = evaluated.overall;
      chip =
        status === "dormant"
          ? { state: "paused", key: "ipcheck-chip-paused" }
          : evaluated.chip;
    }
    if (!enabled) {
      chip = { state: "disabled", key: null };
    }

    let egressOut = null;
    if (egress) {
      egressOut = {
        at: egress.at,
        ok: egress.ok,
        ip: egress.ip,
        version: egress.version,
        ips: egress.ips,
        consistent: egress.consistent,
        cfLoc: egress.cfLoc,
        colo: egress.colo,
        rttMs: egress.rttMs,
        geo: egress.geo,
        purity: egress.purity,
        enrichment: egress.enrichment,
        endpoints: egress.endpoints,
        error: egress.error,
        reason: egress.reason,
      };
    }

    let intervalMs = this.#intervalMs();
    return {
      enabled,
      status,
      active: this._active,
      now,
      activeContainerId: ucId,
      egress: egressOut,
      purity,
      stability,
      location,
      leaks,
      overall,
      chip,
      error: this._lastError,
      timestamps: {
        lastActivityAt: this._lastContentActivity || null,
        lastProbeAt: this._lastProbeStart || null,
        lastRoundAt: this._lastRoundAt || null,
        nextProbeAt:
          this._active && this._lastProbeStart
            ? this._lastProbeStart + intervalMs
            : null,
      },
      prefs: {
        intervalSec: intervalMs / 1000,
        idleTimeoutSec: this.#idleMs() / 1000,
        enrichmentEnabled: this.#enrichEnabled(),
      },
      db: {
        loaded: this._db.loaded,
        error: this._dbError,
        generated: this._db.metadata?.generated || null,
      },
    };
  }
}

export const IPCheckService = new IPCheckServiceImpl();
