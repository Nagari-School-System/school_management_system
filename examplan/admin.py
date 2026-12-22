from django.contrib import admin
from .models import Window


@admin.register(Window)
class WindowAdmin(admin.ModelAdmin):
    filter_horizontal = ("available",)
