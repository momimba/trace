#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
tools="${PLATFORM_TOOLS:-$PWD/build/toolchain}"
export PATH="$tools/rust/bin:$tools/llvm/bin:$PATH"
export CARGO_HOME="$PWD/build/cargo"
export CARGO_TARGET_DIR="$PWD/build/target"
export CARGO_TARGET_SBPFV3_SOLANA_SOLANA_LINKER="$tools/llvm/bin/ld.lld"
export CARGO_TARGET_SBPFV3_SOLANA_SOLANA_RUSTFLAGS="-C link-arg=-z -C link-arg=notext -C link-arg=--no-undefined-version -C link-arg=--entry=entrypoint"
cargo build --manifest-path program/Cargo.toml --release --target sbpfv3-solana-solana "$@"
llvm-objcopy --strip-all "$CARGO_TARGET_DIR/sbpfv3-solana-solana/release/draw_tomorrow.so" build/draw_tomorrow.so
ls -lh build/draw_tomorrow.so
shasum -a 256 build/draw_tomorrow.so
