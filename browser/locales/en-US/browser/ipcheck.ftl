# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

## Address bar chip

ipcheck-chip-checking = Checking IP…
ipcheck-chip-paused = IP paused
ipcheck-chip-mismatch = IP mismatch
ipcheck-chip-ipv6-leak = IPv6 leak risk
ipcheck-chip-flapping = IP flapping
ipcheck-chip-tor = Tor exit
ipcheck-chip-vpn = VPN exit
ipcheck-chip-datacenter = Datacenter IP
ipcheck-chip-changed = IP changed
ipcheck-chip-harden = Harden proxy
ipcheck-chip-ipv6-check = IPv6 differs
ipcheck-chip-protected = IP consistent
ipcheck-chip-observing = Observing IP…
# $status (String) - localized current status label.
ipcheck-chip-tooltip =
    .tooltiptext = IP check: { $status } — click for details.

## Panel

ipcheck-panel-title = IP check
ipcheck-panel-subtitle-disabled = IP check is turned off in preferences.
ipcheck-panel-subtitle-loading = Loading local IP databases…
ipcheck-panel-subtitle-dormant = Paused. Resumes automatically on the next web request.
ipcheck-panel-subtitle-observing = Sampling while pages load. Probes stop when browsing stops.

ipcheck-button-overview = Overview
ipcheck-row-egress = Exit IP
ipcheck-row-location = Location
ipcheck-row-purity = Purity
ipcheck-row-stability = Stability
ipcheck-row-leaks = Leaks
ipcheck-row-egress-empty = Not observed yet
ipcheck-row-location-match = Matches fingerprint
ipcheck-row-location-mismatch = Outside fingerprint country
ipcheck-row-location-none = No container fingerprint
ipcheck-row-location-unknown = Location unknown
ipcheck-row-stability-stable = Stable
ipcheck-row-stability-changed = Changed recently
ipcheck-row-stability-flapping = Flapping or rotating
ipcheck-row-stability-insufficient = Collecting data…
ipcheck-row-leaks-ok = No leak issues
ipcheck-row-leaks-unknown = IPv6 not checked yet
ipcheck-row-leaks-ipv6 = IPv6 exit differs
# $count (String) - number of pref checks that need attention.
ipcheck-row-leaks-ipv6-settings = IPv6 exit differs · { $count } settings
ipcheck-row-leaks-setting-one = 1 setting needs attention
# $count (String) - number of pref checks that need attention.
ipcheck-row-leaks-settings = { $count } settings need attention

ipcheck-section-egress = Exit IP
ipcheck-section-location = Location consistency
ipcheck-section-purity = IP purity
ipcheck-section-stability = IP stability
ipcheck-section-leaks = Leak checks

ipcheck-egress-unknown = No exit IP has been observed yet. Open a web page to start sampling.
ipcheck-egress-version-v4 = IPv4
ipcheck-egress-version-v6 = IPv6
ipcheck-egress-country-label = Country
ipcheck-egress-asn-label = Network
ipcheck-egress-asn-unknown = ASN not found in the local database.
ipcheck-egress-city-label = City
# $colo (String) - Cloudflare point-of-presence code, e.g. FRA.
# $rtt (String) - round-trip time in milliseconds.
ipcheck-egress-trace-value = Cloudflare { $colo } · { $rtt } ms
# $rtt (String) - round-trip time in milliseconds.
ipcheck-egress-rtt-value = { $rtt } ms
# $ips (String) - comma-separated list of addresses.
ipcheck-egress-multi = Echo endpoints returned different addresses in the same round: { $ips }
# $error (String) - error summary from the echo endpoints.
ipcheck-error-endpoints = Echo request failed: { $error }

ipcheck-location-no-egress = No exit IP has been observed yet.
# $container (String) - container name.
# $fingerprintCountry (String) - country name and code configured for the container.
# $egressCountry (String) - country name and code of the exit IP.
ipcheck-location-match = { $container } fingerprints { $fingerprintCountry }; the exit IP is in { $egressCountry }.
# $container (String) - container name.
# $fingerprintCountry (String) - country name and code configured for the container.
# $egressCountry (String) - country name and code of the exit IP.
ipcheck-location-mismatch = { $container } fingerprints { $fingerprintCountry }, but the exit IP is in { $egressCountry }.
ipcheck-location-unknown = Country data is missing for this container or the exit IP.
ipcheck-location-none = This tab is not using a privacy container fingerprint.
# $code (String) - country code reported by the Cloudflare trace endpoint.
ipcheck-location-trace-note = Cloudflare trace reports { $code }.

ipcheck-purity-unavailable = Purity has not been evaluated yet.
ipcheck-purity-caveat = Based on offline lists and ASN data. Residential proxies cannot be detected.
ipcheck-purity-grade-tor = Tor exit node
ipcheck-purity-grade-vpn = VPN or proxy
ipcheck-purity-grade-datacenter = Datacenter or cloud
ipcheck-purity-grade-residential = Residential or ISP
ipcheck-purity-grade-unknown = Unknown
ipcheck-purity-confidence-high = high confidence
ipcheck-purity-confidence-medium = medium confidence
ipcheck-purity-confidence-low = low confidence

ipcheck-evidence-tor = Address is on the Tor bulk exit list.
ipcheck-evidence-vpn-range = Address is inside a known VPN provider range.
ipcheck-evidence-vpn-asn = Network belongs to a known VPN provider.
# $provider (String) - cloud provider name.
ipcheck-evidence-cloud-range = Address is inside { $provider } published ranges.
ipcheck-evidence-datacenter-range = Address is inside a known hosting or datacenter range.
ipcheck-evidence-datacenter-asn = Network is on a known datacenter ASN list.
ipcheck-evidence-bad-asn = Network appears on a curated cloud or hosting ASN list.
# $org (String) - ASN organization name.
ipcheck-evidence-org-keyword = Network name matches hosting or cloud keywords: { $org }
# $asn (String) - AS number, e.g. AS15169.
# $org (String) - ASN organization name.
ipcheck-evidence-asn = { $asn } · { $org }
ipcheck-evidence-asn-unknown = ASN not found in the local database.
ipcheck-evidence-no-match = No hosting, VPN or Tor signal matched.
ipcheck-evidence-no-data = Local IP database is not loaded.

# $samples (String) - number of collected samples.
ipcheck-stability-insufficient = Collecting more data to judge stability ({ $samples } samples so far).
ipcheck-stability-stable = Stable across the recent window.
ipcheck-stability-changed = Exit IP changed recently.
ipcheck-stability-flapping = Exit IP is flapping or rotating between connections.
# $samples (String) - number of collected samples.
# $span (String) - elapsed observation time.
# $active (String) - effective active browsing time.
ipcheck-stability-samples = { $samples } samples over { $span } of observation, { $active } active browsing time.
# $age (String) - how long the current IP has been held.
ipcheck-stability-current-age = Current IP held for { $age }.
# $count (String) - number of distinct addresses seen.
ipcheck-stability-distinct = Distinct IPs: { $count }
# $switches (String) - number of primary IP switches.
# $flaps (String) - number of A to B to A transitions.
# $multi (String) - number of rounds where endpoints disagreed.
ipcheck-stability-switches = Switches: { $switches } · flaps: { $flaps } · multi-IP rounds: { $multi }
# $asn (String) - ASN changes.
# $country (String) - country changes.
# $colo (String) - point-of-presence changes.
ipcheck-stability-network = ASN changes: { $asn } · country changes: { $country } · PoP changes: { $colo }
# $km (String) - distance in kilometers.
ipcheck-stability-jump = Largest city jump (ipwho.is): { $km } km

ipcheck-leaks-ipv6-unknown = IPv6 egress not checked yet.
ipcheck-leaks-ipv6-no-v6 = No IPv6 egress observed; traffic exits over IPv4 only.
# $country (String) - country code of the IPv6 exit.
ipcheck-leaks-ipv6-consistent = IPv6 exit looks consistent with the IPv4 exit ({ $country }).
# $v6 (String) - IPv6 network summary.
# $v4 (String) - IPv4 network summary.
ipcheck-leaks-ipv6-inconsistent = IPv6 exit differs from IPv4: { $v6 } vs { $v4 }.
ipcheck-leaks-ipv6-description = Compares IPv4-only and IPv6-only echo endpoints through the browser proxy settings.

ipcheck-audit-failover-title = Proxy failure fallback
ipcheck-audit-failover-ok = Direct fallback after a proxy failure is disabled.
ipcheck-audit-failover-warn = If the proxy fails, Firefox may connect directly. Disable network.proxy.failover_direct.
ipcheck-audit-failover-info = Direct fallback is enabled in preferences, but no explicit proxy is configured. It can be disabled ahead of time.

ipcheck-audit-socksDns-title = SOCKS remote DNS
ipcheck-audit-socksDns-ok = DNS for SOCKS proxies is resolved by the proxy.
ipcheck-audit-socksDns-warn = A SOCKS proxy is configured while remote DNS is off; hostnames may leak to the local resolver.
ipcheck-audit-socksDns-info = Remote DNS for SOCKS is off, but no SOCKS proxy is configured.

ipcheck-audit-prefetch-title = DNS prefetch
ipcheck-audit-prefetch-ok = DNS prefetch is disabled.
ipcheck-audit-prefetch-warn = DNS prefetch is enabled; hostnames may be resolved outside the proxy.
ipcheck-audit-prefetch-info = DNS prefetch is enabled, but no explicit proxy is configured.

ipcheck-audit-trr-title = DNS-over-HTTPS
ipcheck-audit-trr-ok = DNS-over-HTTPS is enabled in preferences.
ipcheck-audit-trr-info = DNS-over-HTTPS is off (TRR mode 0); hostnames rely on the proxy or the system resolver.

ipcheck-audit-webrtc-title = WebRTC IP hiding
ipcheck-audit-webrtc-ok = webrtcHideIP is on for this container, or ICE only exposes the default route.
ipcheck-audit-webrtc-warn = webrtcHideIP is off for this container; WebRTC may expose local addresses.
ipcheck-audit-webrtc-info = This tab has no container profile; WebRTC IP hiding was not verified.

ipcheck-button-recheck = Recheck
ipcheck-button-recheck-busy = Checking…
ipcheck-button-fix = Fix leak settings
ipcheck-button-settings = Network settings
ipcheck-footer-limits = Residential proxies cannot be detected. Probes stop when no web pages are loading.
ipcheck-footer-attribution = Geo data by DB-IP (CC BY 4.0). Echo: Cloudflare, ipify. Enrichment: ipwho.is.
