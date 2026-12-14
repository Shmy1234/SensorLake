import Link from "next/link";
import { Download, Terminal, ShieldAlert, Laptop } from "lucide-react";

export default function DownloadPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <h1 className="font-display text-3xl font-semibold text-[var(--text)]">
        Download SensorLake Desktop and CLI
      </h1>
      <p className="mt-3 text-base text-[var(--secondary)]">
        The hosted website shows pre-computed runs from simulated recordings. Run the Tauri desktop
        app or Rust CLI locally to generate recordings, index your own MCAP files, and execute live
        queries.
      </p>

      <div className="mt-8 grid gap-6 md:grid-cols-2 [&>section]:min-w-0">
        <section className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-6">
          <div className="flex items-center gap-2 text-[var(--accent)]">
            <Laptop className="h-5 w-5" />
            <h2 className="font-display text-xl font-semibold text-[var(--text)]">
              SensorLake Desktop (Tauri)
            </h2>
          </div>
          <p className="mt-2 text-sm text-[var(--secondary)]">
            Loads the same SensorLake interface, invokes the local Rust engine directly, and adds
            device-code sign-in plus one-click Push to Library. Nothing uploads automatically.
          </p>
          <ul className="mt-4 space-y-2 text-sm text-[var(--text)]">
            <li>Windows x64 installer (.msi / .exe)</li>
            <li>macOS Apple Silicon and Intel (.dmg)</li>
            <li>Linux AppImage / .deb</li>
          </ul>
          <p className="mt-4 font-mono text-xs text-[var(--secondary)]">
            Build from source: cd desktop &amp;&amp; npm install &amp;&amp; npm run tauri build
          </p>
        </section>

        <section className="rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-6">
          <div className="flex items-center gap-2 text-[var(--accent)]">
            <Terminal className="h-5 w-5" />
            <h2 className="font-display text-xl font-semibold text-[var(--text)]">
              Rust CLI (`sensorlake`)
            </h2>
          </div>
          <p className="mt-2 text-sm text-[var(--secondary)]">
            Standalone binary for generating seeded MCAP recordings, building temporal sidecars,
            running aligned queries to Arrow IPC, and benchmarking.
          </p>
          <pre
            tabIndex={0}
            className="mt-4 overflow-x-auto rounded-lg border border-[var(--divider)] bg-[var(--surface-2)] p-3 font-mono text-xs text-[var(--text)]"
          >
{`cargo build --release --locked -p sensorlake-cli
sensorlake generate --seed 7 --duration-s 60 --out demo.mcap --truth truth.json
sensorlake index demo.mcap
sensorlake query demo.mcap --spec query.json --out out.arrow --report report.json --include-chunks`}
          </pre>
        </section>
      </div>

      <section className="mt-8 rounded-xl border border-[var(--divider)] bg-[var(--surface)] p-6">
        <div className="flex items-center gap-2 text-[var(--accent)]">
          <ShieldAlert className="h-5 w-5" />
          <h2 className="font-display text-lg font-semibold text-[var(--text)]">
            Unsigned release notice
          </h2>
        </div>
        <p className="mt-2 text-sm text-[var(--secondary)]">
          The v0.2.0 desktop installers are unsigned open-source builds. On Windows, click More info
          and Run anyway in SmartScreen. On macOS, open from System Settings under Privacy and
          Security. You can also build directly from the repository with Cargo and Tauri.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link
            href="/sign-in"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
          >
            <Download className="h-4 w-4" />
            Sign in to link desktop
          </Link>
        </div>
      </section>
    </div>
  );
}
