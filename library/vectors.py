"""Turns text into vectors with multilingual-e5-base (MIT), a small model for 100 languages.

The home computer uses it for passages and the site's server for questions, so both must stay the same.

Left alone, the model puts all texts of one language close together, so a Persian question finds Persian
passages about anything before the right Spanish one. `means.npz` holds what the questions and the passages
of each language have in common (measured on Belebele). Without that part, the share of Persian questions
whose first result is right, in another language, went from 35 to 73 percent in our test.
"""

import os
from pathlib import Path

import numpy as np

SIZE = 768
# No value of these unit vectors is above a quarter, so a byte can hold four times the detail.
SCALE = 127 * 4


class Vectors:
    def __init__(self, folder, threads=None):
        os.environ["ORT_DISABLE_TELEMETRY"] = "1"  # the runtime would report its use to its maker
        import onnxruntime as ort
        from tokenizers import Tokenizer

        self.tokenizer = Tokenizer.from_file(str(Path(folder, "tokenizer.json")))
        self.tokenizer.no_padding()
        self.tokenizer.no_truncation()
        self.pad = self.tokenizer.token_to_id("<pad>")
        options = ort.SessionOptions()
        options.intra_op_num_threads = threads or min(6, os.cpu_count() or 1)
        self.session = ort.InferenceSession(
            str(Path(folder, "onnx", "model_quantized.onnx")), options, providers=["CPUExecutionProvider"])
        self.names = {i.name for i in self.session.get_inputs()}
        with np.load(Path(__file__).with_name("means.npz")) as means:
            self.languages = sorted({name[:2] for name in means.files})
            self.questions = np.stack([means[f"{code}_q"] for code in self.languages]).astype(np.float32)
            self.texts = {code: means[f"{code}_p"].astype(np.float32) for code in self.languages}

    def unit(self, texts):
        out = []
        for i in range(0, len(texts), 8):
            ids = [self.tokenizer.encode(t[:3000]).ids[:512] for t in texts[i:i + 8]]
            width = max(map(len, ids))
            words = np.array([x + [self.pad] * (width - len(x)) for x in ids], dtype=np.int64)
            mask = np.array([[1] * len(x) + [0] * (width - len(x)) for x in ids], dtype=np.int64)
            feed = {"input_ids": words, "attention_mask": mask, "token_type_ids": np.zeros_like(words)}
            states = self.session.run(None, {k: v for k, v in feed.items() if k in self.names})[0]
            out.append(normal((states * mask[..., None]).sum(1)))
        return np.concatenate(out)

    def passages(self, texts, language):
        """One row of signed bytes for each text."""
        mean = self.texts.get(language, np.mean(list(self.texts.values()), 0))
        vectors = normal(self.unit(["passage: " + t for t in texts]) - mean)
        return np.clip(np.rint(vectors * SCALE), -127, 127).astype(np.int8)

    def question(self, text):
        """A vector whose product with a passage's bytes is their likeness, from -1 to 1."""
        vector = self.unit(["query: " + text])[0]
        # The question's language is the one whose mean is nearest. Nobody has to name it.
        return normal(vector - self.questions[np.argmax(self.questions @ vector)]) / SCALE


def normal(vectors):
    return vectors / np.linalg.norm(vectors, axis=-1, keepdims=True)
