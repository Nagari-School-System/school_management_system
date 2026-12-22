from django.contrib import admin
from school.models import LessonNote
from .models import Permission


@admin.register(Permission)
class PilotAdmin(admin.ModelAdmin):
    list_display = ("link", "approved_class", "eligible", "consent", "expires", "remaining")


if not admin.site.is_registered(LessonNote):
    admin.site.register(LessonNote)
