# Third-party notice — cua-driver

- Source: https://github.com/trycua/cua (`libs/cua-driver/rust/Skills/cua-driver`)
- Version: skill pack 0.85.1
- License: MIT (Cua Driver). ClawHub redistributions of the same pack are MIT-0; this repository vendors the MIT skill sources.
- Vendored files: `SKILL.md` (adapted with a Quay Bot routing preface and `whenToUse`), plus `BROWSER.md`, `EMBEDDING.md`, `LINUX.md`, `MACOS.md`, `README.md`, `RECORDING.md`, `RUNTIME.md`, `VISUAL.md`, `WINDOWS.md`, `WORKFLOW.md`.
- Runtime: the Host looks up or installs the upstream `cua-driver` executable and registers it as Bot MCP server `cua-driver` through a window-scoped proxy (`node mcp-proxy.mjs` → `cua-driver mcp`). The binary itself is not vendored.
