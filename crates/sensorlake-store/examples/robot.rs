use std::error::Error;
use std::path::Path;
use std::time::Instant;

use sensorlake_core::query::Query;
use sensorlake_store::query::{Phase, QueryOutput};
use sensorlake_store::{index, naive, official, query};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

#[cfg(feature = "profile-fetch")]
#[global_allocator]
static ALLOCATOR: &stats_alloc::StatsAlloc<std::alloc::System> = &stats_alloc::INSTRUMENTED_SYSTEM;

type Result<T> = std::result::Result<T, Box<dyn Error>>;

#[derive(Clone, Copy)]
enum Reader {
    SensorLake,
    Official,
    Scan,
}

impl Reader {
    fn measure(self, path: &Path, spec: &Query) -> Result<(QueryOutput, Value)> {
        let mut elapsed = [0_u128; 5];
        let mut current = Phase::Index;
        let start = Instant::now();
        let mut last = start;
        let mut change = |phase| {
            let now = Instant::now();
            elapsed[current as usize] += (now - last).as_nanos();
            last = now;
            current = phase;
        };
        #[cfg(feature = "profile-fetch")]
        sensorlake_store::profile::take();
        let (name, output) = self.read(path, spec, &mut change)?;
        change(Phase::Report);
        #[cfg(feature = "profile-fetch")]
        let timing = json!({"reader":name, "profile":sensorlake_store::profile::take()});
        #[cfg(not(feature = "profile-fetch"))]
        let timing = json!({
            "reader":name, "total_ns":(last-start).as_nanos(),
            "index_ns":elapsed[0], "decode_ns":elapsed[1], "align_ns":elapsed[2],
            "arrow_ns":elapsed[3], "report_drop_ns":elapsed[4],
        });
        Ok((output, timing))
    }

    fn read(
        self,
        path: &Path,
        spec: &Query,
        mut change: impl FnMut(Phase),
    ) -> Result<(&'static str, QueryOutput)> {
        #[cfg(feature = "profile-fetch")]
        {
            sensorlake_store::profile::measure(
                |p| &mut p.query,
                || self.execute(path, spec, &mut change),
            )
        }
        #[cfg(not(feature = "profile-fetch"))]
        {
            self.execute(path, spec, &mut change)
        }
    }

    fn execute(
        self,
        path: &Path,
        spec: &Query,
        mut change: impl FnMut(Phase),
    ) -> Result<(&'static str, QueryOutput)> {
        Ok(match self {
            Self::SensorLake => (
                "sensorlake",
                query::observe(path, spec, |_| {}, &mut change)?,
            ),
            Self::Official => ("mcap", official::run(path, spec, &mut change)?),
            Self::Scan => ("scan", naive::observe(path, spec, &mut change)?),
        })
    }
}

fn window(path: &Path, start: i64, count: u32) -> Result<Value> {
    let spec = json!({
        "start_ns":start, "period_ns":50_000_000,"count":count,
        "topics":[
            {"topic":"/sonar","method":"nearest","tolerance_ns":60_000_000},
            {"topic":"/motion","method":"nearest","tolerance_ns":40_000_000}
        ]
    });
    let query = Query::parse(&serde_json::to_vec(&spec)?)?;
    let reference = naive::run(path, &query)?;
    let mut readers = [Reader::SensorLake, Reader::Official, Reader::Scan];
    let mut runs = Vec::new();
    let mut counters = Vec::new();
    for round in 0..=if cfg!(feature = "profile-fetch") {
        3
    } else {
        30
    } {
        for reader in readers {
            let (output, timing) = reader.measure(path, &query)?;
            if output.batch != reference.batch || output.report.topics != reference.report.topics {
                return Err(
                    format!("aligned output mismatch at {start}, round {round}: {timing}").into(),
                );
            }
            if round == 0 {
                counters.push(json!({"reader":timing["reader"], "io":output.report.io}));
            } else {
                runs.push(timing);
            }
        }
        readers.rotate_left(1);
    }
    Ok(
        json!({"query":spec, "all_equal":true, "io":counters, "runs":runs,
        "topics":reference.report.topics.iter().map(|(name,t)|json!({
            "topic":name,"present":t.present,"missing":t.missing.len(),"reused":t.reused
        })).collect::<Vec<_>>() }),
    )
}

fn main() -> Result<()> {
    let path = Path::new("artifacts/robot.mcap");
    let digest = format!("{:x}", Sha256::digest(std::fs::read(path)?));
    let sidecar = index::write_index(path)?;
    let mut builds = Vec::new();
    for _ in 0..30 {
        let start = Instant::now();
        index::write_index(path)?;
        builds.push(start.elapsed().as_nanos());
    }
    let windows = [(300_000_000_000, 10), (270_000_000_000, 1200), (0, 12000)]
        .into_iter()
        .map(|(start, count)| window(path, start, count))
        .collect::<Result<Vec<_>>>()?;
    if digest != format!("{:x}", Sha256::digest(std::fs::read(path)?)) {
        return Err("recording changed during benchmark".into());
    }
    let result = json!({"chunk_crc":{"sensorlake":true, "scan":true, "mcap":false},"windows":windows, "build_ns":builds, "sidecar_bytes":sidecar.metadata()?.len(),
        "mcap_sha256":digest, "mcap_bytes":path.metadata()?.len()});
    let target = if cfg!(feature = "profile-fetch") {
        "artifacts/profile.json"
    } else {
        "artifacts/robot.json"
    };
    std::fs::write(target, serde_json::to_vec_pretty(&result)?)?;
    Ok(())
}
