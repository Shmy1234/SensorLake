use std::cell::Cell;
use std::time::Instant;

use serde::Serialize;
use stats_alloc::INSTRUMENTED_SYSTEM;

#[derive(Clone, Copy, Default, Serialize)]
pub struct Measurement {
    calls: u64,
    ns: u128,
    allocations: usize,
    reallocations: usize,
    bytes_allocated: usize,
    bytes_deallocated: usize,
}

#[derive(Clone, Copy, Default, Serialize)]
pub struct Profile {
    pub group: Measurement,
    pub enqueue: Measurement,
    pub read: Measurement,
    pub scan_only: Measurement,
    pub scan: Measurement,
    pub lookup: Measurement,
    pub copy_insert: Measurement,
    pub drop_selection: Measurement,
    pub drop_payloads: Measurement,
    pub query: Measurement,
}

thread_local! {
    static COUNTS: Cell<Profile> = Cell::default();
}

pub fn take() -> Profile {
    COUNTS.take()
}

pub fn measure<T>(field: fn(&mut Profile) -> &mut Measurement, work: impl FnOnce() -> T) -> T {
    let before = INSTRUMENTED_SYSTEM.stats();
    let start = Instant::now();
    let result = work();
    let ns = start.elapsed().as_nanos();
    let delta = INSTRUMENTED_SYSTEM.stats() - before;
    let mut profile = COUNTS.get();
    let part = field(&mut profile);
    part.calls += 1;
    part.ns += ns;
    part.allocations += delta.allocations;
    part.reallocations += delta.reallocations;
    part.bytes_allocated += delta.bytes_allocated;
    part.bytes_deallocated += delta.bytes_deallocated;
    COUNTS.set(profile);
    result
}
