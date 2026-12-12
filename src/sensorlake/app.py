import sys
import time
import tkinter as tk
from collections.abc import Callable
from pathlib import Path
from tempfile import TemporaryDirectory, mkdtemp
from tkinter import filedialog, messagebox, ttk

from sensorlake.inspector import TOPICS, Recording, SensorlakeError, Window, demo

COLUMNS = ("t_ms", *TOPICS)
PALETTE = {
    "background": "#24231E",
    "text": "#F3EDE1",
    "secondary": "#BDB4A3",
    "accent": "#E1A95F",
    "accent_text": "#24231E",
    "surface": "#302E26",
    "divider": "#544B3D",
}
EMPTY_TEXT = (
    "No recording loaded.\n\n"
    "Choose Generate demo (simulated) to create a simulated multi-sensor recording, "
    "or Open recording to pick an indexed MCAP file and its truth JSON."
)


def apply_theme(root: tk.Tk) -> None:
    colors = PALETTE
    style = ttk.Style(root)
    style.theme_use("clam")
    root.configure(background=colors["background"])
    style.configure(".", background=colors["background"], foreground=colors["text"])
    style.configure("TFrame", background=colors["background"])
    style.configure("TLabel", background=colors["background"], foreground=colors["text"])
    style.configure("Status.TLabel", foreground=colors["secondary"])
    style.configure(
        "Empty.TLabel",
        background=colors["surface"],
        foreground=colors["secondary"],
        font=("Segoe UI", 11),
        padding=24,
        wraplength=560,
    )
    style.configure("TSeparator", background=colors["divider"])
    style.configure(
        "TButton",
        background=colors["surface"],
        foreground=colors["text"],
        bordercolor=colors["divider"],
        lightcolor=colors["surface"],
        darkcolor=colors["surface"],
        focuscolor=colors["accent"],
        padding=(10, 5),
    )
    style.map("TButton", background=[("active", colors["divider"])])
    style.configure(
        "Accent.TButton",
        background=colors["accent"],
        foreground=colors["accent_text"],
        bordercolor=colors["accent"],
        lightcolor=colors["accent"],
        darkcolor=colors["accent"],
    )
    style.map("Accent.TButton", background=[("active", "#EDBB78")])
    style.configure(
        "Horizontal.TScale",
        background=colors["background"],
        troughcolor=colors["divider"],
        bordercolor=colors["divider"],
    )
    style.configure(
        "Treeview",
        background=colors["surface"],
        fieldbackground=colors["surface"],
        foreground=colors["text"],
        bordercolor=colors["divider"],
        rowheight=26,
    )
    style.map(
        "Treeview",
        background=[("selected", colors["accent"])],
        foreground=[("selected", colors["accent_text"])],
    )
    style.configure(
        "Treeview.Heading",
        background=colors["background"],
        foreground=colors["secondary"],
        bordercolor=colors["divider"],
        relief="flat",
        padding=(6, 6),
    )
    style.map("Treeview.Heading", background=[("active", colors["divider"])])


class Inspector:
    def __init__(self, root: tk.Tk) -> None:
        self.root = root
        self.workspace = TemporaryDirectory(prefix="sensorlake-")
        self.recording: Recording | None = None
        root.title("SensorLake inspector")
        root.minsize(760, 480)
        root.geometry("960x560")
        apply_theme(root)
        bar = ttk.Frame(root, padding=(16, 12, 16, 8))
        bar.pack(fill="x")
        ttk.Button(
            bar, text="Generate demo (simulated)", style="Accent.TButton", command=self.generate
        ).pack(side="left")
        ttk.Button(bar, text="Open recording", command=self.open).pack(side="left", padx=8)
        ttk.Label(bar, text="Seek (ms)").pack(side="left", padx=(16, 0))
        self.position = tk.IntVar(value=0)
        self.slider = ttk.Scale(bar, from_=0, to=0, variable=self.position, length=320)
        self.slider.pack(side="left", padx=8, fill="x", expand=True)
        self.slider.bind("<ButtonRelease-1>", lambda _event: self.seek())
        self.slider.bind("<KeyRelease>", lambda _event: self.seek())
        ttk.Separator(root).pack(fill="x")
        self.status = tk.StringVar(value="Generate a simulated recording or open an indexed one.")
        status_bar = ttk.Frame(root, padding=(16, 8))
        status_bar.pack(side="bottom", fill="x")
        ttk.Label(status_bar, textvariable=self.status, style="Status.TLabel").pack(side="left")
        ttk.Separator(root).pack(side="bottom", fill="x")
        self.body = ttk.Frame(root, padding=(16, 12))
        self.body.pack(fill="both", expand=True)
        self.table = ttk.Treeview(self.body, columns=COLUMNS, show="headings", height=COUNT_ROWS)
        for column in COLUMNS:
            label = column if column == "t_ms" else f"{column} residual ms"
            self.table.heading(column, text=label)
            self.table.column(column, anchor="e", width=120)
        self.empty = ttk.Label(
            self.body, text=EMPTY_TEXT, style="Empty.TLabel", anchor="nw", justify="left"
        )
        self.empty.pack(fill="both", expand=True)

    def generate(self) -> None:
        folder = Path(mkdtemp(dir=self.workspace.name))
        self.load(lambda: demo(folder))

    def open(self) -> None:
        path = filedialog.askopenfilename(filetypes=[("MCAP", "*.mcap")])
        truth = filedialog.askopenfilename(filetypes=[("Truth JSON", "*.json")]) if path else ""
        if path and truth:
            self.load(lambda: Recording(Path(path), Path(truth)))

    def load(self, factory: Callable[[], Recording]) -> None:
        try:
            self.recording = factory()
        except (SensorlakeError, OSError, ValueError, KeyError) as error:
            messagebox.showerror("SensorLake", str(error))
            return
        if self.empty.winfo_manager():
            self.empty.pack_forget()
            self.table.pack(fill="both", expand=True)
        self.slider.configure(to=self.recording.duration_ns // 1_000_000 - 500)
        self.position.set(0)
        self.seek()

    def seek(self) -> None:
        if self.recording is None:
            return
        try:
            window = self.recording.seek(int(self.position.get()))
        except (SensorlakeError, ValueError, OSError) as error:
            self.table.delete(*self.table.get_children())
            self.status.set(str(error))
            return
        self.show(window)

    def show(self, window: Window) -> None:
        self.table.delete(*self.table.get_children())
        for row in window.rows:
            self.table.insert("", "end", values=row)
        io = window.report.get("io", {})
        size = self.recording.size if self.recording else 0
        self.status.set(
            f"read {io.get('recording_bytes_read')} of {size} recording bytes, "
            f"index {io.get('index_bytes_read')} bytes, "
            f"decoded chunks {window.report.get('decoded_chunks')}"
        )


COUNT_ROWS = 10


def main() -> int:
    root = tk.Tk()
    inspector = Inspector(root)
    try:
        if sys.argv[1:] == ["--smoke-test"]:
            root.update()
            recording = demo(Path(inspector.workspace.name))
            inspector.load(lambda: recording)
            inspector.position.set(42200)
            inspector.seek()
            deadline = time.monotonic() + 10
            root.update()
            while not root.winfo_viewable() and time.monotonic() < deadline:
                time.sleep(0.05)
                root.update()
            rows = inspector.table.get_children()
            checks = {
                "window viewable": bool(root.winfo_viewable()),
                "row count": len(rows) == COUNT_ROWS,
                "camera gap": bool(rows) and inspector.table.set(rows[0], "/camera") == "missing",
                "decoded chunk": "decoded chunks [42]" in inspector.status.get(),
                "selective read": recording.seek(42200).report["io"]["recording_bytes_read"]
                < recording.size // 4,
            }
            failed = [name for name, ok in checks.items() if not ok]
            if failed:
                print("smoke test failed: " + ", ".join(failed), file=sys.stderr)
                print("status: " + inspector.status.get(), file=sys.stderr)
            root.destroy()
            return 1 if failed else 0
        root.mainloop()
        return 0
    finally:
        inspector.workspace.cleanup()


if __name__ == "__main__":
    sys.exit(main())
