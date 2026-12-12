# Website test migration

This change retires the standalone browser interface. Browser-only layout, animation and DOM assertions no longer apply. The replacement tests below cover retained behavior on the supported platform. They do not establish one-for-one equivalence with every browser assertion.

The test-count exception requires owner approval, deletion of the exact original Git blob and a tracked replacement test. It never applies to an edited test or any other path. Run the regular test suite and the full guard before integration.

| Retired browser file | Required test | Behavior |
|---|---|---|
| `viewer/src/components.test.tsx` | `tests/test_inspector.py::test_desktop_window_shows_a_seek` | Display a seek in the native Tk window. |
| `viewer/src/data.test.ts` | `tests/test_inspector.py::test_sdk_query_returns_arrow_and_report` | Check Arrow results and read evidence from the SDK. |
| `viewer/src/planner.test.ts` | `tests/test_inspector.py::test_seek_into_camera_dropout_reads_selectively` | Validate selective decoding on a known sensor dropout. |
| `viewer/src/replay.test.ts` | `tests/test_inspector.py::test_seek_outside_dropout_aligns_every_stream` | Seek to a known time and verify stream alignment. |
| `viewer/src/state.test.ts` | `tests/test_inspector.py::test_failed_seek_clears_previous_rows` | Clear stale results when a seek fails and verify recovery. |
