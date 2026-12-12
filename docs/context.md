# SensorLake: context
## Delivery contract
- Desktop + CLI. Open directly in the working tool. No marketing homepage.
- Release scenario: Open a generated recording, seek across streams and check alignment and selective reads.
- Use this repository's own ignored .env. Keep the CPU fixture runnable without paid services.
- Verify failure handling, clean install, packaging and online CPU execution. Record commands and gaps in PROGRESS.md.
## Current state
- The Tk desktop and Python SDK use the Rust CLI. The web viewer is retired. Build the host CLI ZIP and wheel with `python scripts/package.py --smoke` (headless Linux requires xvfb-run -a). See USAGE.md for installation and PROGRESS.md for Windows evidence and pending platform runs.
## Purpose
Robotics teams spend substantial effort decoding and aligning asynchronous recordings for training data. SensorLake serves researchers and infrastructure teams with temporal queries that extract aligned windows while avoiding unnecessary decoding.
## Required release
- Rust temporal indexing and selective decoding.
- Multimodal alignment on small public or generated MCAP/robotics datasets.
- A Python SDK.
- CPU-only queries and a reproducible lightweight demonstration.
## Optional extensions
- Optional: larger licensed public datasets.
- Optional: object storage and streaming ingestion.
- Optional: ROS 2 or LeRobot compatibility after dependency and license verification.
- Optional: broader columnar query integration where resource budgets justify it.
## Out of scope
- Required sensors, robots or physical data collection.
- Treating replicated or generated recordings as independent real-world data.
- Unverified dataset licenses or decoding permissions.
- Mandatory distributed processing or large storage services.
## Stack
- Rust for ingestion, temporal indexes, query planning and decoding control.
- Python for the SDK and reference preprocessing.
- MCAP for small robotics recording fixtures.
- Candidate: PyO3 for Python bindings; Arrow/Parquet for columnar representations.
- Optional technology: DataFusion for broader query integration.
- Optional technologies: S3-compatible storage for remote objects; ROS 2/LeRobot for dataset interoperability.
## Engineering constraints
- Develop, install, test, benchmark, package and demonstrate online on CPUs without mandatory spend.
- Start with the unverified planning envelope of 2 vCPUs, 4 GB RAM and 10 GB storage.
- Use GitHub Actions for builds, tests, benchmark smoke tests and release packaging.
- Use deterministic samples and generated fixtures when external data is unavailable.
- Preserve provenance, timestamp corrections and alignment semantics.
- Verify dataset licenses, codecs and decoding dependencies before use.
- Use chunked processing and bounded working sets.
## Evidence rules
- Label public, generated and replicated data separately.
- Check aligned windows against reference preprocessing.
- Measure decoded bytes, latency, throughput, memory and storage overhead separately.
- Report repeated comparisons and variation; do not turn scale targets into achieved results.
- Existing implementation. Verify from a clean install before any release claim.
## Key risks
- Public dataset licenses are unverified.
- Codec access patterns and timestamp drift can undermine selective decoding or alignment.
## Open questions for the owner
- Which small recording formats, modalities and datasets should the first release support?
- Which dataset and codec licenses can be approved?
- Which online environment and fallback support native builds, decoding and packaging?
