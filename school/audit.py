from contextvars import ContextVar

_request = ContextVar("audit_request", default=None)


def audit_context(get_response):
    def middleware(request):
        token = _request.set(request)
        try:
            return get_response(request)
        finally:
            _request.reset(token)
    return middleware


def actor():
    user = getattr(_request.get(), "user", None)
    return user if user and user.is_authenticated else None
