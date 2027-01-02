/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Privacy Browser: Mozilla account (FxA) and Firefox Sync UI controls have
 * been removed entirely.
 *
 * This file used to be a 4000+ line sync UI controller. Only a "never
 * signed in, never syncs" no-op stub remains, because several
 * sync-unrelated browser components (context menus, bookmarks/history
 * panels, Firefox View buttons, ...) still reference the global `gSync` at
 * compile time.
 *
 * All methods are no-ops; all UI entries are hidden together in init()
 * (`.sync-ui-item`). Do not restore any account or sync logic here.
 */

this.SyncedTabsPanelList = class SyncedTabsPanelList {
  constructor(panelview, deck, tabsList, separator) {
    this.deck = deck;
    this.tabsList = tabsList;
    this.separator = separator;
    if (this.deck) {
      this.deck.hidden = true;
    }
    if (this.separator) {
      this.separator.hidden = true;
    }
  }
};

var gSync = {
  FXA_ENABLED: false,
  FXA_CTA_MENU_ENABLED: false,
  APP_MENU_SIGN_IN_PROMO_DISMISSED: true,

  _initialized: false,
  _attachedClients: null,
  _sendTabExposureRecorded: new Set(),

  NONPREFIXED_EVENT_TYPES: new Set(),

  get isSignedIn() {
    return false;
  },
  get isUnverified() {
    return false;
  },
  get isSignedInWithSyncDisabled() {
    return false;
  },
  get sendTabConfiguredAndLoading() {
    return false;
  },
  get hasNoSendTabTargets() {
    return true;
  },

  // Kept only for old code that still reads these properties; they never
  // return any localized string.
  fluentStrings: {
    formatValueSync() {
      return "";
    },
    formatValuesSync(ids) {
      return (ids || []).map(() => "");
    },
    formatMessagesSync(ids) {
      return (ids || []).map(() => ({}));
    },
  },

  get relativeTimeFormat() {
    delete this.relativeTimeFormat;
    return (this.relativeTimeFormat = new Services.intl.RelativeTimeFormat(
      undefined,
      { style: "long" }
    ));
  },

  init() {
    if (this._initialized) {
      return;
    }
    this._initialized = true;
    this.onFxaDisabled();
  },

  uninit() {
    this._initialized = false;
  },

  maybeUpdateUIState() {
    this.init();
  },

  onFxaDisabled() {
    document.documentElement.setAttribute("fxadisabled", true);
    document.documentElement.setAttribute("fxastatus", "not_configured");
    for (const item of document.querySelectorAll(".sync-ui-item")) {
      item.hidden = true;
    }
  },

  updateAllUI() {},
  updateTabContextMenu() {},
  updateContentContextMenu(contextMenu) {
    if (!contextMenu) {
      return;
    }
    for (const id of [
      "context_sendTabToDevice",
      "context_sendTabToDeviceSeparator",
      "context-sep-sendlinktodevice",
    ]) {
      const item = contextMenu.querySelector?.(`#${id}`);
      if (item) {
        item.hidden = true;
      }
    }
  },

  doSync() {},
  disconnect() {},
  ensureFxaDevices() {},
  refreshFxaDevices() {},
  refreshSyncButtonsTooltip() {},

  getSendTabTargets() {
    return [];
  },
  hasOnlyMobileSendTabTargets() {
    return true;
  },
  getTargetClientType() {
    return "";
  },
  sendTabToDevice() {},
  sendTabsAndConfirm() {},
  populateSendTabToDevicesMenu() {},
  populateSendTabToolbarButton() {},
  sendTabToolbarButtonShouldBeEnabled() {
    return false;
  },
  _resetSendTabExposureTracking() {},

  getSyncPromoState() {
    return null;
  },
  handleSyncPromoAction() {},

  toggleAccountPanel() {},
  clickFxAMenuHeaderButton() {},
  _onSyncStatusButtonClick() {},
  _onActivityStop() {},
  _getEntryPointForElement() {
    return "";
  },
  emitFxaToolbarTelemetry() {},

  openPrefs() {},
  openSignInAgainPage() {},
  openSyncedTabsPanel() {},
  openDevicesManagementPage() {},
  openConnectAnotherDevice() {},
  openPairDevice() {},
  openFxAEmailFirstPage() {},
  openFxAEmailFirstPageFromFxaMenu() {},
  openSyncSetupForEntryPoint() {},
  openLink() {},

  formatLastSyncDate() {
    return null;
  },
};
