# SensorLake progress

## 21 December 2026

Issue #29 adds a [first offline query](README.md#first-offline-query). At 25e09d3 the old example failed in an empty directory with exit 2 for missing query.json. Supplying the spec exposed exit 3 for the absent sidecar. Neither the recording, spec nor index was tracked.

With seed 7 and 60 s of generated data, the empty object failed with exit 2. The complete spec returned ten rows from chunk 42. PyArrow confirmed a 50 ms grid from 42.20 through 42.65 s and camera, IMU and lidar null counts of 10, 0 and 5. Lidar missed odd rows counting from zero. The report showed no reuse, 15 decoded messages, 209,251 decompressed bytes and reads of 195,516 recording bytes and 91,697 index bytes. The README checks the recording SHA-256 across indexing, failure and retry.

The [original SCITOS comparison](docs/robot.md) and [dense follow-up](docs/dense.md) remain separate from generated timings. No benchmark, desktop package or hosted service was rerun for this documentation change.

Issue #28 tightens [portable ZIP validation](desktop/README.md#portable-zip-checks). At 2abcd70 a one-bit change to the local filename, compression method, uncompressed size or central encryption flag replaced a good ZIP. Python rejected the name and encryption changes. Windows tar rejected the method and size changes.

Windows PowerShell 5.1 now checks both headers against the four input names, file sizes and actual entry boundaries. It verifies the decompressed length, CRC-32 and SHA-256 and compares the compressed bytes with fresh Deflate output. This costs an extra compression pass and buffers one compressed entry. The checks target this writer's classic ZIP format.

Both publication stages rejected 138 mutations each, including matching bad sizes, CRCs and shifted directory boundaries. The tests preserved existing ZIP bytes, removed candidates, retained an unrelated file and passed lock and retry checks. Python zipfile, Windows tar and the clean panel extraction matched all four staged files. The offline panel recovered after restoring its engine. CLI recovery preserved the recording and PyArrow matched all ten rows across three results. Nine panel tests and three native tests passed. Run the separate packaging and desktop checks in the README alongside the root gate.

Issue #27 closes a gap in the [portable ZIP checks](desktop/README.md). Windows PowerShell 5.1 accepted a changed central CRC when all decompressed SHA-256 digests matched. Python flagged sensorlake.exe and Windows tar exited 1. Before publication the packager now checks both header CRCs against the decompressed bytes of each entry.

The isolated tests rejected central-only, local-only and matching wrong CRCs on first publication and replacement. No candidate remained, the previous archive hash was preserved and retry succeeded. Python and Windows tar read the original and rebuilt packages. All four entries matched their inputs. The extracted WebView2 panel recovered from a missing engine. CLI recovery preserved the recording and PyArrow matched all ten rows across the three outputs.

Issue #25 hardens the [Windows portable build](desktop/README.md). At 87c5d0a the packager creates an exclusive sibling file, checks the four root names and compares each decompressed SHA-256 with its input before moving or replacing the ZIP. A failed build can leave the previous version at the destination. Close locking programs and retry before extracting. The desktop accepts an absolute engine override or uses only the sibling when unset.

Windows PowerShell 5.1 reproduced loss of the old ZIP on a locked source. The isolated regression suite passed first publication and replacement under paths with spaces. Source and destination locks, malformed, missing, duplicate, nested and altered entries all failed with the original ZIP hash intact. Three native tests and nine mocked panel tests passed. Run the separate packaging, panel and GUI checks described in the desktop README alongside the root gate. Keep unsigned builds and generated recordings local.

## Previous work

Issue #23 binds desktop device codes and sessions to the normalized website origin. Changing destinations, cancelling, signing out or requesting another code discards old authorization. Late responses cannot restore it. The local query remains available independently. See the [account workflow and limits](desktop/README.md#optional-website-account).

Nine mocked panel tests cover retries, replacement, cancellation, origin changes and offline results. Two native tests cover destination validation and a loopback redirect with an encoded synthetic code. No live sign-in, hosted UI, upload or packaging run for this change. Local disconnect cannot revoke server state or recall an in-flight request.

Issue #21 adds a [portable Windows x64 Tauri demo](desktop/README.md). Extract the pair of executables together. The panel uses the sibling engine unless SENSORLAKE_BIN explicitly selects another. The [Tk wheel and CLI ZIP](USAGE.md) remain separate. Tk can reopen generated recordings with truth metadata. The website remains optional.

On Windows, the packaged WebView2 panel ran from a fresh directory with spaces outside the checkout with only Windows directories on PATH. Windows UI Automation invoked Run local query, verified the missing-engine message and cleared output, restored the sibling and retried. The CLI rejected a mismatched sidecar with exit 3, rebuilt it explicitly, rejected a malformed spec with exit 2 and succeeded on retry. The recording SHA-256 was unchanged. PyArrow compared both panel outputs with the rebuilt query. All three contained the same ten rows starting at 2 s, chunk 2, 295,675 recording bytes and 45,497 index bytes read. The callback test covers invalid numeric inputs separately.

Run the package and GUI scripts separately from the root verification gate. CI adds the callback test and portable build to the Windows distribution job. The protected-change label covers the workflow. No installer, Linux or macOS Tauri build, sign-in, upload or hosted UI was tested. The existing CRC path and independent acceptance reference are unchanged.

The [dense study](docs/dense.md) now rounds the two upper quartiles directly from the original samples. The 60 s lead varied. SensorLake still lost at 600 s, despite lower decode time. The [original study](docs/robot.md) and raw observations remain intact.
