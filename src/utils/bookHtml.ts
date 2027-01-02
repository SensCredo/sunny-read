import DOMPurify from 'dompurify'

// 两种渲染模式都只接受排版标签和内嵌图片，避免书籍脚本、样式和链接影响宿主页面。
export function sanitizeBookHtml(html: string, images: readonly string[] = []): string {
  const body = DOMPurify.sanitize(html, {
    RETURN_DOM: true,
    ALLOWED_TAGS: [
      'a', 'article', 'section', 'main', 'aside', 'header', 'footer', 'nav', 'div', 'span',
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'br', 'hr', 'wbr', 'blockquote',
      'b', 'i', 'u', 's', 'em', 'strong', 'small', 'sub', 'sup', 'mark', 'del', 'ins',
      'ruby', 'rt', 'rp', 'rb', 'bdi', 'bdo', 'abbr', 'cite', 'q', 'pre', 'code',
      'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'table', 'caption', 'thead', 'tbody',
      'tfoot', 'tr', 'td', 'th', 'figure', 'figcaption', 'img',
    ],
    ALLOWED_ATTR: ['id', 'name', 'href', 'src', 'alt', 'title', 'lang', 'dir', 'colspan', 'rowspan', 'start'],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  })
  if (!body) return ''
  for (const node of body.querySelectorAll('[id],[name],[href]')) {
    const id = node.getAttribute('id') || node.getAttribute('name')
    const href = node.getAttribute('href')
    for (const attr of ['id', 'name', 'href']) node.removeAttribute(attr)
    if (id) node.setAttribute('data-anchor', id)
    if (node.tagName === 'A' && href && !/[:\\\s]|^\/\//.test(href)) {
      node.setAttribute('data-jump', href)
      node.setAttribute('role', 'link')
      node.setAttribute('tabindex', '0')
    }
  }
  const used = new Set<number>()
  for (const node of body.querySelectorAll('[src]')) {
    const match = /^sunny-image-(\d+)$/.exec(node.getAttribute('src') ?? '')
    const index = match ? Number(match[1]) : -1
    const url = images[index]
    if (node.tagName === 'IMG' && url && !used.has(index) && /^data:image\/(?:png|jpeg|gif|webp);base64,/.test(url)) {
      node.setAttribute('src', url)
      used.add(index)
    } else {
      node.removeAttribute('src')
    }
  }
  return body.innerHTML
}
