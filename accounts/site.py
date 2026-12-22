from django import forms
from django.contrib.admin import AdminSite
from django.contrib.admin.forms import AdminAuthenticationForm

from .mfa import pending_enrollment, valid_factor, verify_factor


def admin_role(user):
    return user.is_superuser or user.has_role("SUPER_ADMIN", "PRINCIPAL")


class AdminLogin(AdminAuthenticationForm):
    otp = forms.CharField(required=False, label="Authenticator or recovery code", widget=forms.PasswordInput, max_length=64)

    def confirm_login_allowed(self, user):
        super().confirm_login_allowed(user)
        if not admin_role(user):
            raise forms.ValidationError("This account does not have school administration access.")
        if pending_enrollment(user):
            self.request.session.pop("admin_factor", None)
            return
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
            and (pending_enrollment(request.user) or valid_factor(request.user, request.session.get("admin_factor")))
        )
