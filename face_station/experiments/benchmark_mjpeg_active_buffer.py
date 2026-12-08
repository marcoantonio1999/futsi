from __future__ import annotations

import argparse
import json
import math
import subprocess
import sys
import time
from collections import deque
from dataclasses import asdict, dataclass, replace
from pathlib import Path

import cv2
import numpy as np


REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))


from face_station.app.config import ConfigManager
from face_station.app.mjpeg_stream import MjpegStreamError, OctetStreamJpegParser
from face_station.app.nvjpeg_cuda import NvJpegCudaDecoder
from face_station.app.preview import face_crop_with_bounds
from face_station.app.recognition import DetectedFace, FaceDetector
from face_station.experiments.benchmark_recorded_detector import GpuSampler


CREATE_NO_WINDOW = 0x08000000 if sys.platform == "win32" else 0


@dataclass(frozen=True)
class VideoInfo:
    codec: str
    width: int
    height: int
    pixel_format: str
    duration_seconds: float
    nominal_fps: float
    packet_offsets: tuple[float, ...]


@dataclass(frozen=True)
class DetectionEvent:
    offset: float
    scores: tuple[float, ...]
    boxes: tuple[tuple[int, int, int, int], ...]


def parse_rate(value: object) -> float:
    text = str(value or "").strip()
    try:
        if "/" in text:
            numerator, denominator = text.split("/", 1)
            result = float(numerator) / float(denominator)
        else:
            result = float(text)
    except (TypeError, ValueError, ZeroDivisionError):
        return 0.0
    return result if math.isfinite(result) and result > 0 else 0.0


def probe_video(ffprobe: Path, path: Path) -> VideoInfo:
    metadata = json.loads(
        subprocess.check_output(
            [
                str(ffprobe),
                "-v",
                "error",
                "-select_streams",
                "v:0",
                "-show_entries",
                (
                    "stream=codec_name,width,height,pix_fmt,avg_frame_rate,duration:"
                    "format=duration"
                ),
                "-of",
                "json",
                str(path),
            ],
            text=True,
            timeout=30,
            creationflags=CREATE_NO_WINDOW,
        )
    )
    stream = metadata.get("streams", [{}])[0]
    duration = float(
        stream.get("duration")
        or metadata.get("format", {}).get("duration")
        or 0.0
    )
    raw_offsets = subprocess.check_output(
        [
            str(ffprobe),
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "packet=pts_time",
            "-of",
            "csv=p=0",
            str(path),
        ],
        text=True,
        timeout=45,
        creationflags=CREATE_NO_WINDOW,
        stderr=subprocess.DEVNULL,
    )
    timestamps: list[float] = []
    for line in raw_offsets.splitlines():
        value = line.strip().split(",", 1)[0]
        try:
            timestamp = float(value)
        except (TypeError, ValueError):
            continue
        if math.isfinite(timestamp):
            timestamps.append(timestamp)
    if not timestamps:
        raise RuntimeError("El segmento no contiene timestamps de paquetes.")
    origin = timestamps[0]
    offsets = tuple(max(0.0, value - origin) for value in timestamps)
    return VideoInfo(
        codec=str(stream.get("codec_name") or ""),
        width=int(stream.get("width") or 0),
        height=int(stream.get("height") or 0),
        pixel_format=str(stream.get("pix_fmt") or ""),
        duration_seconds=duration,
        nominal_fps=parse_rate(stream.get("avg_frame_rate")),
        packet_offsets=offsets,
    )


def even_scaled_height(width: int, source_width: int, source_height: int) -> int:
    height = max(2, int(round(width * source_height / max(source_width, 1))))
    return height if height % 2 == 0 else height + 1


def offset_detection(detected: DetectedFace, x: int, y: int) -> DetectedFace:
    if not x and not y:
        return detected
    x1, y1, x2, y2 = detected.bbox
    landmarks = None
    if detected.landmarks is not None:
        landmarks = np.asarray(detected.landmarks, dtype=np.float32).copy()
        landmarks[:, 0] += x
        landmarks[:, 1] += y
    return replace(
        detected,
        bbox=(x1 + x, y1 + y, x2 + x, y2 + y),
        landmarks=landmarks,
    )


def detection_for_source(
    detected: DetectedFace,
    detection_shape: tuple[int, int],
    source_shape: tuple[int, int],
) -> DetectedFace:
    detection_height, detection_width = detection_shape
    source_height, source_width = source_shape
    scale_x = source_width / max(detection_width, 1)
    scale_y = source_height / max(detection_height, 1)
    x1, y1, x2, y2 = detected.bbox
    bbox = (
        max(0, min(source_width - 1, round(x1 * scale_x))),
        max(0, min(source_height - 1, round(y1 * scale_y))),
        max(1, min(source_width, round(x2 * scale_x))),
        max(1, min(source_height, round(y2 * scale_y))),
    )
    landmarks = None
    if detected.landmarks is not None:
        landmarks = np.asarray(detected.landmarks, dtype=np.float32).copy()
        landmarks[:, 0] *= scale_x
        landmarks[:, 1] *= scale_y
    return replace(detected, bbox=bbox, landmarks=landmarks)


def merge_interval(
    intervals: list[tuple[float, float]],
    start: float,
    end: float,
) -> None:
    if not intervals or start > intervals[-1][1] + 1e-6:
        intervals.append((start, end))
        return
    intervals[-1] = (intervals[-1][0], max(intervals[-1][1], end))


def in_intervals(offset: float, intervals: list[tuple[float, float]]) -> bool:
    for start, end in intervals:
        if offset < start - 1e-6:
            return False
        if start - 1e-6 <= offset <= end + 1e-6:
            return True
    return False


def main() -> int:
    parser = argparse.ArgumentParser(
        description=(
            "Prueba aislada de ELP MJPEG: una sola lectura, muestreo SCRFD y "
            "recuperacion de originales mediante un buffer comprimido."
        )
    )
    parser.add_argument("--video", required=True, type=Path)
    parser.add_argument("--data-dir", required=True, type=Path)
    parser.add_argument("--ffmpeg", required=True, type=Path)
    parser.add_argument("--ffprobe", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--crop-dir", required=True, type=Path)
    parser.add_argument("--processing-width", type=int, default=640)
    parser.add_argument("--sample-fps", type=float, default=2.0)
    parser.add_argument("--padding-seconds", type=float, default=1.0)
    parser.add_argument("--batch-size", type=int, default=64)
    parser.add_argument(
        "--quiet",
        action="store_true",
        help="Imprime solo el resumen; el reporte completo siempre se guarda en --output.",
    )
    args = parser.parse_args()

    video = args.video.resolve()
    if not video.is_file():
        raise FileNotFoundError(video)
    info = probe_video(args.ffprobe.resolve(), video)
    if info.codec != "mjpeg":
        raise RuntimeError(f"La prueba requiere MJPEG, no {info.codec!r}.")

    config = ConfigManager(args.data_dir.resolve()).config
    detector = FaceDetector(config)
    model_started = time.perf_counter()
    detector.load()
    model_load_seconds = time.perf_counter() - model_started
    decoder = NvJpegCudaDecoder()
    gpu_sampler = GpuSampler()
    gpu_sampler.start()

    processing_width = max(2, int(args.processing_width))
    processing_height = even_scaled_height(
        processing_width,
        info.width,
        info.height,
    )
    roi_left = float(config.camera_roi_left)
    roi_right = float(config.camera_roi_right)
    roi_x1 = max(0, min(processing_width - 1, round(processing_width * roi_left)))
    roi_x2 = max(roi_x1 + 1, min(processing_width, round(processing_width * roi_right)))
    scaled_min_face = max(
        1,
        round(
            float(config.min_face_size)
            * processing_width
            / max(int(config.processing_width), 1)
        ),
    )
    sample_interval = 1.0 / max(float(args.sample_fps), 0.001)
    padding = max(float(args.padding_seconds), sample_interval)
    args.crop_dir.mkdir(parents=True, exist_ok=True)

    packet_buffer: deque[tuple[int, float, bytes]] = deque()
    scout_payloads: list[bytes] = []
    scout_offsets: list[float] = []
    full_payloads: list[bytes] = []
    full_offsets: list[float] = []
    intervals: list[tuple[float, float]] = []
    scout_events: list[DetectionEvent] = []
    full_events: list[DetectionEvent] = []
    source_packets = 0
    sampled_frames = 0
    scout_face_frames = 0
    scout_faces = 0
    full_frames = 0
    full_face_frames = 0
    full_faces = 0
    crops_written = 0
    next_sample_at = 0.0
    compressed_bytes_read = 0
    max_buffer_bytes = 0
    buffer_bytes = 0
    scout_decode_seconds = 0.0
    scout_inference_seconds = 0.0
    full_decode_seconds = 0.0
    full_inference_seconds = 0.0
    batch_limit = 0

    def detect_batch(
        payloads: list[bytes],
        offsets: list[float],
        *,
        full: bool,
    ) -> list[tuple[float, tuple[DetectedFace, ...], object]]:
        nonlocal scout_decode_seconds, scout_inference_seconds
        nonlocal full_decode_seconds, full_inference_seconds
        started = time.perf_counter()
        decoded = decoder.decode_resize_batch(
            payloads,
            processing_width,
            processing_height,
        )
        decode_elapsed = time.perf_counter() - started
        if full:
            full_decode_seconds += decode_elapsed
        else:
            scout_decode_seconds += decode_elapsed
        results: list[tuple[float, tuple[DetectedFace, ...], object]] = []
        try:
            for index, (frame, offset) in enumerate(
                zip(decoded.resized_frames, offsets, strict=True)
            ):
                inference_started = time.perf_counter()
                roi_detections = detector.detect(
                    frame[:, roi_x1:roi_x2],
                    min_face_size=scaled_min_face,
                )
                inference_elapsed = time.perf_counter() - inference_started
                if full:
                    full_inference_seconds += inference_elapsed
                else:
                    scout_inference_seconds += inference_elapsed
                detections = tuple(
                    offset_detection(detected, roi_x1, 0)
                    for detected in roi_detections
                )
                results.append((offset, detections, (decoded, index, frame.shape[:2])))
            return results
        except Exception:
            decoded.close()
            raise

    def process_scout_batch() -> None:
        nonlocal sampled_frames, scout_face_frames, scout_faces
        if not scout_payloads:
            return
        results = detect_batch(scout_payloads, scout_offsets, full=False)
        decoded = results[0][2][0] if results else None
        try:
            for offset, detections, _source in results:
                sampled_frames += 1
                if not detections:
                    continue
                scout_face_frames += 1
                scout_faces += len(detections)
                merge_interval(
                    intervals,
                    max(0.0, offset - padding),
                    min(info.duration_seconds, offset + padding),
                )
                scout_events.append(
                    DetectionEvent(
                        offset=round(offset, 3),
                        scores=tuple(round(item.score, 6) for item in detections),
                        boxes=tuple(item.bbox for item in detections),
                    )
                )
        finally:
            if decoded is not None:
                decoded.close()
            scout_payloads.clear()
            scout_offsets.clear()

    def process_full_batch() -> None:
        nonlocal full_frames, full_face_frames, full_faces, crops_written
        if not full_payloads:
            return
        results = detect_batch(full_payloads, full_offsets, full=True)
        decoded = results[0][2][0] if results else None
        try:
            for offset, detections, source in results:
                full_frames += 1
                if not detections:
                    continue
                full_face_frames += 1
                full_faces += len(detections)
                full_events.append(
                    DetectionEvent(
                        offset=round(offset, 3),
                        scores=tuple(round(item.score, 6) for item in detections),
                        boxes=tuple(item.bbox for item in detections),
                    )
                )
                batch, batch_index, detection_shape = source
                original = batch.copy_original(batch_index)
                for face_index, detected in enumerate(detections):
                    source_detection = detection_for_source(
                        detected,
                        detection_shape,
                        original.shape[:2],
                    )
                    crop, _bounds = face_crop_with_bounds(original, source_detection)
                    target = args.crop_dir / (
                        f"{offset:09.3f}-{face_index}-{detected.score:.4f}.jpg"
                    )
                    if not cv2.imwrite(
                        str(target),
                        crop,
                        [cv2.IMWRITE_JPEG_QUALITY, int(config.spool_jpeg_quality)],
                    ):
                        raise RuntimeError(f"No se pudo escribir {target}.")
                    crops_written += 1
        finally:
            if decoded is not None:
                decoded.close()
            full_payloads.clear()
            full_offsets.clear()

    def finalize_safe(cutoff: float) -> None:
        nonlocal buffer_bytes
        while packet_buffer and packet_buffer[0][1] <= cutoff + 1e-6:
            _packet_index, offset, payload = packet_buffer.popleft()
            buffer_bytes -= len(payload)
            if not in_intervals(offset, intervals):
                continue
            full_payloads.append(payload)
            full_offsets.append(offset)
            if len(full_payloads) >= batch_limit:
                process_full_batch()

    command = [
        str(args.ffmpeg.resolve()),
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        str(video),
        "-map",
        "0:v:0",
        "-an",
        "-sn",
        "-c:v",
        "copy",
        "-f",
        "image2pipe",
        "pipe:1",
    ]
    run_started = time.perf_counter()
    process = subprocess.Popen(
        command,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        bufsize=0,
        creationflags=CREATE_NO_WINDOW,
    )
    assert process.stdout is not None
    assert process.stderr is not None
    parser_state = OctetStreamJpegParser()
    try:
        while True:
            chunk = process.stdout.read(2 * 1024 * 1024)
            if not chunk:
                break
            for jpeg in parser_state.feed(chunk):
                offset = (
                    info.packet_offsets[source_packets]
                    if source_packets < len(info.packet_offsets)
                    else source_packets / max(info.nominal_fps, 0.001)
                )
                packet_index = source_packets
                source_packets += 1
                compressed_bytes_read += len(jpeg)
                packet_buffer.append((packet_index, offset, jpeg))
                buffer_bytes += len(jpeg)
                max_buffer_bytes = max(max_buffer_bytes, buffer_bytes)
                if batch_limit <= 0:
                    jpeg_info = decoder.image_info(jpeg)
                    batch_limit = decoder.recommended_batch_size(
                        jpeg_info,
                        processing_width,
                        processing_height,
                        requested=max(1, int(args.batch_size)),
                    )
                if offset + 1e-6 >= next_sample_at:
                    scout_payloads.append(jpeg)
                    scout_offsets.append(offset)
                    while next_sample_at <= offset + 1e-6:
                        next_sample_at += sample_interval
                    if len(scout_payloads) >= batch_limit:
                        process_scout_batch()
                        finalize_safe(offset - padding)
        try:
            parser_state.finish()
        except MjpegStreamError:
            if source_packets <= 0:
                raise
        process_scout_batch()
        finalize_safe(float("inf"))
        process_full_batch()
        stderr = process.stderr.read().decode("utf-8", errors="replace")
        exit_code = process.wait(timeout=15)
        if exit_code:
            raise RuntimeError(
                f"FFmpeg termino con codigo {exit_code}: {stderr[-1200:]}"
            )
    finally:
        if process.poll() is None:
            process.kill()
            process.wait(timeout=5)
        decoder.close()
    elapsed = time.perf_counter() - run_started
    gpu = gpu_sampler.stop()

    report = {
        "architecture": "single_pass_compressed_ring_buffer",
        "provider": detector.provider_label,
        "video": str(video),
        "source": {
            "codec": info.codec,
            "pixel_format": info.pixel_format,
            "width": info.width,
            "height": info.height,
            "duration_seconds": round(info.duration_seconds, 3),
            "nominal_fps": round(info.nominal_fps, 3),
            "packet_timestamps": len(info.packet_offsets),
            "packets_read": source_packets,
            "compressed_bytes_read": compressed_bytes_read,
        },
        "settings": {
            "processing_width": processing_width,
            "processing_height": processing_height,
            "sample_fps": float(args.sample_fps),
            "padding_seconds": padding,
            "batch_size": batch_limit,
            "roi": [roi_left, roi_right],
            "min_face_size": scaled_min_face,
        },
        "results": {
            "sampled_frames": sampled_frames,
            "scout_face_frames": scout_face_frames,
            "scout_faces": scout_faces,
            "activity_windows": [
                [round(start, 3), round(end, 3)] for start, end in intervals
            ],
            "activity_seconds": round(
                sum(end - start for start, end in intervals),
                3,
            ),
            "full_fps_frames": full_frames,
            "face_frames": full_face_frames,
            "faces": full_faces,
            "crops_written": crops_written,
            "scout_events": [asdict(item) for item in scout_events],
            "full_events": [asdict(item) for item in full_events],
        },
        "timing": {
            "model_load_seconds": round(model_load_seconds, 3),
            "pipeline_seconds": round(elapsed, 3),
            "realtime_factor": round(
                info.duration_seconds / max(elapsed, 0.001),
                2,
            ),
            "scout_decode_seconds": round(scout_decode_seconds, 3),
            "scout_inference_seconds": round(scout_inference_seconds, 3),
            "full_decode_seconds": round(full_decode_seconds, 3),
            "full_inference_seconds": round(full_inference_seconds, 3),
        },
        "memory": {
            "max_compressed_buffer_bytes": max_buffer_bytes,
            "max_compressed_buffer_mib": round(max_buffer_bytes / 1024**2, 2),
        },
        "gpu": gpu,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(report, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    if args.quiet:
        print(
            json.dumps(
                {
                    "provider": report["provider"],
                    "batch_size": report["settings"]["batch_size"],
                    "sampled_frames": report["results"]["sampled_frames"],
                    "activity_windows": len(report["results"]["activity_windows"]),
                    "full_fps_frames": report["results"]["full_fps_frames"],
                    "faces": report["results"]["faces"],
                    "crops_written": report["results"]["crops_written"],
                    "pipeline_seconds": report["timing"]["pipeline_seconds"],
                    "max_compressed_buffer_mib": report["memory"]["max_compressed_buffer_mib"],
                    "gpu": report["gpu"],
                    "output": str(args.output),
                },
                indent=2,
                ensure_ascii=False,
            )
        )
    else:
        print(json.dumps(report, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
