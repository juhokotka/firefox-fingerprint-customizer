/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Privacy Browser: Firefox Sync has been removed entirely.
 *
 * This file is a deliberately minimal compatibility layer that always
 * reports "no remote tabs available". The browser no longer collects,
 * uploads or downloads any tab data.
 */

export var SyncedTabs = {
  TOPIC_TABS_CHANGED: "services.sync.syncedTabs.tabsChanged",

  get isConfiguredToSyncTabs() {
    return false;
  },
  get hasSyncedThisSession() {
    return false;
  },

  async getTabClients() {
    return [];
  },
  async getRecentTabs() {
    return [];
  },
  async syncTabs() {
    return false;
  },
  sortTabClientsByLastUsed() {},
  recordSyncedTabsTelemetry() {},
  createRecentTabsList(tabs) {
    return tabs ?? [];
  },
};
