use chardetng::EncodingDetector;

pub fn detect_and_decode(raw_bytes: &[u8]) -> Result<String, String> {
    let mut detector = EncodingDetector::new();
    detector.feed(raw_bytes, true);
    let encoding = detector.guess(None, true);
    let (decoded, _actual_encoding, _had_errors) = encoding.decode(raw_bytes);
    Ok(decoded.into_owned())
}
