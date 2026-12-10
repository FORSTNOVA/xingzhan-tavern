"""Build the Android chat upgrade patch for original and slim-local.2 installations."""

import argparse
import difflib
import hashlib
import io
import re
import zipfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SLIM_2_SHA256 = "83a2b53bc130fd9c2671c67288b9f2bfe8b92a9f9329d107c17e515f4c76b16e"
TARGETS = {
    "public/script.js": "955c603d0bad84bac5a716f0818d85c2543e44d4c43878e0d63ef1e55ca91855",
    "public/scripts/openai.js": "0b77c30282825540265d5a09e681e5ccacf6760b05111ec880ffe237a9250604",
    "src/endpoints/backends/chat-completions.js": "53f429859efcfb29dd8becfebf7ff0ae49256ea795a0c81c320930fab5a407e7",
    "src/util.js": "caf7ccf13d1d0ebbef0e2f1e2780a458ded64706de93d989dd1256889c43791b",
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


def generate(apk_path):
    if hashlib.sha256(apk_path.read_bytes()).hexdigest() != SLIM_2_SHA256:
        raise ValueError("Use the released slim-local.2 APK so both supported source versions can be verified.")
    with zipfile.ZipFile(apk_path) as apk, zipfile.ZipFile(io.BytesIO(apk.read("assets/tavern.zip"))) as tavern:
        original = {name: normalize(tavern.read(name)) for name in TARGETS}
        old_patch = normalize(apk.read("assets/android-chat.patch"))
    sections = []
    # Reconstruct the .2 installation from its original sources and signed overlay.
    for part in re.split(r"^diff --git ", old_patch, flags=re.MULTILINE)[1:]:
        _, hashes, old_file, _, *hunk = part.split("\n")
        name = old_file.removeprefix("--- a/")
        before = original[name]
        installed = reconstruct(before, hunk)
        if digest(before) != TARGETS[name] or hashes != f"index {digest(before)}..{digest(installed)}":
            raise ValueError("Unexpected original or reconstructed .2 source: " + name)
        after = normalize((ROOT / "vendor" / "SillyTavern" / name).read_bytes())
        if before == after:
            raise ValueError("Expected a modified vendor source: " + name)
        sections.append(section(name, before, after))
        if installed != after:
            sections.append(section(name, installed, after))
    return "".join(sections)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("previous_apk", type=Path, help="Verified original slim-local.2 APK")
    parser.add_argument("--check", action="store_true", help="Compare the generated patch without writing")
    args = parser.parse_args()
    patch = generate(args.previous_apk)
    asset = ROOT / "app/src/main/assets/android-chat.patch"
    if args.check:
        if normalize(asset.read_bytes()) != patch:
            raise SystemExit("The Android chat patch differs from the vendor sources.")
    else:
        asset.write_bytes(patch.encode("utf-8"))
    print(f"Verified {len(TARGETS)} patch inputs ({len(patch.encode('utf-8'))} patch bytes).")
