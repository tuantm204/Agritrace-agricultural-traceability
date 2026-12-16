"""Lớp gọi LLM dùng chung. Hỗ trợ Google Gemini (khuyến nghị, có free tier) và mọi API
tương thích OpenAI (OpenAI, Groq, Ollama chạy local, LM Studio...)."""
from __future__ import annotations

import base64
import logging
from dataclasses import dataclass
from typing import Optional

import httpx

from .config import settings
from .prompts import SYSTEM_PROMPT

log = logging.getLogger(__name__)


class LLMUnavailable(RuntimeError):
    """Chưa cấu hình LLM hoặc gọi lỗi."""


@dataclass
class Media:
    data: bytes
    mime_type: str  # image/jpeg, image/png, audio/wav, audio/mpeg...


class LLMClient:
    def __init__(self) -> None:
        self.provider = settings.llm_provider
        self._gemini = None

    @property
    def enabled(self) -> bool:
        return settings.llm_enabled

    # ------------------------------------------------------------------
    def generate(
        self,
        user_text: str,
        media: Optional[list[Media]] = None,
        json_mode: bool = False,
        history: Optional[list[dict]] = None,
        system: str = SYSTEM_PROMPT,
        temperature: float = 0.2,
    ) -> str:
        if not self.enabled:
            raise LLMUnavailable("Chưa cấu hình LLM (đặt GEMINI_API_KEY hoặc OPENAI_API_KEY trong .env)")
        try:
            if self.provider == "gemini":
                return self._gemini_generate(user_text, media or [], json_mode, history or [], system, temperature)
            if self.provider == "openai":
                return self._openai_generate(user_text, media or [], json_mode, history or [], system, temperature)
        except LLMUnavailable:
            raise
        except Exception as e:  # lỗi mạng, quota...
            log.exception("LLM lỗi")
            raise LLMUnavailable(f"Gọi LLM thất bại: {e}") from e
        raise LLMUnavailable(f"LLM_PROVIDER không hỗ trợ: {self.provider}")

    # ------------------------------------------------------------------
    def _gemini_generate(self, user_text, media, json_mode, history, system, temperature) -> str:
        from google import genai
        from google.genai import types

        if self._gemini is None:
            self._gemini = genai.Client(api_key=settings.gemini_api_key)

        contents = []
        for m in history:
            contents.append(
                types.Content(
                    role="user" if m["role"] == "user" else "model",
                    parts=[types.Part.from_text(text=m["content"])],
                )
            )
        parts = [types.Part.from_bytes(data=m.data, mime_type=m.mime_type) for m in media]
        parts.append(types.Part.from_text(text=user_text))
        contents.append(types.Content(role="user", parts=parts))

        cfg = types.GenerateContentConfig(
            system_instruction=system,
            temperature=temperature,
            response_mime_type="application/json" if json_mode else "text/plain",
        )
        resp = self._gemini.models.generate_content(model=settings.gemini_model, contents=contents, config=cfg)
        return resp.text or ""

    # ------------------------------------------------------------------
    def _openai_generate(self, user_text, media, json_mode, history, system, temperature) -> str:
        messages: list[dict] = [{"role": "system", "content": system}]
        messages += [{"role": m["role"], "content": m["content"]} for m in history]
        content: list[dict] = []
        for m in media:
            if m.mime_type.startswith("image/"):
                b64 = base64.b64encode(m.data).decode()
                content.append({"type": "image_url", "image_url": {"url": f"data:{m.mime_type};base64,{b64}"}})
            else:
                raise LLMUnavailable("Provider OpenAI-compatible ở đây chỉ hỗ trợ ảnh, không hỗ trợ audio")
        content.append({"type": "text", "text": user_text})
        messages.append({"role": "user", "content": content if media else user_text})

        payload: dict = {"model": settings.openai_model, "messages": messages, "temperature": temperature}
        if json_mode:
            payload["response_format"] = {"type": "json_object"}
        headers = {"Content-Type": "application/json"}
        if settings.openai_api_key:
            headers["Authorization"] = f"Bearer {settings.openai_api_key}"
        url = settings.openai_base_url.rstrip("/") + "/chat/completions"
        r = httpx.post(url, json=payload, headers=headers, timeout=settings.llm_timeout)
        if r.status_code == 400 and ("temperature" in r.text or "response_format" in r.text):
            # model dạng reasoning (gpt-5.x, o-series) không nhận temperature/response_format
            payload.pop("temperature", None)
            if "response_format" in r.text:
                payload.pop("response_format", None)
            r = httpx.post(url, json=payload, headers=headers, timeout=settings.llm_timeout)
            if r.status_code == 400 and "response_format" in r.text:
                payload.pop("response_format", None)
                r = httpx.post(url, json=payload, headers=headers, timeout=settings.llm_timeout)
        if r.status_code >= 400:
            raise LLMUnavailable(f"LLM trả lỗi {r.status_code}: {r.text[:300]}")
        return r.json()["choices"][0]["message"]["content"] or ""


llm = LLMClient()
