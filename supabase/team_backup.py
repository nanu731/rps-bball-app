"""One pass of the private backup runner. Invoked by a timer on one school-managed host."""
import argparse
from contextlib import contextmanager
from datetime import datetime, time as clock_time, timedelta, timezone
from email.message import EmailMessage
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import smtplib
import ssl
import subprocess
import sys
import tarfile
import tempfile
import time
from urllib.error import HTTPError
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import build_opener, HTTPRedirectHandler, Request
from uuid import UUID
from zoneinfo import ZoneInfo


class BackupError(Exception):
    """Safe, stage-only error suitable for operator notifications."""


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


http = build_opener(NoRedirect)
DRIVE = "https://www.googleapis.com/drive/v3"
UPLOAD = "https://www.googleapis.com/upload/drive/v3/files"
FILE_FIELDS = "id,driveId,parents,trashed,size,sha256Checksum,mimeType,name"
CAP = 10_000_000_000


def atomic_json(path, data):
    tmp = path.with_suffix(".new")
    with tmp.open("w") as f:
        json.dump(data, f)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)


def command(args, **kwargs):
    try:
        return subprocess.run(args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL, check=True, timeout=900, **kwargs).stdout
    except (OSError, subprocess.SubprocessError) as error:
        tool = Path(args[0]).name
        stage = tool if tool in {"pg_dump", "psql", "pg_restore", "openssl"} else "backup helper"
        raise BackupError(f"{stage} failed") from error


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def query(sql, snapshot=None):
    if snapshot:
        if not re.fullmatch(r"[0-9A-Fa-f-]+", snapshot):
            raise BackupError("invalid database snapshot")
        sql = f"begin isolation level repeatable read read only; set transaction snapshot '{snapshot}'; {sql}; commit"
    return json.loads(command(["psql", "-XqAtw", "--set=ON_ERROR_STOP=1", "-c", sql]))


@contextmanager
def snapshot():
    with subprocess.Popen(["psql", "-XqAtw", "--set=ON_ERROR_STOP=1"], stdin=subprocess.PIPE,
                          stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True) as proc:
        try:
            proc.stdin.write("begin isolation level repeatable read read only; select pg_export_snapshot();\n")
            proc.stdin.flush()
            token = proc.stdout.readline().strip()
            if not re.fullmatch(r"[0-9A-Fa-f-]+", token):
                raise BackupError("database snapshot unavailable")
            yield token
        finally:
            proc.terminate()


def finishes(team, snap=None):
    # Counts per game (not a global sequence watermark) also catch out-of-order commits.
    return query(f"""select coalesce(jsonb_object_agg(game_id,n),'{{}}') from (
        select game_id,count(*) n from team_private.web_game_finishes
        where team_id='{UUID(team)}' group by game_id) g""", snap)


def night(now):
    local = now.astimezone(ZoneInfo("America/New_York"))
    return str(local.date() - timedelta(days=local.time() < clock_time(1, 15)))


def due(state, marks, date):
    if not state.get("night"):
        return "baseline", None
    if state["night"] < date:
        return "nightly", None
    for game, count in sorted(marks.items()):
        if state["games"].get(game) != count:
            return "game", game
    return None, None


def download_object(c, obj, destination):
    key = obj["name"]
    if any(p in ("", ".", "..") for p in key.split("/")):
        raise BackupError("unexpected storage key")
    url = f"https://{c['project_ref']}.supabase.co/storage/v1/object/authenticated/teamstats-private/{quote(key, safe='/')}"
    secret = os.environ["TEAMSTATS_STORAGE_KEY"]
    headers = {"apikey": secret}
    if not secret.startswith("sb_secret_"):
        headers["Authorization"] = "Bearer " + secret
    with http.open(Request(url, headers=headers), timeout=45) as response, destination.open("xb") as f:
        if response.status != 200:
            raise BackupError("storage download failed")
        remaining = obj["size"]
        while remaining:
            chunk = response.read(min(remaining, 1024 * 1024))
            if not chunk:
                raise BackupError("storage file incomplete")
            f.write(chunk)
            remaining -= len(chunk)
        if response.read(1):
            raise BackupError("storage size changed")
    actual = digest(destination)
    if obj["expected_sha"] and actual != obj["expected_sha"]:
        raise BackupError("storage checksum mismatch")
    return actual


def pack(c, folder, token):
    team = str(UUID(c["team_id"]))
    # This is a project-level archive. Refuse a shared/misaddressed database.
    if query("select coalesce(jsonb_agg(id),'[]') from public.teams", token) != [team]:
        raise BackupError("dedicated team database required")
    if query("select count(*) from storage.buckets where id <> 'teamstats-private' or public", token):
        raise BackupError("unreviewed storage bucket")
    objects = query("""select coalesce(jsonb_agg(jsonb_build_object(
      'name',o.name,'size',(o.metadata->>'size')::bigint,'type',o.metadata->>'mimetype',
      'version',o.version,'expected_sha',v.sha256) order by o.name),'[]')
      from storage.objects o left join team_private.file_uploads u on u.object_path=o.name
      left join public.file_resource_versions v on v.id=u.version_id
      where o.bucket_id='teamstats-private'""", token)
    if query("""select count(*) from team_private.file_uploads u join public.file_resource_versions v on v.id=u.version_id
        where u.state='stored' and v.sha256 is not null and not exists
        (select 1 from storage.objects o where o.bucket_id='teamstats-private' and o.name=u.object_path)""", token):
        raise BackupError("a recorded attachment is missing")
    if any(not isinstance(o["size"], int) or o["size"] < 0 or not o["version"] for o in objects):
        raise BackupError("storage inventory incomplete")
    limit = c["max_archive_bytes"]
    if sum(o["size"] for o in objects) > limit:
        raise BackupError("attachment budget exceeded")

    dump = ["pg_dump", "--no-password", "-Fc", "--snapshot", token]
    command(dump + ["-n", "public", "-n", "team_private", "-n", "supabase_migrations",
                    "-f", str(folder/"application.dump")])
    command(dump + ["--data-only", "-t", "auth.users", "-t", "auth.identities", "-t", "auth.mfa_factors",
                    "-t", "storage.buckets", "-f", str(folder/"managed-rows.dump")])
    for name in ("application.dump", "managed-rows.dump"):
        command(["pg_restore", "--list", str(folder/name)])
    # Session tokens and external provider credentials are not restored as working sessions.
    files = {n: digest(folder/n) for n in ("application.dump", "managed-rows.dump")}
    for i, obj in enumerate(objects):
        obj["file"] = f"object-{i}"
        files[obj["file"]] = download_object(c, obj, folder/obj["file"])
    # Replacements during download invalidate the generation, even for older files without stored hashes.
    live = query("""select coalesce(jsonb_object_agg(name,version),'{}') from storage.objects
                    where bucket_id='teamstats-private'""")
    if live != {o["name"]: o["version"] for o in objects}:
        raise BackupError("storage changed during capture")
    manifest = {"format": 1, "team": team, "files": files, "objects": objects}
    (folder/"manifest.json").write_text(json.dumps(manifest))
    archive = folder/"archive.tar"
    with tarfile.open(archive, "w") as tar:
        for name in [*files, "manifest.json"]:
            tar.add(folder/name, arcname=name)
    if archive.stat().st_size > limit:
        raise BackupError("archive budget exceeded")
    sealed = folder/"backup.cms"
    command(["openssl", "cms", "-encrypt", "-binary", "-aes-256-gcm", "-outform", "DER",
             "-in", str(archive), "-out", str(sealed), c["recipient_certificate"]])
    if sealed.stat().st_size > limit:
        raise BackupError("encrypted archive budget exceeded")
    return sealed


class Drive:
    def __init__(self, c):
        self.folder = c["drive_folder"]
        if not re.fullmatch(r"[\w-]+", self.folder, re.ASCII):
            raise BackupError("invalid Drive folder ID")
        helper = c["drive_token_command"]
        if not isinstance(helper, list) or not helper or not Path(helper[0]).is_absolute():
            raise BackupError("invalid school token helper")
        self.token = command(helper).decode().strip()
        if not self.token or any(char.isspace() for char in self.token):
            raise BackupError("school token helper failed")
        meta = self.metadata(self.folder)
        self.drive = meta.get("driveId")
        if not self.drive or self.drive != c["drive_id"] or meta["trashed"] or meta["mimeType"] != "application/vnd.google-apps.folder":
            raise BackupError("restricted shared drive folder required")

    def call(self, method, url, body=None, headers=None, **params):
        if params:
            url += "?" + urlencode(params)
        req = Request(url, method=method, data=body, headers={
            "Authorization": "Bearer " + self.token, **(headers or {})})
        return http.open(req, timeout=90)

    def json(self, method, url, **params):
        with self.call(method, url, **params) as response:
            return json.load(response)

    def metadata(self, file_id):
        return self.json("GET", f"{DRIVE}/files/{file_id}", supportsAllDrives="true", fields=FILE_FIELDS)

    def generate_id(self):
        return self.json("GET", DRIVE+"/files/generateIds", count=1, space="drive")["ids"][0]

    def used(self):
        total, page = 0, {}
        while True:
            data = self.json("GET", DRIVE+"/files", corpora="drive", driveId=self.drive, spaces="drive",
                             includeItemsFromAllDrives="true", supportsAllDrives="true",
                             q=f"'{self.folder}' in parents and trashed=false",
                             fields="incompleteSearch,nextPageToken,files(size)", pageSize=1000, **page)
            if data.get("incompleteSearch") or any("size" not in f for f in data["files"]):
                raise BackupError("dedicated backup folder inventory incomplete")
            total += sum(int(f["size"]) for f in data["files"])
            if not data.get("nextPageToken"):
                return total
            page = {"pageToken": data["nextPageToken"]}

    def latest_night(self):
        cutoff = datetime.now(timezone.utc) - timedelta(hours=26)
        q = (f"'{self.folder}' in parents and trashed=false and "
             f"createdTime > '{cutoff.isoformat()}' and "
             "(name contains 'TeamStats-nightly-' or name contains 'TeamStats-baseline-')")
        data = self.json("GET", DRIVE+"/files", q=q, corpora="drive", driveId=self.drive,
                         supportsAllDrives="true", includeItemsFromAllDrives="true",
                         fields="files(name,size,sha256Checksum),incompleteSearch", pageSize=100)
        for entry in data["files"]:
            match = re.fullmatch(r"TeamStats-(?:nightly|baseline)-([0-9]{19})\.cms", entry["name"])
            if (match and cutoff.timestamp() <= int(match[1]) / 1e9 <= time.time()
                    and int(entry.get("size", 0)) > 0 and entry.get("sha256Checksum")):
                return int(match[1]) // 10**9
        raise BackupError("no recent nightly backup in school Drive")

    def deliver(self, job, archive, cap):
        file_id = job["id"]
        try:
            meta = self.metadata(file_id)
        except HTTPError as error:
            if error.code != 404:
                raise
            if self.used() + job["bytes"] > cap:
                raise BackupError("Drive backup space limit reached")
            payload = json.dumps({"id": file_id, "name": job["name"], "parents": [self.folder]}).encode()
            with self.call("POST", UPLOAD, payload, {"Content-Type":"application/json",
                           "X-Upload-Content-Type":"application/octet-stream",
                           "X-Upload-Content-Length":str(job["bytes"])},
                           uploadType="resumable", supportsAllDrives="true") as response:
                location = response.headers["Location"]
            target = urlsplit(location)
            if target.scheme != "https" or target.netloc != "www.googleapis.com" or target.path != "/upload/drive/v3/files":
                raise BackupError("unexpected upload destination")
            with archive.open("rb") as f, self.call("PUT", location, f, {
                    "Content-Type":"application/octet-stream","Content-Length":str(job["bytes"])}) as response:
                if response.status not in (200,201):
                    raise BackupError("upload incomplete")
            meta = self.metadata(file_id)
        if (meta.get("sha256Checksum") != job["sha256"] or int(meta.get("size",-1)) != job["bytes"]
                or meta.get("parents") != [self.folder] or meta.get("driveId") != self.drive or meta.get("trashed")):
            raise BackupError("Drive readback did not match")


def run(c, directory, state):
    journal = directory/"state.json"
    pending = directory/"pending.cms"
    if state.get("scope") != [c["project_ref"],c["team_id"],c["drive_folder"]]:
        raise BackupError("backup state belongs to a different configuration")
    job = state.get("pending")
    if not job:
        date = night(datetime.now().astimezone())
        marks = finishes(c["team_id"])
        reason, game = due(state, marks, date)
        if not reason:
            return
        drive = Drive(c)
        with tempfile.TemporaryDirectory(dir=directory) as tmp, snapshot() as snap:
            marks = finishes(c["team_id"], snap)
            archive = pack(c, Path(tmp), snap)
            job = {"id": drive.generate_id(), "name": f"TeamStats-{reason}-{time.time_ns()}.cms",
                   "sha256":digest(archive), "bytes":archive.stat().st_size, "reason":reason,
                   "game":game, "marks":marks, "night":date}
            os.replace(archive, pending)
            state["pending"] = job
            atomic_json(journal, state)
    else:
        drive = Drive(c)
    if digest(pending) != job["sha256"]:
        raise BackupError("local retry archive changed")
    drive.deliver(job, pending, c["drive_cap_bytes"])
    if job["reason"] in ("baseline", "nightly"):
        state["night"] = job["night"]
        if job["reason"] == "baseline":
            state["games"] = job["marks"]
    else:
        state["games"][job["game"]] = job["marks"][job["game"]]
    state["pending"] = None
    state["last_verified"] = int(time.time())
    atomic_json(journal, state)
    pending.unlink()


def alert(settings, stage):
    msg = EmailMessage()
    msg["From"] = settings["from"]
    msg["To"] = ", ".join(settings["to"])
    msg["Subject"] = "TeamStats backup needs attention"
    msg.set_content(f"The backup check failed at {stage}. The runner will retry. Check the backup host and the latest verified archive.")
    with smtplib.SMTP(settings["host"], settings.get("port",587), timeout=20) as smtp:
        smtp.starttls(context=ssl.create_default_context())
        if settings.get("user"):
            smtp.login(settings["user"], os.environ["TEAMSTATS_ALERT_PASSWORD"])
        if smtp.send_message(msg):
            raise BackupError("some alert recipients were refused")


def tick(c, watchdog=False):
    directory = Path(c["state_dir"])
    if watchdog:
        directory = directory / "watchdog"
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    if directory.is_symlink() or directory.stat().st_uid != os.getuid() or directory.stat().st_mode & 0o077:
        raise BackupError("private state directory required")
    with (directory/"runner.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return
        failed = directory/"alert.json"
        try:
            if c.get("free_only_confirmed") is not True or not (0 < c["max_archive_bytes"] <= c["drive_cap_bytes"] <= CAP):
                raise BackupError("free backup budget not confirmed")
            if watchdog:
                verified = Drive(c).latest_night()
            else:
                if not re.fullmatch("[a-z0-9]{20}", c["project_ref"]):
                    raise BackupError("invalid project reference")
                if not os.environ.get("PGSERVICE") or os.environ.get("PGSSLMODE") != "verify-full":
                    raise BackupError("verified database service required")
                journal = directory/"state.json"
                state = json.loads(journal.read_text()) if journal.exists() else {
                    "scope":[c["project_ref"],c["team_id"],c["drive_folder"]], "games":{}}
                run(c, directory, state)
                verified = state["last_verified"]
            if failed.exists():
                failed.unlink()
            atomic_json(directory/"heartbeat.json", {"checked":int(time.time()),"verified":verified})
        except Exception as exc:
            stage = str(exc) if isinstance(exc, BackupError) else type(exc).__name__
            if isinstance(exc, HTTPError):
                stage = f"cloud request (HTTP {exc.code})"
            try:
                last = json.loads(failed.read_text()) if failed.exists() else {}
            except (ValueError, OSError):
                last = {}
            if time.time() - last.get("sent",0) >= 3600:
                try:
                    alert(c["alert"], stage)
                except Exception:
                    print("Backup alert delivery failed; check independent host monitoring.", file=sys.stderr)
                else:
                    atomic_json(failed, {"sent":int(time.time())})
            raise BackupError(stage) from None


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("config", type=Path)
    parser.add_argument("--check-nightly", action="store_true", help="independent host: alert on stale nightly copies")
    args = parser.parse_args()
    os.umask(0o077)
    try:
        cfg = json.loads(args.config.read_text())
        if cfg.get("enabled") is True:
            os.environ["PGOPTIONS"] = "-c default_transaction_read_only=on -c row_security=off -c statement_timeout=900000"
            os.environ["PGCONNECT_TIMEOUT"] = "15"
            tick(cfg, args.check_nightly)
        else:
            print("Backup runner is disabled.")
    except Exception as problem:
        sys.exit("Backup failed: " + (str(problem) if isinstance(problem, BackupError) else type(problem).__name__))
