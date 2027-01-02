/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { IPCheckService } from "moz-src:///browser/components/ipcheck/IPCheckService.sys.mjs";

const HTML_NS = "http://www.w3.org/1999/xhtml";
const SVG_NS = "http://www.w3.org/2000/svg";
const windowStates = new WeakMap();

function html(doc, tag) {
  return doc.createElementNS(HTML_NS, tag);
}

function svg(doc, tag, attrs) {
  let el = doc.createElementNS(SVG_NS, tag);
  for (let [name, value] of Object.entries(attrs || {})) {
    el.setAttribute(name, String(value));
  }
  return el;
}

function buildStateIcon(doc, state, className) {
  let icon = svg(doc, "svg", {
    viewBox: "0 0 16 16",
    class: className || "ipcheck-icon",
    "aria-hidden": "true",
  });
  let circle = (attrs = {}) =>
    svg(doc, "circle", {
      cx: 8,
      cy: 8,
      r: 6.25,
      fill: "none",
      stroke: "currentColor",
      "stroke-width": 1.5,
      ...attrs,
    });
  if (state === "ok") {
    icon.append(
      circle(),
      svg(doc, "path", {
        d: "M5.1 8.2l1.9 1.9 3.9-4.1",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": 1.7,
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
      })
    );
  } else if (state === "bad") {
    icon.append(
      circle(),
      svg(doc, "path", {
        d: "M8 4.5v4.1",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": 1.7,
        "stroke-linecap": "round",
      }),
      svg(doc, "circle", { cx: 8, cy: 11.2, r: 0.95, fill: "currentColor" })
    );
  } else if (state === "warn") {
    icon.append(
      svg(doc, "path", {
        d: "M8 2.4 14.1 12.6H1.9Z",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": 1.4,
        "stroke-linejoin": "round",
      }),
      svg(doc, "path", {
        d: "M8 6.1v3.1",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": 1.5,
        "stroke-linecap": "round",
      }),
      svg(doc, "circle", { cx: 8, cy: 11.1, r: 0.8, fill: "currentColor" })
    );
  } else if (state === "paused") {
    icon.append(
      circle(),
      svg(doc, "rect", {
        x: 5.9,
        y: 5.4,
        width: 1.4,
        height: 5.2,
        rx: 0.4,
        fill: "currentColor",
      }),
      svg(doc, "rect", {
        x: 8.7,
        y: 5.4,
        width: 1.4,
        height: 5.2,
        rx: 0.4,
        fill: "currentColor",
      })
    );
  } else if (state === "unknown") {
    icon.append(
      circle(),
      svg(doc, "circle", { cx: 8, cy: 8, r: 1.5, fill: "currentColor" })
    );
  } else {
    icon.append(
      circle(),
      svg(doc, "circle", { cx: 5.4, cy: 8, r: 0.85, fill: "currentColor" }),
      svg(doc, "circle", { cx: 8, cy: 8, r: 0.85, fill: "currentColor" }),
      svg(doc, "circle", { cx: 10.6, cy: 8, r: 0.85, fill: "currentColor" })
    );
  }
  return icon;
}

function l10n(doc, el, id, args) {
  doc.l10n.setAttributes(el, id, args);
  return el;
}

function formatDuration(ms) {
  if (ms == null) {
    return "0s";
  }
  let total = Math.max(0, Math.round(ms / 1000));
  if (total < 60) {
    return `${total}s`;
  }
  let minutes = Math.floor(total / 60);
  let seconds = total % 60;
  if (minutes < 60) {
    return seconds ? `${minutes}m ${seconds}s` : `${minutes}m`;
  }
  let hours = Math.floor(minutes / 60);
  let remMinutes = minutes % 60;
  return remMinutes ? `${hours}h ${remMinutes}m` : `${hours}h`;
}

function formatCountry(name, code) {
  if (name && code) {
    return `${name} (${code})`;
  }
  return code || name || "unknown";
}

function formatNetwork(geo) {
  if (!geo) {
    return "unknown";
  }
  let parts = [];
  if (geo.country) {
    parts.push(geo.country);
  }
  if (geo.asn) {
    parts.push(`AS${geo.asn}${geo.asnOrg ? " " + geo.asnOrg : ""}`);
  } else if (geo.asnOrg) {
    parts.push(geo.asnOrg);
  }
  return parts.join(", ") || "unknown";
}

function makeStateLine(doc, level, textId, args) {
  let line = html(doc, "p");
  line.className = "ipcheck-state-line";
  line.dataset.level = level;
  let dot = html(doc, "span");
  dot.className = "ipcheck-state-dot";
  let text = html(doc, "span");
  l10n(doc, text, textId, args);
  line.append(dot, text);
  return line;
}

function makeKeyValue(doc, keyId, valueText) {
  let row = html(doc, "div");
  row.className = "ipcheck-kv";
  let key = html(doc, "span");
  key.className = "ipcheck-k";
  l10n(doc, key, keyId);
  let value = html(doc, "span");
  value.className = "ipcheck-v";
  value.textContent = valueText;
  row.append(key, value);
  return row;
}

function makeNote(doc, id, args, className) {
  let note = html(doc, "p");
  note.className = className || "ipcheck-note";
  l10n(doc, note, id, args);
  return note;
}

function buildHeader(doc) {
  let header = doc.createXULElement("box");
  header.className = "panel-header";
  header.setAttribute("align", "center");
  let h1 = html(doc, "h1");
  let span = html(doc, "span");
  l10n(doc, span, "ipcheck-panel-title");
  h1.appendChild(span);
  header.appendChild(h1);
  return header;
}

function statusSubtitleId(snap) {
  if (!snap.enabled || snap.status === "disabled") {
    return "ipcheck-panel-subtitle-disabled";
  }
  if (snap.status === "loading") {
    return "ipcheck-panel-subtitle-loading";
  }
  if (snap.status === "dormant") {
    return "ipcheck-panel-subtitle-dormant";
  }
  return "ipcheck-panel-subtitle-observing";
}

function levelForPurity(grade) {
  if (grade === "tor") {
    return "bad";
  }
  if (grade === "vpn" || grade === "datacenter") {
    return "warn";
  }
  if (grade === "residential") {
    return "ok";
  }
  return "neutral";
}

function levelForStability(level) {
  if (level === "flapping") {
    return "bad";
  }
  if (level === "changed") {
    return "warn";
  }
  if (level === "stable") {
    return "ok";
  }
  return "neutral";
}

function buildHero(doc, snap) {
  let chip = snap.chip || { state: "neutral", key: "ipcheck-chip-checking" };
  let state = chip.state || "neutral";
  let card = html(doc, "div");
  card.className = "ipcheck-hero";
  card.dataset.state = state;

  let badge = html(doc, "span");
  badge.className = "ipcheck-hero-badge";
  badge.appendChild(buildStateIcon(doc, state, "ipcheck-hero-icon"));
  let text = html(doc, "div");
  text.className = "ipcheck-hero-text";
  let title = html(doc, "h3");
  title.className = "ipcheck-hero-title";
  l10n(doc, title, chip.key || "ipcheck-chip-checking");
  let subtitle = html(doc, "p");
  subtitle.className = "ipcheck-hero-subtitle";
  l10n(doc, subtitle, statusSubtitleId(snap));
  text.append(title, subtitle);
  card.append(badge, text);
  return card;
}

function buildRow(
  doc,
  win,
  state,
  { view, labelId, valueId, valueArgs, valueText, level }
) {
  let row = html(doc, "button");
  row.type = "button";
  row.className = "ipcheck-row";
  row.dataset.view = view;
  row.dataset.level = level || "neutral";

  let icon = html(doc, "span");
  icon.className = "ipcheck-row-icon";
  let iconState = !level || level === "neutral" ? "unknown" : level;
  icon.appendChild(buildStateIcon(doc, iconState, "ipcheck-icon"));

  let label = html(doc, "span");
  label.className = "ipcheck-row-label";
  l10n(doc, label, labelId);

  let value = html(doc, "span");
  value.className = "ipcheck-row-value";
  if (valueId) {
    l10n(doc, value, valueId, valueArgs);
  } else {
    value.textContent = valueText || "";
  }

  let chevron = html(doc, "span");
  chevron.className = "ipcheck-row-chevron";
  row.append(icon, label, value, chevron);
  row.addEventListener("click", () => {
    state.view = view;
    state.panelScrollTop = 0;
    state.skipScrollCapture = true;
    IPCheckUI.update(win);
  });
  return row;
}

function leaksSummary(snap) {
  let leaks = snap.leaks || {};
  let ipv6 = leaks.ipv6 || { status: "unknown", level: "neutral" };
  let prefs = leaks.prefs || [];
  let prefIssues = prefs.filter(
    item => item.status === "warn" || item.status === "bad"
  ).length;
  let prefBad = prefs.some(item => item.status === "bad");
  let ipv6Inconsistent = ipv6.status === "inconsistent";
  let ipv6Unknown = ipv6.status === "unknown";

  let level = "ok";
  if (prefBad || (ipv6Inconsistent && ipv6.level === "bad")) {
    level = "bad";
  } else if (prefIssues > 0 || ipv6Inconsistent) {
    level = "warn";
  } else if (ipv6Unknown) {
    level = "neutral";
  }

  let valueId = "ipcheck-row-leaks-ok";
  let valueArgs;
  if (ipv6Inconsistent && prefIssues > 0) {
    valueId = "ipcheck-row-leaks-ipv6-settings";
    valueArgs = { count: String(prefIssues) };
  } else if (ipv6Inconsistent) {
    valueId = "ipcheck-row-leaks-ipv6";
  } else if (prefIssues === 1) {
    valueId = "ipcheck-row-leaks-setting-one";
  } else if (prefIssues > 1) {
    valueId = "ipcheck-row-leaks-settings";
    valueArgs = { count: String(prefIssues) };
  } else if (ipv6Unknown) {
    valueId = "ipcheck-row-leaks-unknown";
  }
  return { level, valueId, valueArgs };
}

function buildOverviewRows(doc, win, state, snap) {
  let list = html(doc, "div");
  list.className = "ipcheck-list";

  let egress = snap.egress;
  if (egress?.ok) {
    list.appendChild(
      buildRow(doc, win, state, {
        view: "egress",
        labelId: "ipcheck-row-egress",
        valueText: egress.ip || "—",
        level: egress.consistent === false ? "warn" : "neutral",
      })
    );
  } else {
    list.appendChild(
      buildRow(doc, win, state, {
        view: "egress",
        labelId: "ipcheck-row-egress",
        valueId: "ipcheck-row-egress-empty",
        level: "neutral",
      })
    );
  }

  let loc = snap.location || {};
  let locValueId = "ipcheck-row-location-unknown";
  if (loc.state === "match") {
    locValueId = "ipcheck-row-location-match";
  } else if (loc.state === "mismatch") {
    locValueId = "ipcheck-row-location-mismatch";
  } else if (loc.state === "none") {
    locValueId = "ipcheck-row-location-none";
  }
  list.appendChild(
    buildRow(doc, win, state, {
      view: "location",
      labelId: "ipcheck-row-location",
      valueId: locValueId,
      level: loc.level || "neutral",
    })
  );

  let purity = snap.purity;
  let grade = purity?.grade || "unknown";
  list.appendChild(
    buildRow(doc, win, state, {
      view: "purity",
      labelId: "ipcheck-row-purity",
      valueId: `ipcheck-purity-grade-${grade}`,
      level: purity ? levelForPurity(grade) : "neutral",
    })
  );

  let stability = snap.stability || {};
  let stabilityLevel = stability.level || "insufficient";
  if (!["stable", "changed", "flapping"].includes(stabilityLevel)) {
    stabilityLevel = "insufficient";
  }
  list.appendChild(
    buildRow(doc, win, state, {
      view: "stability",
      labelId: "ipcheck-row-stability",
      valueId: `ipcheck-row-stability-${stabilityLevel}`,
      level: levelForStability(stabilityLevel),
    })
  );

  let leaks = leaksSummary(snap);
  list.appendChild(
    buildRow(doc, win, state, {
      view: "leaks",
      labelId: "ipcheck-row-leaks",
      valueId: leaks.valueId,
      valueArgs: leaks.valueArgs,
      level: leaks.level,
    })
  );
  return list;
}

function buildFootnotes(doc) {
  let notes = html(doc, "div");
  notes.className = "ipcheck-footnotes";
  notes.append(
    makeNote(doc, "ipcheck-footer-limits"),
    makeNote(doc, "ipcheck-footer-attribution")
  );
  return notes;
}

function buildMainView(doc, win, state, snap) {
  let wrap = html(doc, "div");
  wrap.className = "ipcheck-main";
  wrap.append(
    buildHero(doc, snap),
    buildOverviewRows(doc, win, state, snap),
    buildFootnotes(doc)
  );
  return wrap;
}

function buildEgressDetail(doc, snap) {
  let section = html(doc, "div");
  section.className = "ipcheck-section";
  let egress = snap.egress;
  if (!egress) {
    section.appendChild(makeNote(doc, "ipcheck-egress-unknown"));
    return section;
  }

  let ipRow = html(doc, "div");
  ipRow.className = "ipcheck-ip-row";
  let ipText = html(doc, "span");
  ipText.className = "ipcheck-ip";
  ipText.textContent = egress.ip || "—";
  ipRow.appendChild(ipText);
  if (egress.version) {
    let badge = html(doc, "span");
    badge.className = "ipcheck-badge";
    l10n(
      doc,
      badge,
      egress.version === 6
        ? "ipcheck-egress-version-v6"
        : "ipcheck-egress-version-v4"
    );
    ipRow.appendChild(badge);
  }
  section.appendChild(ipRow);

  let geo = egress.geo;
  if (geo?.country) {
    section.appendChild(
      makeKeyValue(
        doc,
        "ipcheck-egress-country-label",
        formatCountry(geo.countryName, geo.country)
      )
    );
  } else if (egress.cfLoc) {
    section.appendChild(
      makeKeyValue(doc, "ipcheck-egress-country-label", egress.cfLoc)
    );
  }
  if (geo?.asn) {
    section.appendChild(
      makeKeyValue(
        doc,
        "ipcheck-egress-asn-label",
        `AS${geo.asn}${geo.asnOrg ? " · " + geo.asnOrg : ""}`
      )
    );
  } else if (snap.db?.loaded) {
    section.appendChild(makeNote(doc, "ipcheck-egress-asn-unknown"));
  }
  let enrichment = egress.enrichment;
  if (enrichment && (enrichment.city || enrichment.region)) {
    let place = [enrichment.city, enrichment.region].filter(Boolean).join(", ");
    section.appendChild(makeKeyValue(doc, "ipcheck-egress-city-label", place));
  }
  if (egress.colo && egress.rttMs != null) {
    section.appendChild(
      makeNote(doc, "ipcheck-egress-trace-value", {
        colo: egress.colo,
        rtt: String(egress.rttMs),
      })
    );
  } else if (egress.rttMs != null) {
    section.appendChild(
      makeNote(doc, "ipcheck-egress-rtt-value", { rtt: String(egress.rttMs) })
    );
  }
  if (egress.ips && egress.ips.length > 1) {
    section.appendChild(
      makeNote(
        doc,
        "ipcheck-egress-multi",
        { ips: egress.ips.join(", ") },
        "ipcheck-warn-line"
      )
    );
  }
  if (snap.error) {
    section.appendChild(
      makeNote(
        doc,
        "ipcheck-error-endpoints",
        { error: snap.error },
        "ipcheck-warn-line"
      )
    );
  }
  return section;
}

function buildLocationDetail(doc, snap) {
  let loc = snap.location || {};
  let section = html(doc, "div");
  section.className = "ipcheck-section";
  let containerName =
    loc.containerName || `Container ${loc.userContextId || ""}`.trim();
  let args = {
    container: containerName,
    fingerprintCountry: formatCountry(
      loc.containerCountryName,
      loc.containerCountry
    ),
    egressCountry: formatCountry(loc.egressCountryName, loc.egressCountry),
  };
  if (!snap.egress) {
    section.appendChild(
      makeStateLine(doc, "neutral", "ipcheck-location-no-egress")
    );
    return section;
  }
  if (loc.state === "mismatch") {
    section.appendChild(
      makeStateLine(doc, "bad", "ipcheck-location-mismatch", args)
    );
  } else if (loc.state === "match") {
    section.appendChild(
      makeStateLine(doc, "ok", "ipcheck-location-match", args)
    );
  } else if (loc.state === "none") {
    section.appendChild(makeStateLine(doc, "neutral", "ipcheck-location-none"));
  } else {
    section.appendChild(
      makeStateLine(doc, "neutral", "ipcheck-location-unknown")
    );
  }
  if (loc.cfLoc && loc.state !== "none") {
    section.appendChild(
      makeNote(doc, "ipcheck-location-trace-note", { code: loc.cfLoc })
    );
  }
  return section;
}

function buildPurityDetail(doc, snap) {
  let purity = snap.purity;
  let section = html(doc, "div");
  section.className = "ipcheck-section";
  if (!purity) {
    section.appendChild(makeNote(doc, "ipcheck-purity-unavailable"));
    return section;
  }
  let grade = purity.grade || "unknown";
  let confidence = purity.confidence || "low";
  let summary = html(doc, "p");
  summary.className = "ipcheck-purity-summary";
  let gradeEl = html(doc, "span");
  gradeEl.className = "ipcheck-purity-grade";
  gradeEl.dataset.grade = grade;
  l10n(doc, gradeEl, `ipcheck-purity-grade-${grade}`);
  let confidenceEl = html(doc, "span");
  confidenceEl.className = "ipcheck-purity-confidence";
  l10n(doc, confidenceEl, `ipcheck-purity-confidence-${confidence}`);
  summary.append(gradeEl, confidenceEl);
  section.appendChild(summary);

  if (purity.evidence && purity.evidence.length) {
    let list = html(doc, "ul");
    list.className = "ipcheck-evidence";
    for (let item of purity.evidence) {
      let li = html(doc, "li");
      l10n(doc, li, item.key, item.args);
      list.appendChild(li);
    }
    section.appendChild(list);
  }
  section.appendChild(makeNote(doc, "ipcheck-purity-caveat"));
  return section;
}

function buildStabilityDetail(doc, snap) {
  let stability = snap.stability || {};
  let section = html(doc, "div");
  section.className = "ipcheck-section";
  let level = stability.level || "insufficient";
  if (level === "insufficient") {
    section.appendChild(
      makeStateLine(doc, "neutral", "ipcheck-stability-insufficient", {
        samples: String(stability.samples || 0),
      })
    );
  } else {
    let lineLevel =
      level === "flapping" ? "bad" : level === "changed" ? "warn" : "ok";
    section.appendChild(
      makeStateLine(doc, lineLevel, `ipcheck-stability-${level}`)
    );
  }

  let now = snap.now || Date.now();
  let span = stability.firstSeen
    ? Math.max(0, now - stability.firstSeen)
    : 0;
  let metrics = html(doc, "div");
  metrics.className = "ipcheck-metrics";

  let samples = html(doc, "p");
  samples.className = "ipcheck-metric";
  l10n(doc, samples, "ipcheck-stability-samples", {
    samples: String(stability.samples || 0),
    span: formatDuration(span),
    active: formatDuration(stability.activeMs || 0),
  });
  metrics.appendChild(samples);

  if (stability.currentAgeMs != null) {
    let age = html(doc, "p");
    age.className = "ipcheck-metric";
    l10n(doc, age, "ipcheck-stability-current-age", {
      age: formatDuration(stability.currentAgeMs),
    });
    metrics.appendChild(age);
  }

  let distinct = html(doc, "p");
  distinct.className = "ipcheck-metric";
  l10n(doc, distinct, "ipcheck-stability-distinct", {
    count: String(stability.distinctIps || 0),
  });
  metrics.appendChild(distinct);

  let switches = html(doc, "p");
  switches.className = "ipcheck-metric";
  l10n(doc, switches, "ipcheck-stability-switches", {
    switches: String(stability.switches || 0),
    flaps: String(stability.flaps || 0),
    multi: String(stability.multiIpRounds || 0),
  });
  metrics.appendChild(switches);

  let network = html(doc, "p");
  network.className = "ipcheck-metric";
  l10n(doc, network, "ipcheck-stability-network", {
    asn: String(stability.asnChanges || 0),
    country: String(stability.countryChanges || 0),
    colo: String(stability.coloChanges || 0),
  });
  metrics.appendChild(network);

  if (stability.maxJumpKm > 0) {
    let jump = html(doc, "p");
    jump.className = "ipcheck-metric";
    l10n(doc, jump, "ipcheck-stability-jump", {
      km: stability.maxJumpKm.toLocaleString("en-US"),
    });
    metrics.appendChild(jump);
  }
  section.appendChild(metrics);
  return section;
}

function buildLeaksDetail(doc, snap) {
  let leaks = snap.leaks || {};
  let section = html(doc, "div");
  section.className = "ipcheck-section";

  let ipv6 = leaks.ipv6 || { status: "unknown", level: "neutral" };
  let ipv6Level = ipv6.level || "neutral";
  let ipv6TextId = "ipcheck-leaks-ipv6-unknown";
  let ipv6Args;
  if (ipv6.status === "no-v6") {
    ipv6TextId = "ipcheck-leaks-ipv6-no-v6";
  } else if (ipv6.status === "consistent") {
    ipv6TextId = "ipcheck-leaks-ipv6-consistent";
    let country =
      ipv6.v6?.geo?.country || ipv6.baseGeo?.country || ipv6.v4?.geo?.country;
    ipv6Args = { country: country || "unknown" };
  } else if (ipv6.status === "inconsistent") {
    ipv6TextId = "ipcheck-leaks-ipv6-inconsistent";
    ipv6Args = {
      v6: formatNetwork(ipv6.v6?.geo),
      v4: formatNetwork(ipv6.v4?.geo || ipv6.baseGeo),
    };
  }
  section.appendChild(makeStateLine(doc, ipv6Level, ipv6TextId, ipv6Args));
  section.appendChild(makeNote(doc, "ipcheck-leaks-ipv6-description"));

  let audit = html(doc, "div");
  audit.className = "ipcheck-audit";
  for (let item of leaks.prefs || []) {
    let row = html(doc, "div");
    row.className = "ipcheck-audit-item";
    row.dataset.status = item.status;
    let dot = html(doc, "span");
    dot.className = "ipcheck-state-dot";
    let text = html(doc, "div");
    text.className = "ipcheck-audit-text";
    let title = html(doc, "p");
    title.className = "ipcheck-audit-title";
    l10n(doc, title, `ipcheck-audit-${item.id}-title`);
    let desc = html(doc, "p");
    desc.className = "ipcheck-audit-desc";
    l10n(doc, desc, `ipcheck-audit-${item.id}-${item.status}`);
    text.append(title, desc);
    row.append(dot, text);
    audit.appendChild(row);
  }
  section.appendChild(audit);
  return section;
}

function buildDetailHeader(doc, win, state, view) {
  let header = html(doc, "div");
  header.className = "ipcheck-detail-header";
  let back = html(doc, "button");
  back.type = "button";
  back.className = "ipcheck-back-button";
  let chevron = html(doc, "span");
  chevron.className = "ipcheck-back-chevron";
  let backLabel = html(doc, "span");
  l10n(doc, backLabel, "ipcheck-button-overview");
  back.append(chevron, backLabel);
  back.addEventListener("click", () => {
    state.view = "main";
    state.panelScrollTop = 0;
    state.skipScrollCapture = true;
    IPCheckUI.update(win);
  });
  let title = html(doc, "h2");
  title.className = "ipcheck-detail-title";
  l10n(doc, title, `ipcheck-section-${view}`);
  header.append(back, title);
  return header;
}

function buildDetailView(doc, win, state, snap) {
  let view = state.view;
  let wrap = html(doc, "div");
  wrap.className = "ipcheck-detail";
  wrap.appendChild(buildDetailHeader(doc, win, state, view));

  let content;
  switch (view) {
    case "egress":
      content = buildEgressDetail(doc, snap);
      break;
    case "location":
      content = buildLocationDetail(doc, snap);
      break;
    case "purity":
      content = buildPurityDetail(doc, snap);
      break;
    case "stability":
      content = buildStabilityDetail(doc, snap);
      break;
    case "leaks":
      content = buildLeaksDetail(doc, snap);
      break;
    default:
      content = buildLeaksDetail(doc, snap);
  }
  wrap.appendChild(content);
  return wrap;
}

function buildFooterGroup(doc, win, state, snap) {
  let group = html(doc, "moz-button-group");
  group.className = "ipcheck-panel-footer-group";

  let ucId = snap.location?.userContextId || 0;
  let hasFix = (snap.leaks?.prefs || []).some(
    item =>
      item.fixable && (item.status === "warn" || item.status === "bad")
  );

  let recheck = html(doc, "moz-button");
  recheck.setAttribute("data-l10n-id", "ipcheck-button-recheck");
  recheck.disabled = !snap.enabled;
  recheck.addEventListener("click", async () => {
    if (recheck.disabled) {
      return;
    }
    recheck.disabled = true;
    recheck.setAttribute("data-l10n-id", "ipcheck-button-recheck-busy");
    try {
      await IPCheckService.recheck();
    } catch (error) {}
    if (state.panel && state.panel.state === "open") {
      IPCheckUI.update(win);
    }
  });
  group.appendChild(recheck);

  if (hasFix) {
    let fix = html(doc, "moz-button");
    fix.setAttribute("type", "primary");
    fix.setAttribute("data-l10n-id", "ipcheck-button-fix");
    fix.addEventListener("click", async () => {
      if (fix.disabled) {
        return;
      }
      fix.disabled = true;
      try {
        await IPCheckService.applyLeakFixes(ucId);
      } catch (error) {}
      if (state.panel && state.panel.state === "open") {
        IPCheckUI.update(win);
      }
    });
    group.appendChild(fix);
  }

  let settings = html(doc, "moz-button");
  settings.setAttribute("data-l10n-id", "ipcheck-button-settings");
  settings.addEventListener("click", () => {
    if (state.panel) {
      state.panel.hidePopup();
    }
    if (typeof win.openPreferences === "function") {
      win.openPreferences("general");
    }
  });
  group.appendChild(settings);

  return group;
}

export const IPCheckUI = {
  init(win) {
    if (windowStates.has(win)) {
      return;
    }
    let doc = win.document;
    let buttons = doc.getElementById("page-action-buttons");
    if (!buttons) {
      return;
    }
    let old = doc.getElementById("urlbar-ipcheck-button");
    if (old) {
      old.remove();
    }
    let enabled = true;
    try {
      enabled = Services.prefs.getBoolPref(
        "privacy.browser.ipCheck.enabled",
        true
      );
    } catch (error) {}
    let chip = doc.createXULElement("toolbarbutton");
    chip.id = "urlbar-ipcheck-button";
    chip.className = "ipcheck-button";
    chip.hidden = !enabled;
    chip.setAttribute("data-state", "neutral");
    chip.setAttribute("data-l10n-attrs", "tooltiptext");
    chip.setAttribute("aria-labelledby", "urlbar-ipcheck-label");

    let content = doc.createXULElement("hbox");
    content.className = "ipcheck-content";
    content.setAttribute("align", "center");
    let iconHost = doc.createXULElement("hbox");
    iconHost.className = "ipcheck-icon-host";
    iconHost.setAttribute("align", "center");
    iconHost.appendChild(buildStateIcon(doc, "neutral", "ipcheck-chip-icon"));
    let label = doc.createXULElement("label");
    label.id = "urlbar-ipcheck-label";
    label.className = "ipcheck-text";
    label.textContent = "IP";
    l10n(doc, label, "ipcheck-chip-checking");
    content.append(iconHost, label);
    chip.appendChild(content);

    chip.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      this._togglePanel(win);
    });
    chip.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        event.stopPropagation();
        this._togglePanel(win);
      }
    });

    buttons.appendChild(chip);

    let state = {
      window: win,
      chip,
      panel: null,
      panelOpen: false,
      panelScrollTop: 0,
      view: "main",
      tooltipSeq: 0,
    };
    windowStates.set(win, state);

    state.placeChip = () => {
      if (buttons.lastElementChild !== chip) {
        buttons.appendChild(chip);
      }
    };
    state.placeChip();
    state.reorderObserver = new win.MutationObserver(state.placeChip);
    state.reorderObserver.observe(buttons, { childList: true });

    state.observer = {
      observe: (subject, topic) => {
        if (topic === "ipcheck-state-changed") {
          this.update(win);
        }
      },
    };
    Services.obs.addObserver(state.observer, "ipcheck-state-changed");

    state.onTabSelect = () => this._onTabSelect(win);
    win.gBrowser.tabContainer.addEventListener("TabSelect", state.onTabSelect);
    win.addEventListener("unload", () => this._uninit(win), { once: true });

    try {
      IPCheckService.init()
        .then(() => {
          this._syncActiveContainer(win);
          this.update(win);
        })
        .catch(error => {
          Cu.reportError(`IPCheckUI init failed: ${error}`);
        });
    } catch (error) {
      Cu.reportError(`IPCheckUI init failed: ${error}`);
    }
    this.update(win);
  },

  _activeUcId(win) {
    return win.gBrowser?.selectedTab?.userContextId || 0;
  },

  _syncActiveContainer(win) {
    IPCheckService.setActiveContainer(this._activeUcId(win));
  },

  _onTabSelect(win) {
    let state = windowStates.get(win);
    if (!state) {
      return;
    }
    this._syncActiveContainer(win);
    this.update(win);
  },

  _togglePanel(win) {
    let state = windowStates.get(win);
    if (!state) {
      return;
    }
    let doc = win.document;
    let panel = doc.getElementById("ipcheck-panel");
    if (!panel) {
      return;
    }
    if (panel.state === "open") {
      panel.hidePopup();
      return;
    }
    state.panel = panel;
    let ucId = this._activeUcId(win);
    IPCheckService.setActiveContainer(ucId);
    state.view = "main";
    state.panelScrollTop = 0;
    this._renderPanel(win, state, IPCheckService.getSnapshot());
    let anchor =
      state.chip && state.chip.getBoundingClientRect().width
        ? state.chip
        : doc.getElementById("urlbar") || state.chip;
    panel.openPopup(anchor, "bottomcenter topright", 0, 0, false, false);
    state.chip.setAttribute("open", "true");
    state.panelOpen = true;
    panel.addEventListener(
      "popuphidden",
      () => {
        state.chip.removeAttribute("open");
        state.panelOpen = false;
        state.view = "main";
        state.panelScrollTop = 0;
      },
      { once: true }
    );
    IPCheckService.notePanelOpened(ucId)
      .then(() => {
        if (panel.state === "open") {
          this.update(win);
        }
      })
      .catch(error => {
        Cu.reportError(`IPCheck panel wake failed: ${error}`);
      });
  },

  update(win) {
    let state = windowStates.get(win);
    if (!state) {
      return;
    }
    let snap;
    try {
      snap = IPCheckService.getSnapshot();
    } catch (error) {
      Cu.reportError(`IPCheckUI snapshot failed: ${error}`);
      snap = {
        enabled: true,
        chip: { state: "neutral", key: "ipcheck-chip-checking" },
      };
    }
    this._applyChip(state, snap);
    if (state.panel && state.panel.state === "open") {
      if (state.skipScrollCapture) {
        state.skipScrollCapture = false;
      } else {
        let body = state.panel.querySelector("#ipcheck-panel-body");
        if (body) {
          state.panelScrollTop = body.scrollTop;
        }
      }
      this._renderPanel(win, state, snap);
    }
  },

  _applyChip(state, snap) {
    let chip = state.chip;
    let doc = state.window.document;
    let chipInfo = snap.chip || {
      state: "neutral",
      key: "ipcheck-chip-checking",
    };
    if (!snap.enabled || chipInfo.state === "disabled") {
      chip.hidden = true;
      return;
    }
    chip.hidden = false;
    let stateName = chipInfo.state || "neutral";
    chip.setAttribute("data-state", stateName);
    let iconHost = chip.querySelector(".ipcheck-icon-host");
    if (iconHost) {
      iconHost.textContent = "";
      iconHost.appendChild(buildStateIcon(doc, stateName, "ipcheck-chip-icon"));
    }
    let label = chip.querySelector(".ipcheck-text");
    if (label) {
      l10n(doc, label, chipInfo.key || "ipcheck-chip-checking");
    }
    if (chipInfo.key) {
      let seq = (state.tooltipSeq = (state.tooltipSeq || 0) + 1);
      doc.l10n
        .formatValue(chipInfo.key)
        .then(status => {
          if (state.tooltipSeq !== seq || !doc.contains(chip)) {
            return;
          }
          doc.l10n.setAttributes(chip, "ipcheck-chip-tooltip", { status });
        })
        .catch(() => {});
    }
  },

  _renderPanel(win, state, snap) {
    let doc = win.document;
    let panel = state.panel;
    if (!panel) {
      return;
    }
    let scrollTop = state.panelScrollTop || 0;
    let body = panel.querySelector("#ipcheck-panel-body");
    let footer = panel.querySelector(".ipcheck-panel-footer");
    if (!body || !footer) {
      panel.textContent = "";
      panel.appendChild(buildHeader(doc));
      body = doc.createXULElement("vbox");
      body.id = "ipcheck-panel-body";
      body.className = "panel-subview-body ipcheck-panel-body";
      footer = html(doc, "div");
      footer.className = "ipcheck-panel-footer";
      panel.append(body, footer);
    } else {
      scrollTop = Math.max(scrollTop, body.scrollTop);
    }
    body.textContent = "";
    footer.textContent = "";
    if (state.view && state.view !== "main") {
      body.appendChild(buildDetailView(doc, win, state, snap));
    } else {
      body.appendChild(buildMainView(doc, win, state, snap));
    }
    footer.appendChild(buildFooterGroup(doc, win, state, snap));

    if (scrollTop > 0) {
      body.scrollTop = scrollTop;
    }
  },

  _uninit(win) {
    let state = windowStates.get(win);
    if (!state) {
      return;
    }
    windowStates.delete(win);
    if (state.observer) {
      try {
        Services.obs.removeObserver(state.observer, "ipcheck-state-changed");
      } catch (error) {}
    }
    if (state.onTabSelect) {
      win.gBrowser?.tabContainer?.removeEventListener(
        "TabSelect",
        state.onTabSelect
      );
    }
    if (state.reorderObserver) {
      state.reorderObserver.disconnect();
    }
    if (state.chip) {
      state.chip.remove();
    }
  },
};
