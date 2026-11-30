use geocoordinates::Height;
use geocoordinates::china::Gcj02;

use super::*;

/// Metres per degree of latitude on the WGS-84 mean meridian, for expressing a residual as a
/// distance.
const METRES_PER_DEGREE_LATITUDE: f64 = 111_320.0;

/// Separation in metres, adequate at the scale of the fold's residual and of a datum shift:
/// latitude degrees are constant-length, longitude degrees shrink by `cos(lat)`.
fn separation_metres(a: (f64, f64), b: (f64, f64)) -> f64 {
    let d_lat = (a.0 - b.0) * METRES_PER_DEGREE_LATITUDE;
    let d_lon = (a.1 - b.1) * METRES_PER_DEGREE_LATITUDE * a.0.to_radians().cos();
    d_lat.hypot(d_lon)
}

/// A deterministic sweep of GCJ-02 anchors spanning China's bounding box, the region BD-09
/// is defined over, at 2° spacing.
fn china_grid() -> Vec<(f64, f64)> {
    let mut points = Vec::new();
    for lat_step in (0..=36).step_by(2) {
        for lon_step in (0..=62).step_by(2) {
            points.push((18.0 + f64::from(lat_step), 73.0 + f64::from(lon_step)));
        }
    }
    points
}

/// The BD-09 forward image of a GCJ-02 anchor: a genuine BD-09 input whose truth is known.
fn bd09_of(truth: (f64, f64)) -> (f64, f64) {
    let bd = Gcj02::new(truth.0, truth.1).unwrap().try_to_bd09().unwrap();
    (bd.lat(), bd.lon())
}

#[test]
fn serde_values_are_the_catalog_strings() {
    assert_eq!(
        serde_json::to_string(&GpsDatum::Wgs84).unwrap(),
        "\"wgs84\""
    );
    assert_eq!(
        serde_json::to_string(&GpsDatum::Gcj02).unwrap(),
        "\"gcj02\""
    );
}

#[test]
fn serde_round_trip() {
    for v in [GpsDatum::Wgs84, GpsDatum::Gcj02] {
        let json = serde_json::to_string(&v).unwrap();
        let back: GpsDatum = serde_json::from_str(&json).unwrap();
        assert_eq!(v, back);
    }
}

#[test]
fn default_is_wgs84() {
    assert_eq!(GpsDatum::default(), GpsDatum::Wgs84);
    assert!(GpsDatum::default().is_wgs84());
    assert!(!GpsDatum::Gcj02.is_wgs84());
}

/// Datum-verbatim storage: a WGS-84 or GCJ-02 entry is stored bit for bit, with no bound.
#[test]
fn wgs84_and_gcj02_entries_are_stored_verbatim() {
    let (lat, lon) = (39.908_691_234_567_8, 116.397_451_234_567_8);
    for (entry, stored) in [
        (EntryDatum::Wgs84, GpsDatum::Wgs84),
        (EntryDatum::Gcj02, GpsDatum::Gcj02),
    ] {
        let fix = entry.to_storable(lat, lon).unwrap();
        assert_eq!(fix.datum, stored);
        assert_eq!(fix.lat.to_bits(), lat.to_bits());
        assert_eq!(fix.lon.to_bits(), lon.to_bits());
        assert_eq!(fix.max_error_m.to_bits(), 0.0_f64.to_bits());
    }
}

/// The BD-09 arm: every BD-09 input across China folds to GCJ-02 within the documented
/// sub-metre bound of the point it is the forward image of, and is stored as `gcj02`.
#[test]
fn bd09_entry_folds_to_gcj02_within_the_documented_bound() {
    let mut worst_metres: f64 = 0.0;
    for truth in china_grid() {
        let (bd_lat, bd_lon) = bd09_of(truth);
        let fix = EntryDatum::Bd09.to_storable(bd_lat, bd_lon).unwrap();
        assert_eq!(fix.datum, GpsDatum::Gcj02, "BD-09 is stored as gcj02");
        assert!(fix.max_error_m <= BD09_FOLD_BOUND_METRES);
        worst_metres = worst_metres.max(separation_metres((fix.lat, fix.lon), truth));
    }
    assert!(
        worst_metres < BD09_FOLD_BOUND_METRES,
        "worst-case fold error {worst_metres} m must stay under the documented \
         {BD09_FOLD_BOUND_METRES} m bound"
    );
}

/// The known-answer pair the sidecar test used for the in-house fold: the same BD-09 input
/// still lands on its GCJ-02 truth, so the swap to geocoordinates moves no stored location by
/// more than a centimetre.
#[test]
fn bd09_known_answer_lands_on_its_gcj02_truth() {
    const GCJ02_TRUTH: (f64, f64) = (39.90869, 116.39745);
    let fix = EntryDatum::Bd09
        .to_storable(39.915_033_233_576_175, 116.403_823_024_761_45)
        .unwrap();
    let error = separation_metres((fix.lat, fix.lon), GCJ02_TRUTH);
    assert!(error < 0.01, "fold landed {error} m from its truth");
}

/// Same input, same output, every run: bit for bit, not merely within tolerance.
#[test]
fn bd09_fold_is_deterministic() {
    for truth in china_grid() {
        let (bd_lat, bd_lon) = bd09_of(truth);
        let first = EntryDatum::Bd09.to_storable(bd_lat, bd_lon).unwrap();
        let again = EntryDatum::Bd09.to_storable(bd_lat, bd_lon).unwrap();
        assert_eq!(
            (first.lat.to_bits(), first.lon.to_bits()),
            (again.lat.to_bits(), again.lon.to_bits()),
        );
    }
}

/// A coordinate that is not a position has no storable form; it is refused, never stored.
#[test]
fn invalid_entries_are_refused() {
    for entry in [EntryDatum::Wgs84, EntryDatum::Gcj02, EntryDatum::Bd09] {
        for (lat, lon) in [
            (f64::NAN, 116.4),
            (39.9, f64::INFINITY),
            (90.5, 0.0),
            (0.0, -180.5),
        ] {
            assert!(
                matches!(
                    entry.to_storable(lat, lon),
                    Err(DatumFoldError::Invalid { .. })
                ),
                "{entry:?} ({lat}, {lon}) must be refused"
            );
        }
    }
}

/// Tokyo is not storable, so a Tokyo fix is shifted to WGS-84 (about 450 m in Tokyo) with
/// its published Helmert accuracy as the bound, rather than stored as if it were WGS-84.
#[test]
fn a_tokyo_fix_is_shifted_to_wgs84_with_its_bound() {
    let tokyo = Coordinate::new(35.658_6, 139.745_4, Crs::Tokyo).unwrap();
    let fix = storable(tokyo).unwrap();
    assert_eq!(fix.datum, GpsDatum::Wgs84);
    let shift = separation_metres((fix.lat, fix.lon), (tokyo.lat(), tokyo.lon()));
    assert!(
        (300.0..600.0).contains(&shift),
        "Tokyo → WGS-84 moved {shift} m"
    );
    assert!(fix.max_error_m > 0.0, "a datum shift carries its bound");
}

/// The shift goes the right way: Tokyo → WGS-84 lands where the Geospatial Information
/// Authority of Japan's published approximation puts it (WGS-84 north-west of the Tokyo
/// coordinate), not 900 m off where the reverse shift would.
#[test]
fn a_tokyo_fix_lands_on_the_gsi_approximation() {
    let (lat, lon) = (35.658_6, 139.745_4);
    // GSI's linear approximation, good to a few metres across Japan.
    let expected_lat = lat - 0.000_106_95 * lat + 0.000_017_464 * lon + 0.004_601_7;
    let expected_lon = lon - 0.000_046_038 * lat - 0.000_083_043 * lon + 0.010_040;
    let fix = storable(Coordinate::new(lat, lon, Crs::Tokyo).unwrap()).unwrap();
    let off = separation_metres((fix.lat, fix.lon), (expected_lat, expected_lon));
    assert!(
        off < 30.0,
        "Tokyo → WGS-84 landed {off} m from the GSI point"
    );
}

/// An EXIF Tokyo fix carries an above-sea-level (orthometric) altitude. The horizontal shift
/// does not need it, so it must not fail on it (justin13888/geocoordinates-rs#381).
#[test]
fn a_height_does_not_block_the_horizontal_shift() {
    let flat = Coordinate::new(35.658_6, 139.745_4, Crs::Tokyo).unwrap();
    let with_height = flat.with_height(Height::Orthometric(40.0)).unwrap();
    assert_eq!(storable(with_height).unwrap(), storable(flat).unwrap());
}
