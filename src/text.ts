// Python str.strip includes four ASCII separators and excludes the BOM.
// biome-ignore lint/suspicious/noControlCharactersInRegex: mirror Python's isspace set.
const whitespace = /^[\p{White_Space}\u001c-\u001f]+|[\p{White_Space}\u001c-\u001f]+$/gu;

export function strip(value: string): string {
  return value.replace(whitespace, "");
}
