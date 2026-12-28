from __future__ import annotations

import json

import pandas as pd
import pytest

from services.calculator import (
    MAX_FILE_SIZE_BYTES,
    aggregate_settlement_rows,
    calculate_item_metrics,
    compute_effective_hpp,
    compute_safe_floor_price,
    format_idr,
    load_demo_settlement_data,
    simulate_discount_safety,
    validate_and_parse_file,
)


CSV_VALID = (
    "sku,qty,gross_sales,platform_fee_actual,shipping_diff,return_cost\n"
    "GM-01,2,230000,20000,0,0\n"
    "HJ-02,1,55000,5000,1000,500\n"
)


def test_validate_csv_valid():
    df = validate_and_parse_file(CSV_VALID.encode(), "csv")
    assert list(df.columns) == [
        "sku",
        "qty",
        "gross_sales",
        "platform_fee_actual",
        "shipping_diff",
        "return_cost",
    ]
    assert len(df) == 2
    assert df.loc[0, "sku"] == "GM-01"
    assert df.loc[0, "qty"] == 2
    assert df.loc[1, "return_cost"] == 500


def test_validate_json_valid_and_wrapped():
    payload = [
        {
            "sku": "GM-01",
            "qty": 2,
            "gross_sales": 230000,
            "platform_fee_actual": 20000,
            "shipping_diff": 0,
            "return_cost": 0,
        }
    ]
    df = validate_and_parse_file(json.dumps(payload).encode(), ".json")
    assert len(df) == 1
    wrapped = validate_and_parse_file(json.dumps({"items": payload}).encode(), "json")
    assert len(wrapped) == 1


@pytest.mark.parametrize(
    "content,ext,expected_fragment",
    [
        pytest.param(b"", "csv", "kosong", id="empty"),
        pytest.param(b"sku,qty\nGM-01,2\n", "csv", "Kolom wajib", id="missing-columns"),
        pytest.param(
            b"sku,qty,gross_sales,platform_fee_actual,shipping_diff,return_cost\nGM-01,0,100,1,0,0\n",
            "csv",
            "qty",
            id="qty-zero",
        ),
        pytest.param(
            b"sku,qty,gross_sales,platform_fee_actual,shipping_diff,return_cost\nGM-01,-2,100,1,0,0\n",
            "csv",
            "qty",
            id="qty-negative",
        ),
        pytest.param(
            b"sku,qty,gross_sales,platform_fee_actual,shipping_diff,return_cost\nGM-01,1,-5,1,0,0\n",
            "csv",
            "gross_sales",
            id="gross-sales-negative",
        ),
        pytest.param(
            b"sku,qty,gross_sales,platform_fee_actual,shipping_diff,return_cost\nGM-01,1.5,100,1,0,0\n",
            "csv",
            "bulat",
            id="qty-fraction",
        ),
        pytest.param(b"abc", "xlsx", "tidak didukung", id="unsupported-ext"),
        pytest.param(b"x" * (MAX_FILE_SIZE_BYTES + 1), "csv", "5 MB", id="over-5mb"),
        pytest.param(b"{not-json", "json", "Gagal membaca", id="bad-json"),
    ],
)
def test_validate_invalid_content(content, ext, expected_fragment):
    with pytest.raises(ValueError) as exc_info:
        validate_and_parse_file(content, ext)
    assert expected_fragment.lower() in str(exc_info.value).lower()


def test_demo_data_has_three_profit_and_two_loss():
    df = load_demo_settlement_data()
    assert len(df) == 5
    assert set(df["sku"]) == {"GM-01", "HJ-02", "KM-03", "KR-04", "MK-05"}
    hpp = {"GM-01": 75000, "HJ-02": 22000, "KM-03": 65000, "KR-04": 58000, "MK-05": 95000}
    results = [
        calculate_item_metrics(row, hpp[row["sku"]], 0.085)
        for _, row in df.iterrows()
    ]
    statuses = {item["sku"]: item["status"] for item in results}
    assert statuses == {
        "GM-01": "MARGIN_SEHAT",
        "HJ-02": "MARGIN_SEHAT",
        "KM-03": "MARGIN_SEHAT",
        "KR-04": "MARGIN_TIDAK_SEHAT",
        "MK-05": "MARGIN_TIDAK_SEHAT",
    }


def test_calculate_item_metrics_profit_and_leak():
    row = {
        "sku": "GM-01",
        "qty": 10,
        "gross_sales": 1_150_000,
        "platform_fee_actual": 100_000,
        "shipping_diff": 5_000,
        "return_cost": 2_000,
    }
    result = calculate_item_metrics(row, 75_000, 0.085)
    assert result["platform_fee_expected"] == 97_750.0
    assert result["fee_overcharge"] == 2_250.0
    assert result["cash_leak"] == 9_250.0
    # 1,150,000 - 750,000 - 100,000 - 5,000 - 2,000
    assert result["net_profit"] == 293_000.0
    assert result["status"] == "MARGIN_SEHAT"


def test_calculate_item_metrics_negative_shipping_not_counted_as_leak():
    row = {
        "sku": "X",
        "qty": 1,
        "gross_sales": 100_000,
        "platform_fee_actual": 8_500,
        "shipping_diff": -5_000,
        "return_cost": 0,
    }
    result = calculate_item_metrics(row, 50_000, 0.085)
    assert result["cash_leak"] == 0.0
    # negative shipping_diff reduces cost because formula subtracts raw value
    assert result["net_profit"] == 46_500.0


def test_calculate_item_metrics_unhealthy_margin_below_five_percent():
    # net profit / gross = 4.9% -> MARGIN_TIDAK_SEHAT even though positive
    row = {
        "sku": "X",
        "qty": 1,
        "gross_sales": 100_000,
        "platform_fee_actual": 0,
        "shipping_diff": 0,
        "return_cost": 0,
    }
    result = calculate_item_metrics(row, 95_100, 0.085)
    assert result["net_profit"] == 4_900.0
    assert result["status"] == "MARGIN_TIDAK_SEHAT"


def test_calculate_item_metrics_zero_gross_sales_does_not_crash():
    row = {
        "sku": "X",
        "qty": 1,
        "gross_sales": 0,
        "platform_fee_actual": 0,
        "shipping_diff": 0,
        "return_cost": 0,
    }
    result = calculate_item_metrics(row, 1000, 0.085)
    assert result["net_profit"] == -1000.0
    assert result["status"] == "MARGIN_TIDAK_SEHAT"


def test_compute_effective_hpp_and_floor_price():
    assert compute_effective_hpp(58_000, 30, 603_050) == 78_101.67
    assert compute_safe_floor_price(78_101.67) == 102_500.0
    assert compute_safe_floor_price(75_000) == 98_500.0
    assert compute_safe_floor_price(76_500) == 100_000.0
    with pytest.raises(ValueError):
        compute_safe_floor_price(100_000, fee_rate=0.9, target_margin=0.2)


def test_simulate_discount_safety():
    unsafe = simulate_discount_safety(115_000, 100_000, 20)
    assert unsafe["discounted_price"] == 92_000.0
    assert unsafe["is_safe"] is False
    assert "8.000" in unsafe["margin_warning"]
    safe = simulate_discount_safety(115_000, 100_000, 10)
    assert safe["discounted_price"] == 103_500.0
    assert safe["is_safe"] is True
    assert safe["margin_warning"] == ""


def test_aggregate_settlement_rows():
    df = pd.DataFrame(
        [
            {"sku": "A", "qty": 1, "gross_sales": 100, "platform_fee_actual": 10, "shipping_diff": 1, "return_cost": 0},
            {"sku": "A", "qty": 2, "gross_sales": 200, "platform_fee_actual": 20, "shipping_diff": 2, "return_cost": 5},
            {"sku": "B", "qty": 1, "gross_sales": 50, "platform_fee_actual": 5, "shipping_diff": 0, "return_cost": 0},
        ]
    )
    agg = aggregate_settlement_rows(df)
    assert len(agg) == 2
    row_a = agg[agg["sku"] == "A"].iloc[0]
    assert row_a["qty"] == 3
    assert row_a["gross_sales"] == 300
    assert row_a["return_cost"] == 5


def test_format_idr():
    assert format_idr(16500) == "Rp16.500"
    assert format_idr(0) == "Rp0"
    assert format_idr(-1250000) == "-Rp1.250.000"
