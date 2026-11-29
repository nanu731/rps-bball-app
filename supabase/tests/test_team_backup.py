import io
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from contextlib import nullcontext
from datetime import datetime, timezone
from unittest.mock import patch
from urllib.error import HTTPError
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import team_backup as b
from verify_team_backup import verify

TEAM = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
REF = "a" * 20


class BackupTests(unittest.TestCase):
    def test_night_and_game_boundaries(self):
        self.assertEqual(b.night(datetime(2026, 7, 4, 5, 14, tzinfo=timezone.utc)), "2026-07-03")
        self.assertEqual(b.night(datetime(2026, 12, 4, 6, 15, tzinfo=timezone.utc)), "2026-12-04")
        state = {"games": {"game": 1}, "night": "2026-11-28"}
        self.assertEqual(b.due({}, {}, "2026-11-29"), ("baseline", None))
        self.assertEqual(b.due(state, {"game": 2}, "2026-11-29"), ("nightly", None))
        self.assertEqual(b.due(state, {"game": 2}, "2026-11-28"), ("game", "game"))
        self.assertEqual(b.due(state, {"game": 1}, "2026-11-28"), (None, None))

    def test_game_receipt_survives_lost_upload_response(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)
            c = {"project_ref": REF, "team_id": TEAM, "drive_folder": "folder", "drive_cap_bytes": 200}
            state = {"scope": [REF, TEAM, "folder"], "games": {}, "night": "9999-01-01"}
            def pack(c, folder, token):
                file = folder / "test.cms"
                file.write_bytes(b"TEST ONLY")
                return file
            with patch.object(b, "finishes", return_value={"g1": 1, "g2": 2}), \
                    patch.object(b, "snapshot", return_value=nullcontext("token")), \
                    patch.object(b, "pack", side_effect=pack) as capture, patch.object(b, "Drive") as drive:
                drive.return_value.generate_id.side_effect = ["id1", "id2"]
                drive.return_value.deliver.side_effect = [TimeoutError(), None, None]
                with self.assertRaises(TimeoutError):
                    b.run(c, path, state)
                state = json.loads((path/"state.json").read_text())
                self.assertEqual(state["games"], {})
                b.run(c, path, state)
                b.run(c, path, state)
                b.run(c, path, state)
                self.assertEqual(capture.call_count, 2)
                self.assertEqual(state["games"], {"g1": 1, "g2": 2})
                self.assertEqual([args.args[0]["id"] for args in drive.return_value.deliver.call_args_list],
                                 ["id1", "id1", "id2"])

    def test_drive_checks_existing_bytes_and_capacity_before_upload(self):
        drive = object.__new__(b.Drive)
        drive.folder, drive.drive = "folder", "shared"
        job = {"id": "id", "sha256": "ok", "bytes": 6, "name": "test.cms"}
        meta = {"driveId": "shared", "parents": ["folder"], "sha256Checksum": "ok", "size": "6"}
        with patch.object(drive, "metadata", return_value=meta), patch.object(drive, "call") as network:
            drive.deliver(job, None, 7)
            meta["sha256Checksum"] = "different"
            with self.assertRaisesRegex(b.BackupError, "readback"):
                drive.deliver(job, None, 7)
            network.assert_not_called()
        with patch.object(drive, "metadata", side_effect=HTTPError("", 404, "", {}, io.BytesIO())), \
                patch.object(drive, "used", return_value=2), patch.object(drive, "call") as network:
            with self.assertRaisesRegex(b.BackupError, "limit"):
                drive.deliver(job, None, 7)
            network.assert_not_called()

    def test_first_upload_streams_bytes_and_verifies_drive_metadata(self):
        drive = object.__new__(b.Drive)
        drive.folder, drive.drive = "restricted", "school"
        with tempfile.TemporaryDirectory() as tmp:
            archive = Path(tmp)/"example.cms"
            archive.write_bytes(b"TEST ONLY encrypted fixture")
            job = {"id": "file-id", "name": "sample.cms", "bytes": archive.stat().st_size, "sha256": b.digest(archive)}
            meta = {"driveId": "school", "parents": ["restricted"], "sha256Checksum": job["sha256"], "size": str(job["bytes"])}
            requests = []
            def accept(method, url, body, headers, **kwargs):
                response = io.BytesIO()
                if method == "POST":
                    self.assertEqual(json.loads(body)["parents"], ["restricted"])
                    response.headers = {"Location": b.UPLOAD+"?upload_id=test-only"}
                else:
                    self.assertEqual(body.read(), archive.read_bytes())
                    response.status = 200
                requests.append(method)
                return response
            missing = HTTPError("", 404, "", {}, io.BytesIO())
            with patch.object(drive, "metadata", side_effect=[missing, meta]), patch.object(drive, "used", return_value=0), \
                    patch.object(drive, "call", side_effect=accept):
                drive.deliver(job, archive, 1000)
            self.assertEqual(requests, ["POST", "PUT"])

    def test_storage_download_refuses_wrong_digest_or_incomplete_bytes(self):
        obj = {"name": "test/plan.pdf", "size": 4, "expected_sha": "0"*64}
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {"TEAMSTATS_STORAGE_KEY": "fake"}):
            for i, (content, reason) in enumerate([(b"plan", "checksum"), (b"x", "incomplete")]):
                response = io.BytesIO(content)
                response.status = 200
                with patch.object(b.http, "open", return_value=response), self.assertRaisesRegex(b.BackupError, reason):
                    b.download_object({"project_ref": REF}, obj, Path(tmp)/str(i))

    def test_independent_monitor_detects_a_stopped_runner(self):
        drive = object.__new__(b.Drive)
        drive.folder, drive.drive = "folder", "shared"
        name = f"TeamStats-nightly-{b.time.time_ns()}.cms"
        with patch.object(drive, "json", return_value={"files": [{"name": name, "size": "9", "sha256Checksum": "a"*64}]}):
            self.assertGreater(drive.latest_night(), 0)
        with patch.object(drive, "json", return_value={"files": []}):
            with self.assertRaisesRegex(b.BackupError, "no recent nightly"):
                drive.latest_night()

    def test_failed_backup_alert_retries_then_throttles(self):
        with tempfile.TemporaryDirectory() as tmp:
            c = {"state_dir": tmp, "alert": {}, "free_only_confirmed": False}
            with patch.object(b, "alert", side_effect=[OSError(), None]) as send:
                for _ in range(3):
                    with self.assertRaisesRegex(b.BackupError, "budget"):
                        b.tick(c)
                self.assertEqual(send.call_count, 2)
                self.assertFalse((Path(tmp)/"heartbeat.json").exists())

    def test_mail_has_no_team_data_and_requires_all_recipients(self):
        settings = {"from": "sender@example.invalid", "host": "example.invalid",
                    "to": ["coach@example.invalid", "it@example.invalid"]}
        with patch.object(b.smtplib, "SMTP") as connect:
            smtp = connect.return_value.__enter__.return_value
            smtp.send_message.return_value = {"it@example.invalid": (550, "refused")}
            with self.assertRaises(b.BackupError):
                b.alert(settings, "Drive readback did not match")
            smtp.starttls.assert_called_once()
            msg = smtp.send_message.call_args.args[0]
            self.assertIn("Drive readback", msg.get_content())
            self.assertNotIn(TEAM, msg.as_string())


@unittest.skipUnless(os.environ.get("TEAMSTATS_TEST_BACKUP_SOCKET"), "needs disposable private test cluster")
class LocalRestoreTests(unittest.TestCase):
    def test_encrypted_database_and_attachment_round_trip(self):
        socket = Path(os.environ["TEAMSTATS_TEST_BACKUP_SOCKET"])
        self.assertTrue(socket.is_absolute() and socket.name.startswith("ts-backup-rehearsal."))
        self.assertEqual(socket.stat().st_uid, os.getuid())
        self.assertEqual(socket.stat().st_mode & 0o077, 0)
        tag = uuid4().hex
        source, target = "backup_source_"+tag, "backup_target_"+tag
        def sql(db, stmt):
            return b.command(["psql", "-XqAtw", "-v", "ON_ERROR_STOP=1", "-d", db, "-c", stmt]).decode().strip()
        platform = """
            create schema auth; create schema storage;
            create table auth.users(id text primary key);
            create table auth.identities(id text primary key, user_id text references auth.users);
            create table auth.mfa_factors(id text primary key);
            create table storage.buckets(id text primary key, public boolean default false);
            create table storage.objects(bucket_id text,name text,metadata jsonb,version text);
        """
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {"PGHOST": str(socket), "PGDATABASE": source}):
            root = Path(tmp)
            for db in (source, target):
                b.command(["createdb", "-w", "-T", "template0", "--maintenance-db=postgres", db])
                sql(db, platform)
            sql(target, "alter schema public rename to empty_test_public")
            sql(source, f"""
                create schema team_private; create schema supabase_migrations;
                create table public.teams(id uuid primary key);
                insert into public.teams values ('{TEAM}');
                create table team_private.web_game_finishes(team_id uuid,game_id text);
                insert into team_private.web_game_finishes values ('{TEAM}','test-game');
                create table public.file_resource_versions(id int,sha256 text);
                create table team_private.file_uploads(object_path text,version_id int,state text);
                insert into storage.buckets values ('teamstats-private');
                insert into storage.objects values ('teamstats-private','test/plan','{{"size":4}}','v1');
                insert into auth.users values ('test-player');
                insert into auth.identities values ('school-signin','test-player');
                create table public.test_results(player text references auth.users, game_assists int, practice_makes int);
                insert into public.test_results values ('test-player',7,0);
            """)
            key, cert = root/"test-key", root/"test-cert"
            b.command(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
                       "-subj", "/CN=TEST ONLY", "-keyout", str(key), "-out", str(cert)])
            def attachment(c, obj, destination):
                destination.write_bytes(b"plan")
                return b.digest(destination)
            c = {"team_id": TEAM, "recipient_certificate": str(cert), "max_archive_bytes": 1_000_000}
            with b.snapshot() as snap, patch.object(b, "download_object", side_effect=attachment):
                self.assertEqual(b.finishes(TEAM, snap), {"test-game": 1})
                archive = b.pack(c, root, snap)
            restored = root/"restored"
            with self.assertRaises(b.BackupError):
                verify(archive, key, TEAM, "wrong-hash", restored)
            verify(archive, key, TEAM, b.digest(archive), restored)
            for name in ("managed-rows.dump", "application.dump"):
                b.command(["pg_restore", "-1", "-e", "-d", target, str(restored/name)])
            self.assertEqual(sql(target, "select * from public.test_results"), "test-player|7|0")
            self.assertEqual(sql(target, "select * from auth.identities"), "school-signin|test-player")
            self.assertEqual((restored/"object-0").read_bytes(), b"plan")
            self.assertEqual(json.loads((restored/"manifest.json").read_text())["objects"][0]["name"], "test/plan")


if __name__ == "__main__":
    unittest.main()
