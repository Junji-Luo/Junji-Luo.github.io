from datetime import datetime, time, timezone
from pathlib import Path
from time import time_ns
from urllib.request import Request, urlopen
import json
import math

SOURCE = "http://www.beijingrtj.com/admin/get_price5.php"
OUTPUT = Path(__file__).with_name("gold-watch-data.json")


def read_quote():
    # Match the data request used by the official mobile quote page.
    request = Request(
        f"{SOURCE}?t={time_ns() // 1_000_000}",
        data=b"",
        headers={
            "Content-Type": "application/x-www-form-urlencoded",
            "Cache-Control": "no-cache",
        },
    )
    with urlopen(request, timeout=8) as response:
        fields = response.read(4096).decode("ascii").strip().split(",")
    if len(fields) != 17 or fields[0] != "price":
        raise ValueError("Unexpected RTJ quote format")
    buyback, sale = map(float, fields[1:3])
    if not all(math.isfinite(value) and value > 0 for value in (buyback, sale)):
        raise ValueError("Missing gold prices")
    quoted_time = time.fromisoformat(fields[16]).isoformat(timespec="seconds")
    return {"buyback": buyback, "sale": sale, "time": quoted_time}


def update():
    quote = read_quote()
    previous = json.loads(OUTPUT.read_text(encoding="utf-8")) if OUTPUT.exists() else {}
    if all(previous.get(field) == value for field, value in quote.items()):
        print("Official quote unchanged")
        return
    quote["capturedAt"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    temporary = OUTPUT.with_suffix(".tmp")
    temporary.write_text(json.dumps(quote, indent=2) + "\n", encoding="utf-8")
    temporary.replace(OUTPUT)


if __name__ == "__main__":
    update()
