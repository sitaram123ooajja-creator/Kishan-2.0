/* Kishan 2.0 — small, safe Markdown renderer (no dependencies).
   All user/model text is HTML-escaped first, so nothing can inject markup. */
(function (root) {
  'use strict';

  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmt(s) {
    s = s.replace(/\*\*([^\n]+?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*\w])\*([^\s*][^*\n]*?)\*(?!\w)/g, '$1<em>$2</em>');
    s = s.replace(/(^|[^\w])_([^\s_][^_\n]*?)_(?!\w)/g, '$1<em>$2</em>');
    s = s.replace(/~~([^\n]+?)~~/g, '<del>$1</del>');
    return s;
  }

  function inline(raw) {
    var s = esc(String(raw).replace(/[\u0000\u0001]/g, ''));
    var codes = [];
    var links = [];

    s = s.replace(/`([^`\n]+)`/g, function (m, c) {
      codes.push(c);
      return '\u0000' + (codes.length - 1) + '\u0000';
    });

    s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, function (m, t, u) {
      links.push({ t: t, u: u });
      return '\u0001' + (links.length - 1) + '\u0001';
    });

    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g, function (m, pre, u) {
      links.push({ t: u, u: u });
      return pre + '\u0001' + (links.length - 1) + '\u0001';
    });

    s = fmt(s);

    s = s.replace(/\u0001(\d+)\u0001/g, function (m, i) {
      var l = links[+i];
      return '<a href="' + l.u + '" target="_blank" rel="noopener noreferrer">' + fmt(l.t) + '</a>';
    });
    s = s.replace(/\u0000(\d+)\u0000/g, function (m, i) {
      return '<code>' + codes[+i] + '</code>';
    });
    return s;
  }

  function codeBlock(lang, code) {
    lang = String(lang || '').replace(/[^\w+#.\-]/g, '').slice(0, 24);
    return (
      '<div class="code"><div class="code-head"><span class="code-lang">' +
      (lang || 'code') +
      '</span><button type="button" class="copy-btn" data-copy>Copy</button></div>' +
      '<pre><code>' + esc(code.replace(/\n$/, '')) + '</code></pre></div>'
    );
  }

  function splitRow(l) {
    l = l.trim();
    if (l.charAt(0) === '|') l = l.slice(1);
    if (l.charAt(l.length - 1) === '|') l = l.slice(0, -1);
    return l.split('|').map(function (c) { return c.trim(); });
  }

  function isTableSep(l) {
    return (
      l.indexOf('|') !== -1 &&
      l.indexOf('-') !== -1 &&
      /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(l)
    );
  }

  function parseList(lines, start) {
    var first = lines[start];
    var baseIndent = first.match(/^\s*/)[0].length;
    var ordered = /^\s*\d+[.)]\s+/.test(first);
    var i = start;
    var html = '';
    while (i < lines.length) {
      var m = lines[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
      if (!m) break;
      var ind = m[1].length;
      if (ind < baseIndent) break;
      if (ind > baseIndent && html) {
        var sub = parseList(lines, i);
        html = html.replace(/<\/li>$/, sub.html + '</li>');
        i = sub.next;
        continue;
      }
      var isOrdered = /\d/.test(m[2].charAt(0));
      if (isOrdered !== ordered) break;
      html += '<li>' + inline(m[3]) + '</li>';
      i++;
    }
    var tag = ordered ? 'ol' : 'ul';
    return { html: '<' + tag + '>' + html + '</' + tag + '>', next: i };
  }

  function blocks(lines) {
    var out = [];
    var para = [];
    function flush() {
      if (para.length) {
        out.push('<p>' + para.map(inline).join('<br>') + '</p>');
        para = [];
      }
    }
    var i = 0;
    while (i < lines.length) {
      var line = lines[i];
      var m;
      if (/^\s*$/.test(line)) { flush(); i++; continue; }

      if ((m = line.match(/^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/))) {
        flush();
        var n = m[1].length;
        out.push('<h' + n + '>' + inline(m[2]) + '</h' + n + '>');
        i++;
        continue;
      }
      if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) { flush(); out.push('<hr>'); i++; continue; }

      if (/^\s{0,3}>/.test(line)) {
        flush();
        var q = [];
        while (i < lines.length && /^\s{0,3}>/.test(lines[i])) {
          q.push(lines[i].replace(/^\s{0,3}>\s?/, ''));
          i++;
        }
        out.push('<blockquote>' + blocks(q) + '</blockquote>');
        continue;
      }

      if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
        flush();
        var r = parseList(lines, i);
        out.push(r.html);
        i = r.next;
        continue;
      }

      if (line.indexOf('|') !== -1 && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        flush();
        var head = splitRow(line);
        var aligns = splitRow(lines[i + 1]).map(function (c) {
          var l = c.charAt(0) === ':', r2 = c.charAt(c.length - 1) === ':';
          return l && r2 ? 'center' : r2 ? 'right' : l ? 'left' : '';
        });
        i += 2;
        var rows = [];
        while (i < lines.length && lines[i].indexOf('|') !== -1 && !/^\s*$/.test(lines[i])) {
          rows.push(splitRow(lines[i]));
          i++;
        }
        var cell = function (tag, txt, k) {
          var a = aligns[k] ? ' style="text-align:' + aligns[k] + '"' : '';
          return '<' + tag + a + '>' + inline(txt) + '</' + tag + '>';
        };
        var t = '<div class="table-wrap"><table><thead><tr>' +
          head.map(function (h, k) { return cell('th', h, k); }).join('') +
          '</tr></thead><tbody>' +
          rows.map(function (row) {
            return '<tr>' + head.map(function (_, k) { return cell('td', row[k] || '', k); }).join('') + '</tr>';
          }).join('') +
          '</tbody></table></div>';
        out.push(t);
        continue;
      }

      para.push(line);
      i++;
    }
    flush();
    return out.join('');
  }

  function render(src) {
    var lines = String(src == null ? '' : src).replace(/\r\n?/g, '\n').split('\n');
    var out = [];
    var buf = [];
    var inCode = false;
    var lang = '';
    var codeLines = [];
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (!inCode) {
        var open = line.match(/^\s*```\s*([^\s`]*)\s*$/);
        if (open) {
          if (buf.length) { out.push(blocks(buf)); buf = []; }
          inCode = true;
          lang = open[1];
          codeLines = [];
        } else {
          buf.push(line);
        }
      } else if (/^\s*```\s*$/.test(line)) {
        out.push(codeBlock(lang, codeLines.join('\n')));
        inCode = false;
      } else {
        codeLines.push(line);
      }
    }
    if (inCode) out.push(codeBlock(lang, codeLines.join('\n')));
    if (buf.length) out.push(blocks(buf));
    return out.join('');
  }

  var api = { render: render, esc: esc };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.KMD = api;
})(typeof window !== 'undefined' ? window : globalThis);
