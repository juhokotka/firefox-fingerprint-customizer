/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const CLOUD_NAMES = {
  aws: "Amazon Web Services",
  gcp: "Google Cloud",
  cloudflare: "Cloudflare",
};

const HOSTING_KEYWORDS =
  /(hosting|datacenter|data center|colocation|colocation|vps|virtual private server|dedicated server|cloud computing|cloud services|content delivery|cdn|proxy|vpn|tor exit|bulletproof)/i;

const CLOUD_COMPANY_KEYWORDS =
  /(amazon web services|amazon\.com|aws|google cloud|microsoft corporation|microsoft azure|azure|oracle cloud|alibaba cloud|aliyun|tencent cloud|digitalocean|ovh|hetzner|linode|akamai|vultr|choopa|m247|leaseweb|contabo|scaleway|cloudflare|fastly|equinix|packet hosting)/i;

const RESIDENTIAL_KEYWORDS =
  /(fiber|fibre|broadband|cable|telecom|wireless|mobile|cellular|dsl|internet service|communications|telstra|comcast|xfinity|verizon|vodafone|deutsche telekom|telefonica|telefónica|orange|virgin media|charter|spectrum|cox communications|t-mobile|kddi|softbank|jio|airtel|rogers|bell canada|telus|swisscom|fastweb|kpn|proximus|telenet|free sas|iliad|starlink|satellite)/i;

/**
 * Classify the egress IP using the offline lists and ASN metadata.
 * Never claims more certainty than the evidence supports.
 */
export function classifyIP(geo) {
  if (!geo) {
    return {
      grade: "unknown",
      level: "neutral",
      confidence: "low",
      evidence: [{ key: "ipcheck-evidence-no-data" }],
    };
  }

  let evidence = [];
  if (geo.asn) {
    evidence.push({
      key: "ipcheck-evidence-asn",
      args: {
        asn: `AS${geo.asn}`,
        org: geo.asnOrg || "unknown organization",
      },
    });
  }

  if (geo.lists?.tor) {
    evidence.unshift({ key: "ipcheck-evidence-tor" });
    return {
      grade: "tor",
      level: "bad",
      confidence: "high",
      evidence,
    };
  }

  if (geo.lists?.vpn || geo.vpnAsn) {
    if (geo.lists?.vpn) {
      evidence.unshift({ key: "ipcheck-evidence-vpn-range" });
    }
    if (geo.vpnAsn) {
      evidence.unshift({ key: "ipcheck-evidence-vpn-asn" });
    }
    return {
      grade: "vpn",
      level: "warn",
      confidence: "high",
      evidence,
    };
  }

  let dcEvidence = [];
  let strongHit = false;
  for (let provider of geo.lists?.cloud || []) {
    dcEvidence.push({
      key: "ipcheck-evidence-cloud-range",
      args: { provider: CLOUD_NAMES[provider] || provider },
    });
    strongHit = true;
  }
  if (geo.lists?.datacenter) {
    dcEvidence.push({ key: "ipcheck-evidence-datacenter-range" });
    strongHit = true;
  }
  if (geo.dcAsn) {
    dcEvidence.push({ key: "ipcheck-evidence-datacenter-asn" });
    strongHit = true;
  }
  if (geo.badAsn) {
    dcEvidence.push({ key: "ipcheck-evidence-bad-asn" });
    strongHit = true;
  }
  let org = geo.asnOrg || "";
  let keywordHit = false;
  if (org) {
    if (HOSTING_KEYWORDS.test(org)) {
      keywordHit = true;
      dcEvidence.push({
        key: "ipcheck-evidence-org-keyword",
        args: { org },
      });
    } else if (
      CLOUD_COMPANY_KEYWORDS.test(org) &&
      !RESIDENTIAL_KEYWORDS.test(org)
    ) {
      keywordHit = true;
      dcEvidence.push({
        key: "ipcheck-evidence-org-keyword",
        args: { org },
      });
    }
  }

  if (strongHit || keywordHit) {
    return {
      grade: "datacenter",
      level: "warn",
      confidence: strongHit ? "high" : "low",
      evidence: dcEvidence.concat(evidence),
    };
  }

  if (!geo.asn) {
    evidence.push({ key: "ipcheck-evidence-asn-unknown" });
    return {
      grade: "unknown",
      level: "neutral",
      confidence: "low",
      evidence,
    };
  }

  evidence.push({ key: "ipcheck-evidence-no-match" });
  return {
    grade: "residential",
    level: "ok",
    confidence: "medium",
    evidence,
  };
}
