from __future__ import annotations

import argparse
import json
import statistics
import subprocess
import sys
import threading
import time
from dataclasses import asdict, dataclass
from pathlib import Path

import numpy as np


REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))


from face_station.app.config import ConfigManager
from face_station.app.recognition import FaceDetector


CUVID_DECODERS = {
    "h264": "h264_cuvid",
    "hevc": "hevc_cuvid",
    "mjpeg": "mjpeg_cuvid",
    "mpeg2video": "mpeg2_cuvid",
    "mpeg4": "mpeg4_cuvid",
    "vp8": "vp8_cuvid",
    "vp9": "vp9_cuvid",
}


@dataclass(frozen=True)
class VideoInfo:
    codec: str
    width: int
    height: int
    duration_seconds: float
    nominal_fps: float


@dataclass(frozen=True)
class VideoResult:
    camera_key: str
    path: str
    codec: str
    decoder: str
    source_width: int
    source_height: int
    processing_width: int
    processing_height: int
    sample_fps: float
    duration_seconds: float
    frames: int
    face_frames: int
    faces: int
    decode_and_detection_seconds: float
    inference_seconds: float
    throughput_fps: float
    realtime_factor: float
    detection_offsets_seconds: tuple[float, ...]


class BenchmarkFaceDetector(FaceDetector):
    def __init__(self, config, model_path: Path | None = None) -> None:
        super().__init__(config)
        self._explicit_model_path = model_path.resolve() if model_path else None

    def _model_path(self, filename: str) -> Path:
        if self._explicit_model_path is not None:
            if not self._explicit_model_path.is_file():
                raise FileNotFoundError(
                    f"No se encontro el detector solicitado: {self._explicit_model_path}",
                )
            return self._explicit_model_path
        return super()._model_path(filename)


class GpuSampler:
    def __init__(self) -> None:
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self.gpu: list[float] = []
        self.decoder: list[float] = []
        self.memory_mib: list[float] = []

    def start(self) -> None:
        self._thread = threading.Thread(target=self._run, daemon=True)
        self._thread.start()

    def stop(self) -> dict[str, float | int]:
        self._stop.set()
        if self._thread is not None:
            self._thread.join(timeout=3)
        return {
            "samples": len(self.gpu),
            "gpu_average_percent": _average(self.gpu),
            "gpu_max_percent": _maximum(self.gpu),
            "decoder_average_percent": _average(self.decoder),
            "decoder_max_percent": _maximum(self.decoder),
            "memory_average_mib": _average(self.memory_mib),
            "memory_max_mib": _maximum(self.memory_mib),
        }

    def _run(self) -> None:
        command = [
            "nvidia-smi",
            "--query-gpu=utilization.gpu,utilization.decoder,memory.used",
            "--format=csv,noheader,nounits",
        ]
        while not self._stop.is_set():
            try:
                completed = subprocess.run(
                    command,
                    capture_output=True,
                    check=True,
                    text=True,
                    timeout=4,
                )
                values = [float(value.strip()) for value in completed.stdout.splitlines()[0].split(",")]
                if len(values) == 3:
                    self.gpu.append(values[0])
                    self.decoder.append(values[1])
                    self.memory_mib.append(values[2])
            except (OSError, ValueError, IndexError, subprocess.SubprocessError):
                pass
            self._stop.wait(0.5)


def _average(values: list[float]) -> float:
    return round(statistics.mean(values), 2) if values else 0.0


def _maximum(values: list[float]) -> float:
    return round(max(values), 2) if values else 0.0


def parse_video(value: str) -> tuple[str, Path]:
    camera_key, separator, raw_path = value.partition("=")
    if not separator or not camera_key.strip() or not raw_path.strip():
        raise argparse.ArgumentTypeError("Usa CAMARA=RUTA, por ejemplo tertiary=video.mkv")
    path = Path(raw_path).expanduser().resolve()
    if not path.is_file():
        raise argparse.ArgumentTypeError(f"No existe el video: {path}")
    return camera_key.strip(), path


def probe_video(ffprobe: Path, path: Path) -> VideoInfo:
    command = [
        str(ffprobe),
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=codec_name,width,height,avg_frame_rate,duration:format=duration",
        "-of",
        "json",
        str(path),
    ]
    payload = json.loads(subprocess.check_output(command, text=True))
    stream = payload["streams"][0]
    numerator, _, denominator = str(stream.get("avg_frame_rate") or "0/1").partition("/")
    nominal_fps = float(numerator) / max(float(denominator or 1), 1.0)
    duration = float(stream.get("duration") or payload.get("format", {}).get("duration") or 0.0)
    return VideoInfo(
        codec=str(stream["codec_name"]),
        width=int(stream["width"]),
        height=int(stream["height"]),
        duration_seconds=duration,
        nominal_fps=nominal_fps,
    )


def even_scaled_height(width: int, source_width: int, source_height: int) -> int:
    height = max(2, int(round(width * source_height / max(source_width, 1))))
    return height if height % 2 == 0 else height + 1


def camera_roi(config, camera_key: str) -> tuple[float, float]:
    if camera_key == "secondary":
        return float(config.secondary_camera_roi_left), float(config.secondary_camera_roi_right)
    if camera_key == "tertiary":
        return float(config.tertiary_camera_roi_left), float(config.tertiary_camera_roi_right)
    return float(config.camera_roi_left), float(config.camera_roi_right)


def read_frame(stream, frame_bytes: int) -> bytes:
    buffer = bytearray(frame_bytes)
    view = memoryview(buffer)
    received = 0
    while received < frame_bytes:
        count = stream.readinto(view[received:])
        if not count:
            return b"" if received == 0 else bytes(view[:received])
        received += count
    return bytes(buffer)


def process_video(
    *,
    ffmpeg: Path,
    ffprobe: Path,
    detector: FaceDetector,
    config,
    camera_key: str,
    path: Path,
    processing_width: int,
    decoder_mode: str,
    sample_fps: float,
) -> VideoResult:
    info = probe_video(ffprobe, path)
    processing_height = even_scaled_height(processing_width, info.width, info.height)
    cuvid_decoder = CUVID_DECODERS.get(info.codec)
    use_nvdec = decoder_mode == "nvdec" or (decoder_mode == "auto" and cuvid_decoder is not None)
    if use_nvdec and cuvid_decoder is None:
        raise RuntimeError(f"NVDEC no tiene decoder configurado para {info.codec}")

    command = [str(ffmpeg), "-hide_banner", "-loglevel", "error"]
    if use_nvdec:
        command += [
            "-hwaccel",
            "cuda",
            "-hwaccel_output_format",
            "cuda",
            "-c:v",
            str(cuvid_decoder),
        ]
    command += ["-i", str(path), "-an", "-sn"]
    if use_nvdec:
        filters = [
            f"scale_cuda={processing_width}:{processing_height}",
            "hwdownload",
            "format=nv12",
            (
                "setparams=colorspace=bt709:color_primaries=bt709:"
                "color_trc=bt709:range=full"
            ),
        ]
    else:
        filters = [f"scale={processing_width}:{processing_height}:flags=fast_bilinear"]
    if sample_fps > 0:
        filters.append(f"fps=fps={sample_fps}")
    command += ["-vf", ",".join(filters)]
    command += [
        "-fps_mode",
        "passthrough",
        "-pix_fmt",
        "bgr24",
        "-f",
        "rawvideo",
        "pipe:1",
    ]

    frame_bytes = processing_width * processing_height * 3
    process = subprocess.Popen(
        command,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        bufsize=frame_bytes * 2,
    )
    assert process.stdout is not None
    assert process.stderr is not None
    roi_left, roi_right = camera_roi(config, camera_key)
    x1 = max(0, min(processing_width - 1, int(round(processing_width * roi_left))))
    x2 = max(x1 + 1, min(processing_width, int(round(processing_width * roi_right))))
    frames = 0
    face_frames = 0
    faces = 0
    detection_offsets: list[float] = []
    inference_seconds = 0.0
    scaled_min_face_size = max(
        1,
        int(round(float(config.min_face_size) * processing_width / max(int(config.processing_width), 1))),
    )
    started = time.perf_counter()
    while True:
        raw = read_frame(process.stdout, frame_bytes)
        if not raw:
            break
        if len(raw) != frame_bytes:
            process.kill()
            raise RuntimeError(f"FFmpeg entrego un frame incompleto: {len(raw)}/{frame_bytes}")
        frame = np.frombuffer(raw, dtype=np.uint8).reshape(
            processing_height,
            processing_width,
            3,
        )
        inference_started = time.perf_counter()
        detections = detector.detect(
            frame[:, x1:x2],
            min_face_size=scaled_min_face_size,
        )
        inference_seconds += time.perf_counter() - inference_started
        frames += 1
        faces += len(detections)
        face_frames += int(bool(detections))
        if detections:
            effective_fps = sample_fps if sample_fps > 0 else max(info.nominal_fps, 0.001)
            detection_offsets.append(round((frames - 1) / effective_fps, 3))
    elapsed = time.perf_counter() - started
    stderr = process.stderr.read().decode("utf-8", errors="replace")
    exit_code = process.wait()
    if exit_code:
        raise RuntimeError(f"FFmpeg termino con codigo {exit_code}: {stderr[-1200:]}")
    return VideoResult(
        camera_key=camera_key,
        path=str(path),
        codec=info.codec,
        decoder=str(cuvid_decoder if use_nvdec else "cpu"),
        source_width=info.width,
        source_height=info.height,
        processing_width=processing_width,
        processing_height=processing_height,
        sample_fps=round(sample_fps, 3),
        duration_seconds=round(info.duration_seconds, 3),
        frames=frames,
        face_frames=face_frames,
        faces=faces,
        decode_and_detection_seconds=round(elapsed, 3),
        inference_seconds=round(inference_seconds, 3),
        throughput_fps=round(frames / max(elapsed, 0.001), 2),
        realtime_factor=round(info.duration_seconds / max(elapsed, 0.001), 2),
        detection_offsets_seconds=tuple(detection_offsets),
    )


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Benchmark aislado de videos con NVDEC + SCRFD CUDA, sin escribir en la base local.",
    )
    parser.add_argument("--video", action="append", required=True, type=parse_video)
    parser.add_argument("--data-dir", required=True, type=Path)
    parser.add_argument("--ffmpeg", required=True, type=Path)
    parser.add_argument("--ffprobe", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--processing-width", type=int, default=1280)
    parser.add_argument(
        "--sample-fps",
        type=float,
        default=0.0,
        help="0 procesa todos los frames; un valor positivo aplica muestreo temporal con FFmpeg.",
    )
    parser.add_argument(
        "--detector-model",
        type=Path,
        help="Ruta ONNX opcional para comparar otro SCRFD sin modificar produccion.",
    )
    parser.add_argument("--decoder", choices=("auto", "nvdec", "cpu"), default="auto")
    args = parser.parse_args()

    config = ConfigManager(args.data_dir.resolve()).config
    detector = BenchmarkFaceDetector(config, args.detector_model)
    model_started = time.perf_counter()
    detector.load()
    model_load_seconds = time.perf_counter() - model_started
    sampler = GpuSampler()
    sampler.start()
    results: list[VideoResult] = []
    benchmark_started = time.perf_counter()
    try:
        for camera_key, path in args.video:
            results.append(
                process_video(
                    ffmpeg=args.ffmpeg.resolve(),
                    ffprobe=args.ffprobe.resolve(),
                    detector=detector,
                    config=config,
                    camera_key=camera_key,
                    path=path,
                    processing_width=args.processing_width,
                    decoder_mode=args.decoder,
                    sample_fps=max(0.0, args.sample_fps),
                )
            )
    finally:
        gpu = sampler.stop()
    benchmark_seconds = time.perf_counter() - benchmark_started
    total_video_seconds = sum(item.duration_seconds for item in results)
    report = {
        "provider": detector.provider_label,
        "model_load_seconds": round(model_load_seconds, 3),
        "benchmark_seconds": round(benchmark_seconds, 3),
        "total_video_seconds": round(total_video_seconds, 3),
        "combined_realtime_factor": round(total_video_seconds / max(benchmark_seconds, 0.001), 2),
        "completed_under_longest_video": benchmark_seconds
        < max((item.duration_seconds for item in results), default=0.0),
        "gpu": gpu,
        "videos": [asdict(item) for item in results],
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(report, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
