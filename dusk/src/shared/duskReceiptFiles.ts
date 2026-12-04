export const DUSK_RECEIPT_FILE_LIMIT = 20;

export function isDuskReceiptFile(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 1024 &&
    !/[\\:]/u.test(value) &&
    ![...value].some((char) => char.charCodeAt(0) < 32) &&
    value.split('/').every((part) => part && part !== '.' && part !== '..')
  );
}

export function isDuskReceiptFiles(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= DUSK_RECEIPT_FILE_LIMIT &&
    value.every(isDuskReceiptFile)
  );
}
