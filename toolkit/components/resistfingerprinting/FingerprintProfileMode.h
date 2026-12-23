/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

#ifndef mozilla_FingerprintProfileMode_h
#define mozilla_FingerprintProfileMode_h

#include <cstdint>

#include "nsRFPService.h"

namespace mozilla {

// Profile (container) mode only spoofs tabs that actually belong to a
// container (userContextId != 0). Non-container tabs (userContextId == 0) are
// treated as stock Firefox, even while container/Privacy Mode is active.
// If RFP (a higher-priority protection type) is enabled, it must not be
// suppressed here.
inline bool IsProfileProtectionDisabledForUserContext(bool aIsPrivateMode,
                                                      uint32_t aUserContextId) {
  return aUserContextId == 0 && nsRFPService::IsProfileModeEnabled() &&
         !nsRFPService::IsRFPPrefEnabled(aIsPrivateMode);
}

}  // namespace mozilla

#endif  // mozilla_FingerprintProfileMode_h
