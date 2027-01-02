/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { Weave } from "resource://services-sync/main.sys.mjs";

/**
 * Privacy Browser: Firefox Sync has been removed entirely.
 *
 * The `@mozilla.org/weave/service;1` XPCOM component is still referenced by
 * a small amount of non-sync code (BrowserGlue startup tasks,
 * TelemetryEnvironment), so a "never enabled" no-op implementation is kept
 * instead of editing each caller.
 */
export function WeaveService() {
  this.wrappedJSObject = this;
  this.ready = false;
}

WeaveService.prototype = {
  classID: Components.ID("{74b89fb0-f200-4ae8-a3ec-dd164117f6de}"),

  QueryInterface: ChromeUtils.generateQI([
    "nsIObserver",
    "nsISupportsWeakReference",
  ]),

  get Weave() {
    return Weave;
  },

  get enabled() {
    return false;
  },

  ensureLoaded() {},

  whenLoaded() {
    return Promise.resolve();
  },

  init() {},
};
