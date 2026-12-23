#!/usr/bin/env bash
# Builds the Mac installers for the version tag at HEAD, signs them with the Developer ID
# certificate, has Apple notarize them, checks the result the way Gatekeeper will, uploads them to
# the draft GitHub Release that CI created for the tag, and publishes the release once CI has added
# the Windows installer too.
#
# One-time setup on the Mac that makes releases:
#   - a "Developer ID Application" certificate (with its private key) in the login keychain
#   - Apple notarization credentials saved as:  xcrun notarytool store-credentials distill-notary
#
# Usage: push the tag first (git push origin vX.Y.Z), then
#   DISTILL_SEC_EMAIL=you@example.com scripts/release-mac.sh
# (the email is only used by the packaged-app test's SEC requests; without it that test is skipped).
set -euo pipefail
cd "$(dirname "$0")/.."

REPO=jordanpritchard/distill
PROFILE=distill-notary
fail() { echo "✗ $*" >&2; exit 1; }
step() { echo; echo "== $*"; }

step "Checking the tag, the files and the signing setup"
tag=$(git describe --exact-match --tags HEAD 2>/dev/null) || fail "HEAD has no version tag."
[ -z "$(git status --porcelain)" ] || fail "There are uncommitted changes."
[ "v$(node -p 'require("./package.json").version')" = "$tag" ] || fail "package.json version doesn't match $tag."
[ "$(git ls-remote --tags origin "refs/tags/$tag" | cut -f1)" = "$(git rev-parse "$tag")" ] ||
  fail "Tag $tag isn't on GitHub yet (git push origin $tag)."
security find-identity -v -p codesigning | grep -q '"Developer ID Application: ' ||
  fail "No Developer ID Application certificate in the keychain."
xcrun notarytool history --keychain-profile "$PROFILE" >/dev/null ||
  fail "No notarization credentials (xcrun notarytool store-credentials $PROFILE)."
echo "✓ $tag"

step "Building, signing and notarizing (Apple's check usually takes a few minutes per installer)"
rm -rf dist
APPLE_KEYCHAIN_PROFILE="$PROFILE" npm run build:mac

step "Checking each installer the way Gatekeeper will"
for arch in arm64 x64; do
  dmg="dist/Distill-mac-$arch.dmg"
  [ -f "$dmg" ] || fail "$dmg is missing."
  mnt=$(mktemp -d)
  hdiutil attach -nobrowse -readonly -mountpoint "$mnt" "$dmg" >/dev/null
  app="$mnt/Distill.app"
  # Each tool's output is saved before searching it: with pipefail, `tool | grep -q` fails whenever grep
  # stops reading early and the tool gets a broken pipe.
  ok=1
  sig=$(codesign -dvv "$app" 2>&1) || ok=0
  gk=$(spctl --assess --type execute -vv "$app" 2>&1) || ok=0
  codesign --verify --deep --strict "$app" || ok=0
  grep -q '^Authority=Developer ID Application: ' <<<"$sig" || ok=0
  grep -q 'flags=0x10000(runtime)' <<<"$sig" || ok=0
  xcrun stapler validate -q "$app" || ok=0
  grep -q 'source=Notarized Developer ID' <<<"$gk" || ok=0
  hdiutil detach "$mnt" >/dev/null
  rmdir "$mnt"
  [ "$ok" = 1 ] || fail "$dmg: the app inside isn't properly signed, notarized and stapled."
  echo "✓ $dmg: Developer ID signature, hardened runtime, notarized, ticket stapled"
done

native=$([ "$(uname -m)" = arm64 ] && echo dist/mac-arm64 || echo dist/mac)
if [ -n "${DISTILL_SEC_EMAIL:-}" ]; then
  step "Running the packaged-app test ($native)"
  DISTILL_PACKAGED_APP="$native/Distill.app/Contents/MacOS/Distill" npx playwright test packaged
else
  echo "! DISTILL_SEC_EMAIL not set: packaged-app test skipped."
fi

step "Uploading to the $tag release"
for _ in $(seq 60); do gh release view "$tag" --repo "$REPO" >/dev/null 2>&1 && break; sleep 10; done
gh release view "$tag" --repo "$REPO" >/dev/null 2>&1 || fail "CI hasn't created the $tag release."
gh release upload "$tag" dist/Distill-mac-arm64.dmg dist/Distill-mac-x64.dmg --repo "$REPO" --clobber

step "Waiting for CI to add the Windows installer, read-me and license"
need="Distill-Read-Me.html Distill-Setup.exe Distill-mac-arm64.dmg Distill-mac-x64.dmg LICENSE.txt"
have=""
for _ in $(seq 120); do
  have=$(gh release view "$tag" --repo "$REPO" --json assets --jq '[.assets[].name] | sort | join(" ")')
  [ "$have" = "$need" ] && break
  sleep 15
done
[ "$have" = "$need" ] || fail "The release has: $have (expected: $need)."

step "Publishing"
gh release edit "$tag" --repo "$REPO" --draft=false --latest >/dev/null
for name in Distill-mac-arm64.dmg Distill-mac-x64.dmg Distill-Setup.exe; do
  code=$(curl -sL -r 0-0 -o /dev/null -w '%{http_code}' "https://github.com/$REPO/releases/latest/download/$name")
  [ "$code" = 206 ] || [ "$code" = 200 ] || fail "Download link for $name answers $code."
  echo "✓ distill-tool.com download: $name"
done
echo; echo "Released $tag: https://github.com/$REPO/releases/tag/$tag"
