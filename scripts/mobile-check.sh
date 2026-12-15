#!/usr/bin/env bash
# Run in a complete development checkout with a trusted Flutter toolchain.
set -euo pipefail
cd "$(dirname "$0")/../serevo"
flutter pub get
flutter analyze
flutter test
flutter build apk --debug
flutter devices
