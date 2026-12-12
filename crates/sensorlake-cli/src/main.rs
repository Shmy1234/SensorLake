mod alignment;
mod bench;
mod commands;
mod inspect;
mod stats;
mod workload;

use std::path::PathBuf;
use std::process::ExitCode;

use clap::{Parser, Subcommand};

#[derive(Debug, Parser)]
#[command(
    name = "sensorlake",
    version,
    about = "Decode-aware queries over robot recordings"
)]
struct Cli {
    #[command(subcommand)]
    command: Command,
}

#[derive(Debug, Subcommand)]
enum Command {
    Generate {
        #[arg(long)]
        seed: u64,
        #[arg(long)]
        duration_s: u64,
        #[arg(long)]
        out: PathBuf,
        #[arg(long)]
        truth: PathBuf,
    },
    Index {
        recording: PathBuf,
    },
    Query {
        recording: PathBuf,
        #[arg(long)]
        spec: PathBuf,
        #[arg(long)]
        out: PathBuf,
        #[arg(long)]
        report: PathBuf,
        #[arg(long, help = "Include decoded chunk indices in the JSON report")]
        include_chunks: bool,
    },
    Inspect {
        recording: PathBuf,
        #[arg(long)]
        truth: Option<PathBuf>,
        #[arg(long)]
        out: PathBuf,
    },
    Bench {
        #[arg(long, default_value_t = 7)]
        seed: u64,
        #[arg(long, default_value_t = 60)]
        duration_s: u64,
        #[arg(long, default_value_t = 30)]
        repeats: u32,
        #[arg(long, default_value_t = 5)]
        positions: u32,
        #[arg(long)]
        work_dir: PathBuf,
        #[arg(long)]
        out: PathBuf,
    },
}

fn main() -> ExitCode {
    let cli = Cli::parse();
    let outcome = match cli.command {
        Command::Generate {
            seed,
            duration_s,
            out,
            truth,
        } => commands::generate(seed, duration_s, &out, &truth),
        Command::Index { recording } => commands::index(&recording),
        Command::Query {
            recording,
            spec,
            out,
            report,
            include_chunks,
        } => commands::query(&recording, &spec, &out, &report, include_chunks),
        Command::Inspect {
            recording,
            truth,
            out,
        } => inspect::inspect(&recording, truth.as_deref(), &out),
        Command::Bench {
            seed,
            duration_s,
            repeats,
            positions,
            work_dir,
            out,
        } => {
            let config = bench::BenchConfig {
                seed,
                duration_s,
                repeats,
                positions,
            };
            bench::bench(&config, &work_dir, &out)
        }
    };
    match outcome {
        Ok(()) => ExitCode::SUCCESS,
        Err(failure) => {
            eprintln!("error: {}", failure.message);
            ExitCode::from(failure.code)
        }
    }
}
