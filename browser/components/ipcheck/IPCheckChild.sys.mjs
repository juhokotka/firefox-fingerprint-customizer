/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const THROTTLE_MS = 1000;

export class IPCheckChild extends JSProcessActorChild {
  constructor() {
    super();
    this._lastSent = 0;
  }

  observe(subject, topic) {
    if (topic !== "http-on-opening-request") {
      return;
    }
    let now = Date.now();
    if (now - this._lastSent < THROTTLE_MS) {
      return;
    }
    let channel = subject;
    if (!channel || !(channel instanceof Ci.nsIHttpChannel)) {
      return;
    }
    let uri = channel.URI;
    if (!uri) {
      return;
    }
    let scheme = uri.scheme;
    if (
      scheme !== "http" &&
      scheme !== "https" &&
      scheme !== "ws" &&
      scheme !== "wss"
    ) {
      return;
    }
    let loadInfo = channel.loadInfo;
    if (!loadInfo) {
      return;
    }
    let principal = loadInfo.loadingPrincipal || loadInfo.triggeringPrincipal;
    if (!principal || !principal.isContentPrincipal) {
      return;
    }
    this._lastSent = now;
    let userContextId =
      (loadInfo.originAttributes && loadInfo.originAttributes.userContextId) ||
      0;
    this.sendAsyncMessage("IPCheck:ContentRequest", { userContextId });
  }
}
