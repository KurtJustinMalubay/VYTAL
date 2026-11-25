from typing import Any


class VytalException(Exception):
    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        details: dict[str, Any] | None = None,
    ):
        self.status_code = status_code
        self.code = code
        self.message = message
        self.details = details
        super().__init__(message)


class ValidationError(VytalException):
    def __init__(self, message: str = "Validation error", details: dict | None = None):
        super().__init__(400, "VALIDATION_ERROR", message, details)


class InvalidMention(VytalException):
    def __init__(self, message: str = "Invalid mention"):
        super().__init__(400, "INVALID_MENTION", message)


class InvalidPlanStatus(VytalException):
    def __init__(self, message: str = "Invalid plan status for this operation"):
        super().__init__(400, "INVALID_PLAN_STATUS", message)


class Unauthorized(VytalException):
    def __init__(self, message: str = "Unauthorized", code: str = "UNAUTHORIZED"):
        super().__init__(401, code, message)


class InvalidCredentials(VytalException):
    def __init__(self, message: str = "Invalid email or password"):
        super().__init__(401, "INVALID_CREDENTIALS", message)


class Forbidden(VytalException):
    def __init__(self, message: str = "Forbidden"):
        super().__init__(403, "FORBIDDEN", message)


class ResourceNotFound(VytalException):
    def __init__(self, message: str = "Resource not found"):
        super().__init__(404, "RESOURCE_NOT_FOUND", message)


class Conflict(VytalException):
    def __init__(self, message: str = "Conflict"):
        super().__init__(409, "CONFLICT", message)


class RateLimited(VytalException):
    def __init__(self, message: str = "Rate limit exceeded", details: dict | None = None):
        super().__init__(429, "RATE_LIMITED", message, details)


class AgentLoopError(VytalException):
    def __init__(self, message: str = "Agent loop error"):
        super().__init__(500, "AGENT_LOOP_ERROR", message)


class InternalError(VytalException):
    def __init__(self, message: str = "Internal server error"):
        super().__init__(500, "INTERNAL_ERROR", message)
