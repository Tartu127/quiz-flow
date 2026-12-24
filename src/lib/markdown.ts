import { Marked, Renderer } from 'marked';
import katex from 'katex';
import hljs from 'highlight.js/lib/core';
import python from 'highlight.js/lib/languages/python';
import java from 'highlight.js/lib/languages/java';
import bash from 'highlight.js/lib/languages/bash';
import xml from 'highlight.js/lib/languages/xml';
import json from 'highlight.js/lib/languages/json';
import sql from 'highlight.js/lib/languages/sql';
import javascript from 'highlight.js/lib/languages/javascript';
import plaintext from 'highlight.js/lib/languages/plaintext';

hljs.registerLanguage('python', python);
hljs.registerLanguage('py', python);
hljs.registerLanguage('java', java);
hljs.registerLanguage('bash', bash);
hljs.registerLanguage('sh', bash);
hljs.registerLanguage('shell', bash);
hljs.registerLanguage('xml', xml);
hljs.registerLanguage('html', xml);
hljs.registerLanguage('json', json);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('js', javascript);
hljs.registerLanguage('plaintext', plaintext);

const renderer = new Renderer();
renderer.code = ({ text, lang }) => {
  const language = lang && hljs.getLanguage(lang) ? lang : 'plaintext';
  const highlighted = hljs.highlight(text, { language }).value;
  return `<pre><code class="hljs language-${language}">${highlighted}</code></pre>`;
};

const marked = new Marked({
  renderer,
  breaks: true,
  gfm: true,
});

function renderLatexSegments(text: string): string {
  // Protect fenced code blocks and inline code spans from math replacement
  const placeholders: string[] = [];
  const hold = (snippet: string) => {
    const idx = placeholders.length;
    placeholders.push(snippet);
    return `@@CODE_HOLD_${idx}@@`;
  };

  let protectedText = text.replace(/```[\s\S]*?```/g, hold);
  protectedText = protectedText.replace(/`[^`\n]+`/g, hold);

  // Display math $$...$$
  protectedText = protectedText.replace(/\$\$([\s\S]+?)\$\$/g, (_, tex: string) => {
    try {
      const rendered = katex.renderToString(tex.trim(), {
        displayMode: true,
        throwOnError: false,
        strict: false,
      });
      return hold(`<div class="katex-block-wrap">${rendered}</div>`);
    } catch {
      return _;
    }
  });

  // Inline math $...$
  protectedText = protectedText.replace(/(?<!\\)\$([^\n$]+?)(?<!\\)\$/g, (_, tex: string) => {
    try {
      const rendered = katex.renderToString(tex.trim(), {
        displayMode: false,
        throwOnError: false,
        strict: false,
      });
      return hold(rendered);
    } catch {
      return _;
    }
  });

  // Restore code and rendered math placeholders after returning?
  // No — return placeholders map so marked doesn't mangle KaTeX HTML!
  return placeholders.reduce(
    (acc, val, i) => acc.replace(`@@CODE_HOLD_${i}@@`, () => val),
    protectedText
  );
}

function parseWithMath(md: string, inline: boolean): string {
  if (!md) return '';
  const mathPlaceholders: string[] = [];
  const codePlaceholders: string[] = [];

  // 1. Protect code blocks & inline code
  let s = md.replace(/```[\s\S]*?```/g, (m) => {
    const idx = codePlaceholders.length;
    codePlaceholders.push(m);
    return `@@CODE_BLOCK_${idx}@@`;
  });
  s = s.replace(/`[^`\n]+`/g, (m) => {
    const idx = codePlaceholders.length;
    codePlaceholders.push(m);
    return `@@CODE_BLOCK_${idx}@@`;
  });

  // 2. Replace $$...$$ and $...$ with safe tokens before marked parses markdown
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, tex: string) => {
    const idx = mathPlaceholders.length;
    try {
      mathPlaceholders.push(
        `<div class="katex-block-wrap">${katex.renderToString(tex.trim(), {
          displayMode: true,
          throwOnError: false,
          strict: false,
        })}</div>`
      );
    } catch {
      mathPlaceholders.push(tex);
    }
    return `@@MATH_TOKEN_${idx}@@`;
  });

  s = s.replace(/(?<!\\)\$([^\n$]+?)(?<!\\)\$/g, (_, tex: string) => {
    const idx = mathPlaceholders.length;
    try {
      mathPlaceholders.push(
        katex.renderToString(tex.trim(), {
          displayMode: false,
          throwOnError: false,
          strict: false,
        })
      );
    } catch {
      mathPlaceholders.push(tex);
    }
    return `@@MATH_TOKEN_${idx}@@`;
  });

  // 3. Restore code blocks so marked renders them with highlight.js
  s = s.replace(/@@CODE_BLOCK_(\d+)@@/g, (_, idx) => codePlaceholders[Number(idx)]);

  // 4. Parse markdown
  let html = (inline ? marked.parseInline(s) : marked.parse(s)) as string;

  // 5. Restore rendered KaTeX HTML
  html = html.replace(/@@MATH_TOKEN_(\d+)@@/g, (_, idx) => mathPlaceholders[Number(idx)]);
  return html;
}

export function renderMarkdown(md: string): string {
  return parseWithMath(md, false);
}

export function renderInlineMarkdown(md: string): string {
  return parseWithMath(md, true);
}

// Keep unused reference silenced if needed
void renderLatexSegments;
