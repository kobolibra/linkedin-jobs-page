import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from scripts import trae_company_review as entry


class TraeEntrypointTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.run = Path(self.tmp.name).resolve() / "run.h_4zej5f"
        self.root = self.run / "repo"
        self.root.mkdir(parents=True)
        self.cfg = self.run / "config.json"
        self.cfg.write_text(json.dumps({"repo": entry.REPO, "branch": "main", "github_token": "test-only"}))
        for path in entry.KEY_FILES:
            file = self.root / path
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text("trusted " + path)
        subprocess.run(["git", "init", "-q", str(self.root)], check=True)
        subprocess.run(["git", "-C", str(self.root), "add", "."], check=True)
        subprocess.run(["git", "-C", str(self.root), "-c", "user.name=Test", "-c",
                        "user.email=test@example.com", "commit", "-qm", "fixture"], check=True)
        self.config_patch = patch.object(entry, "CONFIG", self.cfg)
        self.config_patch.start()
        self.addCleanup(self.config_patch.stop)
        self.sha = entry.git(self.root, "rev-parse", "HEAD")
        self.manifest = {"codeCommit": self.sha, "dataCommit": self.sha,
                         "scripts": [{"path": p, "sha256": entry.digest(self.root / p)}
                                     for p in entry.KEY_FILES]}

    def tearDown(self):
        self.tmp.cleanup()

    def test_workspace_credentials_only_and_python_isolation(self):
        with patch.dict(os.environ, {"PYTHONPATH": "/workspace", "PYTHONHOME": "/old", "GIT_DIR": "/old"}):
            env = entry.child_env(self.run, self.cfg)
        self.assertNotIn("PYTHONPATH", env)
        self.assertNotIn("PYTHONHOME", env)
        self.assertNotIn("GIT_DIR", env)
        self.assertEqual(env["GITHUB_TOKEN"], "test-only")
        self.assertEqual(env["NEXT_JOURNEY_OUTPUT_DIR"], str(self.run))
        self.assertEqual(entry.script_command(self.root, "reclassify.py", [])[1:],
                         ["-I", "-B", str(self.root / "reclassify.py")])
        self.cfg.write_text(json.dumps({"repo": "wrong/repo", "branch": "main", "github_token": "test"}))
        with self.assertRaises(ValueError):
            entry.load_config(self.cfg)

    def test_credential_only_workspace_config_uses_canonical_defaults(self):
        self.cfg.write_text(json.dumps({"github_token": "test-only"}))
        cfg = entry.load_config(self.cfg)
        self.assertEqual((cfg["repo"], cfg["branch"]), (entry.REPO, "main"))
        self.assertEqual(cfg["github_token"], "test-only")

    def test_execution_uses_manifest_review_day(self):
        self.manifest["reviewDay"] = "2026-11-27"
        self.manifest["events"] = []
        with patch.object(entry, "check_code"), patch.object(entry, "child_env", return_value={}), patch.object(entry.subprocess, "run") as run:
            entry.execute(self.root, self.run, self.manifest, "daily-report", ["python", "-I", "-B", "daily.py"])
            self.assertEqual(run.call_args.kwargs["env"]["NEXT_JOURNEY_REVIEW_DAY"], "2026-11-27")

    def test_authenticated_git_environment_is_process_local(self):
        import base64
        from scripts.trae_bootstrap import git_env, load_config
        with patch.dict(os.environ, {"GIT_DIR": "/old", "GIT_TRACE": "1", "GITHUB_TOKEN": "env-test"}):
            cfg = load_config(self.run / "missing.json")
            env = git_env(cfg)
        self.assertEqual(cfg["github_token"], "env-test")
        self.assertNotIn("GIT_DIR", env)
        self.assertNotIn("GIT_TRACE", env)
        self.assertEqual(env["GIT_CONFIG_VALUE_0"],
                         "Authorization: Basic " + base64.b64encode(b"x-access-token:env-test").decode())
        self.assertEqual(env["GIT_CONFIG_KEY_0"], "http.https://github.com/.extraheader")
        self.assertEqual(env["GIT_CONFIG_VALUE_1"], "")
        self.assertNotIn("env-test", entry.REMOTE)

    def test_modified_or_untracked_business_code_is_refused(self):
        entry.check_code(self.root, self.manifest)
        (self.root / "reclassify.py").write_text("stale")
        with self.assertRaisesRegex(RuntimeError, "modified"):
            entry.check_code(self.root, self.manifest)
        subprocess.run(["git", "-C", str(self.root), "checkout", "--", "reclassify.py"], check=True)
        (self.root / "scripts" / "old.py").write_text("stale")
        with self.assertRaisesRegex(RuntimeError, "untracked"):
            entry.check_code(self.root, self.manifest)

    def test_new_remote_code_blocks_refresh(self):
        with patch.object(entry, "check_code"), patch.object(entry, "git",
                side_effect=["", "b" * 40, "scripts/company_review_queue.py"]):
            with self.assertRaisesRegex(RuntimeError, "GitHub business code changed"):
                entry.refresh(self.root, self.run, self.manifest)

    def test_legacy_flags_and_external_roots_are_refused(self):
        for action, args in [("reclassify", ["--blacklist", "Example"]),
                             ("reclassify", ["--local-root=/workspace"]),
                             ("queue", ["--root=/workspace"])]:
            with self.assertRaises(ValueError):
                entry.checked_arguments(action, args, self.root, self.run)
        self.assertEqual(entry.checked_arguments("queue", ["--write"], self.root, self.run),
                         ["--write", "--root", str(self.root)])
        with self.assertRaisesRegex(ValueError, "inside this run"):
            entry.checked_arguments("queue", ["--apply-results", "/workspace/old.json"], self.root, self.run)
        results = str(self.run / "research.json")
        self.assertEqual(entry.checked_arguments("queue", ["--apply-results", results], self.root, self.run),
                         ["--apply-results", results, "--root", str(self.root)])
        self.assertEqual(entry.checked_arguments("reclassify", ["--blacklist-records", "[]"], self.root, self.run),
                         ["--blacklist-records", "[]"])

    def test_real_sparse_checkout_and_remote_version_guard(self):
        subprocess.run(["git", "-C", str(self.root), "branch", "-M", "main"], check=True)
        other = self.run.parent / "run.integration_1"
        other.mkdir()
        clone = other / "repo"
        remote = self.root.as_uri()
        subprocess.run(["git", "clone", "--depth=1", "--filter=blob:none", "--no-checkout",
                        "--single-branch", "--branch", "main", remote, str(clone)], check=True)
        entry.git(clone, "sparse-checkout", "set", "--no-cone",
                  "/auto-daily-companies.py", "/reclassify.py", "/scripts/", "/docs/", "/data/")
        entry.git(clone, "checkout", "--detach", "refs/remotes/origin/main")
        with patch.object(entry, "REMOTE", remote):
            entry.check_layout(clone, other)
        entry.check_code(clone, self.manifest)
        (self.root / "data").mkdir()
        (self.root / "data" / "new.json").write_text("{}")
        entry.git(self.root, "add", ".")
        entry.git(self.root, "-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-m", "data only")
        entry.refresh(clone, other, self.manifest)
        self.assertEqual((clone / "data" / "new.json").read_text(), "{}")
        self.assertEqual(self.manifest["codeCommit"], self.sha)
        (self.root / "reclassify.py").write_text("new business code")
        entry.git(self.root, "add", ".")
        entry.git(self.root, "-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-m", "new code")
        with self.assertRaisesRegex(RuntimeError, "GitHub business code changed"):
            entry.refresh(clone, other, self.manifest)

    def test_prepare_publishes_audit_for_scheduler_id_with_underscore(self):
        manifest_path = self.run / "execution-manifest.json"
        expected_path = "reports/agent-runs/run.h_4zej5f.json"
        published = {}

        def transact(build_changes, message):
            self.assertNotIn("auditPublishedAt", entry.read(manifest_path))
            self.assertEqual(message, "Record TRAE company review execution run.h_4zej5f")
            published.update(build_changes(lambda path: None))

        with patch.object(entry, "git", side_effect=[self.sha, "", self.sha, ""]), \
                patch.object(entry, "check_code"), patch.object(entry, "build_queue") as build, \
                patch.object(entry, "apply_review") as apply, patch("reclassify.Repo") as repo:
            repo.return_value.transact.side_effect = transact
            entry.prepare(self.root, self.run)
            build.assert_called_once()
            apply.assert_called_once()
            self.assertTrue(apply.call_args.kwargs["preparing"])
            repo.return_value.transact.assert_called_once()
            manifest = entry.read(manifest_path)
            self.assertIn("preparedAt", manifest)
            self.assertIn("auditPublishedAt", manifest)
            self.assertEqual(published.keys(), {expected_path})
            self.assertEqual(json.loads(published[expected_path]), manifest)

    def test_audit_rejects_invalid_or_mismatched_run_ids_before_publish(self):
        for run_id in ("run.", "run.foo/bar", r"run.foo\bar", "run...evil",
                       "run.with space", "run.another_safe_id"):
            with self.subTest(run_id=run_id), patch("reclassify.Repo") as repo:
                manifest = {**self.manifest, "runId": run_id}
                with self.assertRaisesRegex(ValueError, "Invalid run ID"):
                    entry.publish_audit(self.root, self.run, manifest)
                repo.assert_not_called()
                self.assertNotIn("auditPublishedAt", manifest)

    def test_layout_rejects_invalid_run_directory_before_git(self):
        with patch.object(entry, "git") as git:
            for name in ("run.", "run..other", "run.bad name", "other"):
                with self.subTest(name=name):
                    run = self.run.parent / name
                    with self.assertRaisesRegex(ValueError, "Invalid run ID"):
                        entry.check_layout(run / "repo", run)
            git.assert_not_called()

    def test_build_queue_only_scans_one_worklist(self):
        with patch.object(entry, "execute") as execute:
            entry.build_queue(self.root, self.run, self.manifest)
            execute.assert_called_once()
            self.assertEqual(execute.call_args.args[3], "review-queue")

    def test_data_only_refresh_preserves_pinned_code(self):
        self.manifest["scripts"] = []
        with patch.object(entry, "check_code"), patch.object(entry, "git",
                side_effect=["", "b" * 40, "", self.sha, "", ""]):
            entry.refresh(self.root, self.run, self.manifest)
        self.assertEqual(self.manifest["codeCommit"], self.sha)
        self.assertEqual(self.manifest["dataCommit"], "b" * 40)


if __name__ == "__main__":
    unittest.main()
