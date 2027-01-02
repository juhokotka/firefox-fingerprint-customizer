# IP check

Local-first IP check shown on the right side of the address bar. It reports:

1. Whether the public egress IP country matches the active container's fingerprint location.
2. An IP purity grade with evidence and confidence (Tor, VPN, datacenter/cloud, residential, unknown).
3. Egress IP stability (switches, flaps, multi-IP rounds, ASN/country/PoP changes, city jumps).
4. Leak checks: IPv6 egress inconsistency, static proxy/DNS/WebRTC pref audit with a one-click harden action.

## Data and privacy

All classification data is bundled offline. Echo endpoints are contacted only to learn the public egress IP, from the parent process using Firefox's default proxy settings. Sampling is driven by web content activity: it probes while pages are loading and stops after the idle timeout.

Bundled data (`content/data/`, refresh with `python3 browser/components/ipcheck/tools/update_data.py`):

- `dbip-country-lite.mmdb.gz`, `dbip-asn-lite.mmdb.gz`: DB-IP Lite databases, CC BY 4.0. Attribution: "IP Geolocation by DB-IP" (https://db-ip.com).
- `ip-lists.json.gz`: generated from:
  - Tor bulk exit list, https://check.torproject.org/torbulkexitlist
  - X4BNet/lists_vpn (VPN and datacenter ranges and ASNs, MIT), https://github.com/X4BNet/lists_vpn
  - brianhama/bad-asn-list (MIT), https://github.com/brianhama/bad-asn-list
  - Cloud provider published ranges: AWS (`https://ip-ranges.amazonaws.com/ip-ranges.json`), Google Cloud (`https://www.gstatic.com/ipranges/cloud.json`), Cloudflare (`https://api.cloudflare.com/client/v4/ips`).

Echo endpoints (override with prefs):

- `https://www.cloudflare.com/cdn-cgi/trace` (also returns `loc` and `colo`)
- `https://api.ipify.org/`
- IPv4-only: `https://api.ipify.org/`, `https://v4.ident.me/`
- IPv6-only: `https://api6.ipify.org/`, `https://ipv6.icanhazip.com/`
- Optional enrichment on a new IP: `https://ipwho.is/` (city/coordinates/ISP; disable with `privacy.browser.ipCheck.enrichmentEnabled`)

## Prefs

- `privacy.browser.ipCheck.enabled` (default `true`)
- `privacy.browser.ipCheck.activeIntervalSec` (default `10`, minimum `2`)
- `privacy.browser.ipCheck.idleTimeoutSec` (default `30`, minimum `5`)
- `privacy.browser.ipCheck.endpointUrls` (comma/space separated, empty = defaults)
- `privacy.browser.ipCheck.ipv4EndpointUrls`, `privacy.browser.ipCheck.ipv6EndpointUrls`
- `privacy.browser.ipCheck.enrichmentEnabled` (default `true`), `privacy.browser.ipCheck.enrichmentUrl`

History is stored in `<profile>/ipcheck/history.json`. Deleting it resets the stability statistics; Recheck also restarts stability timing from the current IP.

## Architecture

- `IPCheckChild.sys.mjs` (process actor, content processes): observes `http-on-opening-request`, throttles to one notification per second and forwards content-request timestamps to the parent.
- `IPCheckParent.sys.mjs`: forwards activity to `IPCheckService`.
- `IPCheckService.sys.mjs`: activity-driven sampling state machine, leak checks, pref audit, snapshot for UI.
- `IPProbe.sys.mjs`: echo endpoint requests and parsing.
- `IPGeoDatabase.sys.mjs` + `IPMmdbReader.sys.mjs`: offline MMDB reader and range tables.
- `IPClassifier.sys.mjs`: purity grading.
- `IPStabilityMonitor.sys.mjs`: persistence and stability/flapping metrics.
- `IPCheckUI.sys.mjs`: address bar chip and panel.

## Known limitations

- Residential proxies cannot be detected; grades only reflect public lists, ASN metadata and organization keywords.
- Echo services are free public endpoints without any SLA. IPv6-only or IPv4-only endpoints can be blocked on some networks; a missing IPv6 echo is reported as no observed IPv6 egress rather than a confirmed safe result.
- Per-connection proxy rotation is detected only probabilistically, by querying multiple endpoints in the same round.
- Only Firefox web content requests in this profile are observed; system traffic and other applications are invisible.
- Proxy prefs are global. With system proxy settings (`network.proxy.type = 5`) the audit cannot tell whether a proxy is configured, so proxy-dependent items are reported as informational.
- The first probe runs when the first content request is seen; it cannot observe traffic before that.
