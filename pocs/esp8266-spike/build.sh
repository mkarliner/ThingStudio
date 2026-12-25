#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# pocs/esp8266-spike/build.sh <work_dir>
#
# Builds the spike's ESP8266 image from GitHub sources only. Linux x86-64: the compiler is NodeMCU's prebuilt GCC 4.8.5.
# Needs git, make, gcc, python3, node, xz and patch. Output: <work_dir>/thingstudio-esp8266-spike.bin and
# <work_dir>/micropython-stock-same-toolchain.bin. The pins matter: README.md, "What went wrong first".
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
mkdir -p "${1:?usage: build.sh <work_dir>}"
W="$(cd "$1" && pwd)"
J="-j$(nproc)"

fetch() {
    [ -d "$W/$1" ] && return
    git init -q "$W/$1"
    git -C "$W/$1" fetch -q --depth 1 "https://github.com/$2.git" "$3"
    git -C "$W/$1" checkout -q FETCH_HEAD
}
fetch micropython micropython/micropython refs/tags/v1.29.0
fetch nonos espressif/ESP8266_NONOS_SDK 61248df5f6d45d130313b412f7492f581fd4cadf
fetch lwip pfalcon/esp-open-lwip 8c39d2179a273553466043f388772abb6251a4ca
fetch opensdk pfalcon/esp-open-sdk c70543e57fb18e5be0315aa217bca27d0e26d23d
fetch hal tommie/lx106-hal e4bcc63c9c016e4f8848e7e8f512438ca857531d
if [ ! -d "$W/gcc" ]; then
    git clone -q --filter=blob:none --no-checkout https://github.com/nodemcu/nodemcu-firmware.git "$W/nodemcu"
    git -C "$W/nodemcu" show 2d958750b56fc60297f564b4ec303e47928b5927:tools/esp-open-sdk.tar.xz > "$W/gcc.tar.xz"
    echo "f5d8062a5465336f01bd9f1a73a1550134ace09b0c2b3d3a70a89c81dc7e1270  $W/gcc.tar.xz" | sha256sum -c -
    mkdir "$W/gcc" && tar xJf "$W/gcc.tar.xz" -C "$W/gcc"
fi
export PATH="$W/gcc/esp-open-sdk/xtensa-lx106-elf/bin:$PATH"

# The SDK as esp-open-sdk lays it out: patched headers, libcrypto folded into libwpa, one function added to libmain.
S="$W/sdk/usr"
rm -rf "$W/sdk" && mkdir -p "$S"
cp -r "$W/nonos/include" "$W/nonos/lib" "$S/"
printf '#undef ESP_SDK_VERSION\n#define ESP_SDK_VERSION 020100\n' >> "$S/include/esp_sdk_ver.h"
( cd "$S" && patch -s -p1 < "$W/opensdk/c_types-c99_sdk_2.patch" )
( cd "$S/lib" && mkdir tmp && cd tmp && xtensa-lx106-elf-ar x ../libcrypto.a && cd .. && xtensa-lx106-elf-ar rs libwpa.a tmp/*.o )
xtensa-lx106-elf-gcc -O2 -I"$S/include" -c -o "$W/rf_cal.o" "$W/opensdk/user_rf_cal_sector_set.c"
xtensa-lx106-elf-ar r "$S/lib/libmain.a" "$W/rf_cal.o"
cp -r "$W/hal/include/xtensa" "$S/include/"
make -C "$W/lwip" -f Makefile.open clean >/dev/null
make -C "$W/lwip" -f Makefile.open CFLAGS_EXTRA="-I$S/include" "$J" >/dev/null
cp "$W/lwip/liblwip_open.a" "$S/lib/"
( cd "$W/lwip/include" && cp -r arch lwip netif lwipopts.h "$S/include/" )

M="$W/micropython"
make -C "$M/mpy-cross" "$J" >/dev/null
make -C "$M/ports/esp8266" submodules >/dev/null
port() { make -C "$M/ports/esp8266" "$J" ESP_SDK="$S" CFLAGS_EXTRA="-Wno-error" "$@" >/dev/null; }
git -C "$M" checkout -q -- extmod ports/esp8266
port BUILD=build-stock
cp "$M/ports/esp8266/build-stock/firmware.bin" "$W/micropython-stock-same-toolchain.bin"

python3 "$HERE/stage.py" "$W/stage"
cat > "$W/manifest.py" <<EOF
include("\$(PORT_DIR)/boards/manifest.py")
include("\$(MPY_DIR)/extmod/asyncio")
freeze("$W/stage")
EOF
git -C "$M" apply "$HERE/micropython.patch"
rm -rf "$M/ports/esp8266/build-ts"
port BUILD=build-ts FROZEN_MANIFEST="$W/manifest.py"
cp "$M/ports/esp8266/build-ts/firmware.bin" "$W/thingstudio-esp8266-spike.bin"
ls -l "$W"/*.bin
