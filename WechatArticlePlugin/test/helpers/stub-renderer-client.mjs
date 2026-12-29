// 测试用渲染器替身：不加载 @wenyan-md/core，只把收到的样式参数写进可断言的 HTML。
export async function renderArticleInClient(source) {
  const escape = (text) => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return {
    diagramSvgs: [],
    article: {
      title: 'test',
      html: `<section id="wenyan" data-theme="${source.themeId}" data-color="${source.themeParams?.primaryColor ?? ''}" data-size="${source.themeParams?.fontSize ?? ''}" data-footnote="${source.linkToFootnote ? '1' : '0'}">${escape(source.markdown)}</section>`,
      documentHtml: `<html><body>${escape(source.markdown)}</body></html>`,
      renderer: 'client',
      themeId: source.themeId,
      diagnostics: [],
      assets: [],
      diagramStatus: 'none',
      selfContained: true,
      compatProfileVersion: 'test',
    },
  };
}

export async function svgHtmlToPngBlob() {
  throw new Error('svgHtmlToPngBlob is not used in this test');
}
