"""Makes public/voice/kokoro.* from Kokoro's full model (Apache 2.0): 8-bit to download, full precision once loaded.
The ready-made small versions are too slow (they need the CPU) or give silence on WebGPU.

  curl -LO https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231/onnx/model.onnx
  python scripts/pack-voice.py model.onnx kokoro-w8.onnx      (needs onnx and numpy)
  split -b 21000000 -d -a 1 kokoro-w8.onnx public/voice/kokoro.

After a change, raise VERSION and the size in src/lib/americanVoice.worker.ts.
"""
import sys,numpy as np,onnx
from onnx import numpy_helper as H,helper as K,TensorProto as T
m=onnx.load(sys.argv[1]);g=m.graph;new=[];nodes=[];kept=0
for i in g.initializer:
    if i.data_type!=T.FLOAT: new.append(i);continue
    a=H.to_array(i)
    if a.size<4096: new.append(i);continue
    ax=0
    if a.ndim>=2:  # one scale per slice of the longest of the first two sides keeps the error lowest
        ax=int(np.argmax(a.shape[:2]))
        s=np.abs(a).max(axis=tuple(d for d in range(a.ndim) if d!=ax))/127
    else: s=np.array(np.abs(a).max()/127)
    s=np.where(s==0,1,s).astype(np.float32);sh=[1]*a.ndim
    if a.ndim>=2: sh[ax]=-1
    q=np.clip(np.round(a/s.reshape(sh)),-127,127).astype(np.int8);n=i.name
    new+=[H.from_array(q,n+'_q'),H.from_array(s,n+'_s')]
    nodes.append(K.make_node('DequantizeLinear',[n+'_q',n+'_s'],[n],name=n+'_dq',**({'axis':ax} if a.ndim>=2 else {})));kept+=1
del g.initializer[:];g.initializer.extend(new);old=list(g.node);del g.node[:];g.node.extend(nodes+old)
print('opset',[o.version for o in m.opset_import],'packed',kept);onnx.save(m,sys.argv[2])
