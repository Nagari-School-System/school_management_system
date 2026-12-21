from django import forms
from django.contrib.admin import AdminSite
from django.contrib.admin.forms import AdminAuthenticationForm

from .mfa import valid_factor, verify_factor


def admin_role(user):
    return user.is_superuser or user.has_role("SUPER_ADMIN", "PRINCIPAL")


class AdminLogin(AdminAuthenticationForm):
    otp = forms.CharField(label="Authenticator or recovery code", widget=forms.PasswordInput, max_length=64)

    def confirm_login_allowed(self, user):
        super().confirm_login_allowed(user)
        if not admin_role(user):
            raise forms.ValidationError("This account does not have school administration access.")
        device_id = verify_factor(user, self.cleaned_data.get("otp"))
        if not device_id:
            raise forms.ValidationError("A valid authenticator or recovery code is required.")
        self.request.session["admin_factor"] = device_id


class SchoolAdminSite(AdminSite):
    login_form = AdminLogin
    login_template = "accounts/admin_login.html"

    def has_permission(self, request):
        return (
            super().has_permission(request)
            and admin_role(request.user)
            and valid_factor(request.user, request.session.get("admin_factor"))
        )
