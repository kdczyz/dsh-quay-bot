#!/usr/bin/env python3
"""Bundled Agent Reach launcher.

Runs the vendored agent_reach package (v1.6.2) from this skill directory. On first
use it creates an isolated virtualenv under ~/.agent-reach/venv and installs the
runtime dependencies declared in requirements.txt; the system Python is untouched.
"""
from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

SKILL_DIR = Path(__file__).resolve().parent.parent
VENDOR_DIR = SKILL_DIR / "vendor"
REQUIREMENTS = SKILL_DIR / "scripts" / "requirements.txt"


def _venv_dir() -> Path:
    override = os.environ.get("AGENT_REACH_VENV", "").strip()
    if override:
        return Path(override).expanduser()
    return Path.home() / ".agent-reach" / "venv"


def _deps_ok(python: Path) -> bool:
    probe = (
        "import sys; sys.path.insert(0, sys.argv[1]); "
        "import requests, yaml, loguru; import agent_reach.cli"
    )
    try:
        return subprocess.run(
            [str(python), "-c", probe, str(VENDOR_DIR)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        ).returncode == 0
    except OSError:
        return False


def _ensure_venv() -> Path:
    venv = _venv_dir()
    python = venv / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if not python.exists():
        venv.parent.mkdir(parents=True, exist_ok=True)
        subprocess.check_call([sys.executable, "-m", "venv", str(venv)])
    if not _deps_ok(python):
        subprocess.check_call(
            [str(python), "-m", "pip", "install", "--disable-pip-version-check", "-q", "-r", str(REQUIREMENTS)]
        )
    return python


def main() -> None:
    env = os.environ.copy()
    env["PYTHONPATH"] = str(VENDOR_DIR) + (os.pathsep + env["PYTHONPATH"] if env.get("PYTHONPATH") else "")
    env["AGENT_REACH_BUNDLED"] = "1"
    os.environ.update(env)
    python = Path(sys.executable)
    if os.environ.get("AGENT_REACH_BOOTSTRAPPED") != "1" and not _deps_ok(python):
        python = _ensure_venv()
        env["AGENT_REACH_BOOTSTRAPPED"] = "1"
        os.execve(str(python), [str(python), str(Path(__file__).resolve()), *sys.argv[1:]], env)
    sys.path.insert(0, str(VENDOR_DIR))
    from agent_reach.cli import main as cli_main
    cli_main()


if __name__ == "__main__":
    main()
