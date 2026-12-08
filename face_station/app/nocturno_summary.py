"""Read-only match data for the Nocturno totals publisher."""

import json
import sqlite3
import sys
from contextlib import closing
from pathlib import Path

from .nocturno_review import ReviewRequest, compare_match


class ReadOnlyStation:
    def __init__(self, data_dir: Path):
        self.data_dir = data_dir.resolve()
        self.faces_dir = self.data_dir / "faces"

    def read_connection(self):
        database = (self.data_dir / "station.sqlite3").as_uri()
        connection = sqlite3.connect(f"{database}?mode=ro", uri=True, timeout=5)
        connection.row_factory = sqlite3.Row
        return closing(connection)


def main():
    store = ReadOnlyStation(Path(sys.argv[1]))
    fixtures = json.load(sys.stdin)
    results = [
        compare_match(store, ReviewRequest(**fixture), include_evidence=False)[0]
        for fixture in fixtures
    ]
    json.dump(results, sys.stdout)


if __name__ == "__main__":
    main()
