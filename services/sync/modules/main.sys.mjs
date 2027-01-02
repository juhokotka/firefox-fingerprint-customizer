/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Privacy Browser: Firefox Sync has been removed entirely.
 *
 * This file is a deliberately minimal compatibility layer. A small amount of
 * sync-unrelated code still references
 * `resource://services-sync/main.sys.mjs` at compile time (for example
 * Places checking whether sync is configured); this provides a Weave object
 * that is permanently "not configured".
 *
 * Do not add the real sync implementation back.
 */

import { CLIENT_NOT_CONFIGURED } from "resource://services-sync/constants.sys.mjs";

const Status = {
  checkSetup() {
    return CLIENT_NOT_CONFIGURED;
  },
  get login() {
    return CLIENT_NOT_CONFIGURED;
  },
  get sync() {
    return CLIENT_NOT_CONFIGURED;
  },
  get service() {
    return CLIENT_NOT_CONFIGURED;
  },
  get ready() {
    return false;
  },
  reset() {},
};

const Scheduler = {
  autoConnect() {},
  start() {},
  stop() {},
};

const Service = {
  get ready() {
    return false;
  },
  get enabled() {
    return false;
  },
  get isLoggedIn() {
    return false;
  },
  get syncID() {
    return "";
  },
  get scheduler() {
    return Scheduler;
  },
  get clientsEngine() {
    return {};
  },
  async sync() {},
  async startOver() {},
  async login() {},
  async logout() {},
  async configure() {},
  queueSync() {},
  updateLocalEnginesState() {},
};

export var Weave = {
  Service,
  Status,
  Svc: {
    Obs: Services.obs,
    PrefBranch: Services.prefs,
  },
  Utils: {
    async ensureMPUnlocked() {
      return true;
    },
  },
};
