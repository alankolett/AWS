import type { TemplateAsset, TemplateMimeType } from './types';

const MAX_TEMPLATE_BYTES = 20 * 1024 * 1024;
const MAX_TEMPLATE_PIXELS = 25_000_000;
const MIN_TEMPLATE_WIDTH = 640;
const MIN_TEMPLATE_HEIGHT = 400;

function isSupportedMimeType(mimeType: string): mimeType is TemplateMimeType {
  return mimeType === 'image/png' || mimeType === 'image/jpeg';
}

function measureImage(objectUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();

    const cleanup = () => {
      img.onload = null;
      img.onerror = null;
    };

    img.onload = () => {
      const width = img.naturalWidth;
      const height = img.naturalHeight;
      cleanup();

      if (width <= 0 || height <= 0) {
        reject(new Error('The selected image could not be decoded.'));
        return;
      }

      resolve({ width, height });
    };

    img.onerror = () => {
      cleanup();
      reject(new Error('The selected image file appears to be corrupted or unreadable.'));
    };

    img.src = objectUrl;
  });
}

export async function loadTemplate(file: File): Promise<TemplateAsset> {
  if (!isSupportedMimeType(file.type)) {
    throw new Error('Only PNG and JPEG certificate templates are supported.');
  }

  if (file.size <= 0) {
    throw new Error('The selected template file is empty.');
  }

  if (file.size > MAX_TEMPLATE_BYTES) {
    throw new Error('Template file exceeds the 20 MB limit.');
  }

  const objectUrl = URL.createObjectURL(file);

  try {
    const { width, height } = await measureImage(objectUrl);

    if (width < MIN_TEMPLATE_WIDTH || height < MIN_TEMPLATE_HEIGHT) {
      throw new Error(
        `Template image must be at least ${MIN_TEMPLATE_WIDTH} × ${MIN_TEMPLATE_HEIGHT} px (got ${width} × ${height} px).`,
      );
    }

    if (width * height > MAX_TEMPLATE_PIXELS) {
      throw new Error('Template image exceeds the 25 megapixel limit.');
    }

    return {
      file,
      objectUrl,
      fileName: file.name,
      mimeType: file.type,
      width,
      height,
      size: file.size,
    };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

export function releaseTemplate(template: TemplateAsset | null): void {
  if (template) {
    URL.revokeObjectURL(template.objectUrl);
  }
}
