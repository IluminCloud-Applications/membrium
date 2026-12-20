import multiprocessing
import os

# Server socket
bind = "0.0.0.0:3000"

# Worker processes — gthread multiplies I/O concurrency on 1–2 vCPU servers without high RAM usage
workers = int(os.getenv("GUNICORN_WORKERS", min(multiprocessing.cpu_count() + 1, 4)))
worker_class = os.getenv("GUNICORN_WORKER_CLASS", "gthread")
threads = int(os.getenv("GUNICORN_THREADS", 6))
timeout = 600
keepalive = 5

# Allow large video uploads via the R2 proxy endpoint (2 GB)
limit_request_body = 2 * 1024 * 1024 * 1024  # 2 GB

# Logging
accesslog = "-"
errorlog = "-"
loglevel = "info"

# Reload in development
reload = os.getenv("FLASK_ENV") == "development"

