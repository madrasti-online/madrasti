from decimal import Decimal

import pytest

from app.services.school_location import clean_coordinate, clean_postcode, school_postcode


def test_school_postcode_reads_saved_details() -> None:
    assert school_postcode('{"postcode": "SW1A 1AA"}') == "SW1A 1AA"
    assert school_postcode('{"zip": "10001"}') == "10001"
    assert school_postcode("{}") is None


def test_clean_postcode_and_coordinates() -> None:
    assert clean_postcode("  sw1a   1aa ") == "sw1a 1aa"
    assert clean_coordinate("51.5014", latitude=True) == Decimal("51.5014000")
    assert clean_coordinate("-0.1419", latitude=False) == Decimal("-0.1419000")
    with pytest.raises(ValueError):
        clean_coordinate("120", latitude=True)
