import json
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen

URL = "https://www.sge.com.cn/graph/Dailyhq"
OUTPUT = Path(__file__).with_name("gold-watch-data.json")

def main():
    request = Request(URL, data=b"instid=Au99.99", headers={
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "Mozilla/5.0 GoldWatch/1.0",
        "Referer": "https://www.sge.com.cn/",
        "X-Requested-With": "XMLHttpRequest",
    }, method="POST")
    with urlopen(request, timeout=30) as response:
        payload = json.loads(response.read().decode("utf-8"))
    rows = []
    for item in payload.get("time", []):
        values = item.get("value", item) if isinstance(item, dict) else item
        if not isinstance(values, list) or len(values) < 5:
            continue
        day, opening, close, low, high = values[:5]
        try:
            opening, high, low, close = map(float, (opening, high, low, close))
        except (TypeError, ValueError):
            continue
        if not isinstance(day, str) or not all((opening, high, low, close)):
            continue
        rows.append({"date": day, "open": opening, "high": high, "low": low, "close": close})
    if len(rows) < 2:
        raise RuntimeError("SGE returned fewer than two usable daily records")
    document = {"instrument": "Au99.99", "unit": "CNY/g", "updated_at": datetime.now(timezone.utc).isoformat(), "rows": rows}
    OUTPUT.write_text(json.dumps(document, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Wrote {len(rows)} daily records through {rows[-1]['date']} to {OUTPUT.name}")

if __name__ == "__main__":
    main()
