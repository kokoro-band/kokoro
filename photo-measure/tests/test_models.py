from types import SimpleNamespace
from unittest.mock import Mock

import numpy as np
import pytest
from PIL import Image

torch = pytest.importorskip("torch")

from kokoro_measure.models import ModelMeasurer
from kokoro_measure.photo import Photo


@pytest.mark.parametrize(("device", "use_fp16"), [("cpu", False), ("cuda", True), ("cuda:0", True)])
def test_moge_uses_mixed_precision_only_on_cuda(monkeypatch, device, use_fp16):
    image_tensor = torch.zeros((2, 3, 3))
    to_tensor = Mock(return_value=image_tensor)
    monkeypatch.setattr(torch, "tensor", to_tensor)
    points = torch.zeros((2, 3, 3))
    mask = torch.ones((2, 3))
    infer = Mock(return_value={"points": points, "normal": points, "mask": mask})
    measurer = ModelMeasurer.__new__(ModelMeasurer)
    measurer.device = device
    measurer.moge = SimpleNamespace(infer=infer)
    photo = Photo(image=Image.new("RGB", (3, 2)), fov_x=60.0)

    _, valid, _ = measurer._points(photo)

    args, kwargs = infer.call_args
    assert args[0].shape == (3, 2, 3)
    assert kwargs["fov_x"] == 60.0
    assert kwargs.get("use_fp16", True) is use_fp16
    assert to_tensor.call_args.kwargs["device"] == device
    assert np.all(valid)
