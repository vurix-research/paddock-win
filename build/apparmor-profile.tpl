abi <abi/4.0>,
include <tunables/global>

# Ubuntu 24.04+: lets Chromium's sandbox create user namespaces. Attached to the launcher and to Electron itself (${executable}.bin).
profile "${executable}" "/opt/${sanitizedProductName}/${executable}{,.bin}" flags=(unconfined) {
  userns,

  # Site-specific additions and overrides. See local/README for details.
  include if exists <local/${executable}>
}
