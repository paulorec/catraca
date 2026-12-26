/** Texto de um campo do formulário ou da query; ausente ou repetido conta como vazio. */
export function field(source: unknown, name: string): string {
  const value = (source as Record<string, unknown> | null | undefined)?.[name];
  // O Postgres não aceita o caractere nulo em texto.
  return typeof value === 'string' ? value.replaceAll('\0', '') : '';
}
