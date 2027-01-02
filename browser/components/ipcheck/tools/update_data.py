#!/usr/bin/env python3
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

"""Download and bundle the offline IP data used by the IP check feature.

Run from the repository root:
    python3 browser/components/ipcheck/tools/update_data.py
    python3 browser/components/ipcheck/tools/update_data.py --skip-mmdb
"""

import argparse
import gzip
import io
import ipaddress
import json
import os
import urllib.request
from datetime import date

DBIP_MONTH = "%Y-%m"
DATA_DIR = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "content", "data"
)

SOURCES = {
    "dbip_country": "https://download.db-ip.com/free/dbip-country-lite-{month}.mmdb.gz",
    "dbip_asn": "https://download.db-ip.com/free/dbip-asn-lite-{month}.mmdb.gz",
    "tor": "https://check.torproject.org/torbulkexitlist",
    "x4b_dc4": "https://raw.githubusercontent.com/X4BNet/lists_vpn/main/output/datacenter/ipv4.txt",
    "x4b_dc6": "https://raw.githubusercontent.com/X4BNet/lists_vpn/main/output/datacenter/ipv6.txt",
    "x4b_vpn4": "https://raw.githubusercontent.com/X4BNet/lists_vpn/main/output/vpn/ipv4.txt",
    "x4b_vpn6": "https://raw.githubusercontent.com/X4BNet/lists_vpn/main/output/vpn/ipv6.txt",
    "x4b_vpn_asns": "https://raw.githubusercontent.com/X4BNet/lists_vpn/main/input/vpn/ASN.txt",
    "x4b_dc_asns": "https://raw.githubusercontent.com/X4BNet/lists_vpn/main/input/datacenter/ASN.txt",
    "bad_asns": "https://raw.githubusercontent.com/brianhama/bad-asn-list/master/bad-asn-list.csv",
    "aws": "https://ip-ranges.amazonaws.com/ip-ranges.json",
    "gcp": "https://www.gstatic.com/ipranges/cloud.json",
    "cloudflare": "https://api.cloudflare.com/client/v4/ips",
}


def fetch(key, month):
    url = SOURCES[key].format(month=month)
    req = urllib.request.Request(url, headers={"User-Agent": "privacy-browser-ipcheck-data"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        return resp.read()


def merge_ranges(ranges):
    """Merge inclusive (start, end) integer ranges."""
    out = []
    for start, end in sorted(ranges):
        if out and start <= out[-1][1] + 1:
            if end > out[-1][1]:
                out[-1][1] = end
        else:
            out.append([start, end])
    return out


def cidrs_to_ranges(lines, version):
    ranges = []
    for line in lines:
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        net = ipaddress.ip_network(line, strict=False)
        if net.version != version:
            continue
        ranges.append((int(net.network_address), int(net.broadcast_address)))
    return merge_ranges(ranges)


def encode_ranges(ranges, version):
    if version == 4:
        return ranges
    return [["%032x" % start, "%032x" % end] for start, end in ranges]


def parse_asns(raw):
    asns = set()
    for line in raw.decode("utf-8", "replace").splitlines():
        line = line.strip()
        if not line or line.lower().startswith("asn,"):
            continue
        token = line.split(",", 1)[0].strip()
        if token.upper().startswith("AS"):
            token = token[2:]
        if token.isdigit():
            asns.add(int(token))
    return sorted(asns)


def parse_status_asns(raw):
    asns = set()
    for line in raw.decode("utf-8", "replace").splitlines():
        token = line.strip().split("#", 1)[0].strip()
        if token.upper().startswith("AS") and token[2:].isdigit():
            asns.add(int(token[2:]))
    return sorted(asns)


def build_lists(out_dir):
    tor = cidrs_to_ranges(fetch("tor", "").decode().splitlines(), 4)
    vpn4 = cidrs_to_ranges(fetch("x4b_vpn4", "").decode().splitlines(), 4)
    vpn6 = cidrs_to_ranges(fetch("x4b_vpn6", "").decode().splitlines(), 6)
    dc4 = cidrs_to_ranges(fetch("x4b_dc4", "").decode().splitlines(), 4)
    dc6 = cidrs_to_ranges(fetch("x4b_dc6", "").decode().splitlines(), 6)

    cloud = {}
    aws = json.loads(fetch("aws", ""))
    cloud["aws"] = {
        "v4": cidrs_to_ranges([p["ip_prefix"] for p in aws.get("prefixes", [])], 4),
        "v6": cidrs_to_ranges([p["ipv6_prefix"] for p in aws.get("ipv6_prefixes", [])], 6),
    }
    gcp = json.loads(fetch("gcp", ""))
    cloud["gcp"] = {
        "v4": cidrs_to_ranges([p["ipv4Prefix"] for p in gcp.get("prefixes", []) if "ipv4Prefix" in p], 4),
        "v6": cidrs_to_ranges([p["ipv6Prefix"] for p in gcp.get("prefixes", []) if "ipv6Prefix" in p], 6),
    }
    cf = json.loads(fetch("cloudflare", ""))["result"]
    cloud["cloudflare"] = {
        "v4": cidrs_to_ranges(cf.get("ipv4_cidrs", []), 4),
        "v6": cidrs_to_ranges(cf.get("ipv6_cidrs", []), 6),
    }

    data = {
        "version": 1,
        "generated": date.today().isoformat(),
        "tor": {"v4": encode_ranges(tor, 4), "v6": []},
        "vpn": {"v4": encode_ranges(vpn4, 4), "v6": encode_ranges(vpn6, 6)},
        "datacenter": {"v4": encode_ranges(dc4, 4), "v6": encode_ranges(dc6, 6)},
        "cloud": {
            name: {"v4": encode_ranges(r["v4"], 4), "v6": encode_ranges(r["v6"], 6)}
            for name, r in cloud.items()
        },
        "vpnAsns": parse_status_asns(fetch("x4b_vpn_asns", "")),
        "dcAsns": parse_status_asns(fetch("x4b_dc_asns", "")),
        "badAsns": parse_asns(fetch("bad_asns", "")),
    }
    path = os.path.join(out_dir, "ip-lists.json.gz")
    raw = json.dumps(data, separators=(",", ":")).encode("utf-8")
    with open(path, "wb") as out:
        with gzip.GzipFile(filename="", mode="wb", fileobj=out, compresslevel=9, mtime=0) as f:
            f.write(raw)
    print("wrote", path, os.path.getsize(path), "bytes")
    for key in ("tor", "vpn", "datacenter"):
        print(" ", key, len(data[key]["v4"]), "v4 ranges,", len(data[key]["v6"]), "v6 ranges")


def fetch_mmdb(out_dir, month):
    for name, key in (("dbip-country-lite.mmdb.gz", "dbip_country"), ("dbip-asn-lite.mmdb.gz", "dbip_asn")):
        raw = fetch(key, month)
        path = os.path.join(out_dir, name)
        with open(path, "wb") as f:
            f.write(raw)
        print("wrote", path, len(raw), "bytes")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--month", default=date.today().strftime(DBIP_MONTH))
    parser.add_argument("--skip-mmdb", action="store_true")
    args = parser.parse_args()
    os.makedirs(DATA_DIR, exist_ok=True)
    if not args.skip_mmdb:
        fetch_mmdb(DATA_DIR, args.month)
    build_lists(DATA_DIR)


if __name__ == "__main__":
    main()
