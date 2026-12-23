#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
./build.sh
dir="$PWD/build/device"
mkdir -p "$dir/classes/com/android/tools"
mvn -q -f tests/device/pom.xml dependency:copy-dependencies -DoutputDirectory="$dir/deps"
for archive in "$dir"/deps/*.aar; do
  unzip -p "$archive" classes.jar > "${archive%.aar}.jar"
done
cat > "$dir/classes/com/android/tools/test_config.properties" <<PROPS
android_merged_manifest=$PWD/AndroidManifest.xml
android_merged_resources=$PWD/res
android_resource_apk=$PWD/build/HaruMoa.apk
android_custom_package=kr.haru.moawidgets
PROPS
javac -encoding UTF-8 -cp "$dir/deps/*" -d "$dir/classes" src/*.java build/R.java tests/device/DeviceTest.java
java -Drobolectric.dependency.repo.url=https://repo.maven.apache.org/maven2 \
  -Dpreview="$PWD/preview" -cp "$dir/classes:$dir/deps/*" org.junit.runner.JUnitCore kr.haru.moawidgets.DeviceTest
