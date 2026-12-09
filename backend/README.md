# Backend: Django

Bare Django project. The planning API is designed in [docs/design/low-level-design.md](../docs/design/low-level-design.md) and is pending ADR review.

```bash
uv sync
uv run python manage.py migrate
uv run python manage.py runserver 8000
```

Settings read `DJANGO_SECRET_KEY`, `DJANGO_DEBUG` and `DJANGO_ALLOWED_HOSTS` from the environment (see `.env.example`).
