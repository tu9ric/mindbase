#!/bin/bash
set -e
cd "$(dirname "$0")"
b=android-15
j=android-35/android.jar
rm -rf classes dex
mkdir -p ../outputs
if [ ! -f pass ]; then (umask 077; openssl rand -hex 24 > pass); fi
mkdir -p classes dex
$b/aapt package -f -M src/AndroidManifest.xml -S src/res -A src/web -I "$j" -F temp.apk
javac -source 8 -target 8 -bootclasspath "$b/core-lambda-stubs.jar:$j" -d classes src/Main.java
$b/d8 --min-api 26 --lib "$j" --output dex classes/org/linea/notes/*.class
(cd dex && zip -q ../temp.apk classes.dex)
$b/zipalign -f 4 temp.apk aligned.apk
if [ ! -f linea.jks ];then keytool -genkeypair -keystore linea.jks -storepass "$(cat pass)" -alias linea -dname CN=Linea -keyalg RSA -validity 10000;fi
$b/apksigner sign --ks linea.jks --ks-pass file:pass --out ../outputs/mindbase.apk aligned.apk
