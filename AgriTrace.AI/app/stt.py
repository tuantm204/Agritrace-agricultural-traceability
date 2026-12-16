"""Speech-to-text tiếng Việt.

- whisper (mặc định): faster-whisper chạy offline trên máy, không tốn tiền. Model "small" ~ 500MB,
  "medium" chính xác hơn. Có thể dùng model fine-tune tiếng Việt dạng CTranslate2 (vd PhoWhisper
  đã convert) bằng cách đặt WHISPER_MODEL=<đường dẫn thư mục model>.
- gemini: gửi audio lên Gemini để chép lời (nhanh, không cần GPU, cần API key).
"""
from __future__ import annotations

import logging
import os
import tempfile
import threading

from .config import settings
from .llm import LLMUnavailable, Media, llm

log = logging.getLogger(__name__)

# Gợi ý ngữ cảnh giúp Whisper nhận đúng thuật ngữ nông nghiệp
DOMAIN_PROMPT = (
    "Nhật ký canh tác: phun thuốc trừ sâu sinh học, bón phân NPK, phân đạm urê, phân hữu cơ vi sinh, "
    "tưới nước, làm cỏ, thu hoạch, luống số 1, lô A, nhà màng, cà chua, dưa chuột, rau cải, bình 16 lít."
)

_model = None
_lock = threading.Lock()


def _get_whisper():
    global _model
    with _lock:
        if _model is None:
            from faster_whisper import WhisperModel

            log.info("Đang tải Whisper model %s ...", settings.whisper_model)
            _model = WhisperModel(
                settings.whisper_model, device=settings.whisper_device, compute_type=settings.whisper_compute_type
            )
        return _model


def _decode_audio(path: str, sr: int = 16000):
    """Giải mã mọi định dạng (webm/ogg/mp3/wav/m4a) -> numpy float32 mono 16kHz.
    Tự làm bằng PyAV thay cho faster_whisper.decode_audio vì bản PyAV mới (>=15) bỏ tham số
    `metadata_errors` khiến faster-whisper báo TypeError."""
    import av
    import numpy as np

    resampler = av.AudioResampler(format="s16", layout="mono", rate=sr)
    chunks = []
    with av.open(path, mode="r") as container:
        stream = container.streams.audio[0]
        for frame in container.decode(stream):
            for f in resampler.resample(frame) or []:
                chunks.append(f.to_ndarray().reshape(-1))
        for f in resampler.resample(None) or []:  # xả phần còn lại
            chunks.append(f.to_ndarray().reshape(-1))
    if not chunks:
        raise ValueError("Không đọc được âm thanh (file rỗng hoặc hỏng)")
    return np.concatenate(chunks).astype(np.float32) / 32768.0


def _transcribe_whisper(audio: bytes, filename: str) -> str:
    suffix = os.path.splitext(filename or "audio.wav")[1] or ".wav"
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as f:
        f.write(audio)
        path = f.name
    try:
        try:
            samples = _decode_audio(path)
        except ImportError:
            samples = path  # không có PyAV riêng -> để faster-whisper tự đọc
        except ValueError:
            raise
        except Exception as e:  # file hỏng / định dạng lạ
            raise ValueError(f"Không đọc được file âm thanh: {e}") from e
        segments, _info = _get_whisper().transcribe(
            samples, language="vi", beam_size=5, vad_filter=True, initial_prompt=DOMAIN_PROMPT
        )
        text = " ".join(s.text.strip() for s in segments).strip()
        if not text:
            raise ValueError("Không nghe rõ lời nói, hãy nói to và gần micro hơn rồi thử lại")
        return text
    finally:
        try:
            os.remove(path)
        except OSError:
            pass


def _transcribe_gemini(audio: bytes, mime_type: str) -> str:
    return llm.generate(
        "Hãy chép lại chính xác lời nói tiếng Việt trong đoạn audio này (chỉ trả về văn bản, không giải thích).",
        media=[Media(audio, mime_type or "audio/wav")],
        system="Bạn là hệ thống chuyển giọng nói tiếng Việt thành văn bản cho nhật ký nông nghiệp. " + DOMAIN_PROMPT,
        temperature=0,
    ).strip()


def transcribe(audio: bytes, filename: str = "audio.wav", mime_type: str = "audio/wav") -> str:
    if not audio:
        raise ValueError("File audio rỗng")
    if settings.stt_backend == "gemini":
        return _transcribe_gemini(audio, mime_type)
    try:
        return _transcribe_whisper(audio, filename)
    except ImportError:
        if llm.enabled and settings.llm_provider == "gemini":
            log.warning("Chưa cài faster-whisper, chuyển sang Gemini STT")
            return _transcribe_gemini(audio, mime_type)
        raise LLMUnavailable("Chưa cài faster-whisper (pip install faster-whisper) và chưa có Gemini key")
