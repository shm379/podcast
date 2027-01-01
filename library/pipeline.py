"""Writes down podcast episodes on a computer with a graphics card and sends the result to the site.

For each episode: the speech becomes text (Whisper large-v3-turbo), a local language model writes a
short summary in every language of the site, and short passages get vectors for the search. Nothing
is sent to an outside service. Run it again at any time: finished episodes are skipped.

    python pipeline.py run --hours 4     work through the plan, newest episodes first
    python pipeline.py show 744021 -n 3  only the latest episodes of one show
    python pipeline.py push              send what is ready and was not sent yet
"""

import argparse
import contextlib
import gc
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import traceback
from pathlib import Path

HOME = Path(os.environ.get("NABUCAST_HOME", r"D:\NabuCast"))
SITE = os.environ.get("NABUCAST_SITE", "https://cast.nabuxai.com")
HOST = os.environ.get("NABUCAST_SSH", "nabux")
REMOTE = os.environ.get("NABUCAST_REMOTE", "/opt/nabucast/library")
os.environ.setdefault("HF_HOME", str(HOME / "cache" / "hf"))

LANGUAGES = {
    "en": "English", "fa": "Persian (Farsi)", "ar": "Arabic (Modern Standard)", "tr": "Turkish",
    "es": "Spanish", "fr": "French", "de": "German", "ru": "Russian",
}
# News is stale within days and a wrong word does harm there. Music and recitations have no text to sum up.
SKIPPED = {"news", "music", "belief"}
SHOWS = 15  # per language, from the top of its charts
DEPTH = 12  # episodes per show; every night goes on where the last one stopped
LONGEST = 3 * 3600
BATCH = 8  # episodes per round: speech, then summaries, then vectors, so one model is loaded at a time
OUT, WORK, LOGS, MODELS = (HOME / name for name in ("out", "work", "logs", "models"))
LLM = MODELS / "llm" / "gemma-4-E4B-it-qat-UD-Q4_K_XL.gguf"
VECTORS = MODELS / "harrier-270m"
PORT = 18231


def log(*parts):
    line = time.strftime("%Y-%m-%d %H:%M:%S ") + " ".join(str(p) for p in parts)
    print(line, flush=True)
    with open(LOGS / "pipeline.log", "a", encoding="utf-8") as f:
        f.write(line + "\n")


def key(show, episode):
    """The site finds an episode's file by the same words: show, date and title."""
    text = f"{show}|{episode['date']}|{episode['title']}"
    return hashlib.sha256(text.encode()).hexdigest()[:16]


def save(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_suffix(".part")
    part.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    part.replace(path)


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


# --- What to do -------------------------------------------------------------------------------------


def get(path, **params):
    import requests

    for attempt in range(3):
        try:
            r = requests.get(SITE + "/api/" + path, params=params, timeout=60)
            r.raise_for_status()
            return r.json()
        except Exception:
            if attempt == 2:
                raise
            time.sleep(5)


def plan():
    """The top shows of every language, one episode of each show before the next one of any."""
    shows = []
    for code in LANGUAGES:
        rows, page = [], 0
        while len(rows) < SHOWS and page < 4:
            items = get("search", language=code, sort="popular", page=page, limit=48)["items"]
            rows += [s for s in items if s["genre"] not in SKIPPED and not s["explicit"]]
            page += 1
        shows.append(rows[:SHOWS])
    # One show of each language in turn, so an early stop leaves no language empty.
    shows = [row[i] for i in range(SHOWS) for row in shows if i < len(row)]
    lists = []
    for show in shows:
        try:
            data = get(f"shows/{show['id']}")
        except Exception as e:
            log("no episodes", show["id"], e)
            continue
        lists.append((show, [e for e in data["episodes"] if e["date"]][:DEPTH]))
    for depth in range(DEPTH):
        for show, episodes in lists:
            if depth < len(episodes):
                yield show, episodes[depth]


def waiting(work):
    for show, episode in work:
        id = key(show["id"], episode)
        folder = OUT / str(show["id"])
        if not (folder / f"{id}.json").exists() and not (folder / f"{id}.failed").exists():
            yield show, episode, id


# --- Speech to text ---------------------------------------------------------------------------------


def cuda():
    """Makes the CUDA libraries that came with pip visible to the speech engine."""
    import site

    for base in site.getsitepackages():
        for folder in Path(base, "nvidia").glob("*/bin"):
            os.add_dll_directory(str(folder))
            os.environ["PATH"] = str(folder) + os.pathsep + os.environ["PATH"]


def download(url, path):
    import requests

    with requests.get(url, stream=True, timeout=60, headers={"User-Agent": "NabuCast/1.1"}) as r:
        r.raise_for_status()
        size = 0
        with open(path, "wb") as f:
            for block in r.iter_content(1 << 20):
                size += len(block)
                if size > 400e6:
                    raise ValueError("audio is too large")
                f.write(block)


@contextlib.contextmanager
def ears():
    cuda()
    from faster_whisper import BatchedInferencePipeline, WhisperModel

    model = WhisperModel(str(MODELS / "whisper-turbo"), device="cuda", compute_type="int8_float16")
    try:
        yield BatchedInferencePipeline(model)
    finally:
        del model
        gc.collect()


def transcribe(model, path, language):
    segments, info = model.transcribe(
        str(path), language=language, batch_size=8, vad_filter=True, without_timestamps=False,
        condition_on_previous_text=False, beam_size=3,
    )
    if info.duration > LONGEST:
        raise ValueError("longer than three hours")
    rows, last = [], ""
    for s in segments:
        text = s.text.strip()
        # Over music the engine may repeat one line for minutes.
        if text and text != last and s.no_speech_prob < 0.85:
            rows.append([round(s.start, 1), round(s.end, 1), text])
        last = text
    return rows, info.duration


# --- Summaries --------------------------------------------------------------------------------------

SCHEMA = {
    "type": "object",
    "properties": {
        "lead": {"type": "string"},
        "points": {"type": "array", "items": {"type": "string"}, "minItems": 3, "maxItems": 6},
        "topics": {"type": "array", "items": {"type": "string"}, "minItems": 2, "maxItems": 4},
    },
    "required": ["lead", "points", "topics"],
}


@contextlib.contextmanager
def writer():
    server = HOME / "bin" / "llama" / "llama-server.exe"
    with open(LOGS / "llama.log", "w") as out:
        process = subprocess.Popen(
            [server, "-m", LLM, "--host", "127.0.0.1", "--port", str(PORT), "-ngl", "99", "-c", "20480",
             "-np", "1", "-fa", "on", "-ctk", "q8_0", "-ctv", "q8_0", "--jinja", "--no-webui"],
            stdout=out, stderr=out, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    import requests

    try:
        for _ in range(180):
            if process.poll() is not None:
                raise RuntimeError("the language model did not start, see llama.log")
            with contextlib.suppress(requests.RequestException):
                if requests.get(f"http://127.0.0.1:{PORT}/health", timeout=2).ok:
                    break
            time.sleep(1)
        yield
    finally:
        process.terminate()
        process.wait(30)


def ask(messages, schema=None, limit=900):
    import requests

    body = {
        "messages": messages, "temperature": 0.2, "max_tokens": limit, "cache_prompt": True,
        "chat_template_kwargs": {"enable_thinking": False},
    }
    if schema:
        body["response_format"] = {"type": "json_schema", "json_schema": {"name": "summary", "schema": schema}}
    r = requests.post(f"http://127.0.0.1:{PORT}/v1/chat/completions", json=body, timeout=600)
    r.raise_for_status()
    return r.json()["choices"][0]["message"]["content"]


def tokens(text):
    import requests

    r = requests.post(f"http://127.0.0.1:{PORT}/tokenize", json={"content": text}, timeout=60)
    return len(r.json()["tokens"])


RULES = (
    "Use only what the transcript says. Skip advertisements, credits and requests to subscribe. "
    "The transcript was made by a machine and has mistakes: leave out a name or number that looks wrong. "
    "Write plainly, in the third person, without praise."
)


def summarize(show, episode, rows):
    text = " ".join(row[2] for row in rows)
    head = f'Podcast: "{show["title"]}" by {show["author"]}. Episode: "{episode["title"]}".'
    size, room = tokens(text), 15000
    if size > room:
        count = -(-size // room)
        step = -(-len(text) // count)
        notes = [
            ask([{"role": "user", "content": f"{head}\n\n<part>\n{text[i:i + step]}\n</part>\n\n"
                  f"This is part {n + 1} of {count} of the transcript. Write its main facts and ideas in "
                  f"English as 6 to 10 short notes. {RULES}"}], limit=700)
            for n, i in enumerate(range(0, len(text), step))
        ]
        text = "\n".join(notes)
    messages = [{"role": "user", "content":
                 f"{head}\n\n<transcript>\n{text}\n</transcript>\n\nSum up this episode in English. "
                 "`lead`: one or two sentences that say what it is about. `points`: 4 to 6 short sentences with "
                 "its main facts and ideas. `topics`: 2 to 4 subjects of one to three words each. " + RULES}]
    answer = ask(messages, SCHEMA)
    result = {"en": tidy(json.loads(answer))}
    messages.append({"role": "assistant", "content": answer})
    for code, name in LANGUAGES.items():
        if code == "en":
            continue
        # Each language is asked for after the same beginning, which the server reads only once.
        again = messages + [{"role": "user", "content":
                 f"Now write the same summary in {name}: the same facts in the same order, in natural {name} as a "
                 "native editor would write it, not word by word. Write names of people the way that language does. "
                 f"Every value must be in {name}."}]
        for attempt in range(2):
            try:
                value = tidy(json.loads(ask(again, SCHEMA)))
                if right_script(code, value):
                    result[code] = value
                    break
            except (ValueError, KeyError):
                pass
    return result


def tidy(value):
    clean = lambda s: re.sub(r"\s+", " ", s.replace("*", "")).strip()
    return {
        "lead": clean(value["lead"])[:600],
        "points": [clean(p)[:400] for p in value["points"] if clean(p)],
        "topics": [clean(t)[:40] for t in value["topics"] if clean(t)],
    }


SCRIPTS = {"fa": r"[\u0600-\u06ff]", "ar": r"[\u0600-\u06ff]", "ru": r"[\u0400-\u04ff]"}


def right_script(code, value):
    """A small model sometimes stays in the language it came from."""
    text = value["lead"] + "".join(value["points"])
    letters = re.findall(r"\w", text)
    own = re.findall(SCRIPTS.get(code, r"[a-zA-Z\u00c0-\u024f]"), text)
    # Persian has four letters that Arabic lacks.
    if code == "fa" and len(text) > 150 and not re.search("[پچژگ]", text):
        return False
    return bool(letters) and len(own) / len(letters) > 0.6


# --- Vectors ----------------------------------------------------------------------------------------


def passages(rows, size=420):
    """Passages of about half a minute that start and end with a line, each with its time."""
    out = []
    for start, end, text in rows:
        if out and len(out[-1][1]) + len(text) < size and start - out[-1][0] < 60:
            out[-1][1] += " " + text
        else:
            out.append([start, text])
    return [p for p in out if len(p[1]) > 25]


class Vectors:
    def __init__(self):
        import onnxruntime as ort
        from tokenizers import Tokenizer

        self.tokenizer = Tokenizer.from_file(str(VECTORS / "tokenizer.json"))
        options = ort.SessionOptions()
        options.intra_op_num_threads = 6
        self.session = ort.InferenceSession(
            str(VECTORS / "onnx" / "model_quantized.onnx"), options, providers=["CPUExecutionProvider"])
        self.names = {i.name for i in self.session.get_inputs()}

    def __call__(self, texts):
        """Unit vectors as signed bytes, the same way the site's server makes the one of a question."""
        import numpy as np

        out = []
        for i in range(0, len(texts), 16):
            ids = [self.tokenizer.encode(t[:2000]).ids[:512] for t in texts[i:i + 16]]
            width = max(map(len, ids))
            # Padding goes to the left, so the last place always holds the last word.
            feed = {
                "input_ids": np.array([[0] * (width - len(x)) + x for x in ids], dtype=np.int64),
                "attention_mask": np.array([[0] * (width - len(x)) + [1] * len(x) for x in ids], dtype=np.int64),
            }
            result = self.session.run(["sentence_embedding"], {k: v for k, v in feed.items() if k in self.names})[0]
            out.append(result / np.linalg.norm(result, axis=1, keepdims=True))
        return np.clip(np.rint(np.concatenate(out) * 127 * 4), -127, 127).astype(np.int8)


# --- The whole way ----------------------------------------------------------------------------------


def rounds(todo, until):
    batch = []
    for item in todo:
        batch.append(item)
        if len(batch) == BATCH:
            yield batch
            batch = []
            if time.time() > until:
                return
    if batch:
        yield batch


def work(todo, until):
    done = 0
    for batch in rounds(todo, until):
        began = time.time()
        heard = []
        with ears() as model:
            for show, episode, id in batch:
                draft = WORK / f"{id}.text.json"
                try:
                    if not draft.exists():
                        with tempfile.TemporaryDirectory(dir=WORK) as folder:
                            path = Path(folder, "audio")
                            download(episode["audio"], path)
                            at = time.time()
                            rows, seconds = transcribe(model, path, show["language"])
                        if sum(len(r[2]) for r in rows) < 400:
                            raise ValueError("almost no speech")
                        save(draft, {"rows": rows, "seconds": seconds})
                        log("text", show["id"], id, f"{seconds / 60:.0f} min in {time.time() - at:.0f} s")
                    heard.append((show, episode, id, draft))
                except Exception as e:
                    fail(show, id, e)
        ready = []
        if heard:
            with writer():
                for show, episode, id, draft in heard:
                    at = time.time()
                    try:
                        text = load(draft)
                        ready.append((show, episode, id, draft, text, summarize(show, episode, text["rows"])))
                        log("summary", show["id"], id, f"{len(ready[-1][-1])} languages in {time.time() - at:.0f} s")
                    except Exception as e:
                        fail(show, id, e)
        if ready:
            vectors = Vectors()
            for show, episode, id, draft, text, summary in ready:
                rows = passages(text["rows"])
                folder = OUT / str(show["id"])
                folder.mkdir(parents=True, exist_ok=True)
                (folder / f"{id}.bin").write_bytes(vectors([r[1] for r in rows]).tobytes())
                save(folder / f"{id}.json", {
                    "id": id, "show": show["id"], "language": show["language"], "title": episode["title"],
                    "date": episode["date"], "seconds": round(text["seconds"]), "audio": episode["audio"],
                    "summary": summary, "passages": rows, "made": int(time.time()),
                })
                draft.unlink()
                done += 1
            del vectors
        push()
        log(f"round of {len(batch)} took {time.time() - began:.0f} s, {done} episodes so far")
    return done


def fail(show, id, error):
    log("failed", show["id"], id, repr(error)[:200])
    folder = OUT / str(show["id"])
    folder.mkdir(parents=True, exist_ok=True)
    # Only what will not get better by itself is remembered.
    if isinstance(error, ValueError) or getattr(getattr(error, "response", None), "status_code", 0) in (403, 404, 410):
        (folder / f"{id}.failed").write_text(repr(error)[:300], encoding="utf-8")


def push():
    """Sends new files, then tells the site with a fresh mark. A broken transfer changes nothing there."""
    mark = HOME / "pushed.txt"
    sent = set(mark.read_text().split()) if mark.exists() else set()
    fresh = [p for p in OUT.glob("*/*.json") if p.stem not in sent]
    if not fresh:
        return
    names = [f"{p.parent.name}/{p.stem}{end}" for p in fresh for end in (".bin", ".json")]
    pack = WORK / "push.tar"
    with open(WORK / "push.txt", "w", newline="\n") as f:
        f.write("\n".join(names))
    subprocess.run(["tar", "-cf", pack, "-C", OUT, "-T", WORK / "push.txt"], check=True)
    command = (f"set -e; mkdir -p {REMOTE}/data; cd {REMOTE}; rm -rf incoming; mkdir incoming; tar -xf - -C incoming; "
               "cp -rf incoming/. data/; rm -rf incoming; chmod -R a+rX data; date +%s > data/mark.part; "
               "mv data/mark.part data/mark")
    with open(pack, "rb") as f:
        subprocess.run(["ssh", "-T", "-o", "BatchMode=yes", "-o", "ConnectTimeout=20", HOST, command],
                       stdin=f, check=True, timeout=900, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    pack.unlink()
    with open(mark, "a") as f:
        f.write("".join(p.stem + "\n" for p in fresh))
    log("sent", len(fresh), "episodes")


@contextlib.contextmanager
def alone():
    """One run at a time. A lock left by a crash is free again, since the system drops it."""
    import msvcrt

    with open(HOME / "lock", "w") as f:
        try:
            msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            log("another run is at work")
            sys.exit(0)
        yield


def main():
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest="command", required=True)
    run = commands.add_parser("run")
    run.add_argument("--hours", type=float, default=4)
    one = commands.add_parser("show")
    one.add_argument("id", type=int)
    one.add_argument("-n", type=int, default=1)
    commands.add_parser("push")
    args = parser.parse_args()
    for folder in (OUT, WORK, LOGS):
        folder.mkdir(parents=True, exist_ok=True)
    with alone():
        try:
            if args.command == "push":
                return push()
            if args.command == "show":
                data = get(f"shows/{args.id}")
                items = [(data["show"], e) for e in data["episodes"][: args.n]]
                return work(waiting(items), time.time() + 86400)
            log("run for", args.hours, "hours")
            log("finished with", work(waiting(plan()), time.time() + args.hours * 3600), "episodes")
        except Exception:
            log("stopped:", traceback.format_exc()[-1500:])
            sys.exit(1)


if __name__ == "__main__":
    main()
