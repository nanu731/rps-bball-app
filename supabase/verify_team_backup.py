"""Decrypt and verify a downloaded TeamStats archive in a fresh private directory."""
import argparse
import json
import os
from pathlib import Path
import re
import shutil
import tarfile
import tempfile
from uuid import UUID

from team_backup import BackupError, CAP, command, digest


def verify(archive, key, team, expected_hash, destination):
    parent = destination.parent
    if parent.is_symlink() or parent.stat().st_uid != os.getuid() or parent.stat().st_mode & 0o077:
        raise BackupError("private recovery directory required")
    if destination.exists() or destination.is_symlink():
        raise BackupError("fresh recovery destination required")
    if archive.stat().st_size > CAP or digest(archive) != expected_hash:
        raise BackupError("download differs from verified Drive file")
    with tempfile.TemporaryDirectory(dir=parent) as staging:
        root = Path(staging)
        plain = root / "decrypted.tar"
        command(["openssl", "cms", "-decrypt", "-binary", "-inform", "DER", "-inkey", str(key),
                 "-in", str(archive), "-out", str(plain)])
        output = root / "verified"
        output.mkdir(mode=0o700)
        with tarfile.open(plain, "r:") as tar:
            for member in tar:
                if (not member.isreg() or member.size < 0 or member.size > archive.stat().st_size
                        or not re.fullmatch(r"manifest\.json|application\.dump|managed-rows\.dump|object-[0-9]+", member.name)):
                    raise BackupError("invalid archive member")
                with (output / member.name).open("xb") as f:
                    shutil.copyfileobj(tar.extractfile(member), f)
        manifest = json.loads((output/"manifest.json").read_text())
        if manifest["format"] != 1 or manifest["team"] != str(UUID(team)):
            raise BackupError("unexpected team or backup format")
        files = manifest["files"]
        names = {"application.dump", "managed-rows.dump"}
        keys = set()
        for i, obj in enumerate(manifest["objects"]):
            name = f"object-{i}"
            path = obj["name"]
            if (obj["file"] != name or path in keys or any(p in ("", ".", "..") for p in path.split("/"))
                    or (output/name).stat().st_size != obj["size"]
                    or (obj["expected_sha"] and obj["expected_sha"] != files[name])):
                raise BackupError("invalid attachment inventory")
            names.add(name)
            keys.add(path)
        if set(files) != names or {p.name for p in output.iterdir()} != names | {"manifest.json"}:
            raise BackupError("archive inventory mismatch")
        if any(digest(output/name) != files[name] for name in names):
            raise BackupError("archived file checksum mismatch")
        for name in ("application.dump", "managed-rows.dump"):
            command(["pg_restore", "--list", str(output/name)])
        output.rename(destination)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("private_key", type=Path)
    parser.add_argument("team_id")
    parser.add_argument("sha256")
    parser.add_argument("new_directory", type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    verify(args.archive, args.private_key, args.team_id, args.sha256, args.new_directory)
    print("Archive contents verified. Database restore is a separate step.")
