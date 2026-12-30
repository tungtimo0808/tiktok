#!/usr/bin/env python3
"""
Lightweight local HTTP server for VieNeu-TTS v3 Turbo (ONNX CPU).
Keeps the model warm in memory so livestream TTS synthesis is fast.
"""
import io
import json
import os
import tempfile
import threading
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST = os.environ.get("VIENEU_HOST", "127.0.0.1")
PORT = int(os.environ.get("VIENEU_PORT", "8765"))

_lock = threading.Lock()
_tts = None
_voices = []
_load_error = None
_loading = False


def load_model():
    global _tts, _voices, _load_error, _loading
    with _lock:
        if _tts is not None or _loading:
            return
        _loading = True
    try:
        from vieneu import Vieneu
        print("[VieNeu-v3turbo] Loading ONNX model...", flush=True)
        model = Vieneu()
        raw_voices = []
        try:
            for item in model.list_preset_voices():
                if isinstance(item, (list, tuple)) and len(item) >= 2:
                    raw_voices.append({"label": str(item[0]), "id": str(item[1])})
                else:
                    raw_voices.append({"label": str(item), "id": str(item)})
        except Exception as ve:
            print(f"[VieNeu-v3turbo] list_preset_voices warning: {ve}", flush=True)
        with _lock:
            _tts = model
            _voices = raw_voices
            _load_error = None
            _loading = False
        print(f"[VieNeu-v3turbo] Ready! Loaded {len(raw_voices)} preset voices.", flush=True)
    except Exception as e:
        traceback.print_exc()
        with _lock:
            _load_error = str(e)
            _loading = False


def resolve_voice(model, requested: str):
    if not requested:
        return None
    req = requested.strip()
    try:
        return model.get_preset_voice(req)
    except Exception:
        pass
    # Fuzzy match by id or label
    req_low = req.lower()
    for v in _voices:
        if v["id"].lower() == req_low or req_low in v["id"].lower() or req_low in v["label"].lower():
            try:
                return model.get_preset_voice(v["id"])
            except Exception:
                return v["id"]
    return None


def split_into_chunks(text: str, max_len: int = 240):
    import re
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", text) if s.strip()]
    chunks = []
    buf = ""
    for s in sentences:
        if not buf:
            buf = s
        elif len(buf) + 1 + len(s) <= max_len:
            buf = f"{buf} {s}"
        else:
            chunks.append(buf)
            buf = s
    if buf:
        chunks.append(buf)
    return chunks or [text]


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        print(f"[VieNeu-v3turbo] {fmt % args}", flush=True)

    def _send_json(self, code: int, data: dict):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/health" or self.path == "/voices":
            self._send_json(
                200,
                {
                    "ok": _tts is not None,
                    "loading": _loading,
                    "error": _load_error,
                    "voices": _voices,
                },
            )
            return
        self._send_json(404, {"error": "Not found"})

    def do_POST(self):
        if self.path != "/tts":
            self._send_json(404, {"error": "Not found"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length) if length > 0 else b"{}"
            payload = json.loads(raw.decode("utf-8"))
            text = str(payload.get("text", "")).strip()
            voice_req = str(payload.get("voice", "")).strip()
            if not text:
                self._send_json(400, {"error": "Missing text"})
                return

            if _tts is None:
                load_model()
            if _tts is None:
                self._send_json(503, {"error": _load_error or "Model still loading"})
                return

            with _lock:
                voice_data = resolve_voice(_tts, voice_req)
                chunks = split_into_chunks(text, 240)
                if len(chunks) == 1:
                    audio = _tts.infer(text=chunks[0], voice=voice_data) if voice_data is not None else _tts.infer(text=chunks[0])
                else:
                    import numpy as np
                    parts = []
                    for ch in chunks:
                        a = _tts.infer(text=ch, voice=voice_data) if voice_data is not None else _tts.infer(text=ch)
                        parts.append(np.asarray(a))
                    audio = np.concatenate(parts, axis=0)

                with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
                    tmp_path = tf.name
                try:
                    _tts.save(audio, tmp_path)
                    with open(tmp_path, "rb") as f:
                        wav_bytes = f.read()
                finally:
                    if os.path.exists(tmp_path):
                        os.unlink(tmp_path)

            try:
                self.send_response(200)
                self.send_header("Content-Type", "audio/wav")
                self.send_header("Content-Length", str(len(wav_bytes)))
                self.end_headers()
                self.wfile.write(wav_bytes)
            except BrokenPipeError:
                print("[VieNeu-v3turbo] Client closed connection early", flush=True)
        except Exception as e:
            traceback.print_exc()
            try:
                self._send_json(500, {"error": str(e)})
            except BrokenPipeError:
                pass


if __name__ == "__main__":
    threading.Thread(target=load_model, daemon=True).start()
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"[VieNeu-v3turbo] Listening on http://{HOST}:{PORT}", flush=True)
    server.serve_forever()
