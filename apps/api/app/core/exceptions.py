from typing import Any

from fastapi import HTTPException, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


class AppException(Exception):
    """Lỗi nghiệp vụ chuẩn hóa trả về ErrorEnvelope tiếng Việt."""

    def __init__(
        self,
        code: str,
        message_vi: str,
        status_code: int = status.HTTP_400_BAD_REQUEST,
        details: dict[str, Any] | None = None,
        headers: dict[str, str] | None = None,
    ) -> None:
        super().__init__(message_vi)
        self.code = code
        self.message_vi = message_vi
        self.status_code = status_code
        self.details = details or {}
        self.headers = headers or {}


class RateLimitExceededError(AppException):
    """Lỗi vượt giới hạn tần suất truy cập."""

    def __init__(self, retry_after_seconds: int) -> None:
        safe_retry = max(1, retry_after_seconds)
        super().__init__(
            code="RATE_LIMIT_EXCEEDED",
            message_vi="Bạn tra cứu hơi nhanh, vui lòng thử lại sau vài giây nhé.",
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            details={"retry_after_seconds": safe_retry},
            headers={"Retry-After": str(safe_retry)},
        )


class NotFoundError(AppException):
    """Lỗi không tìm thấy tài nguyên."""

    def __init__(
        self,
        message_vi: str = "Không tìm thấy loài vật được yêu cầu.",
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(
            code="NOT_FOUND",
            message_vi=message_vi,
            status_code=status.HTTP_404_NOT_FOUND,
            details=details,
        )


class BadRequestError(AppException):
    """Lỗi dữ liệu đầu vào không hợp lệ."""

    def __init__(
        self,
        message_vi: str,
        code: str = "BAD_REQUEST",
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(
            code=code,
            message_vi=message_vi,
            status_code=status.HTTP_400_BAD_REQUEST,
            details=details,
        )


class PayloadTooLargeError(AppException):
    """Lỗi kích thước tệp vượt quá giới hạn cho phép."""

    def __init__(
        self,
        message_vi: str = "Tệp tải lên vượt quá dung lượng cho phép.",
        code: str = "PAYLOAD_TOO_LARGE",
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(
            code=code,
            message_vi=message_vi,
            status_code=getattr(status, "HTTP_413_CONTENT_TOO_LARGE", 413),
            details=details,
        )


class UpstreamServiceError(AppException):
    """Lỗi kết nối dịch vụ AI hoặc media bên ngoài."""

    def __init__(
        self,
        message_vi: str = "Dịch vụ tra cứu mở rộng đang bận, vui lòng thử lại sau giây lát.",
        code: str = "UPSTREAM_UNAVAILABLE",
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(
            code=code,
            message_vi=message_vi,
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            details=details,
        )


class UnauthorizedError(AppException):
    """Lỗi chưa xác thực hoặc token không hợp lệ."""

    def __init__(
        self,
        message_vi: str = "Vui lòng đăng nhập để thực hiện thao tác này.",
        code: str = "UNAUTHORIZED",
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(
            code=code,
            message_vi=message_vi,
            status_code=status.HTTP_401_UNAUTHORIZED,
            details=details,
            headers={"WWW-Authenticate": "Bearer"},
        )


class ForbiddenError(AppException):
    """Lỗi không đủ quyền truy cập tài nguyên."""

    def __init__(
        self,
        message_vi: str = "Bạn không có quyền quản trị cho thao tác này.",
        code: str = "FORBIDDEN",
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(
            code=code,
            message_vi=message_vi,
            status_code=status.HTTP_403_FORBIDDEN,
            details=details,
        )


def build_error_envelope(
    code: str,
    message_vi: str,
    details: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Đóng gói cấu trúc lỗi JSON thống nhất cho toàn API."""
    return {
        "error": {
            "code": code,
            "message_vi": message_vi,
            "details": details or {},
        }
    }


async def app_exception_handler(_request: Request, exc: AppException) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content=build_error_envelope(exc.code, exc.message_vi, exc.details),
        headers=exc.headers,
    )


async def http_exception_handler(_request: Request, exc: HTTPException) -> JSONResponse:
    detail_msg = exc.detail if isinstance(exc.detail, str) else "Yêu cầu không hợp lệ."
    return JSONResponse(
        status_code=exc.status_code,
        content=build_error_envelope("HTTP_ERROR", detail_msg),
        headers=dict(exc.headers) if exc.headers else None,
    )


async def validation_exception_handler(
    _request: Request,
    exc: RequestValidationError,
) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        content=build_error_envelope(
            code="VALIDATION_ERROR",
            message_vi="Dữ liệu gửi lên chưa hợp lệ, vui lòng kiểm tra lại.",
            details={"errors": jsonable_encoder(exc.errors())},
        ),
    )


async def unhandled_exception_handler(_request: Request, _exc: Exception) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content=build_error_envelope(
            code="INTERNAL_SERVER_ERROR",
            message_vi="Hệ thống đang gặp sự cố tạm thời, vui lòng thử lại sau.",
        ),
    )
