use base64::{engine::general_purpose::STANDARD as B64, Engine};
use imagesize::ImageType;
use std::{fs::File, io::Read, path::Path, sync::OnceLock};
use zip::ZipArchive;

pub const MIB: usize = 1024 * 1024;
pub const FILE: usize = 256 * MIB;
pub const TEXT: usize = 64 * MIB;
pub const ENTRY: usize = 16 * MIB;
pub const IMAGE: usize = 8 * MIB;
pub const CHAPTERS: usize = 20_000;
const MAX_PIXELS: usize = 20_000_000;

// 体积较小的正文也可能生成海量 DOM 节点，在交给 WebView 前限制排版工作量。
pub fn check_render(content: &str, plain: bool) -> Result<(), String> {
    let delimiter = if plain { b'\n' } else { b'<' };
    if content.len() > ENTRY
        || content
            .bytes()
            .filter(|&b| b == delimiter)
            .nth(100_000)
            .is_some()
    {
        return Err("章节超过 16 MiB 或排版过于复杂，请拆分后重试".into());
    }
    Ok(())
}

pub fn check_file(path: &Path) -> Result<(), String> {
    let meta = path.metadata().map_err(|e| e.to_string())?;
    if !meta.is_file() {
        return Err("仅支持普通文件".into());
    }
    if meta.len() > FILE as u64 {
        return Err("书籍超过 256 MiB 上限".into());
    }
    Ok(())
}

pub fn read(reader: impl Read, max: usize) -> Result<Vec<u8>, String> {
    let mut bytes = Vec::new();
    reader
        .take(max as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| format!("读取资源失败：{e}"))?;
    if bytes.len() > max {
        return Err(format!("资源超过 {} MiB 上限", max / MIB));
    }
    Ok(bytes)
}

pub fn file(path: &Path, max: usize) -> Result<Vec<u8>, String> {
    check_file(path)?;
    let f = File::open(path).map_err(|e| e.to_string())?;
    if f.metadata().map_err(|e| e.to_string())?.len() > max as u64 {
        return Err(format!("文件超过 {} MiB 上限", max / MIB));
    }
    read(f, max)
}

pub fn archive(path: &Path) -> Result<ZipArchive<File>, String> {
    check_file(path)?;
    let f = File::open(path).map_err(|e| e.to_string())?;
    let zip = ZipArchive::new(f).map_err(|e| format!("EPUB 归档损坏：{e}"))?;
    if zip.len() > 30_000
        || zip
            .decompressed_size()
            .is_none_or(|n| n > (512 * MIB) as u128)
    {
        return Err("EPUB 超过 30000 个条目或 512 MiB 解压上限".into());
    }
    Ok(zip)
}

pub fn entry(zip: &mut ZipArchive<File>, name: &str, max: usize) -> Result<Vec<u8>, String> {
    let f = zip
        .by_name(name)
        .map_err(|e| format!("无法读取 {name}：{e}"))?;
    let size = f.size();
    if size > max as u64 {
        return Err(format!("{name} 超过 {} MiB 上限", max / MIB));
    }
    let bytes = read(f, max)?;
    if bytes.len() as u64 != size {
        return Err(format!("{name} 长度异常"));
    }
    Ok(bytes)
}

fn inspect(bytes: &[u8]) -> Result<(&'static str, usize), String> {
    if bytes.len() > IMAGE {
        return Err("图片超过 8 MiB 上限".into());
    }
    let mime = match imagesize::image_type(bytes) {
        Ok(ImageType::Jpeg) => "image/jpeg",
        Ok(ImageType::Png) => "image/png",
        Ok(ImageType::Gif) => "image/gif",
        Ok(ImageType::Webp) => "image/webp",
        _ => return Err("图片格式不支持或文件损坏".into()),
    };
    let dim = imagesize::blob_size(bytes).map_err(|_| "无法读取图片尺寸".to_string())?;
    let pixels = dim.width.saturating_mul(dim.height);
    if pixels == 0 || pixels > MAX_PIXELS || dim.width.max(dim.height) > 8192 {
        return Err("图片尺寸异常或超过 8192 边长、2000 万像素上限".into());
    }
    Ok((mime, pixels))
}

// 只接受静态矢量图，禁止递归图像、滤镜和外部资源，输出有限尺寸的 PNG。
pub fn svg(bytes: &[u8]) -> Result<Vec<u8>, String> {
    use resvg::{tiny_skia, usvg};
    if bytes.len() > MIB {
        return Err("SVG 超过 1 MiB".into());
    }
    let xml = std::str::from_utf8(bytes).map_err(|_| "SVG 编码错误")?;
    let doc = usvg::roxmltree::Document::parse(xml).map_err(|_| "SVG 结构错误")?;
    for (i, n) in doc.descendants().enumerate() {
        if i > 10000
            || matches!(
                n.tag_name().name(),
                "image" | "use" | "filter" | "foreignObject" | "script" | "pattern"
            )
        {
            return Err("SVG 包含不支持的嵌套资源或效果".into());
        }
    }
    let mut options = usvg::Options::default();
    options.image_href_resolver.resolve_string = Box::new(|_, _| None);
    options.image_href_resolver.resolve_data = Box::new(|_, _, _| None);
    let tree = usvg::Tree::from_str(xml, &options).map_err(|_| "SVG 无法读取")?;
    let size = tree.size().to_int_size();
    if size.width().max(size.height()) > 2048 {
        return Err("SVG 边长超过 2048".into());
    }
    let mut bitmap = tiny_skia::Pixmap::new(size.width(), size.height()).ok_or("SVG 尺寸错误")?;
    resvg::render(
        &tree,
        tiny_skia::Transform::identity(),
        &mut bitmap.as_mut(),
    );
    bitmap.encode_png().map_err(|e| e.to_string())
}

pub fn cover(bytes: &[u8]) -> Result<String, String> {
    let (mime, _) = inspect(bytes)?;
    Ok(format!("data:{mime};base64,{}", B64.encode(bytes)))
}

pub fn thumbnail(value: &str) -> Option<String> {
    use image::{codecs::jpeg::JpegEncoder, ImageReader, Limits};
    let (header, encoded) = value.split_once(',')?;
    if encoded.len() > IMAGE.div_ceil(3) * 4 {
        return None;
    }
    let bytes = B64.decode(encoded).ok()?;
    let (mime, _) = inspect(&bytes).ok()?;
    if header != format!("data:{mime};base64") {
        return None;
    }
    let mut reader = ImageReader::new(std::io::Cursor::new(bytes))
        .with_guessed_format()
        .ok()?;
    let mut limits = Limits::default();
    limits.max_image_width = Some(8192);
    limits.max_image_height = Some(8192);
    limits.max_alloc = Some(128 * MIB as u64);
    reader.limits(limits);
    let image = reader.decode().ok()?.thumbnail(280, 400).to_rgb8();
    let mut small = Vec::new();
    JpegEncoder::new_with_quality(&mut small, 82)
        .encode_image(&image)
        .ok()?;
    Some(format!("data:image/jpeg;base64,{}", B64.encode(small)))
}

#[derive(Default)]
pub struct Images {
    pub urls: Vec<String>,
    bytes: usize,
    pixels: usize,
}

impl Images {
    pub(crate) fn add(&mut self, data: &[u8]) -> Result<String, String> {
        let (mime, pixels) = inspect(data)?;
        self.bytes += data.len();
        self.pixels += pixels;
        if self.bytes > 24 * MIB || self.pixels > 48_000_000 || self.urls.len() >= 128 {
            return Err("本章图片总量超过 24 MiB、4800 万像素或 128 张上限".into());
        }
        let key = format!("sunny-image-{}", self.urls.len());
        self.urls
            .push(format!("data:{mime};base64,{}", B64.encode(data)));
        Ok(key)
    }

    // 正文中只留下索引。前端仅回填经过尺寸及累计预算检查的资源。
    pub fn rewrite(
        &mut self,
        html: &str,
        mut lookup: impl FnMut(&str) -> Result<Option<Vec<u8>>, String>,
    ) -> Result<String, String> {
        static RE: OnceLock<regex::Regex> = OnceLock::new();
        let re =
            RE.get_or_init(|| regex::Regex::new(r#"(?i)\bsrc\s*=\s*["']([^"']*)["']"#).unwrap());
        let mut result = String::with_capacity(html.len());
        let mut offset = 0;
        for caps in re.captures_iter(html) {
            let src = caps.get(1).unwrap();
            let name = src.as_str();
            let data = if name.starts_with("data:image/") {
                let Some((header, encoded)) = name.split_once(',') else {
                    continue;
                };
                if !header.ends_with(";base64") {
                    continue;
                }
                if encoded.len() > IMAGE.div_ceil(3) * 4 {
                    return Err("内嵌图片超过 8 MiB 上限".into());
                }
                let decoded = B64.decode(encoded).map_err(|_| "内嵌图片损坏")?;
                if header.starts_with("data:image/svg") {
                    svg(&decoded).ok()
                } else {
                    Some(decoded)
                }
            } else {
                lookup(name)?
            };
            if let Some(data) = data {
                result.push_str(&html[offset..src.start()]);
                result.push_str(&self.add(&data)?);
                offset = src.end();
            }
        }
        result.push_str(&html[offset..]);
        Ok(result)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn svg_rasterizes_static_paths_only() {
        let bytes=svg(br#"<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8"/></svg>"#).unwrap();
        assert_eq!(inspect(&bytes).unwrap(), ("image/png", 64));
        assert!(svg(br#"<svg><image href="x"/></svg>"#).is_err());
        assert!(svg(br#"<svg><script/></svg>"#).is_err());
    }

    #[test]
    fn many_small_paragraphs_are_bounded_before_rendering() {
        assert!(check_render(&"a\n".repeat(100_001), true).is_err());
        assert!(check_render(&"<p>a</p>".repeat(50_001), false).is_err());
        assert!(check_render(&"<".repeat(100_001), true).is_ok());
    }

    #[test]
    fn limits_stream_even_if_reported_size_is_wrong() {
        assert_eq!(read(&b"abc"[..], 3).unwrap(), b"abc");
        assert!(read(std::io::repeat(0), 32).is_err());
        let path = std::env::temp_dir().join(format!("{}.epub", uuid::Uuid::new_v4()));
        std::fs::write(&path, b"broken zip").unwrap();
        assert!(archive(&path).is_err());
        File::create(&path)
            .unwrap()
            .set_len(FILE as u64 + 1)
            .unwrap();
        assert!(check_file(&path).is_err());
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn compressed_oversized_entry_is_rejected() {
        use std::io::Write;
        let path = std::env::temp_dir().join(format!("{}.epub", uuid::Uuid::new_v4()));
        let mut writer = zip::ZipWriter::new(File::create(&path).unwrap());
        writer
            .start_file("image.png", zip::write::SimpleFileOptions::default())
            .unwrap();
        writer.write_all(&vec![1; IMAGE + 1]).unwrap();
        writer.finish().unwrap();
        let mut zip = archive(&path).unwrap();
        assert!(entry(&mut zip, "image.png", IMAGE).is_err());
        drop(zip);
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn image_bounds_apply_to_files_inline_images_and_repeated_references() {
        let png = B64.decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aB9sAAAAASUVORK5CYII=").unwrap();
        let url = cover(&png).unwrap();
        assert!(thumbnail("bad").is_none());
        let mut valid = Vec::new();
        image::RgbImage::new(600, 800)
            .write_to(
                &mut std::io::Cursor::new(&mut valid),
                image::ImageFormat::Png,
            )
            .unwrap();
        let small = thumbnail(&cover(&valid).unwrap()).unwrap();
        let size =
            imagesize::blob_size(&B64.decode(small.split_once(',').unwrap().1).unwrap()).unwrap();
        assert!(size.width <= 280 && size.height <= 400);
        let mut images = Images::default();
        assert_eq!(
            images
                .rewrite(&format!("<img src='{url}'>"), |_| Ok(None))
                .unwrap(),
            "<img src='sunny-image-0'>"
        );
        assert_eq!(images.urls, vec![url]);
        let mut bad = png.clone();
        bad[16..20].copy_from_slice(&9000u32.to_be_bytes());
        assert!(cover(&bad).is_err());
        assert!(images
            .rewrite("<img src='a.png'>", |_| Ok(Some(bad.clone())))
            .is_err());
        assert!(images
            .rewrite(&"<img src='a.png'>".repeat(129), |_| Ok(Some(png.clone())))
            .is_err());
        assert!(cover(b"broken").is_err());
    }
}
