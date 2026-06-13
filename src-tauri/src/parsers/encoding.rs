use chardetng::EncodingDetector;

pub fn detect_and_decode(raw_bytes: &[u8]) -> Result<String, String> {
    let mut detector = EncodingDetector::new();
    detector.feed(raw_bytes, true);
    let encoding = detector.guess(None, true);
    let (decoded, _actual_encoding, _had_errors) = encoding.decode(raw_bytes);
    Ok(decoded.into_owned())
}

/// Strip HTML tags and return plain text (for FTS indexing)
pub fn strip_html(html: &str) -> String {
    let mut result = String::with_capacity(html.len());
    let mut in_tag = false;
    let mut in_style_script = false;
    let chars: Vec<char> = html.chars().collect();
    let len = chars.len();

    let mut i = 0;
    while i < len {
        if !in_tag && i + 1 < len && chars[i] == '<' {
            let remaining: String = chars[i..].iter().take(10).collect();
            let remaining_lower = remaining.to_lowercase();
            if remaining_lower.starts_with("<style") || remaining_lower.starts_with("<script") {
                in_style_script = true;
            }
            in_tag = true;
        } else if in_tag && chars[i] == '>' {
            in_tag = false;
            if in_style_script {
                let remaining: String = chars[i..].iter().take(20).collect();
                let remaining_lower = remaining.to_lowercase();
                if remaining_lower.contains("</style") || remaining_lower.contains("</script") {
                    in_style_script = false;
                }
            }
        } else if !in_tag && !in_style_script {
            result.push(chars[i]);
        }
        i += 1;
    }

    let normalized = result
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"");

    let lines: Vec<&str> = normalized.lines().collect();
    let trimmed: Vec<&str> = lines.iter().map(|l| l.trim()).filter(|l| !l.is_empty()).collect();
    trimmed.join("\n")
}
