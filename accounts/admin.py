from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from django.core.exceptions import PermissionDenied, ValidationError
from django.shortcuts import redirect, render
from django.urls import path, reverse
from django.utils.html import format_html

from .cards import card_action
from .models import User

@admin.register(User)
class SchoolUserAdmin(UserAdmin):
    def get_urls(self):
        return [path("<int:pk>/cards/", self.admin_site.admin_view(self.cards), name="user_cards")] + super().get_urls()

    def manage_cards(self, obj):
        return format_html('<a href="{}">Manage cards</a>', reverse("admin:user_cards", args=[obj.pk]))

    def cards(self, request, pk):
        holder = self.get_object(request, str(pk))
        if not holder or not self.has_change_permission(request, holder):
            raise PermissionDenied
        if request.method == "POST":
            try:
                response = card_action(request.user, pk, int(request.POST.get("current", "-1")),
                                       request.POST.get("operation"))
            except (ValueError, ValidationError) as exc:
                self.message_user(request, str(exc), level="ERROR")
            else:
                if response is not None:
                    return response
                self.message_user(request, "Card history updated.")
            return redirect("admin:user_cards", pk=pk)
        return render(request, "accounts/cards.html", {
            **self.admin_site.each_context(request), "title": f"Cards for {holder.username}",
            "current": holder.cards.filter(retired_at=None).first(),
            "history": holder.cards.order_by("-pk"),
        })

    readonly_fields = ("digital_token",)
    
    fieldsets = UserAdmin.fieldsets + (
        ("School access", {"fields": ("role", "digital_token")}),
    )
    add_fieldsets = UserAdmin.add_fieldsets + (
        ("School access", {"fields": ("role",)}),
    )
    list_display = ("username", "email", "role", "is_active", "manage_cards")
    list_filter = ("role", "is_active", "is_staff")