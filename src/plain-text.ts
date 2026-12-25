export function plainText(markdown: string): string {
  return markdown
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('|'))
    .map((line) => line.replace(/^\s*(?:#+|[-*])\s+/, ''))
    .join(' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function clamp(text: string, limit: number): string {
  if (text.length <= limit) {
    return text;
  }
  const cut = text.slice(0, limit);
  const end = cut.lastIndexOf(' ');
  return `${cut.slice(0, end > 0 ? end : limit - 1).replace(/[.,;:]$/, '')}…`;
}
