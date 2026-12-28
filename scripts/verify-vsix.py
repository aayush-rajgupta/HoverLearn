"""Check a locally built VSIX without extracting or executing archive contents."""
from hashlib import sha256
import json
import re
from pathlib import Path
import sys
from xml.etree import ElementTree
from zipfile import ZipFile


def require(condition, message):
    if not condition:
        raise SystemExit(message)


manifest = json.loads(Path("package.json").read_text(encoding="utf8"))
package = Path(sys.argv[1] if len(sys.argv) > 1 else f"{manifest['name']}-{manifest['version']}.vsix")
files = {
    "ARCHITECTURE.md", "PRIVACY.md", "THIRD-PARTY-NOTICES.md",
    "resources/icon.png", "resources/hover.png", "resources/walkthrough.png",
    "node_modules/@babel/parser/LICENSE", "node_modules/@babel/parser/package.json",
    "node_modules/@babel/parser/lib/index.js",
}
# Derive runtime paths from source, never from a possibly stale build directory.
for path in Path("src").rglob("*.ts"):
    if path.parts[1] != "test" and not path.name.endswith(".d.ts"):
        files.add((Path("out") / path.relative_to("src").with_suffix(".js")).as_posix())
expected = {"extension/" + path for path in files}
expected.update({"[Content_Types].xml", "extension.vsixmanifest", "extension/package.json",
                 "extension/readme.md", "extension/changelog.md", "extension/LICENSE.txt"})
with ZipFile(package) as archive:
    actual = set(archive.namelist())
    require(len(actual) == len(archive.namelist()), "Duplicate VSIX paths")
    require(actual == expected, f"Unexpected {actual - expected}, missing {expected - actual}")
    require(all(item.file_size > 0 for item in archive.infolist()), "Empty VSIX entry")
    require(archive.testzip() is None, "VSIX CRC mismatch")
    for path in files:
        require(archive.read("extension/" + path) == Path(path).read_bytes(), f"Mismatch for {path}")
    # Guard the Copilot-only package against accidental transport or auth reintroduction.
    runtime = b"\n".join(archive.read(name) for name in actual if name.startswith("extension/out/"))
    forbidden = rb"""\b(?:fetch|XMLHttpRequest|WebSocket|SecretStorage|authentication|showInputBox)\b|\.secrets\b|require\(["'](?:node:)?(?:https?|net|tls|undici|axios)["']"""
    require(not re.search(forbidden, runtime), "Unexpected network or credential API in runtime")
    require(runtime.count(b".sendRequest(") == 1 and b"vendor: 'copilot'" in runtime,
            "Review the Copilot request boundary")
    require(archive.read("extension/LICENSE.txt") == Path("LICENSE").read_bytes(), "License mismatch")
    require(json.loads(archive.read("extension/package.json")) == manifest, "Manifest mismatch")
    identity = ElementTree.fromstring(archive.read("extension.vsixmanifest")).find(".//{*}Identity")
    for key, field in [("Publisher", "publisher"), ("Id", "name"), ("Version", "version")]:
        require(identity is not None and identity.get(key) == manifest[field], f"Wrong {key}")
    require("extension/" + manifest["main"].removeprefix("./") in actual, "Missing entry point")
    require("extension/" + manifest["icon"] in actual, "Missing icon")
digest = sha256(package.read_bytes()).hexdigest()
if len(sys.argv) > 2:
    require(sha256(Path(sys.argv[2]).read_bytes()).hexdigest() == digest, "VSIX rebuild differs")
print(f"Verified {len(actual)} entries in {package}, SHA-256 {digest}")
