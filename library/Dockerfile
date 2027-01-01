# The model is not part of the image: mount a folder with tokenizer.json and onnx/model_quantized.onnx of
# Xenova/multilingual-e5-base at /model, and the folder the home computer sends to at /data.
FROM python:3.12-slim
RUN pip install --no-cache-dir numpy==2.3.5 onnxruntime==1.32.0 tokenizers==0.23.3
WORKDIR /app
COPY vectors.py means.npz server.py ./
USER nobody
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD python -c "import urllib.request as u; u.urlopen('http://127.0.0.1:3000/api/library/status')"
CMD ["python", "server.py"]
