import hashlib
import os
import subprocess
import tempfile
import urllib.request
from pathlib import Path

source = "https://luma-tales-audio.s3.us-east-2.amazonaws.com"
bucket = os.environ["LUNY_P1_BUCKET"]
keys = ["cuento-uno.mp3", "cuento-dos.mp3", "cuento-tres.mp3"] + [f"m-{i}.mp3" for i in range(1, 9)]
with tempfile.TemporaryDirectory(prefix="lunytales-p1-upload-") as folder:
    for key in keys:
        with urllib.request.urlopen(f"{source}/{key}", timeout=25) as response:
            audio = response.read()
            etag = response.headers.get("ETag", "").strip('"')
        if not audio or hashlib.md5(audio).hexdigest() != etag:
            raise RuntimeError(f"Unverified source object: {key}")
        path = Path(folder)/key
        path.write_bytes(audio)
        subprocess.run(["aws", "s3api", "put-object", "--region", "us-east-2", "--bucket", bucket,
                        "--key", f"audio/{key}", "--body", str(path), "--content-type", "audio/mpeg"],
                       check=True, stdout=subprocess.DEVNULL)
print(f"Published {len(keys)} private lab MP3s with source ETag validation.")
