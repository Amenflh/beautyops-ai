"""Business errors. Services raise them; main.py turns them into HTTP responses."""


class AppError(Exception):
    status_code = 400
    code = "bad_request"

    def __init__(self, message: str):
        super().__init__(message)
        self.message = message


class NotFound(AppError):
    status_code = 404
    code = "not_found"


class Conflict(AppError):
    status_code = 409
    code = "conflict"


class RuleViolation(AppError):
    """The request is well formed but breaks a business rule."""

    status_code = 422
    code = "rule_violation"


class IntegrationError(AppError):
    status_code = 502
    code = "integration_error"
