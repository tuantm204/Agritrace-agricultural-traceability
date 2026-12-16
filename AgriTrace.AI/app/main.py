"""AI Service – Hệ thống Truy xuất Nguồn gốc Nông sản.

Chạy:  uvicorn app.main:app --host 0.0.0.0 --port 8000
Tài liệu API tự sinh: http://localhost:8000/docs
"""
from __future__ import annotations

import logging
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from . import __version__
from .assistant import answer
from .config import settings
from .diary import extract_diary
from .llm import LLMUnavailable, llm
from .phi import check_phi
from .qc import inspector
from .router import classify_text
from .schemas import (AssistantRequest, AssistantResponse, DiaryResponse, DiaryTextRequest, PHICheckRequest,
                      PHICheckResponse, QCResponse)
from .stt import transcribe

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("ai_service")

MAX_UPLOAD_MB = 20
IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp", "image/jpg"}

app = FastAPI(
    title="AgriTrace AI Service",
    version=__version__,
    description="Module AI: nhật ký canh tác bằng giọng nói, kiểm định chất lượng quả bằng thị giác máy tính, "
                "trợ lý truy xuất & tư vấn nông nghiệp, kiểm tra thời gian cách ly (PHI).",
)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


@app.get("/", include_in_schema=False)
@app.get("/demo", include_in_schema=False)
def demo():
    """Trang thử nghiệm nhanh 3 chế độ AI."""
    return FileResponse(Path(__file__).parent / "static" / "demo.html")


@app.exception_handler(LLMUnavailable)
async def _llm_unavailable(_: Request, exc: LLMUnavailable):
    return JSONResponse(status_code=503, content={"detail": str(exc)})


@app.exception_handler(ValueError)
async def _bad_value(_: Request, exc: ValueError):
    return JSONResponse(status_code=400, content={"detail": str(exc)})


@app.exception_handler(Exception)
async def _unexpected(request: Request, exc: Exception):
    # Mọi lỗi bất ngờ vẫn trả JSON (frontend đọc được) + ghi đầy đủ traceback vào log
    log.exception("Lỗi không mong đợi ở %s", request.url.path)
    return JSONResponse(status_code=500, content={"detail": f"Lỗi máy chủ AI: {type(exc).__name__}: {exc}"})


async def _read(file: UploadFile) -> bytes:
    data = await file.read()
    if not data:
        raise HTTPException(400, "File rỗng")
    if len(data) > MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(413, f"File quá {MAX_UPLOAD_MB}MB")
    return data


def _is_image(file: UploadFile) -> bool:
    ct = (file.content_type or "").lower()
    name = (file.filename or "").lower()
    return ct in IMAGE_TYPES or name.endswith((".jpg", ".jpeg", ".png", ".webp"))


# ------------------------------------------------------------------ hệ thống
@app.get("/health", tags=["Hệ thống"])
def health():
    return {
        "status": "ok",
        "version": __version__,
        "llm": {"provider": settings.llm_provider, "enabled": llm.enabled},
        "stt_backend": settings.stt_backend,
        "qc": {"backend": inspector.backend(), "yolo_weights": str(settings.yolo_weights),
               "yolo_available": inspector.yolo_available, "pass_threshold": settings.qc_pass_threshold},
    }


# ------------------------------------------------------------------ CHẾ ĐỘ 1
@app.post("/ai/diary/text", response_model=DiaryResponse, tags=["1. Nhật ký canh tác"])
def diary_text(req: DiaryTextRequest):
    """Trích xuất nhật ký từ văn bản (app đã tự chuyển giọng nói thành chữ)."""
    return extract_diary(req.text)


@app.post("/ai/diary/voice", response_model=DiaryResponse, tags=["1. Nhật ký canh tác"])
async def diary_voice(audio: UploadFile = File(..., description="File ghi âm: wav, mp3, m4a, webm, ogg")):
    """Nông dân bấm giữ mic -> app gửi file ghi âm -> STT -> trích xuất JSON để hiển thị xác nhận."""
    data = await _read(audio)
    text = transcribe(data, audio.filename or "audio.wav", audio.content_type or "audio/wav")
    if not text:
        raise HTTPException(422, "Không nghe được nội dung, vui lòng nói lại rõ hơn")
    return extract_diary(text, transcript=text)


@app.post("/ai/stt", tags=["1. Nhật ký canh tác"])
async def stt(audio: UploadFile = File(...)):
    data = await _read(audio)
    return {"transcript": transcribe(data, audio.filename or "audio.wav", audio.content_type or "audio/wav")}


# ------------------------------------------------------------------ CHẾ ĐỘ 2
@app.post("/ai/qc", response_model=QCResponse, tags=["2. Kiểm định chất lượng"])
async def qc(
    image: UploadFile = File(..., description="Ảnh chụp khay/rổ quả mẫu"),
    return_image: bool = Form(True, description="Trả kèm ảnh đã khoanh vùng (base64)"),
):
    """QC chụp ảnh khay quả -> AI đếm quả, khoanh đỏ quả lỗi, tính % đạt chuẩn, kết luận ĐẠT/KHÔNG ĐẠT."""
    if not _is_image(image):
        raise HTTPException(415, "Chỉ nhận ảnh JPG/PNG/WEBP")
    data = await _read(image)
    return inspector.inspect(data, mime=image.content_type or "image/jpeg", return_image=return_image)


# ------------------------------------------------------------------ CHẾ ĐỘ 3
@app.post("/ai/assistant", response_model=AssistantResponse, tags=["3. Trợ lý"])
def assistant(req: AssistantRequest):
    """Người tiêu dùng hỏi về lô hàng (backend gửi kèm lot_context) hoặc nông dân hỏi kỹ thuật/PHI."""
    return answer(req)


@app.post("/ai/phi-check", response_model=PHICheckResponse, tags=["3. Trợ lý"])
def phi_check(req: PHICheckRequest):
    """Kiểm tra các lần phun thuốc đã đủ thời gian cách ly trước ngày thu hoạch chưa."""
    return check_phi(req)


# ------------------------------------------------------------------ Tự động định tuyến
@app.post("/ai/process", tags=["Trợ lý trung tâm (tự chọn chế độ)"])
async def process(
    text: Optional[str] = Form(None),
    file: Optional[UploadFile] = File(None, description="Ảnh (-> QC) hoặc audio (-> nhật ký/câu hỏi)"),
    role: str = Form("farmer", description="consumer | farmer (dùng khi là câu hỏi)"),
):
    """Một endpoint duy nhất: tự nhận diện đầu vào và kích hoạt 1 trong 3 chế độ như system prompt."""
    transcript = None
    if file is not None and file.filename:
        if _is_image(file):
            data = await _read(file)
            return inspector.inspect(data, mime=file.content_type or "image/jpeg")
        data = await _read(file)
        transcript = transcribe(data, file.filename, file.content_type or "audio/wav")
        text = transcript
    if not text or not text.strip():
        raise HTTPException(400, "Cần gửi text hoặc file")
    if classify_text(text) == "DIARY":
        return extract_diary(text, transcript=transcript)
    res = answer(AssistantRequest(question=text, role="consumer" if role == "consumer" else "farmer"))
    out = res.model_dump()
    if transcript:
        out["transcript"] = transcript
    return out
