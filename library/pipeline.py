"""Writes down podcast episodes on a computer with a graphics card and sends the result to the site.

For each episode: the speech becomes text (Whisper large-v3-turbo), a local language model writes a
short summary in every language of the site, and short passages get vectors for the search. Nothing
is sent to an outside service. Run it again at any time: finished episodes are skipped.

    python pipeline.py run --until 7     work through the plan until 7 in the morning, newest episodes first
    python pipeline.py run --first       the first large run, for the time after the next start of the computer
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

# The folder with the models and results: `--home`, NABUCAST_HOME, or this one.
HOME = Path(sys.argv[sys.argv.index("--home") + 1] if "--home" in sys.argv[:-1]
            else os.environ.get("NABUCAST_HOME", r"D:\NabuCast"))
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
PORT = 18231
CPU = os.environ.get("NABUCAST_CPU") == "1"  # slow, for trying a change without a graphics card
QUIET = getattr(subprocess, "CREATE_NO_WINDOW", 0)  # no black windows on the desktop


def log(*parts):
    line = time.strftime("%Y-%m-%d %H:%M:%S ") + " ".join(str(p) for p in parts)
    if sys.stdout:  # there is none when Windows runs this without a window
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
    if not CPU:
        cuda()
    from faster_whisper import BatchedInferencePipeline, WhisperModel

    model = WhisperModel(str(MODELS / "whisper-turbo"), device="cpu" if CPU else "cuda",
                         compute_type="int8" if CPU else "int8_float16")
    try:
        yield BatchedInferencePipeline(model)
    finally:
        # Whoever still holds the pipeline, the graphics card is free for the next model.
        model.model.unload_model()
        del model
        gc.collect()


def decode(path):
    """The sound as the engine wants it. ffmpeg reads every format that publishers use."""
    import numpy as np

    result = subprocess.run(
        ["ffmpeg", "-nostdin", "-v", "error", "-i", path, "-map", "0:a:0", "-ac", "1", "-ar", "16000", "-f", "s16le", "-"],
        capture_output=True, creationflags=QUIET)
    if len(result.stdout) < 32000 * 30:
        raise ValueError("no sound: " + result.stderr.decode(errors="replace")[-150:])
    return np.frombuffer(result.stdout, np.int16).astype(np.float32) / 32768


def transcribe(model, path, language):
    sound = decode(path)
    seconds = len(sound) / 16000
    if seconds > LONGEST:
        raise ValueError("longer than three hours")
    segments, _ = model.transcribe(
        sound, language=language, batch_size=8, vad_filter=True, without_timestamps=False,
        condition_on_previous_text=False, beam_size=3,
    )
    rows, last = [], ""
    for s in segments:
        text = s.text.strip()
        # Over music the engine may repeat one line for minutes.
        if text and text != last and s.no_speech_prob < 0.85:
            rows.append([round(s.start, 1), round(s.end, 1), text])
        last = text
    return rows, seconds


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


server = None  # the process of the language model while it runs


@contextlib.contextmanager
def writer():
    global server
    program = next((HOME / "bin").rglob("llama-server.exe" if os.name == "nt" else "llama-server"))
    with open(LOGS / "llama.log", "w") as out:
        process = server = subprocess.Popen(
            [program, "-m", LLM, "--host", "127.0.0.1", "--port", str(PORT), "-ngl", "0" if CPU else "99", "-c", "20480",
             "-np", "1", "-fa", "on", "-ctk", "q8_0", "-ctv", "q8_0", "--jinja", "--no-webui"],
            stdout=out, stderr=out, creationflags=QUIET,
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
        server = None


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


# --- The whole way ----------------------------------------------------------------------------------


def rounds(todo, until):
    batch = []
    for item in todo:
        batch.append(item)
        if len(batch) == BATCH:
            yield batch
            batch = []
            if time.time() > until or not room():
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
                    if "memory" in repr(e).lower():
                        return log("stopped: the computer ran out of memory. Finished texts are kept.") or done
        ready = []
        # Speech leaves a little behind on the graphics card. The texts wait on the disk for the next run.
        if heard and not room(6, 4.5):
            return done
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
            from vectors import Vectors

            vectors = Vectors(MODELS / "e5-base")
            for show, episode, id, draft, text, summary in ready:
                rows = passages(text["rows"])
                folder = OUT / str(show["id"])
                folder.mkdir(parents=True, exist_ok=True)
                (folder / f"{id}.bin").write_bytes(vectors.passages([r[1] for r in rows], show["language"]).tobytes())
                save(folder / f"{id}.json", {
                    "id": id, "show": show["id"], "name": show["title"], "language": show["language"],
                    "title": episode["title"],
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
    if not fresh or HOST == "none":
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
                       stdin=f, check=True, timeout=900, creationflags=QUIET)
    pack.unlink()
    with open(mark, "a") as f:
        f.write("".join(p.stem + "\n" for p in fresh))
    log("sent", len(fresh), "episodes")


def memory():
    """Free memory, and what the system can still hand out, in GB."""
    import ctypes

    class Status(ctypes.Structure):
        _fields_ = [("length", ctypes.c_ulong), ("load", ctypes.c_ulong)] + [
            (name, ctypes.c_ulonglong) for name in ("total", "free", "total_page", "free_page", "a", "b", "c")]

    status = Status(length=ctypes.sizeof(Status))
    ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status))
    return status.free / 2**30, status.free_page / 2**30


def room(enough=7, graphics=5):
    """Whether the computer has memory to spare. Its owner's programs come first, so this waits if not.

    Measured: speech and summaries each take about 4 GB of what the system can hand out, one after the
    other. When that runs out, other people's programs fail."""
    if os.name != "nt" or CPU:
        return True
    free, page = memory()
    spare = subprocess.run(["nvidia-smi", "--query-gpu=memory.free", "--format=csv,noheader,nounits"],
                           capture_output=True, text=True, creationflags=QUIET).stdout
    card = int((spare.split() or [0])[0]) / 1024
    fits = free > 2 and page > enough and card > graphics
    if not fits:
        log(f"no room: free memory {free:.1f} GB, to hand out {page:.1f} GB, graphics card {card:.1f} GB")
    return fits


def guard():
    """Gives all memory back at once when it gets short during a run. Finished texts are on the disk."""
    import threading

    def watch():
        while True:
            time.sleep(3)
            page = memory()[1]
            if page < 1.5:
                log(f"gave up: only {page:.1f} GB could still be handed out. The next run goes on from here.")
                if server:
                    server.kill()
                os._exit(0)

    if os.name == "nt":
        threading.Thread(target=watch, daemon=True).start()


def modest():
    """Other programs go before this one."""
    if os.name == "nt":
        import ctypes

        ctypes.windll.kernel32.SetPriorityClass(ctypes.windll.kernel32.GetCurrentProcess(), 0x4000)


@contextlib.contextmanager
def alone():
    """One run at a time. A lock left by a crash is free again, since the system drops it."""
    with open(HOME / "lock", "w") as f:
        try:
            if os.name == "nt":
                import msvcrt

                msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl

                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            log("another run is at work")
            sys.exit(0)
        yield


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--home", help="the folder with the models and results")
    commands = parser.add_subparsers(dest="command", required=True)
    run = commands.add_parser("run")
    run.add_argument("--hours", type=float, default=4)
    run.add_argument("--until", type=float, help="hour of the day to stop at")
    run.add_argument("--first", action="store_true", help="only while the library is still small")
    one = commands.add_parser("show")
    one.add_argument("id", type=int)
    one.add_argument("-n", type=int, default=1)
    commands.add_parser("push")
    args = parser.parse_args()
    for folder in (OUT, WORK, LOGS):
        folder.mkdir(parents=True, exist_ok=True)
    modest()
    with alone():
        try:
            if args.command == "push":
                return push()
            if args.command == "show":
                data = get(f"shows/{args.id}")
                items = [(data["show"], e) for e in data["episodes"][: args.n]]
                if not room():
                    return None
                guard()
                return work(waiting(items), time.time() + 86400)
            if args.first and sum(1 for _ in OUT.glob("*/*.json")) >= 200:
                return
            if not room():
                return log("not now: the computer needs its memory for other programs")
            guard()
            until = time.time() + args.hours * 3600
            if args.until is not None:
                now = time.localtime()
                until = time.time() + (args.until - now.tm_hour - now.tm_min / 60) % 24 * 3600
            log("run until", time.strftime("%H:%M", time.localtime(until)))
            log("finished with", work(waiting(plan()), until), "episodes")
        except Exception:
            log("stopped:", traceback.format_exc()[-1500:])
            sys.exit(1)


if __name__ == "__main__":
    main()
