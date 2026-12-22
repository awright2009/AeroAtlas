"""Process-wide upstream pacing. No background refresh or automatic retries."""
from email.utils import parsedate_to_datetime
import threading
import time

def cooldown(error, minimum=600):
    value = (getattr(error, 'headers', None) or {}).get('Retry-After', '')
    try:
        delay = int(value)
    except ValueError:
        try:
            delay = parsedate_to_datetime(value).timestamp() - time.time()
        except (ValueError, TypeError, OverflowError):
            delay = 0
    return max(minimum, delay)

class Gate:
    def __init__(self, interval):
        self.lock = threading.Lock()
        self.interval = interval
        self.next = 0
        self.pause = 0

    def enter(self):
        with self.lock:
            now = time.monotonic()
            if now < self.pause:
                return False
            self.next = max(self.next, now) + self.interval
            delay = self.next - self.interval - now
        if delay > 0:
            time.sleep(delay)
        return time.monotonic() >= self.pause

    def failed(self, error):
        code = getattr(error, 'code', None)
        if code == 404:
            return
        with self.lock:
            delay = cooldown(error, 600 if code in (403, 429) else 15)
            self.pause = max(self.pause, time.monotonic() + delay)

imagery = Gate(0.25)
metadata = Gate(2)
