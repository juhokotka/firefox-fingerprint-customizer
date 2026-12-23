/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Thin adapter that triggers PWindowGlobal IPC sync to push a fingerprint
 * Profile to all content processes hosting tabs in the given container.
 *
 * Also sets BrowsingContext override fields (LanguageOverride, TimezoneOverride,
 * UserAgentOverride, PlatformOverride, OscpuOverride) on every top-level
 * BrowsingContext in the container — these are separate from the ProfileArgs
 * IPC and are consumed by the Gecko layer directly.
 */
export const ProfileSyncAdapter = {
  /**
   * Push a profile (or null to clear) to every content process that has at
   * least one top-level tab in the given container.
   *
   * @param {number} userContextId
   * @param {object|null} profileDict - A FingerprintProfileDict-shaped plain
   *   object, or null to clear the profile.
   * @returns {boolean} true if the profile was pushed to at least one live
   *   WindowGlobal (and therefore also landed in the parent-side cache that
   *   WindowGlobalParent::Init() replays to future windows).
   */
  syncProfileToContentProcesses(userContextId, profileDict) {
    // UC0 (non-container) tabs are stock Firefox; never inject a Profile.
    if (userContextId === 0) {
      return false;
    }
    let pushed = false;
    for (let win of Services.wm.getEnumerator("navigator:browser")) {
      let gBrowser = win.gBrowser;
      if (!gBrowser) {
        continue;
      }
      for (let tab of gBrowser.tabs) {
        let browser = tab.linkedBrowser;
        if (!browser?.browsingContext) {
          continue;
        }
        let bc = browser.browsingContext;
        if (bc.originAttributes.userContextId !== userContextId) {
          continue;
        }

        // Push ProfileArgs to every WindowGlobal in this tab's subtree, not
        // just the top-level document: cross-origin iframes may live in other
        // content processes with their own process-wide ProfileCache entry,
        // and those would otherwise keep a stale Profile after a reroll.
        for (let ctx of bc.getAllBrowsingContextsInSubtree()) {
          let wgp = ctx.currentWindowGlobal;
          if (!wgp) {
            continue;
          }
          try {
            wgp.updateProfile(profileDict);
            pushed = true;
          } catch (e) {
            Cu.reportError(
              `ProfileSyncAdapter: failed to sync profile to WGP for userContextId ${userContextId}: ${e}`
            );
          }
        }

        // Set BrowsingContext override fields on the top-level BC.
        if (profileDict) {
          this._applyBrowsingContextOverrides(bc, profileDict);
        } else {
          // Clearing the Profile must also clear the BC-level UA/locale
          // overrides; otherwise an existing tab keeps the old identity even
          // though its ProfileArgs cache was removed.
          this._clearBrowsingContextOverrides(bc);
        }
      }
    }
    return pushed;
  },

  /**
   * Public entry point for applying BC overrides when a new WindowGlobal (for
   * example a lazily restored session tab) appears for a container.
   */
  applyBrowsingContextOverrides(bc, profileDict) {
    this._applyBrowsingContextOverrides(bc, profileDict);
  },

  /**
   * Set language, timezone, UA, platform, and oscpu overrides on the
   * top-level BrowsingContext.  These are consumed by the Gecko layer
   * (Navigator, DateTimeFormat, nsHttpHandler, etc.) independently of
   * the ProfileArgs IPC cache.
   */
  _applyBrowsingContextOverrides(bc, profileDict) {
    let top = bc.top;
    let { device, location } = profileDict;
    if (!device && !location) {
      return;
    }

    // Each override is set in its own try/catch so that a failure on one
    // field does not prevent the others from being applied.
    // WebIDL exposes these as attributes (not setXxx() methods):
    //   languageOverride, timezoneOverride, customUserAgent,
    //   customPlatform, customOscpu
    // Always assign each override, writing "" when the Profile field is empty:
    // clearing a field in the editor must clear the existing BC override too,
    // otherwise the old identity persists on already-open tabs.
    if (location) {
      try {
        top.languageOverride = location.languages?.length
          ? location.languages.join(",")
          : "";
      } catch (e) {
        Cu.reportError(`ProfileSyncAdapter: languageOverride failed: ${e}`);
      }
      try {
        top.timezoneOverride = location.timezone || "";
      } catch (e) {
        Cu.reportError(`ProfileSyncAdapter: timezoneOverride failed: ${e}`);
      }
    }
    if (device) {
      try {
        top.customUserAgent = device.userAgent || "";
      } catch (e) {
        Cu.reportError(`ProfileSyncAdapter: customUserAgent failed: ${e}`);
      }
      try {
        top.customPlatform = device.platform || "";
      } catch (e) {
        Cu.reportError(`ProfileSyncAdapter: customPlatform failed: ${e}`);
      }
      try {
        top.customOscpu = device.oscpu || "";
      } catch (e) {
        Cu.reportError(`ProfileSyncAdapter: customOscpu failed: ${e}`);
      }
    }
  },
  /**
   * Clear language, timezone, UA, platform, and oscpu overrides on the
   * top-level BrowsingContext. Empty values are the "no override" state and
   * reset the JS realm locale/timezone as well.
   */
  _clearBrowsingContextOverrides(bc) {
    let top = bc.top;
    let cleared = [
      ["languageOverride", ""],
      ["timezoneOverride", ""],
      ["customUserAgent", ""],
      ["customPlatform", ""],
      ["customOscpu", ""],
    ];
    for (let [field, value] of cleared) {
      try {
        top[field] = value;
      } catch (e) {
        Cu.reportError(
          `ProfileSyncAdapter: clearing ${field} failed: ${e}`
        );
      }
    }
  },
};
