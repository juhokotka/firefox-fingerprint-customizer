/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { IPCheckService } from "moz-src:///browser/components/ipcheck/IPCheckService.sys.mjs";

export class IPCheckParent extends JSProcessActorParent {
  receiveMessage(message) {
    if (message.name === "IPCheck:ContentRequest") {
      let userContextId = message.data?.userContextId ?? 0;
      IPCheckService.noteContentRequest(userContextId);
    }
  }
}
