import DOMPurify from 'dompurify'

// 两种渲染模式都只接受排版标签和内嵌图片，避免书籍脚本、样式和链接影响宿主页面。
export function sanitizeBookHtml(html: string): string {
  const body = DOMPurify.sanitize(html, {
    RETURN_DOM: true,
    ALLOWED_TAGS: [
      'article', 'section', 'main', 'aside', 'header', 'footer', 'nav', 'div', 'span',
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'br', 'hr', 'wbr', 'blockquote',
      'b', 'i', 'u', 's', 'em', 'strong', 'small', 'sub', 'sup', 'mark', 'del', 'ins',
      'ruby', 'rt', 'rp', 'rb', 'bdi', 'bdo', 'abbr', 'cite', 'q', 'pre', 'code',
      'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'table', 'caption', 'thead', 'tbody',
      'tfoot', 'tr', 'td', 'th', 'figure', 'figcaption', 'img',
    ],
    ALLOWED_ATTR: ['src', 'alt', 'title', 'lang', 'dir', 'colspan', 'rowspan', 'start'],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  })
  if (!body) return ''
  for (const node of body.querySelectorAll('[src]')) {
    if (node.tagName !== 'IMG' || !/^data:image\/(?:png|jpe?g|gif|webp|avif|svg\+xml);base64,/i.test(node.getAttribute('src') ?? '')) {
      node.removeAttribute('src')
    }
  }
  return body.innerHTML
}
