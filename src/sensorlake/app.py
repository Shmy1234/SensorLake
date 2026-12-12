import sys
import tkinter as tk
from collections.abc import Callable
from pathlib import Path
from tempfile import mkdtemp
from tkinter import filedialog, messagebox, ttk

from sensorlake.inspector import TOPICS, Recording, SensorlakeError, Window, demo

COLUMNS = ("t_ms", *TOPICS)


class Inspector:
    def __init__(self, root: tk.Tk) -> None:
        self.root = root
        self.recording: Recording | None = None
        root.title("SensorLake inspector")
        bar = ttk.Frame(root, padding=6)
        bar.pack(fill="x")
        ttk.Button(bar, text="Generate demo (simulated)", command=self.generate).pack(side="left")
        ttk.Button(bar, text="Open recording", command=self.open).pack(side="left", padx=6)
        ttk.Label(bar, text="Seek (ms)").pack(side="left")
        self.position = tk.IntVar(value=0)
        self.slider = ttk.Scale(bar, from_=0, to=0, variable=self.position, length=320)
        self.slider.pack(side="left", padx=6)
        self.slider.bind("<ButtonRelease-1>", lambda _event: self.seek())
        self.slider.bind("<KeyRelease>", lambda _event: self.seek())
        self.table = ttk.Treeview(root, columns=COLUMNS, show="headings", height=COUNT_ROWS)
        for column in COLUMNS:
            label = column if column == "t_ms" else f"{column} residual ms"
            self.table.heading(column, text=label)
        self.table.pack(fill="both", expand=True, padx=6)
        self.status = tk.StringVar(value="Generate a simulated recording or open an indexed one.")
        ttk.Label(root, textvariable=self.status, padding=6).pack(fill="x")

    def generate(self) -> None:
        self.load(lambda: demo(Path(mkdtemp(prefix="sensorlake-"))))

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
        self.slider.configure(to=self.recording.duration_ns // 1_000_000 - 500)
        self.position.set(0)
        self.seek()

    def seek(self) -> None:
        if self.recording is None:
            return
        try:
            window = self.recording.seek(int(self.position.get()))
        except (SensorlakeError, ValueError) as error:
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
    Inspector(root)
    root.mainloop()
    return 0


if __name__ == "__main__":
    sys.exit(main())
