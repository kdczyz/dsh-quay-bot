#!/usr/bin/env python3
"""Fallback neon overlay for Windows/Linux when the macOS helper is unavailable."""
import json
import math
import sys
import threading
import tkinter as tk

STATE = {
    "tracking": False,
    "x": 80,
    "y": 80,
    "w": 480,
    "h": 320,
    "label": "Computer Use",
    "px": None,
    "py": None,
    "click": False,
    "phase": 0.0,
}


def reader():
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except json.JSONDecodeError:
            continue
        op = msg.get("op")
        if op == "hide":
            STATE["tracking"] = False
        elif op == "track":
            STATE["tracking"] = True
            bounds = msg.get("bounds") or {}
            STATE["x"] = int(bounds.get("x", msg.get("x", STATE["x"])))
            STATE["y"] = int(bounds.get("y", msg.get("y", STATE["y"])))
            STATE["w"] = int(bounds.get("width", msg.get("width", STATE["w"])))
            STATE["h"] = int(bounds.get("height", msg.get("height", STATE["h"])))
            STATE["label"] = msg.get("label") or STATE["label"]
        elif op == "pointer":
            STATE["px"] = msg.get("x")
            STATE["py"] = msg.get("y")
            STATE["click"] = bool(msg.get("click"))


def main():
    threading.Thread(target=reader, daemon=True).start()
    root = tk.Tk()
    root.overrideredirect(True)
    root.attributes("-topmost", True)
    try:
        root.attributes("-transparentcolor", "black")
    except tk.TclError:
        root.attributes("-alpha", 0.85)
    canvas = tk.Canvas(root, bg="black", highlightthickness=0, bd=0)
    canvas.pack(fill="both", expand=True)

    def tick():
        STATE["phase"] += 0.12
        if not STATE["tracking"]:
            root.withdraw()
        else:
            pad = 10
            root.deiconify()
            root.geometry(f"{STATE['w'] + pad * 2}x{STATE['h'] + pad * 2}+{STATE['x'] - pad}+{STATE['y'] - pad}")
            canvas.delete("all")
            glow = 2 + int(2 * (0.5 + 0.5 * math.sin(STATE["phase"])))
            canvas.create_rectangle(pad, pad, STATE["w"] + pad, STATE["h"] + pad, outline="#36a8ff", width=glow)
            canvas.create_text(
                (STATE["w"] + pad * 2) / 2,
                18,
                text=f"正在控制 · {STATE['label']}",
                fill="#e8f7ff",
                font=("Segoe UI", 11, "bold"),
            )
            if STATE["px"] is not None and STATE["py"] is not None:
                x = min(max(float(STATE["px"]), 8), STATE["w"] - 8) + pad
                y = min(max(float(STATE["py"]), 8), STATE["h"] - 8) + pad
                r = 14 if STATE["click"] else 12
                canvas.create_oval(x - r, y - r, x + r, y + r, outline="#36a8ff", width=2)
        root.after(33, tick)

    tick()
    root.mainloop()


if __name__ == "__main__":
    main()
