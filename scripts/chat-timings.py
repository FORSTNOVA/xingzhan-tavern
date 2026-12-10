"""Show the latest click-to-first-text stages recorded on one connected Android device."""
import argparse
import json
import os
import re
import shutil
import subprocess
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("serial", help="ADB serial from adb devices")
    parser.add_argument("--adb", help="Path to platform-tools/adb")
    parser.add_argument("--count", type=int, default=3)
    args = parser.parse_args()
    sdk = os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT") or Path.home() / "AppData/Local/Android/Sdk"
    adb = args.adb or shutil.which("adb") or str(Path(sdk) / "platform-tools/adb.exe")
    command = [adb, "-s", args.serial]
    subprocess.run([*command, "shell", "true"], check=True)
    logs = [
        ["logcat", "-d", "-s", "TavernWeb:I", "*:S", "-e", "TavernTiming"],
        ["shell", "run-as", "cn.jiuguan.probe", "grep", "-F", "TavernTiming", "files/tavern/android-node.log"],
    ]
    traces = {}
    for source in logs:
        result = subprocess.run(command + source, capture_output=True, encoding="utf-8", errors="replace")
        if result.returncode and not (source[0] == "shell" and result.returncode == 1 and not result.stderr.strip()):
            raise SystemExit(result.stderr.strip() or f"ADB returned {result.returncode}")
        for line in result.stdout.splitlines():
            found = re.search(r"\[TavernTiming(UI)?\]\s+(\{.*\})\s*$", line)
            if found:
                record = json.loads(found[2])
                events = traces.setdefault(record["id"], {})
                if found[1]:
                    events.update(record["events"])
                else:
                    events[record["stage"]] = record["at"]
    recent = sorted(((v["send_click"], k, v) for k, v in traces.items() if "send_click" in v), reverse=True)
    if not recent:
        print("No recorded send clicks in the current WebView log.")
    for start, key, events in recent[:max(0, args.count)]:
        print(key)
        for stage, at in sorted(events.items(), key=lambda item: item[1]):
            print(f"  {at - start:>7} ms  {stage}")


if __name__ == "__main__":
    main()
