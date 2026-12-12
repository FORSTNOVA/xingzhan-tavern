"""Build verified Android chat upgrades for the bundled and previously patched sources."""

import argparse
import difflib
import hashlib
import io
import re
import zipfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SLIM_2_SHA256 = "83a2b53bc130fd9c2671c67288b9f2bfe8b92a9f9329d107c17e515f4c76b16e"
V030_SHA256 = "d1439cde2dcaaf870acc2fb1c695d379b13671c7e55eaae813b48c60a555583b"
TARGETS = {
    "public/script.js": "955c603d0bad84bac5a716f0818d85c2543e44d4c43878e0d63ef1e55ca91855",
    "public/scripts/openai.js": "0b77c30282825540265d5a09e681e5ccacf6760b05111ec880ffe237a9250604",
    "src/endpoints/backends/chat-completions.js": "53f429859efcfb29dd8becfebf7ff0ae49256ea795a0c81c320930fab5a407e7",
    "src/util.js": "caf7ccf13d1d0ebbef0e2f1e2780a458ded64706de93d989dd1256889c43791b",
    "src/prompt-converters.js": "eadc6ccd7961273c887c0986c2ed1ffe61e2e7da03f83afeb8ba4dc5a5041a13",
}


def normalize(data):
    return re.sub(rb"\r+\n", b"\n", data).decode("utf-8")


def digest(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def lines(text):
    # Split only on LF; template literals may contain other Unicode line separators.
    return [line + "\n" for line in text[:-1].split("\n")]


def section(name, before, after):
    if not (before.endswith("\n") and after.endswith("\n")):
        raise ValueError(f"Expected a newline-terminated source: {name}")
    header = f"diff --git a/{name} b/{name}\nindex {digest(before)}..{digest(after)}\n"
    return header + "".join(difflib.unified_diff(lines(before), lines(after), f"a/{name}", f"b/{name}"))


def reconstruct(before, hunk):
    source = before.split("\n")
    result = []
    cursor = 0
    for line in hunk:
        if line.startswith("@@ "):
            start = int(re.match(r"@@ -(\d+)", line)[1]) - 1
            result.extend(source[cursor:start])
            cursor = start
        elif line.startswith("+"):
            result.append(line[1:])
        elif line.startswith((" ", "-")):
            if source[cursor] != line[1:]:
                raise ValueError("Released patch context mismatch")
            if line.startswith(" "):
                result.append(source[cursor])
            cursor += 1
    return "\n".join(result + source[cursor:])


def read_overlay(apk_path, expected_hash):
    if hashlib.sha256(apk_path.read_bytes()).hexdigest() != expected_hash:
        raise ValueError(f"Unexpected reference APK: {apk_path}")
    with zipfile.ZipFile(apk_path) as apk:
        return normalize(apk.read("assets/android-chat.patch"))


def generate(apk_path, v030_path):
    overlays = [read_overlay(apk_path, SLIM_2_SHA256), read_overlay(v030_path, V030_SHA256)]
    with zipfile.ZipFile(v030_path) as apk, zipfile.ZipFile(io.BytesIO(apk.read("assets/tavern.zip"))) as tavern:
        original = {name: normalize(tavern.read(name)) for name in TARGETS}
    variants = {name: {digest(text): text} for name, text in original.items()}
    for name, text in original.items():
        if digest(text) != TARGETS[name]:
            raise ValueError("Unexpected bundled source: " + name)
    for old_patch in overlays:
        collect_variants(old_patch, variants)
    sections = []
    for name, versions in variants.items():
        after = normalize((ROOT / "vendor" / "SillyTavern" / name).read_bytes())
        if original[name] == after:
            raise ValueError("Expected a modified vendor source: " + name)
        sections.extend(section(name, before, after) for before in versions.values() if before != after)
    return "".join(sections)


def collect_variants(old_patch, variants):
    for part in re.split(r"^diff --git ", old_patch, flags=re.MULTILINE)[1:]:
        _, hashes, old_file, _, *hunk = part.split("\n")
        name = old_file.removeprefix("--- a/")
        source_hash, target_hash = hashes.removeprefix("index ").split("..")
        before = variants[name][source_hash]
        installed = reconstruct(before, hunk)
        if digest(installed) != target_hash:
            raise ValueError("Unexpected reconstructed source: " + name)
        variants[name][target_hash] = installed


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("previous_apk", type=Path, help="Verified original slim-local.2 APK")
    parser.add_argument("v030_apk", type=Path, help="Published v0.3.0 APK")
    parser.add_argument("--check", action="store_true", help="Compare the generated patch without writing")
    args = parser.parse_args()
    patch = generate(args.previous_apk, args.v030_apk)
    asset = ROOT / "app/src/main/assets/android-chat.patch"
    if args.check:
        if normalize(asset.read_bytes()) != patch:
            raise SystemExit("The Android chat patch differs from the vendor sources.")
    else:
        asset.write_bytes(patch.encode("utf-8"))
    print(f"Verified {len(TARGETS)} patch inputs ({len(patch.encode('utf-8'))} patch bytes).")
