# Third-party notice — Agent Reach

- Source: https://github.com/Panniantong/Agent-Reach
- Version: 1.6.2 (commit 3bf3f00078d32d023b3ee150906e7cd006312e8a)
- License: MIT (see LICENSE in this directory)
- Vendored files: `vendor/agent_reach/**`, `references/**`, adapted `SKILL.md` (channel table rendered, command path adapted for the bundled launcher).
- The launcher `scripts/agent-reach.py` creates an isolated virtualenv under `~/.agent-reach/venv` and installs the dependencies from `scripts/requirements.txt`. This package is NOT installed from PyPI (a different project owns that name).
