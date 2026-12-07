use chrono::{DateTime, Days, Local, SecondsFormat, TimeZone, Utc};

use crate::error::{Error, Result};

/// Current time as a normalized RFC 3339 UTC timestamp (millisecond precision).
pub fn now_iso() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

/// Parses an RFC 3339 timestamp and normalizes it to UTC with millisecond
/// precision, so stored values compare correctly as strings.
pub fn normalize_utc(raw: &str) -> Result<String> {
    let parsed = DateTime::parse_from_rfc3339(raw)
        .map_err(|_| Error::Invalid(format!("invalid RFC 3339 timestamp: {raw}")))?;
    Ok(parsed
        .with_timezone(&Utc)
        .to_rfc3339_opts(SecondsFormat::Millis, true))
}

/// Start of tomorrow in the local timezone, expressed in UTC.
/// Used as the exclusive upper bound for the "Today" view (which includes overdue).
pub fn tomorrow_start_iso() -> String {
    let today = Local::now().date_naive();
    let tomorrow = today.checked_add_days(Days::new(1)).unwrap_or(today);
    let midnight = tomorrow
        .and_hms_opt(0, 0, 0)
        .expect("midnight is always a valid time");
    let local = Local
        .from_local_datetime(&midnight)
        .earliest()
        .unwrap_or_else(|| midnight.and_utc().with_timezone(&Local));
    local
        .with_timezone(&Utc)
        .to_rfc3339_opts(SecondsFormat::Millis, true)
}
