"""Deterministic money calculations for LabaLoop (FR-01).

All arithmetic that touches money lives here and never goes through an LLM.
Formulas follow SRS section 7.1.
"""

from __future__ import annotations

import io
import json
import math
from typing import Any

import pandas as pd

MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024  # 5 MB
REQUIRED_COLUMNS = [
    "sku",
    "qty",
    "gross_sales",
    "platform_fee_actual",
    "shipping_diff",
    "return_cost",
]
NUMERIC_COLUMNS = [
    "qty",
    "gross_sales",
    "platform_fee_actual",
    "shipping_diff",
    "return_cost",
]
DEFAULT_STANDARD_FEE_RATE = 0.085
DEFAULT_TARGET_MARGIN = 0.15
MIN_HEALTHY_MARGIN = 0.05


def _to_money(value: Any) -> float:
    """Round a monetary value to 2 decimals to keep rupiah arithmetic exact."""
    return round(float(value) + 0.0, 2)


def validate_and_parse_file(file_bytes: bytes, ext: str) -> pd.DataFrame:
    """Parse and validate an uploaded settlement file (.csv or .json).

    Raises ValueError with a specific, user-facing message when the file is
    invalid so the API can answer 422 Unprocessable Entity.
    """
    if not file_bytes:
        raise ValueError("File kosong. Unggah file .csv atau .json yang berisi data settlement.")

    if len(file_bytes) > MAX_FILE_SIZE_BYTES:
        raise ValueError("Ukuran file melebihi batas maksimal 5 MB.")

    clean_ext = (ext or "").lower().strip().lstrip(".")
    if clean_ext not in {"csv", "json"}:
        raise ValueError("Format file tidak didukung. Gunakan file .csv atau .json.")

    if clean_ext == "csv":
        try:
            frame = pd.read_csv(io.BytesIO(file_bytes))
        except Exception as exc:  # noqa: BLE001 - surface parsing error as ValueError
            raise ValueError(f"Gagal membaca file CSV: {exc}") from exc
    else:
        try:
            text = file_bytes.decode("utf-8-sig")
            payload = json.loads(text)
        except Exception as exc:  # noqa: BLE001
            raise ValueError(f"Gagal membaca file JSON: {exc}") from exc
        if isinstance(payload, dict):
            # Accept either a plain record or a wrapper like {"items": [...]}.
            for key in ("items", "data", "rows"):
                if isinstance(payload.get(key), list):
                    payload = payload[key]
                    break
            else:
                payload = [payload]
        if not isinstance(payload, list):
            raise ValueError("JSON harus berupa array objek baris settlement.")
        try:
            frame = pd.DataFrame(payload)
        except Exception as exc:  # noqa: BLE001
            raise ValueError(f"Gagal membaca file JSON: {exc}") from exc

    if frame is None or frame.empty:
        raise ValueError("File tidak memiliki baris data.")

    frame.columns = [str(col).strip() for col in frame.columns]
    missing = [col for col in REQUIRED_COLUMNS if col not in frame.columns]
    if missing:
        raise ValueError(
            "Kolom wajib tidak ditemukan: " + ", ".join(missing)
            + ". Kolom wajib: " + ", ".join(REQUIRED_COLUMNS) + "."
        )

    frame = frame[REQUIRED_COLUMNS].copy()
    # Drop completely empty rows and rows with blank SKU.
    frame = frame.dropna(how="all")
    frame["sku"] = frame["sku"].astype(str).str.strip()
    frame = frame[frame["sku"] != ""]

    if frame.empty:
        raise ValueError("File tidak memiliki baris data yang valid.")

    for col in NUMERIC_COLUMNS:
        try:
            frame[col] = pd.to_numeric(frame[col], errors="raise")
        except Exception as exc:  # noqa: BLE001
            raise ValueError(f"Kolom '{col}' harus berisi angka yang valid.") from exc

    if frame[NUMERIC_COLUMNS].isna().any().any():
        raise ValueError("Terdapat nilai kosong pada kolom numerik wajib.")

    if (frame["qty"] <= 0).any():
        raise ValueError("Kolom 'qty' harus lebih besar dari 0.")
    if (frame["gross_sales"] < 0).any():
        raise ValueError("Kolom 'gross_sales' tidak boleh negatif.")
    if not (frame["qty"] == frame["qty"].round()).all():
        raise ValueError("Kolom 'qty' harus berupa bilangan bulat.")

    frame["qty"] = frame["qty"].astype(int)
    return frame.reset_index(drop=True)


def load_demo_settlement_data() -> pd.DataFrame:
    """Synthetic demo scenario: 5 SKUs, 3 MARGIN_SEHAT and 2 MARGIN_TIDAK_SEHAT."""
    rows = [
        # SKU untung: komisi sesuai tarif standar 8.5%, tanpa selisih ongkir/retur.
        {
            "sku": "GM-01",
            "qty": 40,
            "gross_sales": 4_600_000,
            "platform_fee_actual": 391_000,
            "shipping_diff": 0,
            "return_cost": 0,
        },
        {
            "sku": "HJ-02",
            "qty": 80,
            "gross_sales": 4_400_000,
            "platform_fee_actual": 374_000,
            "shipping_diff": 0,
            "return_cost": 0,
        },
        {
            "sku": "KM-03",
            "qty": 20,
            "gross_sales": 2_180_000,
            "platform_fee_actual": 185_300,
            "shipping_diff": 0,
            "return_cost": 0,
        },
        # SKU dengan margin tidak sehat: kelebihan potongan komisi + selisih ongkir + beban retur.
        {
            "sku": "KR-04",
            "qty": 30,
            "gross_sales": 2_670_000,
            "platform_fee_actual": 290_000,
            "shipping_diff": 210_000,
            "return_cost": 330_000,
        },
        {
            "sku": "MK-05",
            "qty": 15,
            "gross_sales": 2_625_000,
            "platform_fee_actual": 340_000,
            "shipping_diff": 150_000,
            "return_cost": 600_000,
        },
    ]
    return pd.DataFrame(rows)[REQUIRED_COLUMNS]


def aggregate_settlement_rows(frame: pd.DataFrame) -> pd.DataFrame:
    """Collapse multiple rows for the same SKU into one row per SKU."""
    if frame.empty:
        return frame[REQUIRED_COLUMNS].copy()
    grouped = (
        frame.groupby("sku", as_index=False)[NUMERIC_COLUMNS]
        .sum()
        .sort_values("sku")
        .reset_index(drop=True)
    )
    grouped["qty"] = grouped["qty"].astype(int)
    return grouped[REQUIRED_COLUMNS]


def calculate_item_metrics(
    row: dict,
    hpp_base: float,
    standard_fee_rate: float = DEFAULT_STANDARD_FEE_RATE,
) -> dict:
    """Compute deterministic per-SKU audit metrics."""
    qty = int(row["qty"])
    gross_sales = float(row["gross_sales"])
    platform_fee_actual = float(row["platform_fee_actual"])
    shipping_diff = float(row["shipping_diff"])
    return_cost = float(row["return_cost"])

    platform_fee_expected = _to_money(gross_sales * standard_fee_rate)
    fee_overcharge = _to_money(max(0.0, platform_fee_actual - platform_fee_expected))
    cash_leak = _to_money(
        fee_overcharge + max(0.0, shipping_diff) + max(0.0, return_cost)
    )
    net_profit = _to_money(
        gross_sales
        - (float(hpp_base) * qty)
        - platform_fee_actual
        - shipping_diff
        - return_cost
    )

    margin = (net_profit / gross_sales) if gross_sales > 0 else 0.0
    if net_profit <= 0 or margin < MIN_HEALTHY_MARGIN:
        status = "MARGIN_TIDAK_SEHAT"
    else:
        status = "MARGIN_SEHAT"

    return {
        "sku": str(row.get("sku", "")).strip(),
        "qty": qty,
        "gross_sales": _to_money(gross_sales),
        "platform_fee_actual": _to_money(platform_fee_actual),
        "platform_fee_expected": platform_fee_expected,
        "fee_overcharge": fee_overcharge,
        "shipping_diff": _to_money(shipping_diff),
        "return_cost": _to_money(return_cost),
        "cash_leak": cash_leak,
        "net_profit": net_profit,
        "margin_pct": round(margin * 100, 2),
        "status": status,
    }


def compute_effective_hpp(hpp_base: float, qty: int, total_leak_per_sku: float) -> float:
    """HPP riil per unit pasca-audit: hpp_base + total_leak_per_sku / qty."""
    if qty <= 0:
        return _to_money(hpp_base)
    return _to_money(float(hpp_base) + (float(total_leak_per_sku) / int(qty)))


def compute_safe_floor_price(
    hpp_effective: float,
    fee_rate: float = DEFAULT_STANDARD_FEE_RATE,
    target_margin: float = DEFAULT_TARGET_MARGIN,
) -> float:
    """Floor price aman, dibulatkan ke atas ke kelipatan Rp500 terdekat."""
    denominator = 1.0 - float(fee_rate) - float(target_margin)
    if denominator <= 0:
        raise ValueError("fee_rate + target_margin harus kurang dari 1.")
    raw = float(hpp_effective) / denominator
    return float(math.ceil(raw / 500.0) * 500)


def simulate_discount_safety(
    current_price: float,
    floor_price: float,
    discount_pct: float,
) -> dict:
    """Check whether a discount keeps the price at or above the floor price."""
    discounted = _to_money(float(current_price) * (1.0 - float(discount_pct) / 100.0))
    floor = _to_money(floor_price)
    gap = _to_money(floor - discounted)
    is_safe = discounted >= floor
    warning = "" if is_safe else f"Harga di bawah floor price sebesar {format_idr(gap)}"
    return {
        "discounted_price": discounted,
        "floor_price": floor,
        "is_safe": is_safe,
        "price_gap": gap if gap > 0 else 0.0,
        "margin_warning": warning,
    }


def format_idr(value: float | int) -> str:
    """Format a number as Indonesian rupiah, e.g. Rp16.500."""
    rounded = int(round(float(value)))
    sign = "-" if rounded < 0 else ""
    return f"{sign}Rp{abs(rounded):,}".replace(",", ".")
