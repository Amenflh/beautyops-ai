FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir --retries 10 --timeout 60 -r requirements.txt
COPY . .
RUN useradd --create-home app
USER app
EXPOSE 8010
# The API keeps an idle connection longer than the web server does (5 s), so the web server never writes on a closed one.
# Migrations and the demo data are both safe to run again: the seed stops when the database is already filled.
CMD ["sh", "-c", "alembic upgrade head && python -m app.seed && exec uvicorn app.main:app --host 0.0.0.0 --port 8010 --timeout-keep-alive 75"]
