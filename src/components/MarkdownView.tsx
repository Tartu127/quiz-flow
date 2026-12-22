import { useMemo } from 'react';
import { renderInlineMarkdown, renderMarkdown } from '../lib/markdown';

interface MarkdownViewProps {
  content: string;
  inline?: boolean;
  className?: string;
}

export function MarkdownView({ content, inline = false, className = '' }: MarkdownViewProps) {
  const html = useMemo(
    () => (inline ? renderInlineMarkdown(content) : renderMarkdown(content)),
    [content, inline]
  );

  if (inline) {
    return (
      <span
        className={`md-content ${className}`}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }

  return (
    <div
      className={`md-content ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
