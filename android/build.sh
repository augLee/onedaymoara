#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_HOME:?Set ANDROID_HOME to the Android SDK directory}"
: "${HARU_ORIGIN:?Set HARU_ORIGIN to the public HTTPS origin without a trailing slash}"
[[ "$HARU_ORIGIN" =~ ^https://[a-zA-Z0-9.-]+(:[0-9]+)?$ ]] || exit 2
tools="$ANDROID_HOME/build-tools/35.0.0"
platform="$ANDROID_HOME/platforms/android-35/android.jar"
export PATH="$JAVA_HOME/bin:$tools:$PATH"
umask 077
mkdir -p build .local
work=$(mktemp -d "$PWD/build/work.XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir -p "$work"/{res/values,classes,dex}
printf '<resources><string name="origin">%s</string></resources>' "$HARU_ORIGIN" > "$work/res/values/server.xml"
aapt2 compile --dir res -o "$work/res.zip"
aapt2 compile --dir "$work/res" -o "$work/local.zip"
aapt2 link -I "$platform" --manifest AndroidManifest.xml --java "$work" -o "$work/base.apk" "$work/res.zip" "$work/local.zip"
cp "$work/kr/haru/moawidgets/R.java" build/R.java
javac -encoding UTF-8 -source 8 -target 8 -bootclasspath "$platform:$tools/core-lambda-stubs.jar" \
  -d "$work/classes" src/*.java "$work/kr/haru/moawidgets/R.java"
jar cf "$work/classes.jar" -C "$work/classes" .
d8 --lib "$platform" --min-api 26 --output "$work/dex" "$work/classes.jar"
jar uf "$work/base.apk" -C "$work/dex" classes.dex
zipalign -f 4 "$work/base.apk" "$work/aligned.apk"
if [[ ! -f .local/widgets.jks ]]; then
  openssl rand -hex 32 > .local/pass
  keytool -genkeypair -keystore .local/widgets.jks -storepass:file .local/pass \
    -keypass:file .local/pass -alias widgets -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=HaruMoa Widgets'
fi
apksigner sign --ks .local/widgets.jks --ks-pass file:.local/pass --out build/HaruMoa.apk "$work/aligned.apk"
apksigner verify --verbose build/HaruMoa.apk
