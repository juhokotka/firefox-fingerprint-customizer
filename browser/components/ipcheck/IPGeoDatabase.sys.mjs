/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { createMMDBReader, parseIP } from "moz-src:///browser/components/ipcheck/IPMmdbReader.sys.mjs";

const DATA_BASE = "chrome://browser/content/ipcheck/data/";

async function fetchGzipBytes(name) {
  let response = await fetch(DATA_BASE + name, { credentials: "omit" });
  if (!response.ok) {
    throw new Error(`Failed to load ${name}: HTTP ${response.status}`);
  }
  let decompressed = response.body.pipeThrough(
    new DecompressionStream("gzip")
  );
  let buffer = await new Response(decompressed).arrayBuffer();
  return new Uint8Array(buffer);
}

class RangeTable4 {
  constructor(ranges) {
    let count = ranges ? ranges.length : 0;
    this.starts = new Uint32Array(count);
    this.ends = new Uint32Array(count);
    for (let i = 0; i < count; i++) {
      this.starts[i] = ranges[i][0] >>> 0;
      this.ends[i] = ranges[i][1] >>> 0;
    }
  }

  contains(ipNumber) {
    let lo = 0;
    let hi = this.starts.length - 1;
    while (lo <= hi) {
      let mid = (lo + hi) >> 1;
      if (ipNumber < this.starts[mid]) {
        hi = mid - 1;
      } else if (ipNumber > this.ends[mid]) {
        lo = mid + 1;
      } else {
        return true;
      }
    }
    return false;
  }
}

class RangeTable6 {
  constructor(ranges) {
    let count = ranges ? ranges.length : 0;
    this.starts = new Array(count);
    this.ends = new Array(count);
    for (let i = 0; i < count; i++) {
      this.starts[i] = BigInt("0x" + ranges[i][0]);
      this.ends[i] = BigInt("0x" + ranges[i][1]);
    }
  }

  contains(ipValue) {
    let lo = 0;
    let hi = this.starts.length - 1;
    while (lo <= hi) {
      let mid = (lo + hi) >> 1;
      if (ipValue < this.starts[mid]) {
        hi = mid - 1;
      } else if (ipValue > this.ends[mid]) {
        lo = mid + 1;
      } else {
        return true;
      }
    }
    return false;
  }
}

function makeTable(data) {
  return {
    v4: new RangeTable4(data && data.v4),
    v6: new RangeTable6(data && data.v6),
  };
}

function tableContains(table, ip) {
  if (!table) {
    return false;
  }
  if (ip.version === 4) {
    return table.v4.contains(Number(ip.value));
  }
  let v4Mapped =
    ip.value >> 32n === 0xffffn || ip.value >> 32n === 0n;
  if (v4Mapped) {
    let v4 = Number(ip.value & 0xffffffffn);
    if (table.v4.contains(v4)) {
      return true;
    }
  }
  return table.v6.contains(ip.value);
}

export class IPGeoDatabase {
  constructor() {
    this._loadPromise = null;
    this._countryReader = null;
    this._asnReader = null;
    this._tables = {};
    this._vpnAsns = new Set();
    this._dcAsns = new Set();
    this._badAsns = new Set();
    this._meta = {};
    this._cache = new Map();
  }

  get loaded() {
    return !!this._countryReader;
  }

  get metadata() {
    return this._meta;
  }

  load() {
    if (!this._loadPromise) {
      this._loadPromise = this.#load().catch(error => {
        this._loadPromise = null;
        throw error;
      });
    }
    return this._loadPromise;
  }

  async #load() {
    let [countryBytes, asnBytes, listsBytes] = await Promise.all([
      fetchGzipBytes("dbip-country-lite.mmdb.gz"),
      fetchGzipBytes("dbip-asn-lite.mmdb.gz"),
      fetchGzipBytes("ip-lists.json.gz"),
    ]);
    let lists = JSON.parse(new TextDecoder("utf-8").decode(listsBytes));
    let countryReader = createMMDBReader(countryBytes);
    let asnReader = createMMDBReader(asnBytes);

    let tables = {
      tor: makeTable(lists.tor),
      vpn: makeTable(lists.vpn),
      datacenter: makeTable(lists.datacenter),
      cloud: {},
    };
    for (let name of Object.keys(lists.cloud || {})) {
      tables.cloud[name] = makeTable(lists.cloud[name]);
    }

    this._countryReader = countryReader;
    this._asnReader = asnReader;
    this._tables = tables;
    this._vpnAsns = new Set(lists.vpnAsns || []);
    this._dcAsns = new Set(lists.dcAsns || []);
    this._badAsns = new Set(lists.badAsns || []);
    this._meta = {
      generated: lists.generated || null,
      countryDatabase: countryReader.meta.database_type || null,
      asnDatabase: asnReader.meta.database_type || null,
    };
    this._cache.clear();
    return this;
  }

  lookup(ipString) {
    let ip = parseIP(ipString);
    if (!ip || !this._countryReader) {
      return null;
    }
    let cacheKey = ipString.trim().toLowerCase();
    if (this._cache.has(cacheKey)) {
      return this._cache.get(cacheKey);
    }

    let countryRecord = null;
    let asnRecord = null;
    try {
      countryRecord = this._countryReader.lookup(cacheKey);
      asnRecord = this._asnReader.lookup(cacheKey);
    } catch (error) {
      Cu.reportError(`IPGeoDatabase lookup failed: ${error}`);
    }

    let country = countryRecord?.country || countryRecord?.registered_country;
    let asn = asnRecord?.autonomous_system_number || null;
    let asnOrg = asnRecord?.autonomous_system_organization || null;

    let cloud = [];
    for (let [name, table] of Object.entries(this._tables.cloud)) {
      if (tableContains(table, ip)) {
        cloud.push(name);
      }
    }

    let result = {
      ip: ipString.trim(),
      version: ip.version,
      country: country?.iso_code ? country.iso_code.toUpperCase() : null,
      countryName: country?.names?.en || null,
      continent: countryRecord?.continent?.code || null,
      asn,
      asnOrg,
      asnType: null,
      lists: {
        tor: tableContains(this._tables.tor, ip),
        vpn: tableContains(this._tables.vpn, ip),
        datacenter: tableContains(this._tables.datacenter, ip),
        cloud,
      },
      vpnAsn: asn ? this._vpnAsns.has(asn) : false,
      dcAsn: asn ? this._dcAsns.has(asn) : false,
      badAsn: asn ? this._badAsns.has(asn) : false,
    };
    if (this._cache.size >= 512) {
      this._cache.delete(this._cache.keys().next().value);
    }
    this._cache.set(cacheKey, result);
    return result;
  }

  lookupCountry(ipString) {
    let result = this.lookup(ipString);
    if (!result) {
      return null;
    }
    return { country: result.country, countryName: result.countryName };
  }
}
