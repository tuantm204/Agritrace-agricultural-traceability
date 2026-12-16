"""Cấu hình đọc từ biến môi trường (hoặc file .env)."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

try:  # .env là tuỳ chọn
    from dotenv import load_dotenv

    load_dotenv(BASE_DIR / ".env")
except Exception:  # pragma: no cover
    pass


def _env(name: str, default: str = "") -> str:
    return os.getenv(name, default).strip()


def _path(name: str, default: Path) -> Path:
    v = _env(name)
    p = Path(v) if v else default
    return p if p.is_absolute() else BASE_DIR / p


@dataclass
class Settings:
    # ---- LLM (chế độ 1 + 3, và QC dự phòng) ----
    llm_provider: str = field(default_factory=lambda: _env("LLM_PROVIDER", "gemini"))  # gemini | openai | none
    gemini_api_key: str = field(default_factory=lambda: _env("GEMINI_API_KEY"))
    gemini_model: str = field(default_factory=lambda: _env("GEMINI_MODEL", "gemini-2.5-flash"))
    # OpenAI-compatible: OpenAI, Groq, Ollama (http://localhost:11434/v1), LM Studio...
    openai_base_url: str = field(default_factory=lambda: _env("OPENAI_BASE_URL", "https://api.openai.com/v1"))
    openai_api_key: str = field(default_factory=lambda: _env("OPENAI_API_KEY"))
    openai_model: str = field(default_factory=lambda: _env("OPENAI_MODEL", "gpt-4o-mini"))
    llm_timeout: float = field(default_factory=lambda: float(_env("LLM_TIMEOUT", "60")))

    # ---- Speech-to-text ----
    stt_backend: str = field(default_factory=lambda: _env("STT_BACKEND", "whisper"))  # whisper | gemini
    whisper_model: str = field(default_factory=lambda: _env("WHISPER_MODEL", "small"))
    whisper_device: str = field(default_factory=lambda: _env("WHISPER_DEVICE", "cpu"))
    whisper_compute_type: str = field(default_factory=lambda: _env("WHISPER_COMPUTE_TYPE", "int8"))

    # ---- QC (computer vision) ----
    qc_backend: str = field(default_factory=lambda: _env("QC_BACKEND", "auto"))  # auto | yolo | gemini
    yolo_weights: Path = field(
        default_factory=lambda: _path("YOLO_WEIGHTS", BASE_DIR / "models" / "fruit_qc.pt")
    )
    qc_classes_file: Path = field(
        default_factory=lambda: _path("QC_CLASSES_FILE", BASE_DIR / "configs" / "qc_classes.yaml")
    )
    qc_conf: float = field(default_factory=lambda: float(_env("QC_CONF", "0.35")))
    qc_iou: float = field(default_factory=lambda: float(_env("QC_IOU", "0.5")))
    qc_imgsz: int = field(default_factory=lambda: int(_env("QC_IMGSZ", "640")))
    # auto: YOLO không thấy quả nào hoặc độ tin cậy trung bình thấp hơn ngưỡng này -> dùng LLM đọc ảnh
    qc_fallback_min_conf: float = field(default_factory=lambda: float(_env("QC_FALLBACK_MIN_CONF", "0.5")))
    qc_pass_threshold: float = field(default_factory=lambda: float(_env("QC_PASS_THRESHOLD", "90")))
    qc_output_dir: Path = field(
        default_factory=lambda: _path("QC_OUTPUT_DIR", BASE_DIR / "outputs" / "qc")
    )

    # ---- PHI ----
    phi_file: Path = field(
        default_factory=lambda: _path("PHI_FILE", BASE_DIR / "data" / "phi_reference.json")
    )

    @property
    def llm_enabled(self) -> bool:
        if self.llm_provider == "gemini":
            return bool(self.gemini_api_key)
        if self.llm_provider == "openai":
            # Ollama/LM Studio không cần key
            return bool(self.openai_api_key) or "localhost" in self.openai_base_url or "127.0.0.1" in self.openai_base_url
        return False


settings = Settings()
