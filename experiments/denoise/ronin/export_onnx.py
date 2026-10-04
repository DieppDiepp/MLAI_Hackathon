"""Export the RoNIN ResNet checkpoint to ONNX for the backend (src/backend/ronin.js, onnxruntime-node).

uv run --extra ronin python -m experiments.denoise.ronin.export_onnx

Input 'x' (batch, 6, 200): gyro (rad/s) then acceleration incl. gravity (m/s²), both in a gravity-aligned frame,
200 Hz. Output 'v' (batch, 2): velocity (m/s) along that frame's x and y. Checks ONNX against torch before saving.
"""
from pathlib import Path

import numpy as np

from .run import DEFAULTS, WEIGHTS

OUT = Path(__file__).resolve().parents[3] / "src" / "backend" / "models" / "ronin_resnet.onnx"


def export(out=OUT):
    import onnxruntime
    import torch
    from .vendor.model_resnet1d import BasicBlock1D, FCOutputModule, ResNet1D
    window = DEFAULTS["window"]
    net = ResNet1D(6, 2, BasicBlock1D, [2, 2, 2, 2], base_plane=64, output_block=FCOutputModule, kernel_size=3,
                   fc_dim=512, in_dim=window // 32 + 1, dropout=0.5, trans_planes=128)
    net.load_state_dict(torch.load(WEIGHTS, map_location="cpu")["model_state_dict"])
    net.eval()
    x = torch.randn(4, 6, window)
    out.parent.mkdir(parents=True, exist_ok=True)
    torch.onnx.export(net, x, str(out), input_names=["x"], output_names=["v"], dynamo=False,
                      dynamic_axes={"x": {0: "batch"}, "v": {0: "batch"}}, opset_version=17)
    with torch.no_grad():
        ref = net(x).numpy()
    got = onnxruntime.InferenceSession(str(out)).run(None, {"x": x.numpy()})[0]
    assert np.allclose(ref, got, atol=1e-4), np.abs(ref - got).max()
    print(f"-> {out} ({out.stat().st_size / 1e6:.1f} MB), max diff vs torch {np.abs(ref - got).max():.2e}")


if __name__ == "__main__":
    export()
