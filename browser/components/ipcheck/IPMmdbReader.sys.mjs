/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const METADATA_MARKER = [
  0xab, 0xcd, 0xef, 0x4d, 0x61, 0x78, 0x4d, 0x69, 0x6e, 0x64, 0x2e, 0x63, 0x6f,
  0x6d,
];

const textDecoder = new TextDecoder("utf-8");

function findMetadataStart(buf) {
  outer: for (let i = buf.length - METADATA_MARKER.length; i >= 0; i--) {
    for (let j = 0; j < METADATA_MARKER.length; j++) {
      if (buf[i + j] !== METADATA_MARKER[j]) {
        continue outer;
      }
    }
    return i + METADATA_MARKER.length;
  }
  return -1;
}

/**
 * Parse an IPv4 or IPv6 literal into a BigInt. IPv4 is mapped into the
 * IPv4-in-IPv6 space (::a.b.c.d) because DB-IP databases use a 128-bit tree.
 */
export function parseIP(input) {
  if (typeof input !== "string") {
    return null;
  }
  let ip = input.trim();
  if (ip.startsWith("[") && ip.endsWith("]")) {
    ip = ip.slice(1, -1);
  }
  let zone = ip.indexOf("%");
  if (zone >= 0) {
    ip = ip.slice(0, zone);
  }
  if (!ip) {
    return null;
  }
  if (ip.includes(":")) {
    let parts = ip.split("::");
    if (parts.length > 2) {
      return null;
    }
    let head = parts[0] ? parts[0].split(":") : [];
    let tail = parts.length === 2 && parts[1] ? parts[1].split(":") : [];
    let groups = [];
    let pushGroup = g => {
      if (!/^[0-9a-fA-F]{1,4}$/.test(g)) {
        return false;
      }
      groups.push(parseInt(g, 16));
      return true;
    };
    for (let g of head) {
      if (g.includes(".")) {
        let v4 = parseIPv4(g);
        if (v4 === null) {
          return null;
        }
        groups.push(Number((v4 >> 16n) & 0xffffn), Number(v4 & 0xffffn));
      } else if (!pushGroup(g)) {
        return null;
      }
    }
    let tailGroups = [];
    for (let g of tail) {
      if (g.includes(".")) {
        let v4 = parseIPv4(g);
        if (v4 === null) {
          return null;
        }
        tailGroups.push(Number((v4 >> 16n) & 0xffffn), Number(v4 & 0xffffn));
      } else if (!pushGroupTo(g, tailGroups)) {
        return null;
      }
    }
    if (parts.length === 2) {
      let missing = 8 - groups.length - tailGroups.length;
      if (missing < 0) {
        return null;
      }
      groups = groups.concat(new Array(missing).fill(0), tailGroups);
    } else {
      groups = groups.concat(tailGroups);
    }
    if (groups.length !== 8) {
      return null;
    }
    let value = 0n;
    for (let g of groups) {
      value = (value << 16n) | BigInt(g);
    }
    return { version: 6, value };
  }
  let v4 = parseIPv4(ip);
  if (v4 === null) {
    return null;
  }
  return { version: 4, value: v4 };
}

function pushGroupTo(g, out) {
  if (!/^[0-9a-fA-F]{1,4}$/.test(g)) {
    return false;
  }
  out.push(parseInt(g, 16));
  return true;
}

function parseIPv4(ip) {
  let octets = ip.split(".");
  if (octets.length !== 4) {
    return null;
  }
  let value = 0n;
  for (let o of octets) {
    if (!/^\d{1,3}$/.test(o)) {
      return null;
    }
    let n = Number(o);
    if (n > 255) {
      return null;
    }
    value = (value << 8n) | BigInt(n);
  }
  return value;
}

export class IPMmdbReader {
  constructor(bytes) {
    this.buf = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let metaStart = findMetadataStart(bytes);
    if (metaStart < 0) {
      throw new Error("MMDB metadata marker not found");
    }
    let decoded = this.#decode(metaStart, metaStart);
    if (!decoded || typeof decoded.value !== "object") {
      throw new Error("MMDB metadata is not a map");
    }
    let meta = decoded.value;
    this.meta = meta;
    this.nodeCount = meta.node_count;
    this.recordSize = meta.record_size;
    this.ipVersion = meta.ip_version || 6;
    this.treeSize = ((this.recordSize * 2) / 8) * this.nodeCount;
    this.dataSectionStart = this.treeSize + 16;
    if (this.dataSectionStart > bytes.length) {
      throw new Error("MMDB tree size exceeds file size");
    }
    this.bits = this.ipVersion === 4 ? 32 : 128;
  }

  #decode(off, base) {
    let buf = this.buf;
    let ctrl = buf[off++];
    let type = ctrl >> 5;
    if (type === 0) {
      type = buf[off++] + 7;
    }
    let size = ctrl & 0x1f;
    if (type === 1) {
      let ss = (ctrl >> 3) & 0x3;
      let p;
      if (ss === 0) {
        p = ((ctrl & 0x7) << 8) | buf[off++];
      } else if (ss === 1) {
        p = (((ctrl & 0x7) << 16) | (buf[off] << 8) | buf[off + 1]) + 2048;
        off += 2;
      } else if (ss === 2) {
        p =
          (((ctrl & 0x7) << 24) |
            (buf[off] << 16) |
            (buf[off + 1] << 8) |
            buf[off + 2]) +
          526336;
        off += 3;
      } else {
        p =
          ((buf[off] << 24) |
            (buf[off + 1] << 16) |
            (buf[off + 2] << 8) |
            buf[off + 3]) >>>
          0;
        off += 4;
      }
      let resolved = this.#decode(base + p, base);
      return { value: resolved.value, next: off };
    }
    if (size === 29) {
      size = buf[off++] + 29;
    } else if (size === 30) {
      size = ((buf[off] << 8) | buf[off + 1]) + 285;
      off += 2;
    } else if (size === 31) {
      size = ((buf[off] << 16) | (buf[off + 1] << 8) | buf[off + 2]) + 65821;
      off += 3;
    }
    switch (type) {
      case 2:
        return {
          value: textDecoder.decode(buf.subarray(off, off + size)),
          next: off + size,
        };
      case 3: {
        let value = this.view.getFloat64(off, false);
        return { value, next: off + 8 };
      }
      case 4:
        return { value: buf.slice(off, off + size), next: off + size };
      case 5:
      case 6:
      case 9:
      case 10: {
        let value = 0;
        for (let i = 0; i < size; i++) {
          value = value * 256 + buf[off + i];
        }
        return { value, next: off + size };
      }
      case 8: {
        let value = 0n;
        for (let i = 0; i < size; i++) {
          value = (value << 8n) | BigInt(buf[off + i]);
        }
        if (size === 4 || size === 8) {
          let neg = 1n << BigInt(size * 8 - 1);
          if (value & neg) {
            value -= 1n << BigInt(size * 8);
          }
        }
        return {
          value: Number(value) >= -Number.MAX_SAFE_INTEGER &&
            Number(value) <= Number.MAX_SAFE_INTEGER
            ? Number(value)
            : value,
          next: off + size,
        };
      }
      case 7: {
        let map = {};
        for (let i = 0; i < size; i++) {
          let k = this.#decode(off, base);
          let v = this.#decode(k.next, base);
          map[k.value] = v.value;
          off = v.next;
        }
        return { value: map, next: off };
      }
      case 11: {
        let arr = [];
        for (let i = 0; i < size; i++) {
          let v = this.#decode(off, base);
          arr.push(v.value);
          off = v.next;
        }
        return { value: arr, next: off };
      }
      case 14:
        return { value: size !== 0, next: off };
      case 15: {
        let value = this.view.getFloat32(off, false);
        return { value, next: off + 4 };
      }
      case 12:
      case 13:
      case 16:
        return { value: null, next: off };
      default:
        throw new Error(`Unsupported MMDB data type ${type}`);
    }
  }

  #node(idx) {
    let buf = this.buf;
    let o;
    if (this.recordSize === 24) {
      o = idx * 6;
      return [
        (buf[o] << 16) | (buf[o + 1] << 8) | buf[o + 2],
        (buf[o + 3] << 16) | (buf[o + 4] << 8) | buf[o + 5],
      ];
    }
    if (this.recordSize === 28) {
      o = idx * 7;
      let mid = buf[o + 3];
      return [
        ((mid & 0xf0) << 20) | (buf[o] << 16) | (buf[o + 1] << 8) | buf[o + 2],
        ((mid & 0x0f) << 24) |
          (buf[o + 4] << 16) |
          (buf[o + 5] << 8) |
          buf[o + 6],
      ];
    }
    if (this.recordSize === 32) {
      o = idx * 8;
      return [
        this.view.getUint32(o, false),
        this.view.getUint32(o + 4, false),
      ];
    }
    throw new Error(`Unsupported MMDB record size ${this.recordSize}`);
  }

  lookup(ipString) {
    let ip = parseIP(ipString);
    if (!ip) {
      return null;
    }
    let value = ip.value;
    if (ip.version === 4 && this.ipVersion === 6) {
      value = BigInt.asUintN(128, value);
    } else if (ip.version === 6 && this.ipVersion === 4) {
      if (value >> 32n) {
        return null;
      }
    }
    let bits = this.bits;
    let node = 0;
    for (let i = 0; i < bits; i++) {
      if (node >= this.nodeCount) {
        break;
      }
      let bit = Number((value >> BigInt(bits - 1 - i)) & 1n);
      node = this.#node(node)[bit];
    }
    if (node === this.nodeCount) {
      return null;
    }
    let off = this.treeSize + (node - this.nodeCount);
    if (off < 0 || off >= this.buf.length) {
      return null;
    }
    let decoded = this.#decode(off, this.dataSectionStart);
    return decoded.value;
  }
}

export function createMMDBReader(bytes) {
  return new IPMmdbReader(bytes);
}
