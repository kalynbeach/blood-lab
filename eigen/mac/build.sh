set -eu
cd "$(dirname "$0")/.."
app=build/Eigen.app
contents="$app/Contents"
mkdir -p "$contents/MacOS" "$contents/Resources"
swiftc -swift-version 6 -O -whole-module-optimization -target arm64-apple-macosx15.0 \
  -import-objc-header build/eigen.h mac/*.swift build/libeigen.a -o "$contents/MacOS/Eigen"
cp ../plasma/panel/fonts/DepartureMono-Regular.otf ../plasma/panel/fonts/OFL.txt "$contents/Resources/"
sed 's/viewBox=/width="64" height="64" viewBox=/' web/site/mark.svg > build/mark.svg
sips -s format png build/mark.svg --out "$contents/Resources/mark.png" >/dev/null
mkdir -p build/Eigen.iconset
sed 's/viewBox="0 0 32 32"/width="1024" height="1024" viewBox="-10 -10 52 52"/;s|<path|<rect x="-5" y="-5" width="42" height="42" rx="9" fill="#101013"/><path|' web/site/mark.svg > build/Eigen.svg
for size in 16 32 128 256 512; do
  file="build/Eigen.iconset/icon_${size}x${size}"
  sips -s format png -Z "$size" build/Eigen.svg --out "$file.png" >/dev/null
  sips -s format png -Z "$((size * 2))" build/Eigen.svg --out "$file@2x.png" >/dev/null
done
iconutil -c icns build/Eigen.iconset -o "$contents/Resources/Eigen.icns"
cat > "$contents/Info.plist" <<'PLIST'
{
  "CFBundleName": "Eigen",
  "CFBundleExecutable": "Eigen",
  "CFBundleIdentifier": "lab.blood.eigen",
  "CFBundleIconFile": "Eigen",
  "CFBundleVersion": "1",
  "CFBundleShortVersionString": "0.1.0",
  "CFBundlePackageType": "APPL",
  "LSMinimumSystemVersion": "15.0",
  "NSPrincipalClass": "NSApplication",
  "ATSApplicationFontsPath": "."
}
PLIST
plutil -convert xml1 "$contents/Info.plist"
codesign --force --sign - "$app"
codesign --verify --strict "$app"
