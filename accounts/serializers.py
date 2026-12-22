from django.contrib.auth.models import update_last_login
from rest_framework import serializers
from rest_framework_simplejwt.settings import api_settings
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer, TokenObtainSerializer, TokenRefreshSerializer

from .mfa import pending_enrollment, requires_factor, valid_factor, verify_factor
from .models import User


def serialize_user(user):
    """Shared shape for "who is logged in" data, used by /api/token/ and /api/auth/me/."""
    profile_id, profile_type = None, None
    if hasattr(user, "student_profile"):
        profile_id, profile_type = user.student_profile.id, "STUDENT"
    elif hasattr(user, "staff_profile"):
        profile_id, profile_type = user.staff_profile.id, "STAFF"

    return {
        "id": user.id,
        "username": user.username,
        "email": user.email,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "full_name": user.get_full_name() or user.username,
        "role": user.role,
        "digital_token": user.digital_token,
        "profile_id": profile_id,
        "profile_type": profile_type,
        "is_active": user.is_active,
        "mfa_pending": pending_enrollment(user),
    }


class SchoolTokenObtainPairSerializer(TokenObtainPairSerializer):
    """Issues the standard access/refresh pair, plus embedded role + profile data.

    Embedding the role in the JWT claims lets any downstream service trust the
    role without a database round trip; embedding the full ``user`` object in
    the response body lets the frontend populate its session store from this
    single call instead of firing a second request.
    """

    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)
        token["role"] = user.role
        token["full_name"] = user.get_full_name() or user.username
        return token

    otp = serializers.CharField(required=False, allow_blank=True, write_only=True, max_length=64)

    def validate(self, attrs):
        TokenObtainSerializer.validate(self, attrs)
        device_id = None
        if requires_factor(self.user):
            device_id = verify_factor(self.user, attrs.get("otp"))
            if not device_id:
                raise AuthenticationFailed("Authenticator or recovery code required.")
        refresh = self.get_token(self.user)
        if device_id:
            refresh["factor"] = device_id
        if api_settings.UPDATE_LAST_LOGIN:
            update_last_login(None, self.user)
        return {"refresh": str(refresh), "access": str(refresh.access_token), "user": serialize_user(self.user)}


class SchoolRefreshSerializer(TokenRefreshSerializer):
    def validate(self, attrs):
        token = self.token_class(attrs["refresh"])
        user = User.objects.filter(pk=token["user_id"], is_active=True).first()
        if not user or (requires_factor(user) and not valid_factor(user, token.get("factor"))):
            raise AuthenticationFailed("Sign in again.")
        return super().validate(attrs)
