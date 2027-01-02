/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const HISTORY_VERSION = 1;
const HISTORY_MAX_TRANSITIONS = 200;
const HISTORY_MAX_IPS = 100;
const RECENT_WINDOW_MS = 10 * 60 * 1000;
const MIN_SUFFICIENT_SAMPLES = 3;
const MIN_SUFFICIENT_SPAN_MS = 20 * 1000;

function emptyState() {
  return {
    version: HISTORY_VERSION,
    totals: { probes: 0, activeMs: 0, firstSeen: null, lastSeen: null },
    ips: {},
    transitions: [],
    stats: {
      switches: 0,
      flaps: 0,
      multiIpRounds: 0,
      asnChanges: 0,
      countryChanges: 0,
      coloChanges: 0,
      maxJumpKm: 0,
    },
    current: {
      ip: null,
      since: null,
      asn: null,
      asnOrg: null,
      country: null,
      colo: null,
      lat: null,
      lon: null,
      city: null,
    },
  };
}

function haversineKm(lat1, lon1, lat2, lon2) {
  let toRad = d => (d * Math.PI) / 180;
  let dLat = toRad(lat2 - lat1);
  let dLon = toRad(lon2 - lon1);
  let a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export class IPStabilityMonitor {
  constructor() {
    this._dir = PathUtils.join(
      Services.dirsvc.get("ProfD", Ci.nsIFile).path,
      "ipcheck"
    );
    this._path = PathUtils.join(this._dir, "history.json");
    this._state = emptyState();
    this._loaded = false;
    this._loadPromise = null;
    this._saveDirty = false;
    this._saving = null;
  }

  init() {
    if (!this._loadPromise) {
      this._loadPromise = this.#load().catch(error => {
        Cu.reportError(`IPStabilityMonitor load failed: ${error}`);
        this._state = emptyState();
      });
    }
    return this._loadPromise;
  }

  async #load() {
    try {
      let exists = await IOUtils.exists(this._path);
      if (exists) {
        let parsed = JSON.parse(await IOUtils.readUTF8(this._path));
        if (parsed && typeof parsed === "object" && parsed.totals) {
          let base = emptyState();
          this._state = {
            version: HISTORY_VERSION,
            totals: Object.assign(base.totals, parsed.totals),
            ips: parsed.ips && typeof parsed.ips === "object" ? parsed.ips : {},
            transitions: Array.isArray(parsed.transitions)
              ? parsed.transitions
              : [],
            stats: Object.assign(base.stats, parsed.stats || {}),
            current: Object.assign(base.current, parsed.current || {}),
          };
        }
      }
    } finally {
      this._loaded = true;
    }
  }

  get loaded() {
    return this._loaded;
  }

  get state() {
    return this._state;
  }

  addActiveTime(ms) {
    if (ms > 0) {
      this._state.totals.activeMs += ms;
      this._saveDirty = true;
    }
  }

  getIPInfo(ip) {
    return ip ? this._state.ips[ip] || null : null;
  }

  addEnrichment(ip, enrichment, now = Date.now()) {
    if (!ip || !enrichment) {
      return false;
    }
    let state = this._state;
    let info = state.ips[ip];
    if (!info) {
      return false;
    }
    info.city = enrichment.city ?? info.city ?? null;
    info.lat = enrichment.latitude ?? info.lat ?? null;
    info.lon = enrichment.longitude ?? info.lon ?? null;
    info.isp = enrichment.isp ?? info.isp ?? null;

    let cur = state.current;
    if (cur.ip && cur.ip.toLowerCase() === ip.toLowerCase()) {
      if (cur.lat == null && info.lat != null) {
        cur.lat = info.lat;
        cur.lon = info.lon;
        cur.city = info.city;
      }
      let transitions = state.transitions;
      for (let i = transitions.length - 1; i >= 0; i--) {
        let t = transitions[i];
        if (t.t < now - 30 * 60 * 1000) {
          break;
        }
        if (
          (t.reason === "switch" || t.reason === "flap") &&
          t.to &&
          t.to.toLowerCase() === ip.toLowerCase()
        ) {
          if (t.jumpKm == null) {
            let prev = state.ips[t.from];
            if (prev && prev.lat != null && info.lat != null && info.lon != null) {
              t.jumpKm = haversineKm(prev.lat, prev.lon, info.lat, info.lon);
              if (t.jumpKm > (state.stats.maxJumpKm || 0)) {
                state.stats.maxJumpKm = t.jumpKm;
              }
            }
          }
          break;
        }
      }
    }
    this._saveDirty = true;
    return true;
  }

  record(obs) {
    let state = this._state;
    let now = obs.at || Date.now();
    let total = state.totals;
    total.probes++;
    total.lastSeen = now;
    if (!total.firstSeen) {
      total.firstSeen = now;
    }

    let ip = obs.ip;
    if (!ip) {
      this._saveDirty = true;
      return;
    }

    let geo = obs.geo || {};
    let info = state.ips[ip];
    if (!info) {
      info = { first: now, last: now, count: 0 };
      state.ips[ip] = info;
      this.#trimIPs();
    }
    info.last = now;
    info.count++;
    info.country = geo.country || info.country || null;
    info.asn = geo.asn || info.asn || null;
    info.org = geo.asnOrg || info.org || null;
    info.colo = obs.colo || info.colo || null;
    if (obs.enrichment) {
      info.city = obs.enrichment.city || info.city || null;
      info.lat = obs.enrichment.latitude ?? info.lat ?? null;
      info.lon = obs.enrichment.longitude ?? info.lon ?? null;
      info.isp = obs.enrichment.isp || info.isp || null;
    }

    let cur = state.current;
    let extraIps = (obs.ips || []).filter(
      other => other.toLowerCase() !== ip.toLowerCase()
    );

    let reason = null;
    let from = null;
    let to = null;
    let jumpKm = null;

    if (!cur.ip) {
      cur.ip = ip;
      cur.since = now;
      cur.lat = info.lat ?? null;
      cur.lon = info.lon ?? null;
      cur.city = info.city || null;
    } else if (cur.ip.toLowerCase() !== ip.toLowerCase()) {
      let prevPrev = this.#previousIP();
      let flap = prevPrev && prevPrev.toLowerCase() === ip.toLowerCase();
      reason = flap ? "flap" : "switch";
      from = cur.ip;
      to = ip;
      if (flap) {
        state.stats.flaps = (state.stats.flaps || 0) + 1;
      }
      state.stats.switches = (state.stats.switches || 0) + 1;
      let prevLat = cur.lat;
      let prevLon = cur.lon;
      let newLat = info.lat;
      let newLon = info.lon;
      if (
        prevLat != null &&
        prevLon != null &&
        newLat != null &&
        newLon != null
      ) {
        jumpKm = haversineKm(prevLat, prevLon, newLat, newLon);
        if (jumpKm > (state.stats.maxJumpKm || 0)) {
          state.stats.maxJumpKm = jumpKm;
        }
      }
      cur.ip = ip;
      cur.since = now;
      cur.lat = newLat ?? cur.lat ?? null;
      cur.lon = newLon ?? cur.lon ?? null;
    } else if (cur.lat == null && info.lat != null) {
      cur.lat = info.lat;
      cur.lon = info.lon ?? null;
    }

    if (extraIps.length) {
      state.stats.multiIpRounds = (state.stats.multiIpRounds || 0) + 1;
      this.#addTransition({
        t: now,
        reason: "multi",
        from: ip,
        to: extraIps.join(", "),
      });
    }

    if (reason) {
      this.#addTransition({ t: now, reason, from, to, jumpKm });
    }

    if (cur.asn && geo.asn && cur.asn !== geo.asn) {
      state.stats.asnChanges = (state.stats.asnChanges || 0) + 1;
      this.#addTransition({
        t: now,
        reason: "asn",
        from: `AS${cur.asn}`,
        to: `AS${geo.asn}`,
      });
    }
    if (cur.country && geo.country && cur.country !== geo.country) {
      state.stats.countryChanges = (state.stats.countryChanges || 0) + 1;
      this.#addTransition({
        t: now,
        reason: "country",
        from: cur.country,
        to: geo.country,
      });
    }
    if (cur.colo && obs.colo && cur.colo !== obs.colo) {
      state.stats.coloChanges = (state.stats.coloChanges || 0) + 1;
      this.#addTransition({
        t: now,
        reason: "colo",
        from: cur.colo,
        to: obs.colo,
      });
    }

    cur.asn = geo.asn || cur.asn || null;
    cur.asnOrg = geo.asnOrg || cur.asnOrg || null;
    cur.country = geo.country || cur.country || null;
    cur.colo = obs.colo || cur.colo || null;
    cur.city = info.city || cur.city || null;
    cur.since = cur.since || now;

    this._saveDirty = true;
  }

  #previousIP() {
    let transitions = this._state.transitions;
    for (let i = transitions.length - 1; i >= 0; i--) {
      if (
        transitions[i].reason === "switch" ||
        transitions[i].reason === "flap"
      ) {
        return transitions[i].from;
      }
    }
    return null;
  }

  #addTransition(entry) {
    let transitions = this._state.transitions;
    transitions.push(entry);
    if (transitions.length > HISTORY_MAX_TRANSITIONS) {
      transitions.splice(0, transitions.length - HISTORY_MAX_TRANSITIONS);
    }
  }

  #trimIPs() {
    let ips = this._state.ips;
    let keys = Object.keys(ips);
    if (keys.length <= HISTORY_MAX_IPS) {
      return;
    }
    keys.sort((a, b) => (ips[a].last || 0) - (ips[b].last || 0));
    let currentIP = this._state.current.ip;
    let removed = 0;
    for (let key of keys) {
      if (keys.length - removed <= HISTORY_MAX_IPS) {
        break;
      }
      if (key === currentIP) {
        continue;
      }
      delete ips[key];
      removed++;
    }
  }

  getSummary(now = Date.now()) {
    let state = this._state;
    let total = state.totals;
    let stats = state.stats || {};
    let cur = state.current;
    let transitions = state.transitions || [];
    let recent = transitions.filter(t => t.t >= now - RECENT_WINDOW_MS);
    let recentMulti = recent.filter(t => t.reason === "multi").length;
    let recentSwitches = recent.filter(
      t => t.reason === "switch" || t.reason === "flap"
    );
    let recentFlap = recent.some(t => t.reason === "flap");
    let sampleCount = total.probes || 0;
    let span =
      total.firstSeen && total.lastSeen ? total.lastSeen - total.firstSeen : 0;
    let sufficient =
      sampleCount >= MIN_SUFFICIENT_SAMPLES && span >= MIN_SUFFICIENT_SPAN_MS;

    let level = "insufficient";
    if (sufficient) {
      if (
        recentMulti > 0 ||
        recentFlap ||
        recentSwitches.length >= 2
      ) {
        level = "flapping";
      } else if (recentSwitches.length >= 1) {
        level = "changed";
      } else {
        level = "stable";
      }
    }

    let ipList = Object.entries(state.ips || {})
      .map(([ip, info]) => ({ ip, ...info }))
      .sort((a, b) => (b.last || 0) - (a.last || 0))
      .slice(0, 8);

    let lastChangeAt = null;
    for (let i = transitions.length - 1; i >= 0; i--) {
      if (transitions[i].reason !== "colo") {
        lastChangeAt = transitions[i].t;
        break;
      }
    }

    return {
      level,
      sufficient,
      samples: sampleCount,
      activeMs: total.activeMs || 0,
      firstSeen: total.firstSeen,
      lastSeen: total.lastSeen,
      currentIP: cur.ip,
      currentSince: cur.since,
      currentAgeMs: cur.since ? Math.max(0, now - cur.since) : null,
      distinctIps: Object.keys(state.ips || {}).length,
      ips: ipList,
      switches: stats.switches || 0,
      recentSwitches: recentSwitches.length,
      flaps: stats.flaps || 0,
      multiIpRounds: stats.multiIpRounds || 0,
      recentMulti: recentMulti,
      asnChanges: stats.asnChanges || 0,
      countryChanges: stats.countryChanges || 0,
      coloChanges: stats.coloChanges || 0,
      maxJumpKm: stats.maxJumpKm || 0,
      lastChangeAt,
      windowMs: RECENT_WINDOW_MS,
    };
  }

  getNextLevelChangeAt(now = Date.now()) {
    let cutoff = now - RECENT_WINDOW_MS;
    let next = null;
    for (let transition of this._state.transitions || []) {
      if (
        transition.reason !== "switch" &&
        transition.reason !== "flap" &&
        transition.reason !== "multi"
      ) {
        continue;
      }
      if (transition.t < cutoff) {
        continue;
      }
      let expiry = transition.t + RECENT_WINDOW_MS;
      if (expiry >= now && (next == null || expiry < next)) {
        next = expiry;
      }
    }
    return next;
  }

  async save() {
    if (!this._loaded) {
      return;
    }
    if (this._saving) {
      return this._saving;
    }
    if (!this._saveDirty) {
      return;
    }
    this._saveDirty = false;
    this._saving = (async () => {
      try {
        await IOUtils.makeDirectory(this._dir, {
          createAncestors: true,
          ignoreExisting: true,
        });
        let tmpPath = this._path + ".tmp";
        await IOUtils.writeUTF8(tmpPath, JSON.stringify(this._state));
        await IOUtils.move(tmpPath, this._path);
      } catch (error) {
        this._saveDirty = true;
        Cu.reportError(`IPStabilityMonitor save failed: ${error}`);
      } finally {
        this._saving = null;
      }
    })();
    return this._saving;
  }

  async reset() {
    let activeMs = this._state.totals.activeMs;
    this._state = emptyState();
    this._state.totals.activeMs = activeMs;
    this._saveDirty = true;
    await this.save();
  }
}
