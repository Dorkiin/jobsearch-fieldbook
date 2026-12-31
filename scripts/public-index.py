"""Offline release helper. Needs local numpy, tokenizers and onnxruntime."""
import base64, hashlib, json, subprocess, sys
from pathlib import Path
import numpy as np
import onnxruntime as rt
from tokenizers import Tokenizer

assets=Path("dist/web/e5-761b726")
texts=json.loads(subprocess.check_output(["node","scripts/public-passages.mjs",sys.argv[1]]))
tok=Tokenizer.from_file(str(assets/"tokenizer.json"))
tok.enable_truncation(max_length=512)
session=rt.InferenceSession(str(assets/"model_quantized.onnx"),providers=["CPUExecutionProvider"])
vectors={}
for text in texts:
    ids=np.array([tok.encode("passage: "+text).ids],dtype=np.int64)
    feeds={"input_ids":ids,"attention_mask":np.ones_like(ids),"token_type_ids":np.zeros_like(ids)}
    vector=session.run(None,feeds)[0][0].mean(axis=0)
    key=hashlib.sha256(text.encode()).hexdigest()
    vectors[key]=base64.b64encode((vector/np.linalg.norm(vector)).astype("<f4").tobytes()).decode()
Path(sys.argv[2]).write_text(json.dumps(vectors),"utf8")
print(len(vectors),"public passages")
