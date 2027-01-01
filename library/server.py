"""Serves the summaries and the search of the episode library.

It reads what the home computer sent to LIBRARY_DATA (one .json and one .bin for each episode) and looks
for new files when `mark` changes. Full transcripts are never sent out: an answer holds only a short
piece around the place that was found.
"""

import json
import os
import re
import sys
import threading
import time
from collections import OrderedDict, deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from vectors import SIZE, Vectors  # noqa: E402

DATA = Path(os.environ.get("LIBRARY_DATA", "/data"))
MODEL = os.environ.get("LIBRARY_MODEL", "/model")
LANGUAGES = {"en", "fa", "ar", "tr", "es", "fr", "de", "ru"}
PIECE = 260  # letters of a transcript that an answer shows
MOST = 6000  # episodes kept in memory, newest first


def letters(text):
    """The same word in Arabic and Persian letters, with or without vowel signs, counts as one."""
    text = re.sub(r"[\u064b-\u065f\u0670\u0640\u200c-\u200f]", "", text.lower())
    return text.translate(str.maketrans("يىكةأإآ", "ییکهااا"))


class Shelf:
    """All that was read at one moment. A request works with one of these from start to end."""

    def __init__(self, episodes, blocks):
        self.episodes = episodes
        self.vectors = np.concatenate(blocks) if blocks else np.zeros((0, SIZE), np.int8)
        self.owner = np.repeat(np.arange(len(blocks), dtype=np.int32), [len(b) for b in blocks])
        self.first = np.cumsum([0] + [len(b) for b in blocks])
        self.by_show = {}
        for n, episode in enumerate(episodes):
            self.by_show.setdefault(episode["show"], []).append(n)


class Library:
    def __init__(self, folder):
        self.folder, self.mark, self.lock = Path(folder), None, threading.Lock()
        self.shelf = Shelf([], [])
        self.load()

    def now(self):
        """The newest state. Only the first request after a delivery waits for the files to be read."""
        if self.stamp() != self.mark and self.lock.acquire(blocking=False):
            try:
                self.load()
            finally:
                self.lock.release()
        return self.shelf

    def stamp(self):
        try:
            return (self.folder / "mark").stat().st_mtime_ns
        except OSError:
            return None

    def load(self):
        self.mark = self.stamp()
        known = {e["id"]: e for e in self.shelf.episodes}
        found = []
        for path in self.folder.glob("*/*.json"):
            try:
                changed = path.stat().st_mtime_ns
                value = known.get(path.stem)
                if not value or value["changed"] != changed:
                    value = json.loads(path.read_text(encoding="utf-8"))
                    value["size"] = len(value.pop("passages"))
                    value.update(changed=changed, path=path)
                found.append(value)
            except (ValueError, KeyError, OSError) as error:
                print("skipped", path.name, repr(error)[:100], flush=True)
        found.sort(key=lambda e: -e["date"])
        episodes, blocks = [], []
        for value in found[:MOST]:
            try:
                block = np.fromfile(value["path"].with_suffix(".bin"), np.int8).reshape(-1, SIZE)
            except (ValueError, OSError):
                continue
            if len(block) and len(block) == value["size"]:
                blocks.append(block)
                episodes.append(value)
        self.shelf = Shelf(episodes, blocks)
        print("library:", len(episodes), "episodes,", len(self.shelf.vectors), "passages", flush=True)

    def card(self, episode, language, whole=True):
        summary = episode["summary"].get(language) or episode["summary"].get("en") or {}
        return {
            **{k: episode[k] for k in ("id", "show", "name", "language", "title", "date", "seconds", "audio")},
            "summary": summary if whole else {"lead": summary.get("lead", "")},
        }

    def text(self, episode):
        return json.loads(episode["path"].read_text(encoding="utf-8"))["passages"]

    def search(self, shelf, question, vector, language, shows, ids, spoken):
        episodes, vectors, owner = shelf.episodes, shelf.vectors, shelf.owner
        if shows or ids or spoken:
            allowed = np.array([
                (not (shows or ids) or e["show"] in shows or e["id"] in ids) and (not spoken or e["language"] == spoken)
                for e in episodes], dtype=bool)
            rows = np.flatnonzero(allowed[owner])
        else:
            rows = np.arange(len(vectors))
        if not len(rows):
            return []
        score = np.empty(len(rows), np.float32)
        for i in range(0, len(rows), 16384):
            score[i:i + 16384] = vectors[rows[i:i + 16384]].astype(np.float32) @ vector
        first = rows[np.argsort(-score)[:80]]
        points = dict(zip(rows.tolist(), score.tolist()))
        # A name or a rare word that really is in a passage counts more than likeness of meaning.
        words = [w for w in re.findall(r"\w+", letters(question)) if len(w) > 2]
        texts, hits = {}, []
        for row in first.tolist():
            n = int(owner[row])
            if n not in texts:
                texts[n] = self.text(episodes[n])
            start, text = texts[n][row - int(shelf.first[n])]
            plain = letters(text)
            share = sum(w in plain for w in words) / len(words) if words else 0
            hits.append((points[row] + 0.12 * share, n, start, text))
        hits.sort(key=lambda h: -h[0])
        found = OrderedDict()
        for value, n, start, text in hits:
            if value < 0.2:
                break
            if n not in found:
                if len(found) == 20:
                    continue
                found[n] = {**self.card(episodes[n], language, whole=False), "score": round(value, 3), "places": []}
            if len(found[n]["places"]) < 3:
                found[n]["places"].append({"at": round(start), "text": piece(text, words)})
        return list(found.values())


def piece(text, words):
    """A short part of a passage, around the first word of the question when it is in there."""
    if len(text) <= PIECE:
        return text
    plain = letters(text)
    at = min((plain.find(w) for w in words if w in plain), default=0)
    start = max(0, min(at - 80, len(text) - PIECE))
    part = text[start:start + PIECE]
    return ("… " if start else "") + re.sub(r"^\S*\s|\s\S*$", "", part) + " …"


class Limit:
    """At most `count` questions in a minute from one address. Addresses are not kept longer than that."""

    def __init__(self, count):
        self.count, self.seen, self.lock = count, {}, threading.Lock()

    def ok(self, who):
        now = time.monotonic()
        with self.lock:
            if len(self.seen) > 5000:
                self.seen = {k: v for k, v in self.seen.items() if v[-1] > now - 60}
            times = self.seen.setdefault(who, deque())
            while times and times[0] < now - 60:
                times.popleft()
            if len(times) >= self.count:
                return False
            times.append(now)
            return True


library = Library(DATA)
model = Vectors(MODEL, threads=2)
asking = threading.Lock()
limit = Limit(30)
questions = OrderedDict()


def vector_of(question):
    if question not in questions:
        with asking:
            questions[question] = model.question(question)
            while len(questions) > 1000:
                questions.popitem(last=False)
    return questions[question]


def numbers(value, most=60):
    return {int(x) for x in value.split(",")[:most] if x.isdigit()}


def answer(path, ask, who):
    shelf = library.now()
    get = lambda name, most=40: ask.get(name, [""])[0][:most]
    language = get("lang") if get("lang") in LANGUAGES else "en"
    if path == "/api/library/status":
        spoken = {}
        for e in shelf.episodes:
            spoken[e["language"]] = spoken.get(e["language"], 0) + 1
        return 200, {"episodes": len(shelf.episodes), "shows": len(shelf.by_show), "languages": spoken}, 60
    if path == "/api/library/shows":
        rows = [(shelf.episodes[n[0]], len(n)) for n in shelf.by_show.values()]
        return 200, {"shows": [{"id": e["show"], "name": e["name"], "language": e["language"], "count": count}
                               for e, count in sorted(rows, key=lambda r: r[0]["name"].lower())]}, 300
    show = re.fullmatch(r"/api/library/shows/(\d{1,12})", path)
    if show:
        rows = shelf.by_show.get(int(show[1]), [])
        return 200, {"episodes": [library.card(shelf.episodes[n], language) for n in rows]}, 300
    if path == "/api/library/recent":
        spoken, shows, out = get("spoken", 3), set(), []
        for e in shelf.episodes:
            if (not spoken or e["language"] == spoken) and e["show"] not in shows:
                shows.add(e["show"])
                out.append(library.card(e, language, whole=False))
                if len(out) == 24:
                    break
        return 200, {"episodes": out}, 300
    if path == "/api/library/search":
        question = re.sub(r"\s+", " ", get("q", 200)).strip()
        if len(question) < 2:
            return 400, {"error": "Ask something"}, 0
        if not limit.ok(who):
            return 429, {"error": "Too many questions. Try again in a minute."}, 0
        ids = {x for x in get("episodes", 2000).split(",") if re.fullmatch(r"[0-9a-f]{16}", x)}
        found = library.search(shelf, question, vector_of(question), language, numbers(get("shows", 800)), ids, get("spoken", 3))
        return 200, {"results": found, "episodes": len(shelf.episodes)}, 60
    return 404, {"error": "Not found"}, 0


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def do_GET(self):
        url = urlsplit(self.path)
        who = (self.headers.get("x-forwarded-for") or self.client_address[0]).split(",")[0].strip()
        try:
            status, value, age = answer(url.path, parse_qs(url.query), who)
        except Exception as error:
            print("error", url.path, repr(error)[:200], flush=True)
            status, value, age = 500, {"error": "Something went wrong"}, 0
        body = json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()
        self.send_response(status)
        self.send_header("content-type", "application/json; charset=utf-8")
        self.send_header("content-length", str(len(body)))
        self.send_header("cache-control", f"public, max-age={age}" if age else "no-store")
        self.send_header("x-content-type-options", "nosniff")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    do_HEAD = do_GET

    def log_message(self, *args):
        pass  # Questions are not written down.


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 3000))
    print("listening on", port, flush=True)
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()
