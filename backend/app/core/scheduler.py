"""Small background thread that calls one function at a fixed pace while the API is up."""
import logging
import threading
from collections.abc import Callable, Iterator
from contextlib import contextmanager

log = logging.getLogger("beautyops")


@contextmanager
def every(seconds: float, job: Callable[[], None], *, first: float = 5) -> Iterator[None]:
    stop = threading.Event()

    def loop() -> None:
        wait = first
        while not stop.wait(wait):
            wait = seconds
            try:
                job()
            except Exception:  # a database restart must not end the schedule
                log.exception("scheduled job failed")

    thread = threading.Thread(target=loop, name="agents", daemon=True)
    thread.start()
    try:
        yield
    finally:
        stop.set()
        thread.join(timeout=10)
