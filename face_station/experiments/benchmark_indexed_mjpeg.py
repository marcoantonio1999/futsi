from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import os
import subprocess
import sys
import time
from dataclasses import asdict, dataclass, replace
from pathlib import Path

import cv2
import numpy as np


REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))


from face_station.app.config import ConfigManager
from face_station.app.nvjpeg_cuda import NvJpegCudaDecoder
from face_station.app.preview import face_crop_with_bounds
from face_station.app.recognition import DetectedFace, FaceDetector
from face_station.experiments.benchmark_recorded_detector import GpuSampler


CREATE_NO_WINDOW = 0x08000000 if os.name == "nt" else 0


@dataclass(frozen=True)
class Packet:
    offset: float
    position: int
    size: int


@dataclass(frozen=True)
class VideoInfo:
    codec: str
    width: int
    height: int
    pixel_format: str
    duration_seconds: float
    nominal_fps: float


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
    return result if math.isfinite(result) and result > 0.0 else 0.0


def probe_video(ffprobe: Path, video: Path) -> VideoInfo:
    payload = json.loads(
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
                str(video),
            ],
            text=True,
            timeout=30,
            creationflags=CREATE_NO_WINDOW,
        )
    )
    stream = payload.get("streams", [{}])[0]
    duration = float(
        stream.get("duration")
        or payload.get("format", {}).get("duration")
        or 0.0
    )
    return VideoInfo(
        codec=str(stream.get("codec_name") or ""),
        width=int(stream.get("width") or 0),
        height=int(stream.get("height") or 0),
        pixel_format=str(stream.get("pix_fmt") or ""),
        duration_seconds=duration,
        nominal_fps=parse_rate(stream.get("avg_frame_rate")),
    )


def source_signature(video: Path) -> dict[str, int]:
    stat = video.stat()
    return {
        "size": int(stat.st_size),
        "mtime_ns": int(stat.st_mtime_ns),
    }


def load_packet_index(index_path: Path, video: Path) -> tuple[list[Packet], bool]:
    if not index_path.is_file():
        return [], False
    try:
        payload = json.loads(index_path.read_text(encoding="utf-8"))
        if payload.get("version") != 2:
            return [], False
        if payload.get("source") != source_signature(video):
            return [], False
        packets = [
            Packet(
                offset=float(row[0]),
                position=int(row[1]),
                size=int(row[2]),
            )
            for row in payload.get("packets", [])
        ]
    except (OSError, TypeError, ValueError):
        return [], False
    return packets, bool(packets)


def build_packet_index(
    ffprobe: Path,
    video: Path,
    index_path: Path,
) -> tuple[list[Packet], float, bool]:
    cached, valid = load_packet_index(index_path, video)
    if valid:
        return cached, 0.0, True

    started = time.perf_counter()
    process = subprocess.Popen(
        [
            str(ffprobe),
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "packet=pts_time,pos,size",
            "-of",
            "csv=p=0",
            str(video),
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        creationflags=CREATE_NO_WINDOW,
    )
    assert process.stdout is not None
    assert process.stderr is not None
    packets: list[Packet] = []
    origin: float | None = None
    reader = csv.reader(process.stdout)
    for row in reader:
        if len(row) < 3:
            continue
        try:
            pts = float(row[0])
            # ffprobe serializes packet fields in its canonical order
            # (pts_time,size,pos), regardless of show_entries ordering.
            size = int(row[1])
            position = int(row[2])
        except (TypeError, ValueError):
            continue
        if not math.isfinite(pts) or position < 0 or size <= 0:
            continue
        if origin is None:
            origin = pts
        packets.append(
            Packet(
                offset=max(0.0, pts - origin),
                position=position,
                size=size,
            )
        )
    stderr = process.stderr.read()
    exit_code = process.wait(timeout=30)
    if exit_code:
        raise RuntimeError(
            f"ffprobe termino con codigo {exit_code}: {stderr[-1200:]}"
        )
    if not packets:
        raise RuntimeError("ffprobe no encontro paquetes MJPEG indexables.")

    index_path.parent.mkdir(parents=True, exist_ok=True)
    temporary = index_path.with_suffix(index_path.suffix + ".tmp")
    temporary.write_text(
        json.dumps(
            {
                "version": 2,
                "video": str(video),
                "source": source_signature(video),
                "packets": [
                    [round(item.offset, 6), item.position, item.size]
                    for item in packets
                ],
            },
            ensure_ascii=False,
            separators=(",", ":"),
        ),
        encoding="utf-8",
    )
    temporary.replace(index_path)
    return packets, time.perf_counter() - started, False


class IndexedJpegReader:
    def __init__(self, video: Path) -> None:
        self._stream = video.open("rb", buffering=0)
        self.bytes_read = 0
        self.read_seconds = 0.0

    def close(self) -> None:
        self._stream.close()

    def read(self, packet: Packet) -> bytes:
        started = time.perf_counter()
        self._stream.seek(packet.position)
        # Matroska's SimpleBlock header precedes the JPEG payload. ffprobe's
        # packet size describes the payload itself, so a small prefix is enough
        # to locate SOI without demuxing or streaming the rest of the file.
        raw = self._stream.read(packet.size + 64)
        self.read_seconds += time.perf_counter() - started
        self.bytes_read += len(raw)
        soi = raw.find(b"\xff\xd8", 0, min(len(raw), 64))
        if soi < 0:
            raise RuntimeError(
                f"No se encontro JPEG SOI en el paquete de {packet.offset:.3f}s."
            )
        jpeg = raw[soi : soi + packet.size]
        if len(jpeg) != packet.size or not jpeg.endswith(b"\xff\xd9"):
            end = raw.find(b"\xff\xd9", soi + 2)
            if end < 0:
                raise RuntimeError(
                    f"Paquete JPEG incompleto en {packet.offset:.3f}s."
                )
            jpeg = raw[soi : end + 2]
        return jpeg

    def __enter__(self) -> "IndexedJpegReader":
        return self

    def __exit__(self, *_args) -> None:
        self.close()


def even_scaled_height(width: int, source_width: int, source_height: int) -> int:
    height = max(2, int(round(width * source_height / max(source_width, 1))))
    return height if height % 2 == 0 else height + 1


def offset_detection(detected: DetectedFace, x: int) -> DetectedFace:
    if not x:
        return detected
    x1, y1, x2, y2 = detected.bbox
    landmarks = None
    if detected.landmarks is not None:
        landmarks = np.asarray(detected.landmarks, dtype=np.float32).copy()
        landmarks[:, 0] += x
    return replace(
        detected,
        bbox=(x1 + x, y1, x2 + x, y2),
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
        if offset <= end + 1e-6:
            return True
    return False


def select_scout_packets(
    packets: list[Packet],
    sample_fps: float,
) -> list[Packet]:
    selected: list[Packet] = []
    interval = 1.0 / max(sample_fps, 0.001)
    next_sample = 0.0
    for packet in packets:
        if packet.offset + 1e-6 < next_sample:
            continue
        selected.append(packet)
        while next_sample <= packet.offset + 1e-6:
            next_sample += interval
    return selected


def event_for(offset: float, detections: tuple[DetectedFace, ...]) -> DetectionEvent:
    return DetectionEvent(
        offset=round(offset, 3),
        scores=tuple(round(item.score, 6) for item in detections),
        boxes=tuple(item.bbox for item in detections),
    )


def main() -> int:
    parser = argparse.ArgumentParser(
        description=(
            "Benchmark aislado: indexa paquetes MJPEG y lee solamente scouts "
            "e intervalos positivos del original."
        )
    )
    parser.add_argument("--video", required=True, type=Path)
    parser.add_argument("--data-dir", required=True, type=Path)
    parser.add_argument("--ffprobe", required=True, type=Path)
    parser.add_argument("--index", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--crop-dir", required=True, type=Path)
    parser.add_argument("--processing-width", type=int, default=640)
    parser.add_argument("--sample-fps", type=float, default=2.0)
    parser.add_argument("--padding-seconds", type=float, default=1.0)
    parser.add_argument("--batch-size", type=int, default=64)
    parser.add_argument("--roi-left", type=float, default=None)
    parser.add_argument("--roi-right", type=float, default=None)
    parser.add_argument("--min-face-size", type=int, default=None)
    args = parser.parse_args()

    video = args.video.resolve()
    if not video.is_file():
        raise FileNotFoundError(video)
    ffprobe = args.ffprobe.resolve()
    info = probe_video(ffprobe, video)
    if info.codec != "mjpeg":
        raise RuntimeError(f"Se requiere MJPEG, no {info.codec!r}.")

    packets, index_seconds, index_cached = build_packet_index(
        ffprobe,
        video,
        args.index.resolve(),
    )
    config = ConfigManager(args.data_dir.resolve()).config
    detector = FaceDetector(config)
    model_started = time.perf_counter()
    detector.load()
    model_seconds = time.perf_counter() - model_started
    decoder = NvJpegCudaDecoder()
    gpu_sampler = GpuSampler()
    gpu_sampler.start()

    width = max(2, int(args.processing_width))
    height = even_scaled_height(width, info.width, info.height)
    roi_left = (
        float(config.camera_roi_left)
        if args.roi_left is None
        else float(args.roi_left)
    )
    roi_right = (
        float(config.camera_roi_right)
        if args.roi_right is None
        else float(args.roi_right)
    )
    roi_x1 = max(0, min(width - 1, round(width * roi_left)))
    roi_x2 = max(roi_x1 + 1, min(width, round(width * roi_right)))
    scaled_min_face = (
        max(1, int(args.min_face_size))
        if args.min_face_size is not None
        else max(
            1,
            round(
                float(config.min_face_size)
                * width
                / max(int(config.processing_width), 1)
            ),
        )
    )
    scout_packets = select_scout_packets(packets, float(args.sample_fps))
    padding = max(
        float(args.padding_seconds),
        1.0 / max(float(args.sample_fps), 0.001),
    )
    args.crop_dir.mkdir(parents=True, exist_ok=True)

    scout_events: list[DetectionEvent] = []
    full_events: list[DetectionEvent] = []
    intervals: list[tuple[float, float]] = []
    scout_faces = 0
    scout_face_frames = 0
    full_faces = 0
    full_face_frames = 0
    crops_written = 0
    decode_seconds = 0.0
    inference_seconds = 0.0
    batch_limit = 0
    processing_started = time.perf_counter()

    with IndexedJpegReader(video) as indexed_reader:
        def process_packets(rows: list[Packet], *, full: bool) -> None:
            nonlocal batch_limit, decode_seconds, inference_seconds
            nonlocal scout_faces, scout_face_frames
            nonlocal full_faces, full_face_frames, crops_written
            cursor = 0
            while cursor < len(rows):
                requested = batch_limit or max(1, int(args.batch_size))
                batch_rows = rows[cursor : cursor + requested]
                payloads = [indexed_reader.read(item) for item in batch_rows]
                if batch_limit <= 0:
                    jpeg_info = decoder.image_info(payloads[0])
                    batch_limit = decoder.recommended_batch_size(
                        jpeg_info,
                        width,
                        height,
                        requested=max(1, int(args.batch_size)),
                    )
                    if len(payloads) > batch_limit:
                        payloads = payloads[:batch_limit]
                        batch_rows = batch_rows[:batch_limit]
                decode_started = time.perf_counter()
                decoded = decoder.decode_resize_batch(payloads, width, height)
                decode_seconds += time.perf_counter() - decode_started
                try:
                    for index, (frame, packet) in enumerate(
                        zip(decoded.resized_frames, batch_rows, strict=True)
                    ):
                        infer_started = time.perf_counter()
                        roi_detections = detector.detect(
                            frame[:, roi_x1:roi_x2],
                            min_face_size=scaled_min_face,
                        )
                        inference_seconds += time.perf_counter() - infer_started
                        detections = tuple(
                            offset_detection(item, roi_x1)
                            for item in roi_detections
                        )
                        if not detections:
                            continue
                        if not full:
                            scout_face_frames += 1
                            scout_faces += len(detections)
                            scout_events.append(event_for(packet.offset, detections))
                            merge_interval(
                                intervals,
                                max(0.0, packet.offset - padding),
                                min(
                                    info.duration_seconds,
                                    packet.offset + padding,
                                ),
                            )
                            continue

                        full_face_frames += 1
                        full_faces += len(detections)
                        full_events.append(event_for(packet.offset, detections))
                        source = decoded.copy_original(index)
                        for face_index, detected in enumerate(detections):
                            source_detection = detection_for_source(
                                detected,
                                frame.shape[:2],
                                source.shape[:2],
                            )
                            crop, _bounds = face_crop_with_bounds(
                                source,
                                source_detection,
                            )
                            target = args.crop_dir / (
                                f"{packet.offset:09.3f}-{face_index}-"
                                f"{detected.score:.4f}.jpg"
                            )
                            if not cv2.imwrite(
                                str(target),
                                crop,
                                [
                                    cv2.IMWRITE_JPEG_QUALITY,
                                    int(config.spool_jpeg_quality),
                                ],
                            ):
                                raise RuntimeError(f"No se pudo escribir {target}.")
                            crops_written += 1
                finally:
                    decoded.close()
                cursor += len(batch_rows)

        process_packets(scout_packets, full=False)
        full_packets = [
            packet for packet in packets if in_intervals(packet.offset, intervals)
        ]
        process_packets(full_packets, full=True)
        processing_seconds = time.perf_counter() - processing_started
        selective_bytes = indexed_reader.bytes_read
        selective_read_seconds = indexed_reader.read_seconds

    decoder.close()
    gpu = gpu_sampler.stop()
    report = {
        "architecture": "indexed_selective_mjpeg",
        "provider": detector.provider_label,
        "video": str(video),
        "index": str(args.index.resolve()),
        "source": {
            "codec": info.codec,
            "pixel_format": info.pixel_format,
            "width": info.width,
            "height": info.height,
            "duration_seconds": round(info.duration_seconds, 3),
            "nominal_fps": round(info.nominal_fps, 3),
            "file_bytes": video.stat().st_size,
            "packet_count": len(packets),
        },
        "settings": {
            "processing_width": width,
            "processing_height": height,
            "sample_fps": float(args.sample_fps),
            "padding_seconds": padding,
            "batch_size": batch_limit,
            "roi": [roi_left, roi_right],
            "min_face_size": scaled_min_face,
        },
        "results": {
            "sampled_frames": len(scout_packets),
            "scout_face_frames": scout_face_frames,
            "scout_faces": scout_faces,
            "activity_windows": [
                [round(start, 3), round(end, 3)] for start, end in intervals
            ],
            "activity_seconds": round(
                sum(end - start for start, end in intervals),
                3,
            ),
            "full_fps_frames": len(full_packets),
            "face_frames": full_face_frames,
            "faces": full_faces,
            "crops_written": crops_written,
            "scout_events": [asdict(item) for item in scout_events],
            "full_events": [asdict(item) for item in full_events],
        },
        "timing": {
            "index_cached": index_cached,
            "index_build_seconds": round(index_seconds, 3),
            "model_load_seconds": round(model_seconds, 3),
            "processing_seconds": round(processing_seconds, 3),
            "selective_read_seconds": round(selective_read_seconds, 3),
            "decode_seconds": round(decode_seconds, 3),
            "inference_seconds": round(inference_seconds, 3),
            "total_first_run_seconds": round(
                index_seconds + model_seconds + processing_seconds,
                3,
            ),
        },
        "io": {
            "selective_bytes_read": selective_bytes,
            "selective_mib_read": round(selective_bytes / 1024**2, 2),
            "source_fraction_read": round(
                selective_bytes / max(video.stat().st_size, 1),
                6,
            ),
        },
        "gpu": gpu,
    }
    report["validation"] = {
        "source_untouched": source_signature(video),
        "crop_count_matches_faces": crops_written == full_faces,
        "report_sha256": hashlib.sha256(
            json.dumps(report, sort_keys=True, default=str).encode("utf-8")
        ).hexdigest(),
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(report, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(
        json.dumps(
            {
                "provider": detector.provider_label,
                "index_cached": index_cached,
                "index_seconds": round(index_seconds, 3),
                "sampled_frames": len(scout_packets),
                "activity_windows": len(intervals),
                "full_fps_frames": len(full_packets),
                "faces": full_faces,
                "crops_written": crops_written,
                "processing_seconds": round(processing_seconds, 3),
                "selective_mib_read": round(selective_bytes / 1024**2, 2),
                "source_fraction_read": round(
                    selective_bytes / max(video.stat().st_size, 1),
                    6,
                ),
                "output": str(args.output.resolve()),
            },
            ensure_ascii=False,
            indent=2,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
