// DOCX and EPUB builders. Both formats are ZIP files, written here without compression so no library is needed.
(() => {
  const enc = new TextEncoder();
  const esc = (v) => String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = (b) => { let c = -1; for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const le = (...f) => { const out = []; f.forEach(([v, n]) => { for (let i = 0; i < n; i++) out.push((v >>> (8 * i)) & 255); }); return new Uint8Array(out); };

  function zip(files, type) {
    const parts = [], central = []; let offset = 0;
    files.forEach(([name, content]) => {
      const n = enc.encode(name), d = typeof content === "string" ? enc.encode(content) : content;
      const info = [[20, 2], [0x0800, 2], [0, 2], [0, 2], [33, 2], [crc(d), 4], [d.length, 4], [d.length, 4], [n.length, 2], [0, 2]];
      const local = le([0x04034b50, 4], ...info);
      central.push(le([0x02014b50, 4], [20, 2], ...info, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]), n);
      parts.push(local, n, d); offset += local.length + n.length + d.length;
    });
    const size = central.reduce((s, p) => s + p.length, 0);
    return new Blob([...parts, ...central, le([0x06054b50, 4], [0, 4], [files.length, 2], [files.length, 2], [size, 4], [offset, 4], [0, 2])], { type });
  }

  // Redraws every image as PNG, which both formats accept.
  async function loadImages(doc) {
    const images = [];
    for (const el of doc.querySelectorAll("img")) {
      try {
        const img = new Image(); img.src = el.getAttribute("src"); await img.decode();
        const canvas = document.createElement("canvas"); canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
        canvas.getContext("2d").drawImage(img, 0, 0);
        const bytes = Uint8Array.from(atob(canvas.toDataURL("image/png").split(",")[1]), (c) => c.charCodeAt(0));
        images.push({ el, bytes, w: canvas.width, h: canvas.height, id: images.length + 1 });
      } catch { el.remove(); }
    }
    return images;
  }

  async function docx(html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const images = await loadImages(doc);
    const run = (text, f) => '<w:r><w:rPr>' + f + '</w:rPr><w:t xml:space="preserve">' + esc(text) + '</w:t></w:r>';
    const picture = (i) => {
      const scale = Math.min(1, 560 / i.w, 760 / i.h), cx = Math.round(i.w * scale * 9525), cy = Math.round(i.h * scale * 9525);
      return `<w:r><w:drawing><wp:inline><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${i.id}" name="Image ${i.id}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${i.id}" name="image${i.id}.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="img${i.id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    };
    const marks = { STRONG: "<w:b/>", B: "<w:b/>", EM: "<w:i/>", I: "<w:i/>", U: '<w:u w:val="single"/>', S: "<w:strike/>", DEL: "<w:strike/>" };
    const out = []; let runs = "", breakNext = false;
    const flush = (style = "", extra = "") => {
      if (!runs) return;
      out.push('<w:p><w:pPr>' + (style ? `<w:pStyle w:val="${style}"/>` : "") + (breakNext ? "<w:pageBreakBefore/>" : "") + extra + '</w:pPr>' + runs + '</w:p>');
      runs = ""; breakNext = false;
    };
    const walk = (node, format, style, prefix) => {
      if (node.nodeType === 3) { if (node.textContent.trim() || runs) runs += run(node.textContent, format); return; }
      const tag = node.tagName;
      if (tag === "BR") { runs += "<w:r><w:br/></w:r>"; return; }
      if (tag === "IMG") { const i = images.find((x) => x.el === node); if (i) runs += picture(i); return; }
      if (tag === "HR") { flush(style); runs = run("* * *", ""); flush("", '<w:jc w:val="center"/>'); return; }
      if (node.dataset.pageBreak) breakNext = true;
      const block = /^(H[1-6]|P|DIV|LI|BLOCKQUOTE|UL|OL|HEADER|ARTICLE|FIGURE)$/.test(tag);
      if (block) flush(style);
      if (/^H[1-6]$/.test(tag)) style = tag === "H1" ? "Title" : "Heading1";
      if (tag === "BLOCKQUOTE") style = "Quote";
      if (tag === "LI") runs = run(node.parentElement.tagName === "OL" ? [...node.parentElement.children].indexOf(node) + 1 + ". " : "• ", "");
      node.childNodes.forEach((child) => walk(child, format + (marks[tag] || ""), style));
      if (block) flush(style);
    };
    walk(doc.querySelector("main"), "", "");
    flush();
    const w = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    const styles = [["Normal", "Normal", 24, ""], ["Title", "Title", 48, "<w:jc w:val=\"center\"/>"], ["Heading1", "heading 1", 32, '<w:keepNext/><w:outlineLvl w:val="0"/>'], ["Quote", "Quote", 24, '<w:ind w:left="720"/>']]
      .map(([id, name, size, p]) => `<w:style w:type="paragraph" w:styleId="${id}"${id === "Normal" ? ' w:default="1"' : ""}><w:name w:val="${name}"/><w:pPr><w:spacing w:after="160"/>${p}</w:pPr><w:rPr><w:sz w:val="${size}"/></w:rPr></w:style>`).join("");
    const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const rels = (list) => '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + list.map(([id, type, target]) => `<Relationship Id="${id}" Type="${rel}/${type}" Target="${target}"/>`).join("") + "</Relationships>";
    const main = "application/vnd.openxmlformats-officedocument.wordprocessingml.";
    return zip([
      ["[Content_Types].xml", `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="${main}document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${main}styles+xml"/></Types>`],
      ["_rels/.rels", rels([["r1", "officeDocument", "word/document.xml"]])],
      ["word/_rels/document.xml.rels", rels([["styles", "styles", "styles.xml"], ...images.map((i) => ["img" + i.id, "image", `media/image${i.id}.png`])])],
      ["word/styles.xml", `<w:styles ${w}>${styles}</w:styles>`],
      ["word/document.xml", `<w:document ${w} xmlns:r="${rel}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${out.join("")}</w:body></w:document>`],
      ...images.map((i) => [`word/media/image${i.id}.png`, i.bytes])
    ], main.replace(".wordprocessingml.", ".wordprocessingml.document"));
  }

  async function epub(html, id) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const images = await loadImages(doc);
    images.forEach((i) => i.el.setAttribute("src", `image${i.id}.png`));
    const title = doc.title;
    const page = (body) => `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>${esc(title)}</title></head><body>${body}</body></html>`;
    const serial = new XMLSerializer();
    const pages = [...doc.querySelector("main").children].map((el, i) => ({ file: `part${i}.xhtml`, id: "part" + i, label: el.querySelector("h1,h2")?.textContent || (i ? "Part " + i : title), body: serial.serializeToString(el) }));
    const author = doc.querySelector('meta[name="author"]')?.content;
    return zip([
      ["mimetype", "application/epub+zip"],
      ["META-INF/container.xml", '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'],
      ["OEBPS/book.opf", `<?xml version="1.0" encoding="utf-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">fictiontale-${esc(id)}</dc:identifier><dc:title>${esc(title)}</dc:title><dc:language>en</dc:language>${author ? `<dc:creator>${esc(author)}</dc:creator>` : ""}<meta property="dcterms:modified">${new Date().toISOString().slice(0, 19)}Z</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${pages.map((p) => `<item id="${p.id}" href="${p.file}" media-type="application/xhtml+xml"/>`).join("")}${images.map((i) => `<item id="img${i.id}" href="image${i.id}.png" media-type="image/png"${i.el.classList.contains("book-cover") ? ' properties="cover-image"' : ""}/>`).join("")}</manifest><spine>${pages.map((p) => `<itemref idref="${p.id}"/>`).join("")}</spine></package>`],
      ["OEBPS/nav.xhtml", page(`<nav epub:type="toc"><h1>Contents</h1><ol>${pages.map((p) => `<li><a href="${p.file}">${esc(p.label)}</a></li>`).join("")}</ol></nav>`)],
      ...pages.map((p) => ["OEBPS/" + p.file, page(p.body)]),
      ...images.map((i) => [`OEBPS/image${i.id}.png`, i.bytes])
    ], "application/epub+zip");
  }

  window.FictionTaleStoryExport = { docx, epub };
})();
