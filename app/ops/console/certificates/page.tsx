import { Suspense } from 'react';
import '@fontsource-variable/montserrat';
import '@fontsource-variable/caveat';
import '@fontsource-variable/unbounded';
import '@fontsource/cinzel/400.css';
import '@fontsource/cinzel/600.css';
import '@fontsource/cinzel/700.css';
import '@fontsource/libre-baskerville/400.css';
import '@fontsource/libre-baskerville/700.css';
import '@fontsource/great-vibes/400.css';
import '@fontsource/alex-brush/400.css';
import '@fontsource/bebas-neue/400.css';
import '@fontsource/marcellus/400.css';
import '@fontsource/sacramento/400.css';
import { CertificateStudio } from '@/components/ops/certificates/CertificateStudio';

export default function OpsCertificatesPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] w-full items-center justify-center">
          <p className="animate-pulse font-mono text-sm text-[#ff9900]">
            Initializing Certificate Studio...
          </p>
        </div>
      }
    >
      <CertificateStudio />
    </Suspense>
  );
}
