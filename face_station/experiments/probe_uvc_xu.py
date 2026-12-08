#!/usr/bin/env python3
"""Read-only UVC Extension Unit inspector for FaceGuard camera diagnostics.

The tool intentionally exposes no write operation. Vendor XU selectors can
include firmware and calibration commands, so discovery must remain read-only
until the manufacturer documents their layout.
"""

from __future__ import annotations

import argparse
import ctypes
import hashlib
import json
import os
import time
from dataclasses import asdict, dataclass


UVC_GET_CUR = 0x81
UVC_GET_MIN = 0x82
UVC_GET_MAX = 0x83
UVC_GET_RES = 0x84
UVC_GET_LEN = 0x85
UVC_GET_INFO = 0x86
UVC_GET_DEF = 0x87
UVCIOC_CTRL_QUERY = 0xC0107521


class UvcXuControlQuery(ctypes.Structure):
    _fields_ = [
        ("unit", ctypes.c_uint8),
        ("selector", ctypes.c_uint8),
        ("query", ctypes.c_uint8),
        ("size", ctypes.c_uint16),
        ("data", ctypes.c_void_p),
    ]


@dataclass
class SelectorState:
    unit: int
    selector: int
    length: int | None = None
    info: str | None = None
    current: str | None = None
    current_prefix: str | None = None
    current_sha256: str | None = None
    minimum: str | None = None
    maximum: str | None = None
    resolution: str | None = None
    default: str | None = None
    error: str | None = None


libc = ctypes.CDLL(None, use_errno=True)
libc.ioctl.argtypes = [ctypes.c_int, ctypes.c_ulong, ctypes.c_void_p]
libc.ioctl.restype = ctypes.c_int


def query(fd: int, unit: int, selector: int, request: int, size: int) -> bytes:
    buffer = (ctypes.c_uint8 * size)()
    control = UvcXuControlQuery(
        unit=unit,
        selector=selector,
        query=request,
        size=size,
        data=ctypes.addressof(buffer),
    )
    if libc.ioctl(fd, UVCIOC_CTRL_QUERY, ctypes.byref(control)) < 0:
        error = ctypes.get_errno()
        raise OSError(error, os.strerror(error))
    return bytes(buffer)


def get_length(fd: int, unit: int, selector: int) -> int:
    raw = query(fd, unit, selector, UVC_GET_LEN, 2)
    return int.from_bytes(raw, "little")


def inspect_selector(
    fd: int,
    unit: int,
    selector: int,
    *,
    max_payload: int,
    max_hash_payload: int,
) -> SelectorState:
    state = SelectorState(unit=unit, selector=selector)
    try:
        state.length = get_length(fd, unit, selector)
        state.info = query(fd, unit, selector, UVC_GET_INFO, 1).hex()
        if 0 < state.length <= max_hash_payload:
            current = query(fd, unit, selector, UVC_GET_CUR, state.length)
            state.current_prefix = current[:32].hex()
            state.current_sha256 = hashlib.sha256(current).hexdigest()
        if state.length <= 0 or state.length > max_payload:
            return state
        requests = (
            ("minimum", UVC_GET_MIN),
            ("maximum", UVC_GET_MAX),
            ("resolution", UVC_GET_RES),
            ("default", UVC_GET_DEF),
        )
        for field, request in requests:
            try:
                setattr(
                    state,
                    field,
                    query(fd, unit, selector, request, state.length).hex(),
                )
            except OSError as exc:
                setattr(state, field, f"error:{exc.errno}")
        state.current = query(fd, unit, selector, UVC_GET_CUR, state.length).hex()
    except OSError as exc:
        state.error = f"{exc.errno}:{exc.strerror}"
    return state


def scan(
    device: str,
    units: list[int],
    selectors: range,
    *,
    max_payload: int,
    max_hash_payload: int,
) -> list[SelectorState]:
    fd = os.open(device, os.O_RDWR | os.O_NONBLOCK)
    try:
        return [
            inspect_selector(
                fd,
                unit,
                selector,
                max_payload=max_payload,
                max_hash_payload=max_hash_payload,
            )
            for unit in units
            for selector in selectors
        ]
    finally:
        os.close(fd)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("device")
    parser.add_argument("--units", default="2,8")
    parser.add_argument("--selector-start", type=int, default=1)
    parser.add_argument("--selector-end", type=int, default=16)
    parser.add_argument("--max-payload", type=int, default=64)
    parser.add_argument("--max-hash-payload", type=int, default=4096)
    parser.add_argument("--samples", type=int, default=1)
    parser.add_argument("--interval", type=float, default=1.0)
    args = parser.parse_args()

    units = [int(value) for value in args.units.split(",") if value.strip()]
    selectors = range(args.selector_start, args.selector_end + 1)
    for sample in range(args.samples):
        states = scan(
            args.device,
            units,
            selectors,
            max_payload=args.max_payload,
            max_hash_payload=args.max_hash_payload,
        )
        print(
            json.dumps(
                {
                    "sample": sample + 1,
                    "timestamp": time.time(),
                    "selectors": [asdict(state) for state in states],
                },
                separators=(",", ":"),
            ),
            flush=True,
        )
        if sample + 1 < args.samples:
            time.sleep(args.interval)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
