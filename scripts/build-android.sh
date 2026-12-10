#!/usr/bin/env bash
set -euo pipefail

export ANDROID_HOME="${ANDROID_HOME:-/opt/android-sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"

echo "[RAHIM MONEY] 1/5 — Compilation du frontend web..."
npm run build

echo "[RAHIM MONEY] 2/5 — Synchronisation vers android/app/src/main/assets/public..."
rm -rf android/app/src/main/assets/public
mkdir -p android/app/src/main/assets/public
cp -R dist/* android/app/src/main/assets/public/

echo "[RAHIM MONEY] 3/5 — Vérification Java JDK 17+ & SDK Android..."
if ! command -v java >/dev/null 2>&1; then
  echo "Erreur : Java JDK 17+ requis pour compiler l'APK Android."
  exit 1
fi
if [ ! -d "$ANDROID_HOME/platforms/android-35" ]; then
  echo "Erreur : Android SDK platform-35 introuvable dans $ANDROID_HOME."
  exit 1
fi

echo "sdk.dir=$ANDROID_HOME" > android/local.properties

echo "[RAHIM MONEY] 4/5 — Compilation Gradle (APK Release signé, APK Test Debug, AAB Google Play)..."
cd android
chmod +x gradlew 2>/dev/null || true
./gradlew --no-daemon assembleRelease assembleDebug bundleRelease
cd ..

echo "[RAHIM MONEY] 5/5 — Publication des paquets dans public/downloads/..."
mkdir -p public/downloads

REL_APK="android/app/build/outputs/apk/release/app-release.apk"
DBG_APK="android/app/build/outputs/apk/debug/app-debug.apk"
REL_AAB="android/app/build/outputs/bundle/release/app-release.aab"

if [ -f "$REL_APK" ]; then
  cp "$REL_APK" public/downloads/rahim-money.apk
  echo "  -> Release APK signé : public/downloads/rahim-money.apk ($(du -h public/downloads/rahim-money.apk | cut -f1))"
fi
if [ -f "$DBG_APK" ]; then
  cp "$DBG_APK" public/downloads/rahim-money-debug.apk
  echo "  -> Test/Debug APK    : public/downloads/rahim-money-debug.apk ($(du -h public/downloads/rahim-money-debug.apk | cut -f1))"
fi
if [ -f "$REL_AAB" ]; then
  cp "$REL_AAB" public/downloads/rahim-money.aab
  echo "  -> Bundle Play Store : public/downloads/rahim-money.aab ($(du -h public/downloads/rahim-money.aab | cut -f1))"
fi
