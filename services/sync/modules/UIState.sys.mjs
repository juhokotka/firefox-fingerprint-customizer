/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Privacy Browser: Firefox Accounts / Sync has been removed entirely.
 *
 * This file is a deliberately minimal compatibility layer: several
 * sync-unrelated UI surfaces (about:logins, backup, Trust Panel, UITour,
 * Firefox View, ...) still reference
 * `resource://services-sync/UIState.sys.mjs` at compile time. It always
 * reports "signed out / not configured", so those surfaces automatically
 * take their local-feature branches without per-caller changes.
 *
 * This is one of the few "seam" files allowed in this tree; do not restore
 * any account logic on top of it.
 */

const ON_UPDATE = "sync-ui-state:update";

const STATUS_NOT_CONFIGURED = "not_configured";
const STATUS_LOGIN_FAILED = "login_failed";
const STATUS_NOT_VERIFIED = "not_verified";
const STATUS_SIGNED_IN = "signed_in";

const DEFAULT_STATE = Object.freeze({
  status: STATUS_NOT_CONFIGURED,
  syncEnabled: false,
  syncing: false,
});

const UIStateInternal = {
  get state() {
    return DEFAULT_STATE;
  },
  isReady() {
    return true;
  },
  reset() {},
};

export var UIState = {
  _internal: UIStateInternal,

  ON_UPDATE,

  STATUS_NOT_CONFIGURED,
  STATUS_LOGIN_FAILED,
  STATUS_NOT_VERIFIED,
  STATUS_SIGNED_IN,

  isReady() {
    return true;
  },

  /**
   * @returns {object} Always a "signed out" state.
   */
  get() {
    return DEFAULT_STATE;
  },

  async refresh() {
    return DEFAULT_STATE;
  },

  reset() {},
};
