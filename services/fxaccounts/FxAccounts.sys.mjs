/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Privacy Browser: Firefox Accounts (sign-in / sign-up / account sync) has
 * been removed entirely.
 *
 * This file is a deliberately minimal compatibility layer. A few
 * sign-in-unrelated call sites still reference
 * `resource://gre/modules/FxAccounts.sys.mjs` at compile time (for example
 * about:protections, TelemetryEnvironment, the Firefox Relay entry); they
 * only need a "never signed in" account object so they can safely take their
 * local branches.
 *
 * No network request is made here and no account state is ever created.
 */

const NOT_SIGNED_IN_ERROR = "USER_SIGNED_OUT";

function notSignedIn() {
  return Promise.reject(new Error(NOT_SIGNED_IN_ERROR));
}

const config = {
  async promiseConnectAccountURI() {
    return "";
  },
  async promiseEmailURI() {
    return "";
  },
  async promiseManageURI() {
    return "";
  },
  async promiseManageDevicesURI() {
    return "";
  },
  async promisePairingURI() {
    return "";
  },
  async promiseOAuthURI() {
    return "";
  },
  async promiseMetricsFlowURI() {
    return "";
  },
  async promiseForceSigninURI() {
    return "";
  },
  getSignedInUser() {
    return Promise.resolve(null);
  },
  resetCredentials() {},
};

const device = {
  get recentDeviceList() {
    return null;
  },
  get currentDeviceId() {
    return null;
  },
  getLocalName() {
    return "";
  },
  getLocalId() {
    return "";
  },
  async refreshDeviceList() {
    return null;
  },
};

const keys = {
  async hasKeysForScope() {
    return false;
  },
  async getKeysForScope() {
    return notSignedIn();
  },
};

const telemetry = {
  recordConnection() {},
  recordEvent() {},
  recordFlowEvent() {},
};

const commands = {
  closeTab: {
    isDeviceCompatible() {
      return false;
    },
    async send() {
      return notSignedIn();
    },
  },
  sendTab: {
    isDeviceCompatible() {
      return false;
    },
    async send() {
      return notSignedIn();
    },
  },
};

export class FxAccounts {
  static get config() {
    return config;
  }

  static async canConnectAccount() {
    return false;
  }

  get config() {
    return config;
  }

  get device() {
    return device;
  }

  get keys() {
    return keys;
  }

  get telemetry() {
    return telemetry;
  }

  get commands() {
    return commands;
  }

  async getSignedInUser() {
    return null;
  }

  async hasLocalSession() {
    return false;
  }

  async canConnectAccount() {
    return false;
  }

  async getOAuthToken() {
    return notSignedIn();
  }

  async removeCachedOAuthToken() {
    return undefined;
  }

  async listAttachedOAuthClients() {
    return [];
  }

  async activeSubscriptions() {
    return [];
  }

  async signOut() {
    return undefined;
  }

  async getProfile() {
    return null;
  }
}

const fxAccountsSingleton = new FxAccounts();

export function getFxAccountsSingleton() {
  return fxAccountsSingleton;
}
