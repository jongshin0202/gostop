#!/bin/bash
# Local operator only; never place private key or token in Drive.
set -euo pipefail
umask 077
HERE="$(cd "$(dirname "$0")" && pwd)"
# Keep the legacy pair for decryption only. Never overwrite it or use it for new exports.
BASE="$HOME/GoStopRecovery/isolated-v2"
KEY="$BASE/recovery-private.pem"
CERT="$BASE/recovery-public.pem"
if [[ "$(uname -s)" != Darwin ]]; then
  echo "This helper is for macOS. Use the manual runbook on other platforms."; exit 2
fi
if ! fdesetup status | grep -q '^FileVault is On'; then
  echo "FileVault must be on before using this helper. No data exported."; exit 2
fi
if ! command -v brew >/dev/null || ! command -v python3 >/dev/null; then
  echo "Install Homebrew and Python 3 first; no data exported."; exit 2
fi
# Use the verified Homebrew trust bundle even in a fresh Terminal session.
CA_BUNDLE="$(brew --prefix)/etc/ca-certificates/cert.pem"
if [[ -z "${SSL_CERT_FILE:-}" && -s "$CA_BUNDLE" ]]; then
  export SSL_CERT_FILE="$CA_BUNDLE"
fi
OPENSSL="$(brew --prefix openssl@3)/bin/openssl"
if [[ ! -x "$OPENSSL" ]]; then
  echo 'Install OpenSSL 3 with: brew install openssl@3'; exit 2
fi
if [[ -L "$HOME/GoStopRecovery" || -L "$BASE" || -L "$KEY" || -L "$CERT" ]]; then
  echo "Recovery paths must be local directories and regular files."; exit 2
fi
mkdir -p "$BASE"
chmod 700 "$BASE"
if [[ ! -e "$KEY" && ! -e "$CERT" ]]; then
  echo "Create a passphrase-protected recovery key. Keep the passphrase separate from Google Drive."
  "$OPENSSL" req -x509 -newkey rsa:3072 -sha256 -days 365 -subj '/CN=GoStop Recovery' -keyout "$KEY" -out "$CERT"
elif [[ ! -f "$KEY" || ! -f "$CERT" ]]; then
  echo "Recovery key or certificate is missing. Do not regenerate over an existing key."; exit 2
fi
# Confirm a usable encrypted private key and matching certificate before any API call.
if ! grep -qx -- '-----BEGIN ENCRYPTED PRIVATE KEY-----' "$KEY"; then
  echo "An encrypted recovery key is required."; exit 2
fi
echo "Confirm your new local key passphrase to check the recovery pair."
KEY_PUBLIC="$("$OPENSSL" pkey -in "$KEY" -pubout)"
CERT_PUBLIC="$("$OPENSSL" x509 -in "$CERT" -pubkey -noout)"
if [[ -z "$KEY_PUBLIC" || "$KEY_PUBLIC" != "$CERT_PUBLIC" ]]; then
  echo "Key mismatch. No export attempted."; exit 2
fi
if [[ -f "$HOME/GoStopRecovery/recovery-public.pem" ]]; then
  OLD_PUBLIC="$("$OPENSSL" x509 -in "$HOME/GoStopRecovery/recovery-public.pem" -pubkey -noout)"
  if [[ "$KEY_PUBLIC" == "$OLD_PUBLIC" ]]; then
    echo "The legacy key cannot protect new backups."; exit 2
  fi
fi
ARCHIVE="$BASE/pre-v1-$(date +%Y%m%d-%H%M%S).tar.cms"
python3 "$HERE/export-live-recovery.py" --openssl "$OPENSSL" --recipient "$CERT" --output "$ARCHIVE"
echo "Enter the recovery-key passphrase for local verification."
python3 "$HERE/verify-live-recovery.py" --openssl "$OPENSSL" --archive "$ARCHIVE" --recipient "$CERT" --private-key "$KEY" --encrypted-workdir "$BASE"
echo "Verification passed. Upload ONLY this encrypted file to the private Drive folder:"
echo "$ARCHIVE"
echo "Keep the private key and passphrase separately protected. Revoke the Cloudflare export token."
