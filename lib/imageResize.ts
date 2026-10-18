/**
 * Client-Side Image Resizer & 1:1 Square Cropper
 * 
 * Takes a raw uploaded image (often 5-15MB from mobile cameras) and:
 * 1. Computes the centered 1:1 square crop box.
 * 2. Draws it onto a 400x400 canvas.
 * 3. Encodes to WebP (with JPEG fallback) at 85% compression quality.
 * 
 * Result: 25-45KB per profile avatar. 300 users = ~10MB total Supabase storage.
 */

export interface ResizeResult {
  file: File;
  previewUrl: string;
  originalSizeKb: number;
  compressedSizeKb: number;
  compressionRatio: number;
}

export async function cropAndResizeProfilePhoto(
  file: File,
  targetDimension: number = 400,
  quality: number = 0.85
): Promise<ResizeResult> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      return reject(new Error('Selected file is not an image'));
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Failed to parse image data'));
      img.onload = () => {
        try {
          const originalWidth = img.naturalWidth || img.width;
          const originalHeight = img.naturalHeight || img.height;

          // 1. Calculate centered 1:1 square crop
          const cropSize = Math.min(originalWidth, originalHeight);
          const cropX = (originalWidth - cropSize) / 2;
          const cropY = (originalHeight - cropSize) / 2;

          // 2. Offscreen Canvas at 400x400
          const canvas = document.createElement('canvas');
          canvas.width = targetDimension;
          canvas.height = targetDimension;
          const ctx = canvas.getContext('2d');

          if (!ctx) {
            return reject(new Error('Unable to initialize canvas 2D rendering context'));
          }

          // High quality image smoothing
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';

          // Clear & Draw centered crop
          ctx.drawImage(
            img,
            cropX,
            cropY,
            cropSize,
            cropSize,
            0,
            0,
            targetDimension,
            targetDimension
          );

          // 3. Export as WebP (or JPEG fallback if browser doesn't support WebP export)
          const mimeType = 'image/webp';
          canvas.toBlob(
            (blob) => {
              if (!blob) {
                // Fallback to JPEG if WebP blob generation fails
                canvas.toBlob(
                  (jpegBlob) => {
                    if (!jpegBlob) {
                      return reject(new Error('Failed to compress image'));
                    }
                    finalize(jpegBlob, 'image/jpeg', 'jpg');
                  },
                  'image/jpeg',
                  quality
                );
                return;
              }
              finalize(blob, mimeType, 'webp');
            },
            mimeType,
            quality
          );

          function finalize(outputBlob: Blob, type: string, ext: string) {
            const baseName = file.name.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_');
            const compressedFile = new File([outputBlob], `${baseName}_400x400.${ext}`, {
              type,
              lastModified: Date.now(),
            });

            const originalSizeKb = Math.round(file.size / 1024);
            const compressedSizeKb = Math.round(outputBlob.size / 1024);
            const ratio = originalSizeKb > 0 ? Math.round((1 - compressedSizeKb / originalSizeKb) * 100) : 0;

            const previewUrl = URL.createObjectURL(outputBlob);

            resolve({
              file: compressedFile,
              previewUrl,
              originalSizeKb,
              compressedSizeKb,
              compressionRatio: Math.max(0, ratio),
            });
          }
        } catch (err) {
          reject(err);
        }
      };

      img.src = e.target?.result as string;
    };

    reader.readAsDataURL(file);
  });
}
