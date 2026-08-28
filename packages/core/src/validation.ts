import { CaricatureError, type ValidationOptions, type ValidationOptionsInput } from './types';

export const DEFAULT_VALIDATION: ValidationOptions = {
  maxSizeBytes: 10 * 1024 * 1024,
  acceptedTypes: ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'],
  maxSourceDimension: 8192,
};

export function resolveValidation(input?: ValidationOptionsInput): ValidationOptions {
  return { ...DEFAULT_VALIDATION, ...(input ?? {}) };
}

function humanSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Throws a `CaricatureError` when the blob breaks any rule. */
export function validateBlob(blob: Blob, options: ValidationOptions, fileName?: string): void {
  const label = fileName ? `"${fileName}"` : 'The file';

  if (blob.size === 0) {
    throw new CaricatureError('INVALID_SOURCE', `${label} is empty.`);
  }
  if (options.maxSizeBytes > 0 && blob.size > options.maxSizeBytes) {
    throw new CaricatureError(
      'FILE_TOO_LARGE',
      `${label} is ${humanSize(blob.size)}, which exceeds the ${humanSize(options.maxSizeBytes)} limit.`,
    );
  }
  const type = (blob.type || '').toLowerCase();
  if (options.acceptedTypes.length > 0 && type && !options.acceptedTypes.includes(type)) {
    throw new CaricatureError(
      'UNSUPPORTED_TYPE',
      `${label} has type "${type}". Accepted types: ${options.acceptedTypes.join(', ')}.`,
    );
  }
}

export function validateDimensions(width: number, height: number, options: ValidationOptions): void {
  if (options.maxSourceDimension > 0 && Math.max(width, height) > options.maxSourceDimension) {
    throw new CaricatureError(
      'DIMENSION_EXCEEDED',
      `Image is ${width}x${height}px; the longest edge must not exceed ${options.maxSourceDimension}px.`,
    );
  }
}

/** Convenience predicate for drag-and-drop UIs — never throws. */
export function isAcceptedFile(file: File, options?: ValidationOptionsInput): boolean {
  const resolved = resolveValidation(options);
  try {
    validateBlob(file, resolved, file.name);
    return true;
  } catch {
    return false;
  }
}
