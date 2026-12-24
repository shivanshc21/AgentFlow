"""Google Gemini LLM Client"""
import logging
import os

from dotenv import load_dotenv
import google.generativeai as genai

load_dotenv()

logger = logging.getLogger(__name__)

_configured_key: str | None = None


def _get_api_key() -> str | None:
    global _configured_key
    api_key = os.getenv("GEMINI_API_KEY")
    if api_key and api_key != _configured_key:
        genai.configure(api_key=api_key)
        _configured_key = api_key
    return api_key


if not _get_api_key():
    logger.warning("GEMINI_API_KEY not found in environment variables")


def is_configured() -> bool:
    """Return True if a GEMINI_API_KEY is present in the environment."""
    return bool(_get_api_key())


def generate(prompt: str, max_tokens: int = 2000) -> str:
    """
    Generate text using Google Gemini 2.5 Flash model.
    """
    if not _get_api_key():
        raise ValueError("GEMINI_API_KEY environment variable not set")

    try:
        model = genai.GenerativeModel("gemini-2.5-flash")

        response = model.generate_content(
            prompt,
            generation_config=genai.types.GenerationConfig(
                max_output_tokens=max_tokens,
                temperature=0.7,
            ),
        )

        return response.text
    except Exception as e:
        logger.error(f"Gemini API error: {str(e)}")
        raise


def generate_stream(prompt: str, max_tokens: int = 2000):
    """
    Generate text using Gemini with streaming.
    """
    if not _get_api_key():
        raise ValueError("GEMINI_API_KEY environment variable not set")

    try:
        model = genai.GenerativeModel("gemini-2.5-flash")

        response = model.generate_content(
            prompt,
            generation_config=genai.types.GenerationConfig(
                max_output_tokens=max_tokens,
                temperature=0.7,
            ),
            stream=True,
        )

        for chunk in response:
            if chunk.text:
                yield chunk.text
    except Exception as e:
        logger.error(f"Gemini streaming API error: {str(e)}")
        raise


def check_connection() -> bool:
    """
    Check if Gemini API is accessible.
    """
    if not _get_api_key():
        return False

    try:
        model = genai.GenerativeModel("gemini-2.5-flash")
        model.generate_content(
            "ping",
            generation_config=genai.types.GenerationConfig(max_output_tokens=10),
        )
        return True
    except Exception as e:
        logger.error(f"Gemini connection check failed: {str(e)}")
        return False
